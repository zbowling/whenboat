// Advisory banners: which notice a view shows, pinned by
// service/fixtures/advisories/cases.json (docs/domain/advisories.md).
//
// The input is the cached GET /alerts list exactly as received: hand-written
// WhenBoat advisories (`source: "whenboat"`) and operator alerts. Items are
// validated one by one here, so one bad item never hides the others. An
// advisory is a banner only: nothing here touches the answer, the rows or
// reminders. Header and description are the advisory's own words, shown verbatim;
// every other string comes from this file.

import type { DayFile } from "./board";
import { type Lang, tr } from "./i18n";
import { absoluteDate, fullTime, localDate } from "./time";
import type { Clock } from "./types";

export type AdvisorySource = "whenboat" | "operator";
export type AdvisoryGlyph = "info" | "noService";

/** Fixed UI words for the banner and the list (pinned by the fixture's `labels`). */
export const ADVISORY_LABELS = {
  moreLink: "Details",
  dismiss: "Dismiss",
  listTitle: "Notices for this route",
  noServiceGlyph: "No service",
} as const;

/** ADVISORY_LABELS in `lang`. */
export const advisoryLabels = (lang: Lang = "en"): Record<keyof typeof ADVISORY_LABELS, string> => ({
  moreLink: tr(lang, "advisory.more"),
  dismiss: tr(lang, "advisory.dismiss"),
  listTitle: tr(lang, "advisory.listTitle"),
  noServiceGlyph: tr(lang, "advisory.noService"),
});

/** A list nobody has confirmed for this long is not shown at all. */
export const ADVISORY_MAX_AGE_MS = 48 * 3_600_000;

export interface AdvisoryView {
  region: string;
  from: string;
  to: string;
  /** See pairRouteIds(). */
  routeIds: readonly string[];
  /**
   * False on a pair none of whose operators has realtime (board.ts
   * `operatorAlerts`): `source: "operator"` items are another operator's and
   * are dropped before every other rule. Absent: true.
   */
  operatorAlerts?: boolean;
}

export interface AdvisoryInput {
  now: number;
  /** The board's zone: attribution times and dates are rendered in it. */
  timeZone: string;
  clock: Clock;
  /** The language of the attribution and count (docs/localization.md); `en` when absent. */
  lang?: Lang;
  /** The manifest's operator name when it lists exactly one operator, else "Operator". */
  operatorName: string;
  view: AdvisoryView;
  /** When the cached list was last confirmed by a 200 or 304; null if never. */
  fetchedAt: number | null;
  /** The cached `alerts` array, as received (unvalidated). */
  alerts: readonly unknown[];
  /** This device's dismissal keys. */
  dismissed: Iterable<string>;
}

export interface AdvisoryItem {
  source: AdvisorySource;
  id: string;
  glyph: AdvisoryGlyph;
  /** Verbatim. */
  header: string;
  /** Verbatim, or null (list only). */
  description: string | null;
  /** An absolute https URL, or null. */
  url: string | null;
  attribution: string;
  dismissKey: string;
}

export interface AdvisorySelection {
  /** Every visible item, banner first. */
  list: AdvisoryItem[];
  banner: AdvisoryItem | null;
  more: number;
  moreLabel: string | null;
  /** The next instant the selection can change without a new fetch. */
  nextChange: number | null;
}

interface Period {
  start: number | null;
  end: number | null;
}

interface Valid {
  source: AdvisorySource;
  id: string;
  header: string;
  description: string | null;
  url: string | null;
  rank: number;
  routes: string[];
  terminals: string[];
  periods: Period[];
  updatedAt: number | null;
}

// ---------- hashing and keys ----------

/** FNV-1a 32-bit over the UTF-8 bytes of `s`, as 8 lowercase hex digits. */
export function fnv1a32(s: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * `{region}|{source}|{id}|{hash}`; the hash covers header and description, as received.
 * Flow: docs/flows/advisories.md#dismiss-it
 */
export function dismissKey(
  region: string,
  source: AdvisorySource,
  id: string,
  header: string,
  description: string | null,
): string {
  return `${region}|${source}|${id}|${fnv1a32(`${header}\u0000${description ?? ""}`)}`;
}

// ---------- the viewed pair ----------

/**
 * Sorted distinct routeId of every trip in any cached day file that visits
 * `from` and later visits `to` (the board's sailing rule, whatever the
 * pickup, drop-off or realtime status). Not limited to today: the water
 * shuttle has no Monday trips, but Sunday's file still names its route.
 */
export function pairRouteIds(days: Iterable<DayFile | null | undefined>, from: string, to: string): string[] {
  const out = new Set<string>();
  for (const day of days) {
    for (const trip of day?.trips ?? []) {
      if (out.has(trip.routeId)) continue;
      const i = trip.stops.findIndex((s) => s.terminal === from);
      if (i >= 0 && trip.stops.some((s, j) => j > i && s.terminal === to)) out.add(trip.routeId);
    }
  }
  return [...out].sort(byCodeUnit);
}

// ---------- validation ----------

const RANK0 = new Set(["NO_SERVICE"]);
const RANK1 = new Set(["REDUCED_SERVICE", "SIGNIFICANT_DELAYS", "DETOUR", "MODIFIED_SERVICE"]);
/** Hour 00–23, minute and second 00–59, offset ±00:00–23:59. The day is checked separately. */
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;
/** `https://`, then a host right away; no whitespace, backslash or control character anywhere. */
const HTTPS_PREFIX = /^https:\/\/[^/?#]/;
// eslint-disable-next-line no-control-regex -- control characters are exactly what this refuses
const URL_FORBIDDEN = /[\s\\\u0000-\u001f\u007f-\u009f]/;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");
const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A day that exists in the proleptic Gregorian calendar. */
function realDay(y: number, mo: number, d: number): boolean {
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return days !== undefined && d >= 1 && d <= days;
}

/**
 * An RFC 3339 instant with `Z` or an offset → epoch ms; undefined when
 * unreadable. The day must exist: Date.parse would roll Feb 30 over to
 * Mar 2, and the regex already refuses hour 24 and second 60.
 */
function instant(x: unknown): number | undefined {
  if (typeof x !== "string") return undefined;
  const s = x.toUpperCase();
  const m = INSTANT.exec(s);
  if (!m) return undefined;
  if (!realDay(Number(m[1]), Number(m[2]), Number(m[3]))) return undefined;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? undefined : ms;
}

/**
 * The `Details` link, or null. Checked on the text as received, not on what
 * the forgiving URL parser makes of it: `https:/host`, `https:host`,
 * `https:///host` and `https:\\host` all parse here but have no host on
 * Apple, so no platform uses them.
 */
function httpsUrl(x: unknown): string | null {
  if (typeof x !== "string" || !HTTPS_PREFIX.test(x) || URL_FORBIDDEN.test(x)) return null;
  try {
    return new URL(x).hostname !== "" ? x : null;
  } catch {
    return null;
  }
}

/** One item, or null when it must be dropped (docs/domain/advisories.md, "Malformed data"). */
function validate(x: unknown): Valid | null {
  if (!isObj(x)) return null;
  const { id, header } = x;
  if (typeof id !== "string" || id === "") return null;
  let source: AdvisorySource;
  if (x.source === undefined || x.source === null) source = "operator";
  else if (x.source === "whenboat" || x.source === "operator") source = x.source;
  else return null;
  if (typeof header !== "string" || header.trim() === "") return null;
  if (!isStrings(x.routes) || !isStrings(x.terminals)) return null;
  if (!Array.isArray(x.activePeriods)) return null;
  const periods: Period[] = [];
  for (const p of x.activePeriods) {
    if (!isObj(p)) return null;
    const start = p.start === undefined || p.start === null ? null : instant(p.start);
    const end = p.end === undefined || p.end === null ? null : instant(p.end);
    if (start === undefined || end === undefined) return null;
    periods.push({ start, end });
  }
  const effect = typeof x.effect === "string" ? x.effect : "";
  return {
    source,
    id,
    header,
    description: typeof x.description === "string" && x.description !== "" ? x.description : null,
    url: httpsUrl(x.url),
    rank: RANK0.has(effect) ? 0 : RANK1.has(effect) ? 1 : 2,
    routes: x.routes,
    terminals: x.terminals,
    periods,
    updatedAt: instant(x.updatedAt) ?? null,
  };
}

// ---------- selection ----------

const ended = (v: Valid, now: number) => v.periods.length > 0 && v.periods.every((p) => p.end !== null && p.end <= now);
const contains = (p: Period, now: number) => (p.start === null || p.start <= now) && (p.end === null || now < p.end);
const active = (v: Valid, now: number) => v.periods.length === 0 || v.periods.some((p) => contains(p, now));

/** The latest start among the periods containing `now`; null starts and no periods sort oldest. */
function activeStart(v: Valid, now: number): number {
  let best = -Infinity;
  for (const p of v.periods) if (contains(p, now) && p.start !== null && p.start > best) best = p.start;
  return best;
}

function attribution(v: Valid, i: AdvisoryInput): string {
  const lang = i.lang ?? "en";
  if (v.source === "operator") return tr(lang, "advisory.operatorAlert", { operator: i.operatorName });
  if (v.updatedAt === null) return tr(lang, "advisory.whenboat");
  const day = localDate(v.updatedAt, i.timeZone);
  const when =
    day === localDate(i.now, i.timeZone) ? fullTime(v.updatedAt, i.timeZone, i.clock, lang) : absoluteDate(day, lang);
  return tr(lang, "advisory.whenboatUpdated", { when });
}

const NOTHING: AdvisorySelection = { list: [], banner: null, more: 0, moreLabel: null, nextChange: null };

/** Flow: docs/flows/advisories.md#select-the-banner */
export function selectAdvisories(i: AdvisoryInput): AdvisorySelection {
  const { now, view } = i;
  // 1. Cache age.
  if (i.fetchedAt === null || now - i.fetchedAt >= ADVISORY_MAX_AGE_MS) return NOTHING;

  // 2. Validate; for a repeated (source, id) the first valid item wins.
  const seen = new Set<string>();
  const valid: Valid[] = [];
  for (const x of i.alerts) {
    const v = validate(x);
    if (!v || seen.has(`${v.source}|${v.id}`)) continue;
    if (v.source === "operator" && view.operatorAlerts === false) continue;
    seen.add(`${v.source}|${v.id}`);
    valid.push(v);
  }

  // 3–5. Scope, dismissed, ended → candidates.
  const dismissed = new Set(i.dismissed);
  const routeIds = new Set(view.routeIds);
  const candidates = valid
    .filter(
      (v) =>
        v.routes.some((r) => routeIds.has(r)) ||
        v.terminals.includes(view.from) ||
        v.terminals.includes(view.to) ||
        (v.routes.length === 0 && v.terminals.length === 0),
    )
    .map((v) => ({ v, key: dismissKey(view.region, v.source, v.id, v.header, v.description) }))
    .filter(({ v, key }) => !dismissed.has(key) && !ended(v, now));

  // 6–7. Active at now, in order.
  const visible = candidates
    .filter(({ v }) => active(v, now))
    .sort(
      (a, b) =>
        a.v.rank - b.v.rank ||
        activeStart(b.v, now) - activeStart(a.v, now) ||
        byCodeUnit(a.v.id, b.v.id) ||
        (a.v.source === b.v.source ? 0 : a.v.source === "whenboat" ? -1 : 1),
    );

  // 9. The next instant anything can change: a period boundary, or the cache cutoff.
  let next = Infinity;
  for (const { v } of candidates)
    for (const p of v.periods) for (const t of [p.start, p.end]) if (t !== null && t > now && t < next) next = t;
  if (candidates.length > 0) next = Math.min(next, i.fetchedAt + ADVISORY_MAX_AGE_MS);

  // 8. One banner plus a count.
  const list: AdvisoryItem[] = visible.map(({ v, key }) => ({
    source: v.source,
    id: v.id,
    glyph: v.rank === 0 ? "noService" : "info",
    header: v.header,
    description: v.description,
    url: v.url,
    attribution: attribution(v, i),
    dismissKey: key,
  }));
  const more = Math.max(0, list.length - 1);
  return {
    list,
    banner: list[0] ?? null,
    more,
    moreLabel: more > 0 ? tr(i.lang ?? "en", "advisory.moreCount", { n: more }) : null,
    nextChange: Number.isFinite(next) ? next : null,
  };
}
