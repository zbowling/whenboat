// What the dashboard reads and writes: the admin API's answers
// (service/contracts/admin.yaml), through this site's Worker at /api.
// Rules: docs/platforms/admin.md (the API: docs/operations.md, "Admin API").

export type FlagValue = boolean | number;

export interface Flag {
  name: string;
  title: string;
  what: string;
  builtIn: FlagValue;
  min?: number;
  max?: number;
  /** What the apps use: the switch, else the published pack's value, else the built-in one. */
  value: FlagValue;
  setBy: "app" | "pack" | "admin";
}
export interface FlagChange {
  at: string;
  name: string;
  /** Null: no switch set. */
  from: FlagValue | null;
  to: FlagValue | null;
  /** The name of the key that made it. */
  by: string;
}
export interface Flags {
  /** Null: nothing published yet. */
  revision: number | null;
  flags: Flag[];
  changes: FlagChange[];
}

export interface Status {
  region: string;
  environment: string;
  timeZone: string;
  timetable: {
    version: string;
    publishedAt: string;
    coverageEnd: string | null;
    operators: { id: string; name: string; coverageEnd: string | null }[];
  } | null;
  ingest: {
    consecutiveFailures: number;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  liveTimes: { status: "fresh" | "stale" | "unavailable" | "none"; observedAt: string | null } | null;
  routeAlerts: { sendingOn: boolean; appleDevices: { whenboat: number; woodstock: number } };
  packs: { name: "bay" | "region" | "app"; revision: number | null }[];
}

export interface Push {
  source: "operator" | "whenboat";
  id: string;
  at: string;
  header: string;
  routes: string[];
  sound: boolean;
  apple: { accepted: number; gone: number; failed: number };
  androidTopics: { accepted: number; failed: number };
}
export interface Pushes {
  sendingOn: boolean;
  pushes: Push[];
}
export interface Advisories {
  advisories: {
    id: string;
    header: string;
    status: "active" | "upcoming" | "ended";
    routes: string[];
    terminals: string[];
    activePeriods: { start: string; end: string | null }[];
  }[];
  invalid: number;
}

export type UsageBy = "feature" | "platform" | "version";
export interface Usage {
  timeZone: string;
  by: UsageBy;
  /** Days, oldest first; the last one isn't over. */
  dates: string[];
  series: { name: string; total: number; counts: number[] }[];
}

export type AppName = "whenboat" | "woodstock";
export interface StoreNumbers {
  store: "apple" | "google";
  readAt: string | null;
  /** Why the last read failed. */
  error: string | null;
  /** The first day with a report. */
  since: string | null;
  /** The days asked for, up to the last one reported. */
  dates: string[];
  /** Every day since `since`. */
  totals: { app: AppName; downloads: number; updates: number }[];
  versions: { app: AppName; version: string; downloads: number[]; updates: number[] }[];
}
export interface Release {
  app: AppName;
  track: string;
  name: string;
  builds: number[];
  state: string;
}
export interface Stores {
  stores: StoreNumbers[];
  /** Google Play's. */
  releases: Release[];
}

/** One travel time router (service/src/lib/router/use.ts). A list by day has one entry for each date. */
export interface Router {
  environment: string;
  questions: Record<"answered" | "nothing" | "cached" | "failed", number[]>;
  /** The router's answers by how long each took. Null: the slowest group, with no limit. */
  speeds: { underMs: number | null; answers: number }[];
  container: {
    starts: number[];
    failedStarts: number[];
    averageStartMs: number | null;
    runningMs: number[];
    peakMemoryBytes: (number | null)[];
    memoryBytes: number | null;
  };
}
export interface Routers {
  dates: string[];
  routers: Router[];
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Longer than the Worker waits for the admin API. */
const TIMEOUT_MS = 20_000;
const POST_TIMEOUT_MS = 70_000;

/** One request to the admin API. Throws an ApiError with the API's own message. */
export async function ask<T>(path: string, init?: { method: "PUT" | "POST"; body?: unknown }): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    ...(init ? { method: init.method, body: JSON.stringify(init.body) } : {}),
    headers: { Accept: "application/json", ...(init ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(init?.method === "POST" ? POST_TIMEOUT_MS : TIMEOUT_MS),
  }).catch(() => {
    throw new ApiError(0, "No answer from the dashboard’s server.");
  });
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error?.message ?? `The API answered ${res.status}.`);
  return body as T;
}

/** The feature names of the usage counts (docs/flows/sharing.md), in words. */
export const FEATURE_NAMES: Record<string, string> = {
  open: "App opened",
  "open-month": "First open of the month",
  "on-my-way": "On my way",
  reminders: "Reminders",
  "route-alerts": "Route alerts",
  widget: "Widget",
  "live-boats": "Live boats",
  timetable: "Timetable",
  directions: "Directions",
  location: "Location",
  ios: "iPhone",
  ipados: "iPad",
  macos: "Mac",
  android: "Android",
};
