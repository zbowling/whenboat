#!/usr/bin/env node
// WhenBoat advisory CLI (owner only). Posts, edits, ends and removes the
// owner-written advisories that GET /v1/regions/{r}/alerts serves as
// `source: whenboat` banners (docs/domain/advisories.md). There is no admin
// endpoint: this writes `regions/{region}/advisories.json` in the API's bucket.
//
//   npm run advisory -- add    (--route <id> … | --terminal <slug> … | --region-wide) --header "…"
//                              [--effect NO_SERVICE] [--description "…"] [--url https://…]
//                              [--start now|<time>] [--end <time>|none] [--id wb-…] [--allow-unknown]
//   npm run advisory -- edit   <id> [--header …] [--description …|none] [--url …|none] [--effect …]
//                              [--start <time>] [--end <time>|none] [--route … | --terminal … | --region-wide]
//   npm run advisory -- end    <id> [--at now|<time>]
//   npm run advisory -- remove <id>
//   npm run advisory -- list   [--all]
//
// Common: --region sfbay (default)
//         --env local (default: the miniflare state `npm run dev` reads; --persist-to DIR to change)
//         --env staging | production: the remote bucket through `wrangler r2 object` and YOUR
//           Cloudflare login (`npx wrangler login`). Production writes need --yes.
//         --out DIR: a plain directory store instead (tests and dry runs; local only).
//         --now <instant>: pin "now" (tests).
// <time>: now, +30m, +2h, +3d, 2026-12-10 (local midnight), 2026-12-10T06:00 (local), or RFC 3339.
//
// Every write validates the whole document before the put and prints
// {target, key, before, after} as JSON on stdout; notes and warnings go to stderr.

import { parseArgs } from "node:util";
import {
  advisoryProblems,
  documentProblems,
  documentShape,
  isStoredAdvisory,
  parseAdvisoryInstant,
  type AdvisoryDocument,
  type StoredAdvisory,
} from "../src/lib/advisories.ts";
import { keys } from "../src/lib/publish/layout.ts";
import { stableStringify } from "../src/lib/json.ts";
import type { ObjectStore } from "../src/lib/store/types.ts";
import { formatInstant } from "../src/lib/time.ts";
import { regionById } from "../src/regions/index.ts";
import {
  advisoryStatus,
  checkScope,
  endAdvisory,
  generateId,
  loadScopeCatalog,
  optionalText,
  parseEffect,
  parseWhen,
  scopeFrom,
  staleScopeWarnings,
  type ScopeCatalog,
} from "./lib/advisory-edit.ts";
import { FsStore } from "./lib/fs-store.ts";
import { API_CONFIG, bucketFor, LOCAL_PERSIST, WranglerR2Store, type WranglerEnv } from "./lib/wrangler-r2.ts";

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}
const note = (m: string) => {
  console.error(m);
};
// Anything unexpected (wrangler failing, not logged in, no network): one line, exit 1, no stack.
process.on("uncaughtException", (e) => {
  fail(e.message);
});

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      region: { type: "string", default: "sfbay" },
      env: { type: "string", default: "local" },
      yes: { type: "boolean", default: false },
      out: { type: "string" },
      "persist-to": { type: "string" },
      now: { type: "string" },
      route: { type: "string", multiple: true },
      terminal: { type: "string", multiple: true },
      "region-wide": { type: "boolean" },
      effect: { type: "string" },
      header: { type: "string" },
      description: { type: "string" },
      url: { type: "string" },
      start: { type: "string" },
      end: { type: "string" },
      id: { type: "string" },
      at: { type: "string" },
      all: { type: "boolean" },
      "allow-unknown": { type: "boolean" },
    },
  });
} catch (e) {
  fail(`${(e as Error).message} (see the usage at the top of tools/advisory.ts)`);
}
const { values, positionals } = parsed;

// ---- Command, options and target -------------------------------------------

const COMMON = ["region", "env", "yes", "out", "persist-to", "now"];
const ALLOWED: Record<string, string[]> = {
  add: [
    "route",
    "terminal",
    "region-wide",
    "effect",
    "header",
    "description",
    "url",
    "start",
    "end",
    "id",
    "allow-unknown",
  ],
  edit: ["route", "terminal", "region-wide", "effect", "header", "description", "url", "start", "end", "allow-unknown"],
  end: ["at"],
  remove: [],
  list: ["all"],
};
const [command = "", ...ids] = positionals;
const allowed = ALLOWED[command];
if (!allowed) fail(`unknown command "${command}": use add, edit, end, remove or list`);
const stray = Object.keys(values).filter(
  (k) => !COMMON.includes(k) && !allowed.includes(k) && values[k as keyof typeof values] !== undefined,
);
if (stray.length) fail(`${command} doesn't take ${stray.map((k) => `--${k}`).join(", ")}`);
const needsId = command === "edit" || command === "end" || command === "remove";
if (needsId && ids.length !== 1) fail(`${command} takes exactly one advisory id`);
if (!needsId && ids.length) fail(`${command} takes no positional arguments`);
const targetId = ids[0] ?? "";

// The region as the target deployment sees it (a source that is off there has no slugs to scope by).
const region =
  regionById(values.region, values.env === "local" ? "development" : values.env) ??
  fail(`unknown region "${values.region}"`);
const tz = region.timeZone;
if (!["local", "staging", "production"].includes(values.env)) fail("--env must be local, staging or production");
const env = values.env as WranglerEnv;
const pinned = values.now === undefined ? null : parseAdvisoryInstant(values.now);
if (values.now !== undefined && pinned === null) fail("--now must be an RFC 3339 instant with Z or an offset");
const now = pinned ?? Date.now();
const fmt = (ms: number) => formatInstant(ms, tz);
const writes = command !== "list";

let store: ObjectStore;
let target: string;
if (values.out !== undefined) {
  if (env !== "local") fail("--out is a local directory store; it can't be combined with --env staging/production");
  store = new FsStore(values.out);
  target = `dir:${values.out}`;
} else {
  const bucket = bucketFor(env);
  // A production-looking bucket counts as production whatever --env says.
  if (writes && (env === "production" || /prod/i.test(bucket)) && !values.yes)
    fail(`writing to ${bucket} (${env}) needs --yes. Check the command, then run it again with --yes.`);
  if (values["persist-to"] !== undefined && env !== "local") fail("--persist-to applies to --env local only");
  const persistTo = values["persist-to"] ?? LOCAL_PERSIST;
  store = new WranglerR2Store({ env, bucket, persistTo, config: API_CONFIG });
  target = env === "local" ? `local (${bucket} in ${persistTo})` : `${env} (${bucket}, remote)`;
}
const key = keys.advisories(region.id);

// ---- Load --------------------------------------------------------------------

const decoder = new TextDecoder();
const inspect =
  values.out !== undefined
    ? `the file ${key} under ${values.out}`
    : `npx wrangler r2 object get ${bucketFor(env)}/${key} --pipe ${
        env !== "local"
          ? "--remote"
          : values["persist-to"] === undefined
            ? "--local"
            : `--local --persist-to ${values["persist-to"]}`
      }`;

async function load(): Promise<{ schema: 1; region: string; advisories: unknown[] } | null> {
  const o = await store.get(key);
  if (!o) return null;
  let value: unknown;
  try {
    value = JSON.parse(decoder.decode(o.body));
  } catch {
    return fail(`the stored document isn't valid JSON, so /alerts answers 503. Inspect it: ${inspect}`);
  }
  try {
    return documentShape(value, region.id);
  } catch (e) {
    return fail(
      `the stored document is unusable (${(e as Error).message}), so /alerts answers 503. Inspect it: ${inspect}`,
    );
  }
}

let catalogMemo: Promise<ScopeCatalog> | null = null;
/** Loaded once, looking for every route id this run checks: the new scope's and the stored advisories'. */
const catalog = (items: unknown[]) =>
  (catalogMemo ??= loadScopeCatalog(store, region, now, {
    want: [...(values.route ?? []).map((r) => r.trim()), ...items.filter(isStoredAdvisory).flatMap((a) => a.routes)],
    // Local wrangler runs one process at a time anyway; remote reads may overlap.
    parallel: values.out === undefined && env === "local" ? 1 : 4,
  }));

const describe = (a: StoredAdvisory) => {
  const scope =
    a.routes.length || a.terminals.length
      ? [
          a.routes.length ? `routes ${a.routes.join(", ")}` : "",
          a.terminals.length ? `terminals ${a.terminals.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("; ")
      : "region-wide";
  const periods = a.activePeriods.map((p) => `${p.start} → ${p.end ?? "open-ended"}`).join(", ");
  return `${a.id} [${a.effect}; ${scope}; ${periods}] "${a.header}"`;
};

function findValid(items: unknown[], id: string): { index: number; item: StoredAdvisory } {
  const index = items.findIndex((x) => typeof x === "object" && x !== null && (x as { id?: unknown }).id === id);
  if (index < 0) fail(`no advisory "${id}" in ${region.id} on ${target} (run \`advisory list --all\`)`);
  const item = items[index];
  if (!isStoredAdvisory(item))
    fail(
      `stored advisory "${id}" is invalid (${advisoryProblems(item).join("; ")}); remove it with \`advisory remove ${id}\``,
    );
  return { index, item };
}

async function scopeOrFail(routes: string[], terminals: string[]): Promise<void> {
  const result = checkScope({ routes, terminals }, await catalog(items), values["allow-unknown"] === true);
  for (const w of result.warnings) note(`warning: ${w}`);
  if (result.errors.length) fail(result.errors.join("\n       "));
}

// ---- Commands ----------------------------------------------------------------

const before = await load();
const items: unknown[] = before?.advisories ?? [];
let after: unknown[];
let summary: string;

if (command === "list") {
  const list = items.flatMap((x): { advisory: unknown; status: string; problems?: string[] }[] => {
    if (!isStoredAdvisory(x)) return [{ advisory: x, status: "invalid", problems: advisoryProblems(x) }];
    const status = advisoryStatus(x, now);
    return status === "ended" && !values.all ? [] : [{ advisory: x, status }];
  });
  const valid = items.filter(isStoredAdvisory);
  for (const w of valid.length ? staleScopeWarnings(valid, await catalog(items), now) : []) note(`warning: ${w}`);
  const hidden = valid.filter((a) => advisoryStatus(a, now) === "ended").length;
  if (hidden && !values.all)
    note(`${hidden} ended advisor${hidden === 1 ? "y is" : "ies are"} still stored (--all shows them)`);
  console.log(JSON.stringify({ target, key, now: fmt(now), advisories: list }, null, 2));
  process.exit(0);
}

if (command === "add") {
  if (values.header === undefined) fail("add needs --header");
  const scope =
    scopeFrom(values.route ?? [], values.terminal ?? [], values["region-wide"] === true) ??
    fail("say where it applies: --route <id>, --terminal <slug> (both repeatable), or --region-wide");
  await scopeOrFail(scope.routes, scope.terminals);
  const start = parseWhen(values.start ?? "now", now, tz);
  const end = values.end === undefined || values.end.trim() === "none" ? null : parseWhen(values.end, now, tz);
  if (end !== null && end <= start) fail("--end must be after --start");
  if (end !== null && end <= now) fail("--end is already past, so the API would never serve it");
  const taken = new Set(
    items
      .map((x) => (typeof x === "object" && x !== null ? (x as { id?: unknown }).id : null))
      .filter((x): x is string => typeof x === "string"),
  );
  const id = values.id ?? generateId(values.header, start, tz, taken);
  if (taken.has(id)) fail(`"${id}" already exists; change it with \`advisory edit ${id}\` or pick another --id`);
  const item: StoredAdvisory = {
    id,
    routes: scope.routes,
    terminals: scope.terminals,
    effect: parseEffect(values.effect ?? "OTHER_EFFECT"),
    header: values.header.trim(),
    description: values.description === undefined ? null : optionalText(values.description),
    url: values.url === undefined ? null : optionalText(values.url),
    activePeriods: [{ start: fmt(start), end: end === null ? null : fmt(end) }],
    createdAt: fmt(now),
    updatedAt: fmt(now),
  };
  if (end === null) note(`note: ${id} is open-ended; it shows until \`advisory end ${id}\``);
  after = [...items, item];
  summary = `added ${describe(item)}`;
} else if (command === "edit") {
  const { index, item } = findValid(items, targetId);
  const next: StoredAdvisory = { ...item, activePeriods: item.activePeriods.map((p) => ({ ...p })) };
  if (values.header !== undefined) next.header = values.header.trim();
  if (values.description !== undefined) next.description = optionalText(values.description);
  if (values.url !== undefined) next.url = optionalText(values.url);
  if (values.effect !== undefined) next.effect = parseEffect(values.effect);
  const scope = scopeFrom(values.route ?? [], values.terminal ?? [], values["region-wide"] === true);
  if (scope) {
    await scopeOrFail(scope.routes, scope.terminals);
    next.routes = scope.routes;
    next.terminals = scope.terminals;
  }
  // CLI advisories have one period: --start edits the first, --end the last.
  const first = next.activePeriods[0];
  const last = next.activePeriods.at(-1);
  if (values.start !== undefined && first) first.start = fmt(parseWhen(values.start, now, tz));
  if (values.end !== undefined && last)
    last.end = values.end.trim() === "none" ? null : fmt(parseWhen(values.end, now, tz));
  if (stableStringify(next) === stableStringify(item)) {
    note(`${targetId}: nothing changed, nothing written`);
    process.exit(0);
  }
  if (next.header !== item.header || next.description !== item.description)
    note("note: the text changed, so riders who dismissed it see it again");
  next.updatedAt = fmt(now);
  after = items.map((x, i) => (i === index ? next : x));
  summary = `edited ${describe(next)}`;
} else if (command === "end") {
  const { index, item } = findValid(items, targetId);
  const at = parseWhen(values.at ?? "now", now, tz);
  const ended = endAdvisory(item, at, tz);
  if (ended && stableStringify(ended.activePeriods) === stableStringify(item.activePeriods)) {
    note(`${targetId} already ends by ${fmt(at)}; nothing written`);
    process.exit(0);
  }
  if (ended) {
    after = items.map((x, i) => (i === index ? { ...ended, updatedAt: fmt(now) } : x));
    summary = `ended ${describe(ended)}`;
  } else {
    after = items.filter((_, i) => i !== index);
    summary = `removed ${targetId}: it hadn't started by ${fmt(at)}, so ending it leaves nothing to show`;
  }
} else {
  const kept = items.filter((x) => !(typeof x === "object" && x !== null && (x as { id?: unknown }).id === targetId));
  if (kept.length === items.length) fail(`no advisory "${targetId}" in ${region.id} on ${target}`);
  after = kept;
  summary = `removed ${targetId}`;
}

// ---- Validate, write, report ---------------------------------------------------

const doc: AdvisoryDocument = { schema: 1, region: region.id, advisories: after as StoredAdvisory[] };
const problems = documentProblems(doc, region.id);
if (problems.length) fail(`not written; the document would be invalid:\n  ${problems.join("\n  ")}`);
if (command === "add" || command === "edit")
  for (const w of staleScopeWarnings(doc.advisories, await catalog(items), now)) note(`warning: ${w}`);
await store.put(key, `${JSON.stringify(doc, null, 2)}\n`, { contentType: "application/json" });
note(
  `${summary}\n  → ${region.id} on ${target}. Riders see it when they next open the route: /alerts is cached up to 30 s, and open screens refresh every 5 min.`,
);
console.log(JSON.stringify({ target, key, before: before ?? null, after: doc }, null, 2));
