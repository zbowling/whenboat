// Answers `/vessels` (where the boats are) and `/boats` (the likely boat of each
// sailing) from the feeds the ingest Worker's poller stores (lib/live).
// Rules: docs/flows/live-boats.md and docs/flows/likely-boat.md.

import { errorText } from "../lib/errors.ts";
import { aisVessels, type StoredAis } from "../lib/live/ais.ts";
import { likelyBoats, type BoatsDoc, type Sightings } from "../lib/live/boats.ts";
import { skyNow, type StoredSky } from "../lib/live/sky.ts";
import {
  buildVessels,
  byInterest,
  FEED_STALE_SECONDS,
  feedDates,
  type LiveTerminal,
  type StoredVehicles,
  type VesselsDoc,
} from "../lib/live/vessels.ts";
import { keys } from "../lib/publish/layout.ts";
import { addDays, formatInstant, localDate } from "../lib/time.ts";
import type { DayFile, TerminalCatalog } from "../lib/types.ts";
import type { RegionConfig } from "../regions/index.ts";
import { json, logger, type Data } from "./data.ts";
import { CACHE, type Payload } from "./http.ts";

function liveTerminals(r: RegionConfig, catalog: TerminalCatalog | null): LiveTerminal[] {
  const out: LiveTerminal[] = [];
  for (const t of catalog?.terminals ?? []) {
    const p = r.access?.[t.id]?.walk[0]?.e6;
    if (p) out.push({ id: t.id, shortName: t.shortName, lat: p[0] / 1e6, lon: p[1] / 1e6 });
  }
  return out;
}

/** Adds the day files of `dates` and of the days around now to `days`. */
async function addDayFiles(d: Data, r: RegionConfig, days: Map<string, DayFile>, dates: string[]): Promise<void> {
  const p = await d.requirePointer(r.id);
  const today = localDate(d.deps.now(), r.timeZone);
  for (const date of new Set([...dates, addDays(today, -1), today, addDays(today, 1)])) {
    if (days.has(date)) continue;
    const day = await d.json<DayFile>(keys.day(r.id, p.current.version, date));
    if (day) days.set(date, day);
  }
}

/** The document with the `vessels.ais` boats added: unchanged when none has a report to show. */
async function withAis(d: Data, r: RegionConfig, doc: VesselsDoc, days: Map<string, DayFile>): Promise<VesselsDoc> {
  const cfg = r.vessels?.ais;
  const got = cfg ? await d.json<StoredAis>(keys.ais(r.id)) : null;
  if (!cfg || !got || d.deps.now() - got.fetchedAt > FEED_STALE_SECONDS * 1000) return doc;
  await addDayFiles(d, r, days, []);
  const boats = aisVessels({
    operator: cfg.source,
    boats: cfg.boats,
    reports: got.reports,
    days: days.values(),
    terminals: doc.terminals,
    colors: cfg.colors,
    fleet: r.vessels?.fleet,
    eventDocks: r.vessels?.eventDocks,
    now: d.deps.now(),
    format: (ms) => formatInstant(ms, r.timeZone),
  });
  if (boats.length === 0) return doc;
  const live = doc.status === "live";
  const newest = [...(live && doc.observedAt ? [doc.observedAt] : []), ...boats.map((b) => b.observedAt)].reduce(
    (a, b) => (Date.parse(b) > Date.parse(a) ? b : a),
  );
  return {
    ...doc,
    status: "live",
    fetchedAt: live ? doc.fetchedAt : formatInstant(got.fetchedAt, r.timeZone),
    observedAt: newest,
    attribution: live && doc.attribution ? `${doc.attribution} ${cfg.attribution}` : cfg.attribution,
    vessels: [...doc.vessels, ...boats].sort(byInterest),
  };
}

/** The positions document, and the day files it was joined to. `ask` wakes the poller first. */
async function positions(
  d: Data,
  r: RegionConfig,
  ask: ((region: string) => Promise<void>) | undefined,
): Promise<{ doc: VesselsDoc; days: Map<string, DayFile>; sightings: Sightings | null }> {
  const cfg = r.vessels;
  const p = await d.requirePointer(r.id);
  const catalog = await d.json<TerminalCatalog>(keys.terminals(r.id, p.current.version));
  const terminals = [
    ...liveTerminals(r, catalog),
    ...(cfg?.yards ?? []).map((y): LiveTerminal => ({ ...y, kind: "yard" })),
  ];
  const empty: VesselsDoc = {
    apiVersion: 1,
    region: r.id,
    status: "off",
    fetchedAt: null,
    observedAt: null,
    attribution: cfg?.attribution ?? null,
    terminals,
    vessels: [],
  };
  // The ingest Worker's poller fetches on demand and stores the feed (lib/live/poll.ts);
  // nothing stored means no key there.
  if (cfg && ask) {
    try {
      await ask(r.id);
    } catch (e) {
      logger(d.deps)(`vessels: ${errorText(e)}`);
    }
  }
  const got = cfg ? await d.json<StoredVehicles>(keys.vehicles(r.id)) : null;
  const days = new Map<string, DayFile>();
  if (!cfg || !got) return { doc: empty, days, sightings: null };
  if (d.deps.now() - got.fetchedAt > FEED_STALE_SECONDS * 1000)
    return {
      doc: { ...empty, status: "unavailable", fetchedAt: formatInstant(got.fetchedAt, r.timeZone) },
      days,
      sightings: null,
    };
  // Yesterday's, today's and tomorrow's day files too: a docked boat with no trip is matched to its
  // terminal's next sailing within 30 min, which near midnight can be on either neighbouring service date.
  await addDayFiles(d, r, days, feedDates(got.feed));
  const sightings = await d.json<Sightings>(keys.sightings(r.id));
  const doc = buildVessels({
    region: r.id,
    operator: cfg.source,
    attribution: cfg.attribution,
    feed: got.feed,
    days,
    terminals,
    colors: cfg.colors,
    fleet: cfg.fleet,
    eventDocks: cfg.eventDocks,
    sightings,
    now: d.deps.now(),
    fetchedAt: got.fetchedAt,
    format: (ms) => formatInstant(ms, r.timeZone),
  });
  return { doc, days, sightings };
}

export async function vessels(d: Data, r: RegionConfig): Promise<Payload> {
  const { doc, days } = await positions(d, r, d.deps.demandVessels);
  const body = await withAis(d, r, doc, days);
  const operators = r.sources
    .filter((s) => body.vessels.some((v) => v.operator === s.id))
    .map(({ id, name }) => ({ id, name }));
  const cfg = r.vessels?.sky;
  const sky =
    cfg &&
    skyNow(await d.json<StoredSky>(keys.sky(r.id)), cfg.attribution, d.deps.now(), (ms) =>
      formatInstant(ms, r.timeZone),
    );
  return json({ ...body, operators, ...(sky && { sky }) }, CACHE.vessels);
}

/** The likely boat of each sailing (lib/live/boats.ts, docs/flows/likely-boat.md). */
export async function boats(d: Data, r: RegionConfig): Promise<Payload> {
  const { doc, days, sightings } = await positions(d, r, d.deps.glanceVessels);
  const cfg = r.vessels;
  const body: BoatsDoc = {
    apiVersion: 1,
    region: r.id,
    status: doc.status,
    observedAt: doc.observedAt,
    attribution: doc.attribution,
    sailings:
      cfg && doc.status === "live"
        ? likelyBoats({
            operator: cfg.source,
            days: days.values(),
            sightings,
            vessels: doc.vessels,
            fleet: cfg.fleet,
            now: d.deps.now(),
          })
        : [],
  };
  return json(body, CACHE.boats);
}
