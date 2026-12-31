// The admin API's view of the router (contracts/admin.yaml): the counts the
// API and router Workers keep (lib/router/use.ts), for each router this
// deployment is told of. What they mean: docs/domain/travel-router.md "Watching it".
import { notFound } from "../api/http.ts";
import { routerSql, routerUse } from "../lib/router/use.ts";
import { USAGE_ZONE, usageDates } from "../lib/usage.ts";
import { daysAsked } from "./admin-query.ts";

export interface RouterSource {
  sql: Pick<AnalyticsSQLBinding, "query">;
  /** Each router's Analytics Engine dataset, by its environment. */
  datasets: Record<string, string>;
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
