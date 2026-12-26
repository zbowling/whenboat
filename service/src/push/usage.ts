// The admin API's usage counts (contracts/admin.yaml): feature counts by day
// from Analytics Engine, and the monthly totals from D1. Counts only: neither
// answer holds a time finer than a day.
import { FEATURES, PLATFORMS, type StoredTotal } from "../api/sharing.ts";
import { badRequest, HttpError, notFound } from "../api/http.ts";
import { GROUPS, MAX_DAYS, USAGE_ZONE, usageDates, usageSeries, usageSql, type Group } from "../lib/usage.ts";

export interface UsageSources {
  /** The Analytics SQL binding, and the dataset the API Worker writes. */
  daily: { sql: Pick<AnalyticsSQLBinding, "query">; dataset: string } | null;
  totals: { list(): Promise<StoredTotal[]> } | null;
}

const DEFAULT_DAYS = 28;
const json = (value: unknown) =>
  Response.json(value, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

function options(url: URL, allowed: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const [k, v] of url.searchParams) {
    if (!allowed.includes(k)) throw badRequest(`unknown option "${k}"`);
    if (found.has(k)) throw badRequest(`${k} is given twice`);
    found.set(k, v);
  }
  return found;
}

async function daily(url: URL, sources: UsageSources, now: number): Promise<Response> {
  const given = options(url, ["days", "by", "feature"]);
  const daysText = given.get("days") ?? String(DEFAULT_DAYS);
  const days = /^\d{1,3}$/.test(daysText) ? Number(daysText) : 0;
  if (days < 1 || days > MAX_DAYS) throw badRequest(`days must be from 1 to ${MAX_DAYS}`);
  const by = (given.get("by") ?? "feature") as Group;
  if (!GROUPS.includes(by)) throw badRequest(`by must be one of ${GROUPS.join(", ")}`);
  const feature = given.get("feature") ?? null;
  if (feature !== null && !FEATURES.includes(feature))
    throw badRequest(`feature must be one of ${FEATURES.join(", ")}`);
  if (!sources.daily) throw notFound("feature counts by day aren't kept here");

  const { data } = await sources.daily.sql.query(usageSql(sources.daily.dataset, { days, by, feature }, now));
  const dates = usageDates(now, days);
  const known = by === "platform" ? PLATFORMS : by === "version" ? [] : feature === null ? FEATURES : [feature];
  return json({ timeZone: USAGE_ZONE, by, feature, dates, series: usageSeries(data, dates, known) });
}

async function monthly(url: URL, sources: UsageSources): Promise<Response> {
  options(url, []);
  if (!sources.totals) throw notFound("monthly totals aren't kept here");
  return json({ months: await sources.totals.list() });
}

/**
 * Answers the usage paths, for a caller whose token was checked. Null for any other path.
 * Flow: docs/flows/sharing.md#read-the-counts
 */
export async function handleUsage(
  url: URL,
  method: string,
  deps: { usage?: UsageSources; now: () => number },
): Promise<Response | null> {
  const path = /^\/admin\/v1\/usage(\/months)?$/.exec(url.pathname);
  if (!path) return null;
  if (method !== "GET") throw new HttpError(405, "bad_request", "use GET", { Allow: "GET" });
  const sources = deps.usage ?? { daily: null, totals: null };
  return path[1] ? monthly(url, sources) : daily(url, sources, deps.now());
}
