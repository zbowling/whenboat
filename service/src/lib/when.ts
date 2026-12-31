// Times as a person types them, for the advisory CLI and the admin API
// (docs/operations.md "Posting an advisory").

import { parseAdvisoryInstant } from "./advisories.ts";
import { addDays, isDate, localDate, localParts, zonedInstant } from "./time.ts";

const MINUTE = 60_000;
const TIME_HELP = "use now, +30m, +2h, +3d, 2026-12-10, 2026-12-10T06:00 or an RFC 3339 instant with an offset";

/**
 * A typed instant: `now`; `+N` minutes/hours (`m`, `h`) or calendar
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
