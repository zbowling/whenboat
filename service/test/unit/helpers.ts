import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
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
