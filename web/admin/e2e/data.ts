// Sample answers of the admin API, for the tests and the pictures.
import type {
  Advisories,
  AppName,
  Flag,
  Flags,
  Pushes,
  Routers,
  Status,
  StoreNumbers,
  Stores,
  Usage,
  UsageBy,
} from "../lib/api";

export const NOW = "2027-01-04T16:48:00-08:00";

export const status: Status = {
  region: "sfbay",
  environment: "staging",
  timeZone: "America/Los_Angeles",
  timetable: {
    version: "sfbay-1a2b3c4d",
    publishedAt: "2027-01-02T02:17:40-08:00",
    coverageEnd: "2027-03-14",
    operators: [
      { id: "sfbayferry", name: "San Francisco Bay Ferry", coverageEnd: "2027-03-14" },
      { id: "goldengateferry", name: "Golden Gate Ferry", coverageEnd: "2027-02-10" },
    ],
  },
  ingest: { consecutiveFailures: 0, lastFailureAt: null, lastError: null },
  liveTimes: { status: "fresh", observedAt: "2027-01-04T16:46:30-08:00" },
  routeAlerts: { sendingOn: true, appleDevices: { whenboat: 38, woodstock: 11 } },
  packs: [
    { name: "bay", revision: 2 },
    { name: "region", revision: 1 },
    { name: "app", revision: 1_000_002 },
  ],
};

const flag = (name: string, title: string, what: string, over: Partial<Flag> = {}): Flag => ({
  name,
  title,
  what,
  builtIn: true,
  value: true,
  setBy: "app",
  ...over,
});
export const flags: Flags = {
  revision: 1_000_002,
  flags: [
    flag("bay3d", "3D map", "The 3D map in Live boats. Off leaves the 2D map."),
    flag("likelyBoat", "Likely boat", "The boat likely to run a ferry."),
    flag("parking", "Parking", "The parking line, the lots in the timetable and the reminder to pay.", {
      value: false,
      setBy: "admin",
    }),
    flag("tripCheck", "Trip question", "“Did you make the 7:30 ferry?” after a trip."),
    flag("rating", "Store rating", "The ask for a store rating."),
    flag("ratingDays", "Days before the rating ask", "Days of use before the ask for a store rating.", {
      builtIn: 5,
      value: 5,
      min: 1,
      max: 60,
    }),
    flag("ratingAlerts", "Alerts before the rating ask", "Leave alerts set before the ask for a store rating.", {
      builtIn: 3,
      value: 3,
      min: 1,
      max: 50,
    }),
  ],
  changes: [
    { at: "2027-01-04T09:12:08-08:00", name: "parking", from: null, to: false, by: "dashboard" },
    { at: "2027-01-03T18:40:31-08:00", name: "ratingDays", from: 9, to: null, by: "operator" },
  ],
};

export const advisories: Advisories = {
  advisories: [
    {
      id: "wb-sample",
      header: "Sample: the 5:20 PM from Alameda Seaplane leaves from Gate F.",
      status: "active",
      routes: ["R1"],
      terminals: [],
      activePeriods: [{ start: "2027-01-04T12:00:00-08:00", end: "2027-01-04T20:00:00-08:00" }],
    },
  ],
  invalid: 0,
};
export const pushes: Pushes = {
  sendingOn: true,
  pushes: [
    {
      source: "whenboat",
      id: "wb-sample",
      at: "2027-01-04T12:00:41-08:00",
      header: "Sample: the 5:20 PM from Alameda Seaplane leaves from Gate F.",
      routes: ["R1"],
      sound: false,
      apple: { accepted: 17, gone: 1, failed: 0 },
      androidTopics: { accepted: 1, failed: 0 },
    },
  ],
};

const NAMES: Record<UsageBy, string[]> = {
  feature: [
    "open",
    "on-my-way",
    "reminders",
    "route-alerts",
    "widget",
    "live-boats",
    "timetable",
    "directions",
    "location",
  ],
  platform: ["ios", "ipados", "macos", "android"],
  version: ["1.3.0"],
};
const DAY = 86_400_000;
const datesTo = (last: string, days: number) =>
  Array.from({ length: days }, (_, i) => new Date(Date.parse(last) - (days - 1 - i) * DAY).toISOString().slice(0, 10));
export function stores(days: number): Stores {
  const store = (name: StoreNumbers["store"], last: string, versions: [AppName, string, number, number][]) => {
    const dates = datesTo(last, days);
    const wave = (most: number, k: number) => dates.map((_, i) => Math.round((most * (4 + ((i * 5 + k) % 6))) / 9));
    return {
      store: name,
      readAt: "2027-01-04T09:40:12-08:00",
      error: null,
      since: "2026-12-05",
      dates,
      totals: [
        { app: "whenboat" as const, downloads: name === "apple" ? 214 : 71, updates: 160 },
        { app: "woodstock" as const, downloads: name === "apple" ? 38 : 12, updates: 20 },
      ],
      versions: versions.map(([app, version, d, u], k) => ({
        app,
        version,
        downloads: wave(d, k),
        updates: wave(u, k),
      })),
    };
  };
  return {
    stores: [
      store("apple", "2027-01-03", [
        ["whenboat", "1.3.0", 9, 14],
        ["whenboat", "1.2.0", 1, 2],
        ["woodstock", "1.3.0", 2, 1],
      ]),
      store("google", "2026-12-30", [
        ["whenboat", "20", 4, 6],
        ["whenboat", "16", 1, 0],
      ]),
    ],
    releases: [
      { app: "whenboat", track: "production", name: "1.3.0 (20)", builds: [20], state: "published" },
      { app: "whenboat", track: "alpha", name: "1.3.1 (21)", builds: [21], state: "in_review" },
      { app: "woodstock", track: "production", name: "1.3.0 (20)", builds: [20], state: "published" },
    ],
  };
}

/** A router's days: quiet ones, and today with one question it didn't answer. */
export function routers(days: number): Routers {
  const dates = datesTo("2027-01-04", days);
  const wave = (most: number, k: number) => dates.map((_, i) => Math.round((most * ((i * 5 + k) % 7)) / 6));
  const starts = wave(9, 3);
  return {
    dates,
    routers: [
      {
        environment: "staging",
        questions: {
          answered: wave(46, 3),
          cached: wave(31, 5),
          nothing: wave(3, 3),
          failed: dates.map((_, i) => (i === days - 1 ? 1 : 0)),
        },
        speeds: [250, 500, 1000, 3000, 10_000, null].map((underMs, i) => ({
          underMs,
          answers: [118, 31, 6, 24, 2, 1][i] ?? 0,
        })),
        container: {
          starts,
          failedStarts: dates.map(() => 0),
          averageStartMs: 2240,
          runningMs: starts.map((s) => s * 190_000),
          peakMemoryBytes: starts.map((s, i) => (s === 0 ? null : (610 + ((i * 23) % 90)) * 1_048_576)),
          memoryBytes: 1024 * 1_048_576,
        },
      },
    ],
  };
}

export function usage(days: number, by: UsageBy): Usage {
  const dates = datesTo("2027-01-04", days);
  const series = NAMES[by].map((name, k) => {
    const counts = dates.map((d, i) => {
      const weekend = [0, 6].includes(new Date(d).getUTCDay()) ? 0.45 : 1;
      return Math.round(
        weekend *
          (((by === "feature" ? [58, 22, 14, 3, 17, 34, 41, 8, 11] : [30, 4, 5, 19])[k] ?? 5) + ((i * 7 + k * 5) % 9)),
      );
    });
    return { name, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  if (by === "feature") {
    const counts = dates.map((d) => (d.endsWith("-01") ? 31 : Number(d.slice(8)) < 12 ? 12 : 2));
    series.push({ name: "open-month", counts, total: counts.reduce((a, b) => a + b, 0) });
  }
  return { timeZone: "America/Los_Angeles", by, dates, series };
}
