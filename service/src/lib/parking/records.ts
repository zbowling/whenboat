// Parking records (docs/domain/parking.md "Records"): checking one, applying
// corrections, and choosing the readings that may be called live. Pure.

import { formatInstant, isDate, parseInstant } from "../time.ts";
import {
  COUNT_TYPES,
  METHOD_COUNTS,
  SPACE_TYPES,
  type LotConfig,
  type Method,
  type ParkingDoc,
  type ParkingReading,
  type ParkingRecord,
  type StoredParking,
} from "./types.ts";

/** A source's clock may run this far ahead of the next one. */
const CLOCK_SLACK_MS = 60_000;
/** A reading is never live for longer than this, however slow its source. */
export const LIVE_MAX_SECONDS = 20 * 60;

/** A count that saw less of the lot than this is never live: the rest could be full or empty. */
export const LIVE_MIN_COVERAGE = 0.95;

/** Why a record was refused. */
export type Refusal = "shape" | "lot" | "method" | "value" | "interval" | "clock" | "coverage";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 128;
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.some((x) => x === v);

/** Only with a zone: a bare local time would be read in the machine's own. */
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
function instant(v: unknown): number | null {
  // Date.parse turns February 30 into March 2.
  if (typeof v !== "string" || !INSTANT_RE.test(v) || !isDate(v.slice(0, 10))) return null;
  try {
    return parseInstant(v);
  } catch {
    return null;
  }
}

/**
 * One record as a source gave it, checked. The result holds only the fields
 * named here, so anything else a source sends is dropped.
 */
export function readRecord(
  v: unknown,
  lots: readonly Pick<LotConfig, "id">[],
): { record: ParkingRecord } | { refused: Refusal } {
  if (!isObject(v) || !isObject(v.interval) || !isObject(v.source)) return { refused: "shape" };
  const { id, synthetic, lot, spaceType, countType, method, value, effectiveCapacity, coverage } = v;
  const supersedes = v.supersedes ?? null;
  if (
    !text(id) ||
    typeof synthetic !== "boolean" ||
    !text(v.source.id) ||
    !text(v.source.version) ||
    !oneOf(SPACE_TYPES, spaceType) ||
    !oneOf(COUNT_TYPES, countType) ||
    !(supersedes === null || (text(supersedes) && supersedes !== id))
  )
    return { refused: "shape" };
  if (!text(lot) || !lots.some((l) => l.id === lot)) return { refused: "lot" };
  if (!oneOf(Object.keys(METHOD_COUNTS) as Method[], method) || !oneOf(METHOD_COUNTS[method], countType))
    return { refused: "method" };

  const withdrawn = v.quality === "withdrawn";
  // Taking back nothing would hide that the source said something unreadable.
  if (withdrawn && supersedes === null) return { refused: "shape" };
  if (withdrawn ? value !== null : !count(value)) return { refused: "value" };
  if (effectiveCapacity !== null && !count(effectiveCapacity)) return { refused: "value" };
  if (typeof coverage !== "number" || !(coverage >= 0 && coverage <= 1)) return { refused: "coverage" };

  const start = instant(v.interval.start);
  const end = instant(v.interval.end);
  const collected = instant(v.collectedAt);
  const ingested = instant(v.ingestedAt);
  if (start === null || end === null || start > end) return { refused: "interval" };
  if (collected === null || ingested === null) return { refused: "clock" };
  if (end > Math.min(collected, ingested) + CLOCK_SLACK_MS || collected > ingested + CLOCK_SLACK_MS)
    return { refused: "clock" };

  const spaces = countType === "occupiedSpaces" || countType === "openSpaces";
  const over = spaces && value !== null && effectiveCapacity !== null && (value as number) > effectiveCapacity;
  return {
    record: {
      id,
      synthetic,
      lot,
      spaceType,
      countType,
      value: value as number | null,
      effectiveCapacity,
      interval: { start: v.interval.start as string, end: v.interval.end as string },
      collectedAt: v.collectedAt as string,
      ingestedAt: v.ingestedAt as string,
      source: { id: v.source.id, version: v.source.version },
      method,
      quality: withdrawn ? "withdrawn" : over || v.quality === "suspect" ? "suspect" : "ok",
      coverage,
      supersedes,
    },
  };
}

const key = (source: string, id: string) => JSON.stringify([source, id]);

/** Of two records with one id, the one received first. */
export function firstReceived(records: readonly ParkingRecord[]): ParkingRecord[] {
  const byId = new Map<string, ParkingRecord>();
  for (const r of records) {
    const known = byId.get(key(r.source.id, r.id));
    if (!known || parseInstant(r.ingestedAt) < parseInstant(known.ingestedAt)) byId.set(key(r.source.id, r.id), r);
  }
  return [...byId.values()];
}

/**
 * The records left once corrections apply, in any order of arrival: a record
 * another one from its source names in `supersedes` is dropped.
 */
export function currentRecords(records: readonly ParkingRecord[]): ParkingRecord[] {
  const first = firstReceived(records);
  const replaced = new Set(first.flatMap((r) => (r.supersedes === null ? [] : [key(r.source.id, r.supersedes)])));
  return first.filter((r) => !replaced.has(key(r.source.id, r.id)));
}

/** The later count. A tie goes to the one collected later, then to the greater id, so arrival order never decides. */
function isNewer(a: ParkingRecord, b: ParkingRecord): boolean {
  const by =
    parseInstant(a.interval.end) - parseInstant(b.interval.end) ||
    parseInstant(a.collectedAt) - parseInstant(b.collectedAt);
  return by === 0 ? a.id > b.id : by > 0;
}

/** When a reading stops being live: two of its source's updates after it was true, at most 20 minutes. */
export const liveUntil = (r: ParkingRecord, refreshSeconds: number): number =>
  parseInstant(r.interval.end) + Math.min(2 * refreshSeconds, LIVE_MAX_SECONDS) * 1000;

/**
 * What the API serves as `live`. Only a sensor's or a gate's count of spaces
 * qualifies: the newest one for each lot, kind of space and kind of count.
 */
export function liveParking(
  stored: StoredParking | null,
  opts: { now: number; timeZone: string; production: boolean },
): ParkingDoc["live"] {
  const synthetic = stored !== null && (stored.synthetic || stored.records.some((r) => r.synthetic));
  if (!stored || (synthetic && opts.production))
    return { status: "off", synthetic: false, checkedAt: null, readings: [] };
  const at = (iso: string) => formatInstant(parseInstant(iso), opts.timeZone);
  const newest = new Map<string, ParkingRecord>();
  for (const r of currentRecords(stored.records)) {
    if (r.quality !== "ok" || (r.method !== "sensor" && r.method !== "gateCount")) continue;
    if (r.coverage < LIVE_MIN_COVERAGE) continue;
    if (r.countType !== "occupiedSpaces" && r.countType !== "openSpaces") continue;
    const k = `${r.lot} ${r.spaceType} ${r.countType}`;
    const known = newest.get(k);
    if (!known || isNewer(r, known)) newest.set(k, r);
  }
  const readings: ParkingReading[] = [];
  for (const r of newest.values()) {
    const until = liveUntil(r, stored.refreshSeconds);
    if (r.value === null || opts.now >= until) continue;
    readings.push({
      id: r.id,
      lot: r.lot,
      spaceType: r.spaceType,
      countType: r.countType,
      value: r.value,
      effectiveCapacity: r.effectiveCapacity,
      interval: { start: at(r.interval.start), end: at(r.interval.end) },
      collectedAt: at(r.collectedAt),
      ingestedAt: at(r.ingestedAt),
      source: r.source,
      method: r.method,
      coverage: r.coverage,
      liveUntil: formatInstant(until, opts.timeZone),
    });
  }
  return {
    status: readings.length > 0 ? "live" : "unavailable",
    synthetic,
    checkedAt: at(stored.checkedAt),
    readings,
  };
}
