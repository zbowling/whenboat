// Strict query/path parameter parsing. Unknown, duplicate or empty
// parameters are rejected; ids are lowercased before validation.
// Rules: docs/api.md "Validation and errors".

import { isDate } from "../lib/time.ts";
import { badRequest, HttpError } from "./http.ts";

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const VERSION_RE = /^[a-z0-9][a-z0-9.-]{0,95}$/;
export const MAX_DAYS = 8;

/** Returns the query as a map after rejecting unknown, repeated and empty parameters. */
export function strictQuery(url: URL, allowed: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of url.searchParams) {
    if (!allowed.includes(k))
      throw badRequest(
        allowed.length
          ? `unknown parameter "${k}" (allowed: ${allowed.join(", ")})`
          : `this endpoint takes no parameters (got "${k}")`,
      );
    if (out.has(k)) throw badRequest(`parameter "${k}" given more than once`);
    if (v === "") throw badRequest(`parameter "${k}" is empty`);
    out.set(k, v);
  }
  return out;
}

/** A parameter that must be given. */
export function required(query: Map<string, string>, name: string): string {
  const v = query.get(name);
  if (v === undefined) throw badRequest(`parameter "${name}" is required`);
  return v;
}

export function slug(value: string, what: string): string {
  const v = value.toLowerCase();
  if (!SLUG_RE.test(v)) throw badRequest(`${what} must be a lowercase slug`);
  return v;
}

export function date(value: string, what = "date"): string {
  if (!isDate(value)) throw badRequest(`${what} must be a real date in YYYY-MM-DD form`);
  return value;
}

export function version(value: string): string {
  if (!VERSION_RE.test(value)) throw badRequest("version is malformed");
  return value;
}

export function days(value: string | undefined): number {
  if (value === undefined) return 2;
  if (!/^\d{1,3}$/.test(value)) throw badRequest("days must be an integer from 1 to 8");
  const n = Number(value);
  if (n < 1) throw badRequest("days must be an integer from 1 to 8");
  if (n > MAX_DAYS) throw new HttpError(400, "range_too_large", `days must be at most ${MAX_DAYS}`);
  return n;
}
