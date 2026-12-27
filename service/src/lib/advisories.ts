// WhenBoat advisories (docs/domain/advisories.md): the stored document
// `regions/{region}/advisories.json`, its validation (the CLI on write, the API
// on read) and the projection into `GET /v1/regions/{r}/alerts` items.
// Runtime-neutral. Advisories are banners only: nothing here touches boards,
// `/realtime` or `/departures`.

import { formatInstant, isDate } from "./time.ts";
import type { FeedAlert, ISODateTime, RealtimeAlert } from "./types.ts";

export const ADVISORY_SCHEMA = 1;

export const ADVISORY_LIMITS = {
  advisories: 20,
  scope: 10,
  header: 140,
  description: 600,
  url: 512,
  periods: 8,
  routeId: 128,
} as const;

/** The `wb-` prefix keeps advisory ids apart from operator alert ids. */
export const ADVISORY_ID_RE = /^wb-[a-z0-9][a-z0-9-]{0,47}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export const ADVISORY_EFFECTS = [
  "NO_SERVICE",
  "REDUCED_SERVICE",
  "SIGNIFICANT_DELAYS",
  "DETOUR",
  "ADDITIONAL_SERVICE",
  "MODIFIED_SERVICE",
  "OTHER_EFFECT",
  "STOP_MOVED",
  "ACCESSIBILITY_ISSUE",
] as const;
export type AdvisoryEffect = (typeof ADVISORY_EFFECTS)[number];

export interface AdvisoryPeriod {
  start: ISODateTime;
  /** Null: open-ended. */
  end: ISODateTime | null;
}

export interface StoredAdvisory {
  id: string;
  routes: string[];
  terminals: string[];
  effect: AdvisoryEffect;
  header: string;
  description: string | null;
  url: string | null;
  activePeriods: AdvisoryPeriod[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** `regions/{region}/advisories.json`. */
export interface AdvisoryDocument {
  schema: 1;
  region: string;
  advisories: StoredAdvisory[];
}

const ITEM_FIELDS = [
  "id",
  "routes",
  "terminals",
  "effect",
  "header",
  "description",
  "url",
  "activePeriods",
  "createdAt",
  "updatedAt",
] as const;
const DOCUMENT_FIELDS = ["schema", "region", "advisories"];

type JsonObject = Record<string, unknown>;
const isObject = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);

const INSTANT_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

/** Epoch ms for an RFC 3339 instant with `Z` or an offset (real calendar date), else null. */
export function parseAdvisoryInstant(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = INSTANT_RE.exec(value);
  if (!m?.[1] || !isDate(m[1])) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** Code points, so an emoji counts once. */
const length = (s: string) => Array.from(s).length;

/** C0/C1 controls and the Unicode line/paragraph separators; `allowNewline` permits U+000A. */
function hasControl(s: string, allowNewline: boolean): boolean {
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (allowNewline && c === 0x0a) continue;
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) return true;
  }
  return false;
}

/**
 * Ill-formed UTF-16: an unpaired surrogate (a hand-edited `\ud800` escape).
 * With the `u` flag, `\p{Cs}` matches only unpaired halves. One in a served
 * string makes Foundation's JSON decoder refuse the whole `/alerts` body.
 */
const hasLoneSurrogate = (s: string) => /\p{Cs}/u.test(s);

/** `https://`, then the host right away (not `/`, `?`, `#` or the end). */
const HTTPS_PREFIX = /^https:\/\/[^/?#]/;

/**
 * An `https://` URL with a host and no credentials, at most 512 characters.
 * Checked on the text as stored and served, not only on what the forgiving
 * WHATWG parser makes of it: that parser repairs `https:/host`, `https:host`,
 * `https:///host` and `https:\\host`, but Foundation's URL finds no host in
 * any of them, so the `Details` link would open nothing on Apple.
 */
export function isAdvisoryUrl(value: string): boolean {
  if (
    value.length > ADVISORY_LIMITS.url ||
    !HTTPS_PREFIX.test(value) ||
    /[\s\\]/.test(value) ||
    hasControl(value, false) ||
    hasLoneSurrogate(value)
  )
    return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname !== "" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}

function scopeProblems(
  field: "routes" | "terminals",
  value: unknown,
  ok: (s: string) => boolean,
  what: string,
): string[] {
  if (!Array.isArray(value)) return [`${field} must be an array`];
  const out: string[] = [];
  if (value.length > ADVISORY_LIMITS.scope) out.push(`${field} may list at most ${ADVISORY_LIMITS.scope} entries`);
  if (!value.every((v): v is string => typeof v === "string" && ok(v))) out.push(`${field} must hold ${what}`);
  else if (new Set(value).size !== value.length) out.push(`${field} lists an entry twice`);
  return out;
}

function periodProblems(value: unknown): string[] {
  if (!Array.isArray(value)) return ["activePeriods must be an array"];
  if (value.length < 1 || value.length > ADVISORY_LIMITS.periods)
    return [`activePeriods must hold 1–${ADVISORY_LIMITS.periods} periods`];
  const out: string[] = [];
  value.forEach((p: unknown, i) => {
    const at = `activePeriods[${i}]`;
    if (!isObject(p)) {
      out.push(`${at} must be an object`);
      return;
    }
    const extra = Object.keys(p).filter((k) => k !== "start" && k !== "end");
    if (extra.length) out.push(`${at} has unknown fields ${extra.join(", ")}`);
    const start = parseAdvisoryInstant(p.start);
    if (start === null) out.push(`${at}.start must be an RFC 3339 instant with Z or an offset`);
    if (p.end === null) return;
    const end = parseAdvisoryInstant(p.end);
    if (end === null) out.push(`${at}.end must be null or an RFC 3339 instant with Z or an offset`);
    else if (start !== null && end <= start) out.push(`${at}.end must be after its start`);
  });
  return out;
}

/** Every rule an item breaks (empty when valid). Messages name fields, never echo the text. */
export function advisoryProblems(value: unknown): string[] {
  if (!isObject(value)) return ["not an object"];
  const out: string[] = [];
  const extra = Object.keys(value).filter((k) => !(ITEM_FIELDS as readonly string[]).includes(k));
  if (extra.length) out.push(`unknown fields ${extra.join(", ")}`);
  const missing = ITEM_FIELDS.filter((k) => !(k in value));
  if (missing.length) out.push(`missing fields ${missing.join(", ")}`);

  if (typeof value.id !== "string" || !ADVISORY_ID_RE.test(value.id))
    out.push("id must match wb-[a-z0-9][a-z0-9-]{0,47}");
  if ("routes" in value)
    out.push(
      ...scopeProblems(
        "routes",
        value.routes,
        (s) => s.trim() === s && s.length > 0 && s.length <= ADVISORY_LIMITS.routeId && !hasControl(s, false),
        "route ids",
      ),
    );
  if ("terminals" in value)
    out.push(...scopeProblems("terminals", value.terminals, (s) => SLUG_RE.test(s), "terminal slugs"));
  if ("effect" in value && !(ADVISORY_EFFECTS as readonly unknown[]).includes(value.effect))
    out.push(`effect must be one of ${ADVISORY_EFFECTS.join(", ")}`);

  // The header is served and shown verbatim, so padding counts: without the
  // trim rule, leading or trailing whitespace would be unbounded.
  const header = value.header;
  if (
    typeof header !== "string" ||
    header.trim() === "" ||
    length(header) > ADVISORY_LIMITS.header ||
    hasControl(header, false)
  )
    out.push(`header must be one line of 1–${ADVISORY_LIMITS.header} characters without control characters`);
  else if (header !== header.trim()) out.push("header must not start or end with whitespace");

  const description = value.description;
  if (
    "description" in value &&
    description !== null &&
    (typeof description !== "string" ||
      description.trim() === "" ||
      length(description) > ADVISORY_LIMITS.description ||
      hasControl(description, true))
  )
    out.push(
      `description must be null or 1–${ADVISORY_LIMITS.description} characters without control characters other than newline`,
    );

  if ("url" in value && value.url !== null && (typeof value.url !== "string" || !isAdvisoryUrl(value.url)))
    out.push(
      `url must be null or an absolute https URL of at most ${ADVISORY_LIMITS.url} characters: https:// then the host, without credentials, spaces or backslashes`,
    );
  for (const k of ["header", "description", "url"] as const) {
    const text = value[k];
    if (typeof text === "string" && hasLoneSurrogate(text))
      out.push(`${k} must be well-formed Unicode (it holds an unpaired surrogate)`);
  }
  if (Array.isArray(value.routes) && value.routes.some((r) => typeof r === "string" && hasLoneSurrogate(r)))
    out.push("routes must be well-formed Unicode (a route id holds an unpaired surrogate)");
  if ("activePeriods" in value) out.push(...periodProblems(value.activePeriods));
  for (const k of ["createdAt", "updatedAt"] as const)
    if (k in value && parseAdvisoryInstant(value[k]) === null)
      out.push(`${k} must be an RFC 3339 instant with Z or an offset`);
  return out;
}

export const isStoredAdvisory = (value: unknown): value is StoredAdvisory => advisoryProblems(value).length === 0;

/** The stored document is unusable as a whole: the API answers 503 and the CLI refuses to write. */
export class AdvisoryDocumentError extends Error {}

/** Document-level checks only (shape, schema, region); items stay unchecked. */
export function documentShape(value: unknown, region: string): { schema: 1; region: string; advisories: unknown[] } {
  const fail = (m: string): never => {
    throw new AdvisoryDocumentError(m);
  };
  if (!isObject(value)) return fail("the document is not a JSON object");
  if (value.schema !== ADVISORY_SCHEMA) fail(`schema must be ${ADVISORY_SCHEMA}`);
  if (value.region !== region) fail(`region must be "${region}"`);
  if (!Array.isArray(value.advisories)) fail("advisories must be an array");
  const extra = Object.keys(value).filter((k) => !DOCUMENT_FIELDS.includes(k));
  if (extra.length) fail(`unknown fields ${extra.join(", ")}`);
  return { schema: ADVISORY_SCHEMA, region, advisories: value.advisories as unknown[] };
}

export interface DroppedAdvisory {
  /** The item's id when it has a string one. */
  id: string | null;
  problems: string[];
}

/**
 * The API's read path. Throws AdvisoryDocumentError for a document that is
 * unusable as a whole; otherwise returns the valid advisories (first of a
 * repeated id wins, at most 20) and what was dropped, for the log.
 */
export function readAdvisoryDocument(
  value: unknown,
  region: string,
): { advisories: StoredAdvisory[]; dropped: DroppedAdvisory[] } {
  const doc = documentShape(value, region);
  const advisories: StoredAdvisory[] = [];
  const dropped: DroppedAdvisory[] = [];
  const seen = new Set<string>();
  for (const item of doc.advisories) {
    const id = isObject(item) && typeof item.id === "string" ? item.id : null;
    const problems = advisoryProblems(item);
    if (problems.length === 0 && id !== null && seen.has(id)) problems.push("repeats an earlier id");
    if (problems.length === 0 && advisories.length >= ADVISORY_LIMITS.advisories)
      problems.push(`beyond the first ${ADVISORY_LIMITS.advisories} advisories`);
    if (problems.length > 0) {
      dropped.push({ id, problems });
      continue;
    }
    seen.add(id ?? "");
    advisories.push(item as StoredAdvisory);
  }
  return { advisories, dropped };
}

/** Every problem that keeps the CLI from writing this document (empty when it may be written). */
export function documentProblems(value: unknown, region: string): string[] {
  let doc: { advisories: unknown[] };
  try {
    doc = documentShape(value, region);
  } catch (e) {
    return [(e as Error).message];
  }
  const out: string[] = [];
  if (doc.advisories.length > ADVISORY_LIMITS.advisories)
    out.push(
      `at most ${ADVISORY_LIMITS.advisories} advisories per region (remove ended ones with \`advisory remove <id>\`)`,
    );
  const seen = new Set<string>();
  doc.advisories.forEach((item, i) => {
    const id = isObject(item) && typeof item.id === "string" ? item.id : `advisories[${i}]`;
    for (const p of advisoryProblems(item)) out.push(`${id}: ${p}`);
    if (seen.has(id)) out.push(`${id}: the id is used twice`);
    seen.add(id);
  });
  return out;
}

/** True when the advisory has periods and every one of them has ended (`end ≤ now`). */
export function advisoryEnded(a: Pick<StoredAdvisory, "activePeriods">, now: number): boolean {
  return (
    a.activePeriods.length > 0 &&
    a.activePeriods.every((p) => {
      const end = parseAdvisoryInstant(p.end);
      return end !== null && end <= now;
    })
  );
}

export type AdvisoryStatus = "active" | "upcoming" | "ended";

export function advisoryStatus(a: StoredAdvisory, now: number): AdvisoryStatus {
  if (advisoryEnded(a, now)) return "ended";
  const active = a.activePeriods.some((p) => {
    const s = parseAdvisoryInstant(p.start);
    const e = parseAdvisoryInstant(p.end);
    return s !== null && s <= now && (p.end === null || (e !== null && now < e));
  });
  return active ? "active" : "upcoming";
}

const instantIn = (value: string, timeZone: string): string => {
  const ms = parseAdvisoryInstant(value);
  if (ms === null) throw new Error(`bad advisory instant: ${value}`);
  return formatInstant(ms, timeZone);
};

/** One stored advisory as an `/alerts` item: instants in the region's offset; `createdAt` is not served. */
export function projectAdvisory(a: StoredAdvisory, timeZone: string): FeedAlert {
  return {
    id: a.id,
    source: "whenboat",
    header: a.header,
    description: a.description,
    url: a.url,
    effect: a.effect,
    activePeriods: a.activePeriods.map((p) => ({
      start: instantIn(p.start, timeZone),
      end: p.end === null ? null : instantIn(p.end, timeZone),
    })),
    updatedAt: instantIn(a.updatedAt, timeZone),
    routes: [...a.routes],
    terminals: [...a.terminals],
  };
}

const FEED_CREDIT = "Data provided by 511.org";
const FEED_LINK = "https://511.org";

/**
 * An operator alert as `/alerts` lists it: its description ends with where it
 * came from, and it links there when it has no link of its own. The feed fills
 * an empty description with a lone `*`, `#` or `.`, which is dropped.
 */
function projectOperatorAlert(a: RealtimeAlert): FeedAlert {
  const words = a.description && /[\p{L}\p{N}]/u.test(a.description) ? a.description : null;
  return {
    ...a,
    description: words ? `${words}\n\n${FEED_CREDIT}` : FEED_CREDIT,
    url: a.url ?? FEED_LINK,
    source: "operator",
  };
}

/**
 * The `/alerts` list: operator alerts first, in realtime-document order, then
 * advisories that haven't ended, by id. Advisories that start later are kept
 * so offline clients show them on time.
 * Flow: docs/flows/advisories.md#publish-the-list
 */
export function alertsFeed(
  realtime: readonly RealtimeAlert[],
  advisories: readonly StoredAdvisory[],
  timeZone: string,
  now: number,
): FeedAlert[] {
  const own = advisories
    .filter((a) => !advisoryEnded(a, now))
    .sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    .map((a) => projectAdvisory(a, timeZone));
  return [...realtime.map(projectOperatorAlert), ...own];
}
