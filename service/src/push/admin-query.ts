// Reads the days an admin API caller asks for, and answers with JSON that
// nothing may keep (docs/operations.md "Admin API").

import { badRequest } from "../api/http.ts";
import { MAX_DAYS } from "../lib/usage.ts";

export const DEFAULT_DAYS = 28;

/** The days asked for with `?days=`, the one option. */
export function daysAsked(url: URL): number {
  const options = [...url.searchParams];
  if (options.length === 0) return DEFAULT_DAYS;
  const [[name, value]] = options as [[string, string]];
  const days = name === "days" && options.length === 1 && /^\d{1,2}$/.test(value) ? Number(value) : 0;
  if (days < 1 || days > MAX_DAYS) throw badRequest(`the only option is days, from 1 to ${MAX_DAYS}`);
  return days;
}

export const json = (value: unknown) =>
  Response.json(value, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
