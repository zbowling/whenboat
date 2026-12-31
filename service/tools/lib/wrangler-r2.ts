// ObjectStore over `wrangler r2 object get/put`, for the CLIs that write to the
// API's bucket (docs/operations.md "Posting an advisory"). Staging
// and production go through the local Cloudflare login (`--remote`), so
// a write needs no R2 API token and no other secret. Local uses the
// miniflare state `npm run dev` reads (`--local --persist-to`). Only get/put:
// that's all the CLIs need.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { sha256Hex } from "../../src/lib/hash.ts";
import type { ObjectInfo, ObjectStore, PutOptions, StoredObject } from "../../src/lib/store/types.ts";
import { SERVICE_ROOT } from "./paths.ts";

export type WranglerEnv = "local" | "staging" | "production";

export interface WranglerTarget {
  env: WranglerEnv;
  bucket: string;
  /** Local only: wrangler's persistence directory (`npm run dev` uses .wrangler/state). */
  persistTo: string;
  /** The API Worker's config, for the account wrangler resolves. */
  config: string;
}

export interface RunResult {
  code: number;
  stdout: Uint8Array;
  stderr: string;
}
export type Runner = (args: string[], input?: Uint8Array) => Promise<RunResult>;

export const API_CONFIG = join(SERVICE_ROOT, "wrangler.api.jsonc");
export const LOCAL_PERSIST = join(SERVICE_ROOT, ".wrangler", "state");

/** JSONC → JSON: drops comments outside strings and trailing commas. */
export function stripJsonc(text: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (inString) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2);
      if (i < 0) break;
      i++;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

interface WranglerConfig {
  r2_buckets?: { binding: string; bucket_name: string }[];
  env?: Record<string, { r2_buckets?: { binding: string; bucket_name: string }[] } | undefined>;
}

/** The API Worker's `DATA` bucket for an environment (top level = local). */
export function bucketFor(env: WranglerEnv, config = API_CONFIG): string {
  const c = JSON.parse(stripJsonc(readFileSync(config, "utf8"))) as WranglerConfig;
  const buckets = env === "local" ? c.r2_buckets : c.env?.[env]?.r2_buckets;
  const name = buckets?.find((b) => b.binding === "DATA")?.bucket_name;
  if (!name) throw new Error(`${config} has no DATA bucket for ${env}`);
  return name;
}

/** The wrangler arguments for one get or put (exported for tests). */
export function wranglerArgs(t: WranglerTarget, op: "get" | "put", key: string): string[] {
  const where = t.env === "local" ? ["--local", "--persist-to", t.persistTo] : ["--remote"];
  const path = `${t.bucket}/${key}`;
  return op === "get"
    ? ["r2", "object", "get", path, "--pipe", ...where, "-c", t.config]
    : ["r2", "object", "put", path, "--pipe", "--content-type", "application/json", ...where, "-c", t.config];
}

const wranglerBin = () =>
  join(dirname(createRequire(import.meta.url).resolve("wrangler/package.json")), "bin", "wrangler.js");

/** Runs this package's wrangler with the caller's environment (the local login and account). */
export const runWrangler: Runner = (args, input) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wranglerBin(), ...args], {
      cwd: SERVICE_ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout: new Uint8Array(Buffer.concat(out)), stderr: Buffer.concat(err).toString() });
    });
    child.stdin.end(input ?? new Uint8Array());
  });

// eslint-disable-next-line no-control-regex -- strips terminal colour codes from wrangler's output
const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "").trim();
/** wrangler's message for a missing object (seen locally; --remote is taken to word it the same way). */
const MISSING = /specified key does not exist/i;

export class WranglerR2Store implements ObjectStore {
  readonly target: WranglerTarget;
  private readonly runner: Runner;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(target: WranglerTarget, run: Runner = runWrangler) {
    this.target = target;
    this.runner = run;
  }

  /** Remote calls may overlap; local ones run one at a time (concurrent local wrangler processes fail). */
  private run(args: string[], input?: Uint8Array): Promise<RunResult> {
    if (this.target.env !== "local") return this.runner(args, input);
    const next = this.queue.then(() => this.runner(args, input));
    this.queue = next.catch(() => undefined);
    return next;
  }

  async get(key: string): Promise<StoredObject | null> {
    const r = await this.run(wranglerArgs(this.target, "get", key));
    if (r.code !== 0) {
      if (MISSING.test(r.stderr)) return null;
      throw new Error(`wrangler r2 object get ${this.target.bucket}/${key} failed: ${plain(r.stderr).slice(-600)}`);
    }
    return { body: r.stdout, etag: (await sha256Hex(r.stdout)).slice(0, 32), uploaded: 0 };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const o = await this.get(key);
    return o ? { etag: o.etag, uploaded: o.uploaded } : null;
  }

  /** Unconditional: `wrangler r2 object put` isn't relied on for conditional writes. */
  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    if (opts.ifMatch !== undefined || opts.ifNoneMatch !== undefined)
      throw new Error("conditional writes aren't supported through wrangler r2 object put");
    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
    const r = await this.run(wranglerArgs(this.target, "put", key), bytes);
    if (r.code !== 0)
      throw new Error(`wrangler r2 object put ${this.target.bucket}/${key} failed: ${plain(r.stderr).slice(-600)}`);
    return (await sha256Hex(bytes)).slice(0, 32);
  }

  delete(): Promise<void> {
    return Promise.reject(new Error("WranglerR2Store supports get and put only"));
  }

  list(): Promise<(ObjectInfo & { key: string })[]> {
    return Promise.reject(new Error("WranglerR2Store supports get and put only"));
  }
}
