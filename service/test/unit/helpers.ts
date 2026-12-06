import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import type { ObjectStore } from "../../src/lib/store/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { encodeFeed, type FixtureFeed } from "../shared/gtfsrt-encode.ts";
import { urlOf } from "../shared/matchers.ts";
import { zipFeed } from "../shared/zip.ts";
import { loadFeed, loadJSON } from "./feeds.ts";

export const SRC = sfbay.sources[0]!;
export const at = (iso: string) => parseInstant(iso);
/** Monday 2026-12-07, 16:50 PST: the base realtime fixture time. */
export const MON_1650 = at("2026-12-07T16:50:00-08:00");

export function snapshotOf(
  files: Record<string, string>,
  now: number,
  fetchedAt = new Date(now).toISOString(),
): Promise<Snapshot> {
  return importFeeds({
    region: sfbay,
    sources: [{ config: SRC, bytes: zipFeed(files), url: null, fetchedAt }],
    now,
    synthetic: true,
  });
}

export async function seededStore(
  now = at("2026-11-30T09:00:00-08:00"),
): Promise<{ store: MemoryStore; snapshot: Snapshot }> {
  const store = new MemoryStore(() => now);
  const snapshot = await snapshotOf(loadFeed("demo"), now);
  await publishSnapshot(store, snapshot, { now });
  return { store, snapshot };
}

export const rtBytes = (name: string) => encodeFeed(loadJSON(`realtime/${name}.json`) as FixtureFeed);

/** A fake 511 upstream. `tu`/`alerts` return a fixture name, a Response, or throw. */
export function fake511(handlers: { tu?: () => string | Response; alerts?: () => string | Response }) {
  const calls: string[] = [];
  const respond = (h: (() => string | Response) | undefined) => {
    if (!h) return new Response(encodeFeed({ header: { timestamp: 1 }, entities: [] }));
    const r = h();
    return typeof r === "string"
      ? new Response(rtBytes(r) as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": "application/x-protobuf" } })
      : r;
  };
  const route = (url: URL): Response => {
    calls.push(url.pathname.split("/").pop() ?? "");
    if (url.pathname.endsWith("/tripupdates")) return respond(handlers.tu);
    if (url.pathname.endsWith("/servicealerts")) return respond(handlers.alerts);
    return new Response("not found", { status: 404 });
  };
  const fetchImpl = ((input: string | URL | Request) => Promise.resolve(route(urlOf(input)))) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

type StoreOp = "get" | "head" | "put" | "delete" | "list";

/**
 * Wraps a store so a test can hold the run using it at one operation and
 * interleave two runs deterministically. `pause(op, key)` holds the next
 * matching call, before it reaches the store (or once it has returned, with
 * `{ after: true }`): `reached` resolves when the run gets there and
 * `release()` lets it go on. `key` matches the object key, the list prefix, or
 * any key of a delete.
 */
export function steppedStore(base: ObjectStore) {
  interface Hold {
    op: StoreOp;
    match: (key: string) => boolean;
    after: boolean;
    reached: () => void;
    gate: Promise<void>;
  }
  const holds: Hold[] = [];
  const at = async (op: StoreOp, keys: string[], after: boolean) => {
    const i = holds.findIndex((h) => h.op === op && h.after === after && keys.some(h.match));
    const h = i < 0 ? undefined : holds.splice(i, 1)[0];
    if (!h) return;
    h.reached();
    await h.gate;
  };
  const step = async <T>(op: StoreOp, keys: string[], run: () => Promise<T>): Promise<T> => {
    await at(op, keys, false);
    const out = await run();
    await at(op, keys, true);
    return out;
  };
  const store: ObjectStore = {
    get: (k) => step("get", [k], () => base.get(k)),
    head: (k) => step("head", [k], () => base.head(k)),
    put: (k, b, o) => step("put", [k], () => base.put(k, b, o)),
    delete: (ks, o) => step("delete", ks, () => base.delete(ks, o)),
    list: (p) => step("list", [p], () => base.list(p)),
  };
  const conditional = base.deleteIfUnchanged?.bind(base);
  if (conditional)
    store.deleteIfUnchanged = (objects, o) =>
      step(
        "delete",
        objects.map((x) => x.key),
        () => conditional(objects, o),
      );
  return {
    store,
    pause(op: StoreOp, key: string | ((k: string) => boolean), opts: { after?: boolean } = {}) {
      let reached!: () => void;
      let release!: () => void;
      const arrived = new Promise<void>((r) => (reached = r));
      const gate = new Promise<void>((r) => (release = r));
      holds.push({
        op,
        match: typeof key === "string" ? (k) => k === key : key,
        after: opts.after ?? false,
        reached,
        gate,
      });
      return { reached: arrived, release };
    },
  };
}
