import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { RollbackResult } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import type { IngestStatus, Pointer } from "../../src/lib/types.ts";
import { S3Store } from "../../src/lib/store/s3.ts";
import { signV4 } from "../../src/lib/store/sigv4.ts";
import type { ObjectStore } from "../../src/lib/store/types.ts";
import { FsStore } from "../../tools/lib/fs-store.ts";
import { SERVICE_ROOT } from "./feeds.ts";
import { matching, urlOf } from "../shared/matchers.ts";

const tmp = mkdtempSync(join(tmpdir(), "whenboat-stores-"));
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe("SigV4", () => {
  it("matches AWS's published GET Object example", async () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html (example credentials).
    const auth = await signV4({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: {
        host: "examplebucket.s3.amazonaws.com",
        range: "bytes=0-9",
        "x-amz-content-sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        "x-amz-date": "20130524T000000Z",
      },
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      region: "us-east-1",
      service: "s3",
      amzDate: "20130524T000000Z",
    });
    expect(auth).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });
});

/** Minimal S3 server over a MemoryStore: enough of GET/HEAD/PUT/DELETE/ListObjectsV2 with conditional PUT. */
function fakeS3(backing = new MemoryStore()) {
  const requests: { method: string; path: string; auth: string | null }[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = urlOf(input);
    const headers = new Headers(init?.headers);
    const method = init?.method ?? "GET";
    requests.push({ method, path: url.pathname, auth: headers.get("authorization") });
    const [, bucket, ...rest] = url.pathname.split("/");
    if (bucket !== "whenboat-data-test")
      return new Response("<Error><Code>NoSuchBucket</Code></Error>", { status: 404 });
    const key = decodeURIComponent(rest.join("/"));
    if (!key && method === "GET") {
      const prefix = url.searchParams.get("prefix") ?? "";
      const all = await backing.list(prefix);
      const start = Number(url.searchParams.get("continuation-token") ?? "0");
      const page = all.slice(start, start + 2);
      const more = start + 2 < all.length;
      const xml = `<ListBucketResult><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${start + 2}</NextContinuationToken>` : ""}${page
        .map(
          (o) =>
            `<Contents><Key>${o.key.replace(/&/g, "&amp;")}</Key><ETag>&quot;${o.etag}&quot;</ETag><LastModified>${new Date(o.uploaded).toISOString()}</LastModified></Contents>`,
        )
        .join("")}</ListBucketResult>`;
      return new Response(xml);
    }
    if (method === "GET" || method === "HEAD") {
      const o = await backing.get(key);
      if (!o) return new Response(null, { status: 404 });
      return new Response(method === "HEAD" ? null : (o.body as Uint8Array<ArrayBuffer>), {
        headers: { ETag: `"${o.etag}"`, "Last-Modified": new Date(o.uploaded).toUTCString() },
      });
    }
    if (method === "PUT") {
      const ifMatch = headers.get("if-match")?.replace(/"/g, "");
      const etag = await backing.put(key, new Uint8Array(await new Response(init!.body).arrayBuffer()), {
        ...(ifMatch ? { ifMatch } : {}),
        ...(headers.get("if-none-match") === "*" ? { ifNoneMatch: "*" as const } : {}),
      });
      return etag === null
        ? new Response("<Error><Code>PreconditionFailed</Code></Error>", { status: 412 })
        : new Response(null, { headers: { ETag: `"${etag}"` } });
    }
    if (method === "DELETE") {
      await backing.delete([key]);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405 });
  }) as typeof fetch;
  return { fetch: f, requests, backing };
}

async function exerciseStore(store: ObjectStore) {
  expect(await store.get("a/b.json")).toBeNull();
  const e1 = await store.put("a/b.json", '{"v":1}', { ifNoneMatch: "*", contentType: "application/json" });
  expect(e1).toBeTruthy();
  expect(await store.put("a/b.json", '{"v":2}', { ifNoneMatch: "*" })).toBeNull();
  expect(await store.put("a/b.json", '{"v":2}', { ifMatch: "nope" })).toBeNull();
  const e2 = await store.put("a/b.json", '{"v":2}', { ifMatch: e1! });
  expect(e2).toBeTruthy();
  expect(new TextDecoder().decode((await store.get("a/b.json"))!.body)).toBe('{"v":2}');
  expect((await store.head("a/b.json"))!.etag).toBe(e2);
  await store.put("a/c.json", "x");
  await store.put("a/d e&f.json", "y");
  await store.put("z.json", "z");
  expect((await store.list("a/")).map((o) => o.key)).toEqual(["a/b.json", "a/c.json", "a/d e&f.json"]);
  await store.delete(["a/c.json", "a/missing.json"]);
  expect((await store.list("a/")).map((o) => o.key)).toEqual(["a/b.json", "a/d e&f.json"]);
}

describe("object stores share conditional-write semantics", () => {
  it("MemoryStore", () => exerciseStore(new MemoryStore()));
  it("FsStore", () => exerciseStore(new FsStore(join(tmp, "fs"))));
  it("S3Store (signed requests against a fake S3)", async () => {
    const s3 = fakeS3();
    await exerciseStore(
      new S3Store({
        endpoint: "https://acct.r2.cloudflarestorage.com",
        bucket: "whenboat-data-test",
        accessKeyId: "AKIDTEST",
        secretAccessKey: "secret",
        fetch: s3.fetch,
      }),
    );
    expect(s3.requests.every((r) => r.auth?.startsWith("AWS4-HMAC-SHA256 Credential=AKIDTEST/"))).toBe(true);
    expect(s3.requests.some((r) => r.path === "/whenboat-data-test/a/d%20e%26f.json")).toBe(true);
  });
  it("FsStore refuses keys that escape its root", async () => {
    await expect(new FsStore(join(tmp, "fs2")).put("../evil", "x")).rejects.toThrow(/escapes/);
  });
});

interface CliImport {
  status: string;
  version: string;
  writes: number;
}
interface CliStatus {
  pointer: Pointer;
  ingest: IngestStatus;
}
interface CliRollback {
  rolledBack: RollbackResult;
}

describe("import CLI", () => {
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, ["tools/import.ts", ...args, "--quiet", "--now", "2026-11-30T09:00:00-08:00"], {
      cwd: SERVICE_ROOT,
      encoding: "utf8",
    });
  const json = (...args: string[]): unknown => JSON.parse(cli(...args));

  it("imports, reports status and rolls back against a local directory", () => {
    const out = join(tmp, "cli");
    const first = json("import", "--dir", "fixtures/feeds/demo", "--synthetic", "--out", out) as CliImport;
    expect(first).toMatchObject({ status: "published", version: matching(/^sb-demo-1-/) });
    expect(json("import", "--dir", "fixtures/feeds/demo", "--synthetic", "--out", out)).toMatchObject({
      status: "unchanged",
      writes: 0,
    });
    const second = json("import", "--dir", "fixtures/feeds/holiday-removal", "--out", out) as CliImport;
    // Feed publisher says "synthetic", so the flag is forced on.
    expect(second).toMatchObject({ status: "published" });
    const status = json("status", "--out", out) as CliStatus;
    expect(status.pointer.current.version).toBe(second.version);
    expect(status.pointer.current.synthetic).toBe(true);
    const rb = json("rollback", "--out", out) as CliRollback;
    expect(rb.rolledBack).toEqual({ from: second.version, to: first.version });
  });

  it("exits non-zero and leaves the pointer alone for a malformed feed", () => {
    const out = join(tmp, "cli-bad");
    cli("import", "--dir", "fixtures/feeds/demo", "--synthetic", "--out", out);
    expect(() => cli("import", "--dir", "fixtures/feeds/malformed", "--out", out)).toThrow();
    expect((json("status", "--out", out) as CliStatus).ingest.consecutiveFailures).toBe(1);
  });

  // These all stop before any network access: the fake credentials never reach a request.
  const s3cli = (bucket: string, ...args: string[]) =>
    execFileSync(process.execPath, ["tools/import.ts", "import", "--dir", "fixtures/feeds/demo", "--s3", ...args], {
      cwd: SERVICE_ROOT,
      env: { ...process.env, R2_ACCOUNT_ID: "x", R2_BUCKET: bucket, R2_ACCESS_KEY_ID: "z", R2_SECRET_ACCESS_KEY: "w" },
      stdio: "pipe",
    });

  it("refuses synthetic data over S3 unless explicitly allowed", () => {
    expect(() => s3cli("y", "--env", "staging", "--synthetic")).toThrow(/without --allow-synthetic/);
  });

  it("makes an S3 import name its environment", () => {
    expect(() => s3cli("y")).toThrow(/needs --env staging or --env production/);
    expect(() => s3cli("y", "--env", "prod")).toThrow(/--env must be staging or production/);
  });

  it("never lets synthetic data into production, even with --allow-synthetic", () => {
    expect(() => s3cli("y", "--env", "production", "--synthetic", "--allow-synthetic")).toThrow(
      /refusing synthetic data for production/,
    );
    // A production-looking bucket counts as production whatever --env says.
    expect(() => s3cli("whenboat-data-production", "--env", "staging", "--synthetic", "--allow-synthetic")).toThrow(
      /refusing synthetic data for production \(bucket whenboat-data-production\)/,
    );
  });

  it("refuses a feed detected as synthetic for production and exits non-zero", () => {
    const out = join(tmp, "cli-prod");
    // No --synthetic flag: the demo feed's publisher marks it synthetic.
    let stdout = "";
    try {
      execFileSync(
        process.execPath,
        ["tools/import.ts", "import", "--dir", "fixtures/feeds/demo", "--env", "production", "--out", out, "--quiet"],
        { cwd: SERVICE_ROOT, encoding: "utf8", stdio: "pipe" },
      );
    } catch (e) {
      const err = e as { stdout?: unknown; stderr?: unknown };
      stdout = String(err.stdout);
      expect(String(err.stderr)).toMatch(/refused a synthetic snapshot/);
    }
    expect(JSON.parse(stdout)).toMatchObject({ status: "skipped", publish: { reason: "synthetic" } });
    expect((json("status", "--out", out) as CliStatus).pointer).toBeNull();
  });
});
