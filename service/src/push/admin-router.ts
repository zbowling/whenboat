// The admin API's view of the router (contracts/admin.yaml): the counts the
// API and router Workers keep (lib/router/use.ts), for each router this
// deployment is told of.
import { badRequest, notFound } from "../api/http.ts";
import { routerSql, routerUse } from "../lib/router/use.ts";
import { MAX_DAYS, USAGE_ZONE, usageDates } from "../lib/usage.ts";

export interface RouterSource {
  sql: Pick<AnalyticsSQLBinding, "query">;
  /** Each router's Analytics Engine dataset, by its environment. */
  datasets: Record<string, string>;
}

const DEFAULT_DAYS = 28;

function daysAsked(url: URL): number {
  const options = [...url.searchParams];
  if (options.length === 0) return DEFAULT_DAYS;
  const [[name, value]] = options as [[string, string]];
  const days = name === "days" && options.length === 1 && /^\d{1,2}$/.test(value) ? Number(value) : 0;
  if (days < 1 || days > MAX_DAYS) throw badRequest(`the only option is days, from 1 to ${MAX_DAYS}`);
  return days;
}

export async function routerNumbers(source: RouterSource | null | undefined, url: URL, now: number) {
  const days = daysAsked(url);
  if (!source) throw notFound("the router isn't counted here");
  const routers = await Promise.all(
    Object.entries(source.datasets).map(async ([environment, dataset]) => {
      const { data } = await source.sql.query(routerSql(dataset, days, now));
      return { environment, ...routerUse(data, now, days) };
    }),
  );
  return { timeZone: USAGE_ZONE, dates: usageDates(now, days), routers };
}
