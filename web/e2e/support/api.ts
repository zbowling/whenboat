// Playwright route handlers that stand in for the WhenBoat API.
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { alertsDoc, catalog, dayFile, manifest, type MockOptions, realtime } from "./mock-data";

export const API = "https://api.whenboat.test";

export interface MockApi {
  /** Every API request URL, in order (to assert nothing private is in a URL). */
  urls: string[];
  /** Parsed telemetry POST bodies. */
  telemetry: unknown[];
  /** Request headers seen for the manifest, in order. */
  manifestHeaders: Record<string, string>[];
  /** Request headers seen for GET /alerts, in order. */
  alertsHeaders: Record<string, string>[];
  /** Simulate the network to the API being down. */
  setOffline(off: boolean): void;
  set(opts: MockOptions): void;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "ETag",
};

export async function mockApi(page: Page, initial: MockOptions = {}): Promise<MockApi> {
  let opts = initial;
  let offline = false;
  const api: MockApi = {
    urls: [],
    telemetry: [],
    manifestHeaders: [],
    alertsHeaders: [],
    setOffline: (off) => (offline = off),
    set: (o) => (opts = o),
  };
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (offline) return route.abort("internetdisconnected");
    if (req.method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          ...CORS,
          "access-control-allow-methods": "GET, POST",
          "access-control-allow-headers": "content-type, if-none-match",
          "access-control-max-age": "600",
        },
      });
    }
    api.urls.push(req.url());
    const url = new URL(req.url());
    const json = (body: unknown, etag?: string) => {
      const inm = req.headers()["if-none-match"];
      if (etag && inm === etag) return route.fulfill({ status: 304, headers: { ...CORS, etag } });
      return route.fulfill({
        status: 200,
        headers: { ...CORS, "content-type": "application/json", ...(etag ? { etag } : {}) },
        body: JSON.stringify(body),
      });
    };
    const p = url.pathname;
    if (p === "/v1/regions/sfbay/manifest") {
      api.manifestHeaders.push(req.headers());
      const m = manifest(opts);
      return json(m, `"m-${m.schedule.version}-${m.schedule.coverage?.end ?? "none"}-${m.realtime.supported}"`);
    }
    if (p === "/v1/regions/sfbay/terminals") return json(catalog(opts), `"t-${opts.version ?? "fx"}"`);
    const day = p.match(/^\/v1\/regions\/sfbay\/versions\/([^/]+)\/days\/(\d{4}-\d{2}-\d{2})$/);
    if (day) {
      const f = dayFile(day[2]!, opts);
      if (!f)
        return route.fulfill({
          status: 404,
          headers: { ...CORS, "content-type": "application/json" },
          body: JSON.stringify({ error: { code: "not_covered", message: "outside coverage" } }),
        });
      return json(f);
    }
    if (p === "/v1/regions/sfbay/realtime") return json(realtime(opts));
    if (p === "/v1/regions/sfbay/alerts") {
      api.alertsHeaders.push(req.headers());
      if (opts.alertsStatus)
        return route.fulfill({
          status: opts.alertsStatus,
          headers: { ...CORS, "content-type": "application/json" },
          body: JSON.stringify({ error: { code: "unavailable", message: "mock" } }),
        });
      const doc = alertsDoc(opts);
      // Like the service: an ETag of the body.
      const etag = `"a-${createHash("sha256").update(JSON.stringify(doc)).digest("hex").slice(0, 16)}"`;
      return json(doc, etag);
    }
    if (p === "/v1/telemetry" && req.method() === "POST") {
      api.telemetry.push(req.postDataJSON());
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: 404, headers: CORS, body: "{}" });
  });
  return api;
}

/** The timetable bundled with the site, as built (public/data). */
export const SNAPSHOT_PATH = "/data/sfbay-snapshot.deflate";

/** Make the bundled timetable unavailable too (the "nothing at all" case). */
export async function blockSnapshot(page: Page): Promise<string[]> {
  const hits: string[] = [];
  await page.route(`**${SNAPSHOT_PATH}`, (route) => {
    hits.push(route.request().url());
    return route.abort("internetdisconnected");
  });
  return hits;
}
