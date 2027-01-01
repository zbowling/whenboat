// Location for the board's e2e tests (docs/domain/travel-time.md).
//
// - stubGeolocation: an init script that stands in for the browser's
//   Geolocation and Permissions APIs. Behavior tests run on Playwright's fake
//   clock, while a real GeolocationPosition's timestamp comes from the real
//   clock, so every real fix would look stale or from the future; the stub
//   stamps each reading from the page's own (fake) clock. It records every
//   call with its options and whether a tap was active, and it never writes
//   to storage. A test answers each fix when it wants (`answerFix`).
// - serveTravelTable: the travel fixtures' synthetic table
//   (service/fixtures/travel/cases.json) served at the board's table URL,
//   with its terminals standing for real ones. Its bands are the fixtures'
//   hand-checked values, so the expectations come from them and the spec.
import { expect, type Page, type Route } from "@playwright/test";
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";

export const TRAVEL_PATH = "/data/sfbay-travel.deflate";

/** A reading the stub hands over, or the browser's error (1 denied, 2 unavailable, 3 timeout). */
export type GeoAnswer =
  | { kind: "fix"; latitude: number; longitude: number; accuracy: number; speed?: number | null; ageMs?: number }
  | { kind: "error"; code: 1 | 2 | 3 };

export interface GeoCall {
  options: PositionOptions | undefined;
  /** navigator.userActivation.isActive when the board called: true only inside a tap. */
  activation: boolean | null;
}

/** Fixture `rounding-lo-and-reach`: walk to the from-terminal 12–30 min, reach 7, confident. */
export const NEAR_GATE = { kind: "fix", latitude: 37.806875, longitude: -122.398575, accuracy: 20 } as const;
/** Fixture `estuary-trap`: across the water, walk 29–59 min, reach 17, not confident (barrier-dominated). */
export const FAR_SHORE = { kind: "fix", latitude: 37.79165, longitude: -122.3957, accuracy: 20 } as const;
/** Fixture `drive-default-park-and-walk`: drive 6–23 min with the usual 10 min parking (6–18 with 5). */
export const DRIVING = { kind: "fix", latitude: 37.80425, longitude: -122.39675, accuracy: 20 } as const;
/** A desktop's IP or Wi-Fi location, or Precise Location off: 3 km. */
export const COARSE = { kind: "fix", latitude: 37.806875, longitude: -122.398575, accuracy: 3000 } as const;

declare global {
  interface Window {
    __geo: {
      state: PermissionState;
      calls: GeoCall[];
      /** Answers handed out in order; when empty, a call waits for answerFix(). */
      queue: GeoAnswer[];
      waiting: ((a: GeoAnswer) => void)[];
      watched: boolean;
      setState(s: PermissionState): void;
      answer(a: GeoAnswer): boolean;
    };
  }
}

/**
 * Replaces navigator.geolocation and the geolocation permission with a stub
 * whose grant starts at `state`. A fix answer while the grant is `prompt`
 * acts as "Allow" (the grant becomes `granted`) unless `keepPrompt` (a
 * temporary grant the browser still reports as `prompt`, as Firefox's may);
 * error 1 as "Block" unless `dismiss` (the grant stays `prompt`, as when a
 * prompt is dismissed). `noPermissionsApi`: the browser can't report the
 * grant at all (`permissions.query` rejects for geolocation).
 */
export async function stubGeolocation(
  page: Page,
  o: { state: PermissionState; dismiss?: boolean; keepPrompt?: boolean; noPermissionsApi?: boolean },
) {
  await page.addInitScript(
    ({ state, dismiss, keepPrompt, noPermissionsApi }) => {
      const status = new EventTarget() as PermissionStatus;
      const g: Window["__geo"] = {
        state,
        calls: [],
        queue: [],
        waiting: [],
        watched: false,
        setState(s) {
          if (g.state === s) return;
          g.state = s;
          status.dispatchEvent(new Event("change"));
        },
        answer(a) {
          const w = g.waiting.shift();
          if (!w) return false;
          w(a);
          return true;
        },
      };
      Object.defineProperty(status, "state", { get: () => g.state });
      Object.defineProperty(status, "name", { value: "geolocation" });
      window.__geo = g;
      const query = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = (d: PermissionDescriptor) =>
        d.name !== "geolocation"
          ? query(d)
          : noPermissionsApi
            ? Promise.reject(new TypeError("geolocation is not a valid permission name"))
            : Promise.resolve(status);
      const respond = (ok: PositionCallback, err: PositionErrorCallback | null | undefined, a: GeoAnswer) => {
        if (a.kind === "fix") {
          if (g.state === "prompt" && !keepPrompt) g.setState("granted");
          const coords = {
            latitude: a.latitude,
            longitude: a.longitude,
            accuracy: a.accuracy,
            speed: a.speed ?? null,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
          };
          ok({ coords, timestamp: Date.now() - (a.ageMs ?? 0) } as unknown as GeolocationPosition);
        } else {
          if (a.code === 1 && !dismiss) g.setState("denied");
          err?.({ code: a.code, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        }
      };
      navigator.geolocation.getCurrentPosition = (ok, err, options) => {
        g.calls.push({
          options: options ? { ...options } : undefined,
          activation: "userActivation" in navigator ? navigator.userActivation.isActive : null,
        });
        // A blocked site never prompts again: the browser answers no at once.
        const a: GeoAnswer | undefined = g.state === "denied" ? { kind: "error", code: 1 } : g.queue.shift();
        if (a) void Promise.resolve().then(() => respond(ok, err, a));
        else g.waiting.push((x) => respond(ok, err, x));
      };
      navigator.geolocation.watchPosition = () => {
        g.watched = true;
        return 0;
      };
    },
    {
      state: o.state,
      dismiss: o.dismiss ?? false,
      keepPrompt: o.keepPrompt ?? false,
      noPermissionsApi: o.noPermissionsApi ?? false,
    },
  );
}

/**
 * Answers the board's oldest waiting fix (stamped by the page's clock, `ageMs`
 * old). Waits for one to be asked, polling from the test (the page's own
 * timers are the paused fake clock's).
 */
export async function answerFix(page: Page, a: GeoAnswer) {
  await expect.poll(() => page.evaluate(() => window.__geo.waiting.length)).toBeGreaterThan(0);
  await page.evaluate((x) => window.__geo.answer(x), a);
}

/** Queues answers for the next fixes the board asks for (and for every load after this one). */
export async function queueFixes(page: Page, ...answers: GeoAnswer[]) {
  await page.evaluate((xs) => window.__geo.queue.push(...xs), answers);
}

export const geoCalls = (page: Page) => page.evaluate(() => window.__geo.calls);
export const grant = (page: Page) => page.evaluate(() => window.__geo.state);

/** Pretends the tab was hidden or shown again (Playwright can't hide a page). */
export async function setVisible(page: Page, visible: boolean) {
  await page.evaluate((v) => {
    Object.defineProperty(document, "visibilityState", { value: v ? "visible" : "hidden", configurable: true });
    Object.defineProperty(document, "hidden", { value: !v, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visible);
}

// ---------- the table ----------

const fixtures = JSON.parse(
  readFileSync(new URL("../../../service/fixtures/travel/cases.json", import.meta.url), "utf8"),
) as { tables: { synthetic: { terminals: Record<string, unknown> } & Record<string, unknown> } };

/**
 * The synthetic table with `t-dock` as `dock` (San Francisco by default) and
 * `t-shore` as `shore` (Oakland by default, off the route; Alameda Seaplane
 * for the other-end rule). `withoutBike` drops the dock's bike layer and its
 * boarding minutes, as in a table built before bike. Returns the URLs it served.
 */
export async function serveTravelTable(
  page: Page,
  o: { dock?: string; shore?: string; unavailable?: boolean; withoutBike?: boolean } = {},
): Promise<string[]> {
  const t = fixtures.tables.synthetic;
  const dock = { ...(t.terminals["t-dock"] as Record<string, unknown>) };
  if (o.withoutBike) {
    delete dock.bike;
    delete dock.bikeBoardingMinutes;
  }
  const table = {
    ...t,
    terminals: {
      [o.dock ?? "sf-ferry-building"]: dock,
      [o.shore ?? "oakland"]: t.terminals["t-shore"],
    },
  };
  const body = deflateRawSync(Buffer.from(JSON.stringify(table), "utf8"));
  const hits: string[] = [];
  await page.route(`**${TRAVEL_PATH}`, (route: Route) => {
    hits.push(route.request().url());
    if (o.unavailable) return route.abort("internetdisconnected");
    return route.fulfill({ status: 200, contentType: "application/octet-stream", body });
  });
  return hits;
}

const nearFixtures = JSON.parse(
  readFileSync(new URL("../../../service/fixtures/near/cases.json", import.meta.url), "utf8"),
) as {
  tables: { direction: { terminals: Record<string, unknown> } & Record<string, unknown> } & Record<string, unknown>;
};

/** The near fixtures' `at-the-north-gate` fix: on the n-dock gate (`atTerminal` and `nearestTerminal` both say n-dock). */
export const AT_GATE = { kind: "fix", latitude: 37.7895, longitude: -122.293, accuracy: 15 } as const;
/** The near fixtures' `nearest-out-of-area` fix: New York, outside every layer of the table. */
export const OUT_OF_AREA = { kind: "fix", latitude: 40.7128, longitude: -74.006, accuracy: 15 } as const;

/**
 * The near fixtures' `direction` table (service/fixtures/near/cases.json)
 * with `n-dock` as `north` (San Francisco by default) and `s-dock` as
 * `south` (Alameda Seaplane by default). `synthetic: false` serves it
 * without the demo flag, so the caption reads `NEAR YOU` as it would from
 * the real table (the default keeps `DEMO LOCATION`, invariant 6).
 */
export async function serveNearTable(
  page: Page,
  o: { north?: string; south?: string; synthetic?: boolean } = {},
): Promise<void> {
  const t = nearFixtures.tables.direction;
  const table = {
    ...t,
    synthetic: o.synthetic ?? true,
    terminals: {
      [o.north ?? "sf-ferry-building"]: t.terminals["n-dock"],
      [o.south ?? "alameda-seaplane"]: t.terminals["s-dock"],
    },
  };
  const body = deflateRawSync(Buffer.from(JSON.stringify(table), "utf8"));
  await page.route(`**${TRAVEL_PATH}`, (route: Route) =>
    route.fulfill({ status: 200, contentType: "application/octet-stream", body }),
  );
}

/** The near fixtures' `alameda-city-hall` fix: Alameda City Hall, between three Alameda terminals. */
export const CITY_HALL = { kind: "fix", latitude: 37.7652, longitude: -122.2428, accuracy: 15 } as const;

/**
 * A slice of the shipped table from the near fixtures (`alamedaCityHall`:
 * its own cells around Alameda City Hall, every terminal under its real id;
 * `ferryBuilding`: every operator's gates there), served at the board's table
 * URL.
 */
export async function serveNearSlice(
  page: Page,
  name: "alamedaCityHall" | "boholCircleGate" | "ferryBuilding",
): Promise<void> {
  const body = deflateRawSync(Buffer.from(JSON.stringify(nearFixtures.tables[name]), "utf8"));
  await page.route(`**${TRAVEL_PATH}`, (route: Route) =>
    route.fulfill({ status: 200, contentType: "application/octet-stream", body }),
  );
}

/** The version of the travel table the board serves (web/public/data). */
const SHIPPED_TABLE_VERSION = (
  JSON.parse(readFileSync(new URL("../../public/data/sfbay-travel-table.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;

/** Seeds WhenBoat's own localStorage keys before the page loads (each only if not already set). */
export async function seedStorage(page: Page, values: Record<string, unknown>) {
  await page.addInitScript((v) => {
    for (const [k, x] of Object.entries(v)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(x));
  }, values);
}

/**
 * Preferences of the commute model (schema 9) with `Use my location` on and
 * the ask already answered in this browser (`wb:asked`), as `seedStorage`
 * values. `on: false` is a rider who said `Not now` and has 10 minutes to every
 * terminal (`prefs: { carriedMinutes: null }`: who set no time either).
 */
export function tripStorage(o: { on?: boolean; prefs?: object; trips?: object[]; route?: object } = {}) {
  return {
    "wb:prefs": {
      schema: 9,
      useLocation: o.on ?? true,
      pace: "usual",
      bufferMinutes: 0,
      gettingThere: "walk",
      gettingThereAsked: false,
      terminals: {},
      ...(o.on === false ? { carriedMinutes: 10 } : {}),
      moved: null,
      clock: "auto",
      telemetry: false,
      waveMotion: true,
      ...o.prefs,
    },
    "wb:asked": { askedAt: Date.parse("2026-12-01T09:00:00-08:00") },
    // The trips' estimates came from the board's own table, so loading it keeps them (trips.ts `keepEstimates`).
    ...(o.trips ? { "wb:trips": o.trips, "wb:tripsTable": SHIPPED_TABLE_VERSION } : {}),
    ...(o.route ? { "wb:route": o.route } : {}),
  };
}

/**
 * Preferences with `Estimate from my location` on (schema 4): the mock's
 * commute (home Alameda Seaplane, work San Francisco; evening walk 15 + 5,
 * "work"; morning bike) or, with `commute: false`, browsing only.
 */
export function locationPrefs(o: { commute?: boolean; browseMode?: "walk" | "drive"; on?: boolean } = {}) {
  const leg = (dir: "morning" | "evening") =>
    dir === "morning"
      ? {
          minutes: 12,
          accessMinutes: 12,
          marginMinutes: 5,
          mode: "bike",
          placeLabel: "home",
          start: "06:30",
          end: "10:00",
        }
      : {
          minutes: 15,
          accessMinutes: 15,
          marginMinutes: 5,
          mode: "walk",
          placeLabel: "work",
          start: "16:00",
          end: "19:30",
        };
  const commute = o.commute ?? true;
  return {
    schema: 4,
    commutes: commute
      ? [
          {
            id: "c1",
            home: "alameda-seaplane",
            work: "sf-ferry-building",
            days: [1, 2, 3, 4, 5],
            morning: leg("morning"),
            evening: leg("evening"),
          },
        ]
      : [],
    defaultCommuteId: commute ? "c1" : null,
    browse: { accessMinutes: 10, marginMinutes: 5, mode: o.browseMode ?? "walk", parkingMinutes: null },
    clock: "auto",
    telemetry: false,
    estimateFromLocation: o.on ?? true,
  };
}
