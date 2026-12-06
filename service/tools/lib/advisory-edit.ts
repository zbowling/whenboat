// Pure helpers behind tools/advisory.ts: reading times the owner types,
// building and editing stored advisories, and checking their scope against
// what the target environment actually publishes. No I/O except the
// catalog loader, which reads through an ObjectStore.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  ADVISORY_EFFECTS,
  advisoryEnded,
  parseAdvisoryInstant,
  type AdvisoryEffect,
  type StoredAdvisory,
} from "../../src/lib/advisories.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { getJSON, type ObjectStore } from "../../src/lib/store/types.ts";
import { addDays, formatInstant, isDate, localDate, localParts, zonedInstant } from "../../src/lib/time.ts";
import type { DayFile, Pointer, TerminalCatalog, VersionMeta } from "../../src/lib/types.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import { bundleFileName, decodeBundle } from "./bundle.ts";
import { SERVICE_ROOT } from "./paths.ts";

const MINUTE = 60_000;
const TIME_HELP = "use now, +30m, +2h, +3d, 2026-12-10, 2026-12-10T06:00 or an RFC 3339 instant with an offset";

/**
 * An instant the owner typed: `now`; `+N` minutes/hours (`m`, `h`) or calendar
 * days (`d`, same local time); a local date (midnight) or date-time in the
 * region's zone; or an RFC 3339 instant with `Z` or an offset.
 */
export function parseWhen(value: string, now: number, timeZone: string): number {
  const v = value.trim();
  if (v === "now") return now;
  const rel = /^\+(\d{1,4})([mhd])$/.exec(v);
  if (rel) {
    const n = Number(rel[1]);
    if (rel[2] === "m") return now + n * MINUTE;
    if (rel[2] === "h") return now + n * 60 * MINUTE;
    const p = localParts(now, timeZone);
    return zonedInstant(addDays(localDate(now, timeZone), n), p.hour, p.minute, timeZone, p.second);
  }
  const abs = parseAdvisoryInstant(v);
  if (abs !== null) return abs;
  if (isDate(v)) return zonedInstant(v, 0, 0, timeZone);
  const local = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(v);
  if (local?.[1] && isDate(local[1]))
    return zonedInstant(local[1], Number(local[2]), Number(local[3]), timeZone, Number(local[4] ?? 0));
  throw new Error(`can't read the time "${value}": ${TIME_HELP}`);
}

/** `no-service`, `no service` and `NO_SERVICE` all mean NO_SERVICE. */
export function parseEffect(value: string): AdvisoryEffect {
  const v = value
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, "_");
  const hit = ADVISORY_EFFECTS.find((e) => e === v);
  if (!hit) throw new Error(`unknown effect "${value}": use one of ${ADVISORY_EFFECTS.join(", ")}`);
  return hit;
}

/** `none` or an empty value clears an optional field. */
export const optionalText = (value: string): string | null => {
  const v = value.trim();
  return v === "" || v === "none" ? null : v;
};

/** `wb-<first words of the header>-<local start date>`, unique among `taken`. */
export function generateId(header: string, start: number, timeZone: string, taken: ReadonlySet<string>): string {
  const words = header
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const slug = words.slice(0, 4).join("-").slice(0, 30).replace(/-+$/, "") || "advisory";
  const base = `wb-${slug}-${localDate(start, timeZone).replaceAll("-", "")}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export interface Scope {
  routes: string[];
  terminals: string[];
}

/** Scope from --route/--terminal/--region-wide; null when none was given. */
export function scopeFrom(routes: string[], terminals: string[], regionWide: boolean): Scope | null {
  if (regionWide && (routes.length || terminals.length))
    throw new Error("--region-wide can't be combined with --route or --terminal");
  if (regionWide) return { routes: [], terminals: [] };
  if (!routes.length && !terminals.length) return null;
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()))].sort();
  return { routes: uniq(routes), terminals: uniq(terminals.map((t) => t.toLowerCase())) };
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

/**
 * Ends an advisory at `at`: periods that start at or after it are removed and
 * later ends are pulled in. Null when nothing is left (it hadn't started).
 */
export function endAdvisory(a: StoredAdvisory, at: number, timeZone: string): StoredAdvisory | null {
  const periods = a.activePeriods.flatMap((p) => {
    const s = parseAdvisoryInstant(p.start) ?? Infinity;
    const e = parseAdvisoryInstant(p.end);
    if (s >= at) return [];
    return p.end === null || (e !== null && e > at) ? [{ start: p.start, end: formatInstant(at, timeZone) }] : [p];
  });
  return periods.length ? { ...a, activePeriods: periods } : null;
}

// ---------------------------------------------------------------------------
// Scope catalog: which route ids and terminals the target actually publishes.
// ---------------------------------------------------------------------------

/** Day files scanned for route ids: yesterday onward, days with trips, two weeks of patterns. */
export const CATALOG_DAYS = 15;

export interface ScopeCatalog {
  /** Where the ids came from, for messages. */
  source: string;
  /**
   * Route ids seen; null when there is nothing to check them against. From a
   * published version this is complete for the route ids that were asked for
   * (scanning stops once all of them are found), so membership tests on those
   * are exact.
   */
  routes: Set<string> | null;
  terminals: Set<string>;
  retired: Map<string, string | null>;
}

export const bundlePath = (region: string) => join(SERVICE_ROOT, "..", "web", "public", "data", bundleFileName(region));

/**
 * Route ids from the target's current version and its terminal catalog. Day
 * files are read from yesterday on (days with trips, at most CATALOG_DAYS, in
 * batches of `parallel`), stopping as soon as every id in `want` has been seen.
 * Without a published version: the bundled snapshot the apps ship, else the
 * region config's terminals with route ids unchecked.
 */
export async function loadScopeCatalog(
  store: ObjectStore,
  region: RegionConfig,
  now: number,
  opts: { want?: Iterable<string>; parallel?: number; bundle?: string } = {},
): Promise<ScopeCatalog> {
  const want = new Set(opts.want ?? []);
  const parallel = Math.max(1, opts.parallel ?? 1);
  const bundle = opts.bundle ?? bundlePath(region.id);
  const pointer = (await getJSON<Pointer>(store, keys.pointer(region.id)))?.value;
  if (pointer) {
    const v = pointer.current.version;
    const catalog = await getJSON<TerminalCatalog>(store, keys.terminals(region.id, v));
    const meta = await getJSON<VersionMeta>(store, keys.versionMeta(region.id, v));
    if (catalog && meta) {
      const yesterday = addDays(localDate(now, region.timeZone), -1);
      const withTrips = meta.value.dates.filter((d) => d.trips > 0);
      const upcoming = withTrips.filter((d) => d.date >= yesterday).slice(0, CATALOG_DAYS);
      const dates = (upcoming.length ? upcoming : withTrips.slice(-CATALOG_DAYS)).map((d) => d.date);
      const routes = new Set<string>();
      let read = 0;
      while (read < dates.length && [...want].some((r) => !routes.has(r))) {
        const batch = dates.slice(read, read + parallel);
        read += batch.length;
        const days = await Promise.all(batch.map((date) => getJSON<DayFile>(store, keys.day(region.id, v, date))));
        for (const day of days) for (const t of day?.value.trips ?? []) routes.add(t.routeId);
      }
      const span = read ? `, ${read} day${read === 1 ? "" : "s"} from ${dates[0] ?? ""}` : "";
      return {
        source: `version ${v}${pointer.current.synthetic ? " (synthetic)" : ""}${span}`,
        routes,
        terminals: new Set(catalog.value.terminals.map((t) => t.id)),
        retired: new Map(catalog.value.retired.map((r) => [r.id, r.replacedBy])),
      };
    }
  }
  if (existsSync(bundle)) {
    const b = decodeBundle(new Uint8Array(readFileSync(bundle)));
    return {
      source: `the bundled snapshot ${relative(join(SERVICE_ROOT, ".."), bundle)} (version ${b.manifest.schedule.version}), because nothing is published on this target`,
      routes: new Set(Object.values(b.days).flatMap((d) => d.trips.map((t) => t.routeId))),
      terminals: new Set(b.terminals.terminals.map((t) => t.id)),
      retired: new Map(b.terminals.retired.map((r) => [r.id, r.replacedBy])),
    };
  }
  return {
    source: "the region config, because nothing is published on this target and there is no bundled snapshot",
    routes: null,
    terminals: new Set(region.sources.flatMap((s) => Object.values(s.terminals).map((t) => t.slug))),
    retired: new Map(),
  };
}

const known = (xs: Iterable<string>) => {
  const all = [...xs].sort();
  return all.length > 30 ? `${all.slice(0, 30).join(", ")}, …` : all.join(", ");
};

/** Problems with a scope the owner is writing; `allowUnknown` turns them into warnings. */
export function checkScope(
  scope: Scope,
  catalog: ScopeCatalog,
  allowUnknown: boolean,
): { errors: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  for (const t of scope.terminals) {
    if (catalog.retired.has(t)) {
      const by = catalog.retired.get(t);
      problems.push(`terminal "${t}" is retired${by ? ` (use "${by}")` : ""} in ${catalog.source}`);
    } else if (!catalog.terminals.has(t))
      problems.push(`unknown terminal "${t}" in ${catalog.source}; known: ${known(catalog.terminals)}`);
  }
  if (catalog.routes === null) {
    if (scope.routes.length) warnings.push(`route ids not checked: nothing to check them against (${catalog.source})`);
  } else {
    for (const r of scope.routes)
      if (!catalog.routes.has(r))
        problems.push(`route "${r}" has no trips in ${catalog.source}; known: ${known(catalog.routes)}`);
  }
  if (allowUnknown) return { errors: [], warnings: [...warnings, ...problems.map((p) => `${p} (allowed)`)] };
  return {
    errors: problems.map((p) => `${p}. Pass --allow-unknown to post it anyway.`),
    warnings,
  };
}

/** Stored advisories that still show but name a route or terminal the current data no longer has. */
export function staleScopeWarnings(advisories: StoredAdvisory[], catalog: ScopeCatalog, now: number): string[] {
  const out: string[] = [];
  for (const a of advisories) {
    if (advisoryEnded(a, now)) continue;
    for (const r of a.routes)
      if (catalog.routes && !catalog.routes.has(r))
        out.push(
          `${a.id}: route "${r}" no longer appears in ${catalog.source}, so the banner reaches no pair through it`,
        );
    for (const t of a.terminals)
      if (!catalog.terminals.has(t) || catalog.retired.has(t))
        out.push(`${a.id}: terminal "${t}" is not a current terminal in ${catalog.source}`);
  }
  return out;
}
