// App Store Connect's daily summary sales report: downloads and updates by app
// version. The key needs only the Sales and Reports role.
// Rules: docs/operations.md "Store numbers".
// https://developer.apple.com/documentation/appstoreconnectapi/get-v1-salesreports
import { signJwt } from "../jwt.ts";
import { addDays } from "../time.ts";
import { APPS, column, count, merged, rows, type Count, type Days } from "./doc.ts";

export interface AppleReports {
  issuer: string;
  keyId: string;
  /** The `.p8` file's text. */
  privateKey: string;
  vendor: string;
}

/** How far back a run looks for days it doesn't have. */
const DAYS_BACK = 60;
/** After this many days, a report that still isn't there is a day without downloads. */
const SETTLED_DAYS = 3;

// https://developer.apple.com/help/app-store-connect/reference/reporting/product-type-identifiers
// A download again (3, 3F) is neither: the rider had the app before.
const DOWNLOADS = new Set(["1", "1F", "1T", "F1"]);
const UPDATES = new Set(["7", "7F", "7T", "F7"]);

export function parseSales(text: string): Count[] {
  return merged(
    rows(text, "\t").flatMap((row): Count[] => {
      const app = APPS.find((a) => a.appleId === column(row, "Apple Identifier"))?.app;
      const type = column(row, "Product Type Identifier");
      const units = count(row, "Units");
      const version = column(row, "Version");
      if (!app) return [];
      if (DOWNLOADS.has(type)) return [{ app, version, downloads: units, updates: 0 }];
      if (UPDATES.has(type)) return [{ app, version, downloads: 0, updates: units }];
      return [];
    }),
  );
}

async function salesOf(fetcher: typeof fetch, date: string, bearer: string, vendor: string): Promise<Count[] | null> {
  const url = new URL("https://api.appstoreconnect.apple.com/v1/salesReports");
  for (const [k, v] of Object.entries({
    frequency: "DAILY",
    reportDate: date,
    reportSubType: "SUMMARY",
    reportType: "SALES",
    vendorNumber: vendor,
    version: "1_0",
  }))
    url.searchParams.set(`filter[${k}]`, v);
  const res = await fetcher(url.href, {
    headers: { Authorization: `Bearer ${bearer}`, Accept: "application/a-gzip, application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as { errors?: { detail?: string }[] } | null;
    throw new Error(`App Store Connect answered ${res.status} for ${date}. ${body?.errors?.[0]?.detail ?? ""}`.trim());
  }
  return parseSales(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).text());
}

/** Reads the days not held yet into `days`, newest first. A day read before stays as it is. */
export async function readApple(
  fetcher: typeof fetch,
  a: AppleReports,
  days: Days,
  today: string,
  now: number,
): Promise<void> {
  const iat = Math.floor(now / 1000);
  const bearer = await signJwt(
    "ES256",
    a.privateKey,
    { kid: a.keyId, typ: "JWT" },
    { iss: a.issuer, iat, exp: iat + 15 * 60, aud: "appstoreconnect-v1" },
  );
  for (let back = 1; back <= DAYS_BACK; back++) {
    const date = addDays(today, -back);
    if (days[date]) continue;
    const counts = await salesOf(fetcher, date, bearer, a.vendor);
    if (counts) days[date] = counts;
    else if (back > SETTLED_DAYS) days[date] = [];
  }
}
