// What the stores' counts say (docs/operations.md "Store numbers").
import type { AppName, Release, StoreNumbers, Stores } from "./api";

export const APP_NAMES: Record<AppName, string> = { whenboat: "WhenBoat", woodstock: "Woodstock" };
export const STORE_NAMES: Record<StoreNumbers["store"], string> = { apple: "App Store", google: "Google Play" };

const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

/** Each app's downloads by day, its versions added together. */
export function downloadsByApp(store: StoreNumbers): { app: AppName; counts: number[]; total: number }[] {
  return (Object.keys(APP_NAMES) as AppName[]).flatMap((app) => {
    const own = store.versions.filter((v) => v.app === app);
    if (own.length === 0) return [];
    const counts = store.dates.map((_, i) => sum(own.map((v) => v.downloads[i] ?? 0)));
    return [{ app, counts, total: sum(counts) }];
  });
}

/** Each version's downloads and updates over the days asked for, the most first. */
export const versionTotals = (store: StoreNumbers) =>
  store.versions
    .map((v) => ({ app: v.app, version: v.version, downloads: sum(v.downloads), updates: sum(v.updates) }))
    .sort((a, b) => b.downloads + b.updates - (a.downloads + a.updates));

/** Google counts by build number; a release that holds the build gives it a name. */
export const versionName = (store: StoreNumbers["store"], app: AppName, version: string, releases: Release[]) =>
  store === "apple"
    ? version
    : (releases.find((r) => r.app === app && r.name !== "" && r.builds.includes(Number(version)))?.name ??
      `build ${version}`);

export interface Rate {
  percent: number;
  downloads: number;
  /** The first day either store has a report for. */
  since: string;
}
/**
 * Devices sharing this month against every download the stores have reported,
 * of both apps: the counts can't tell the two apart. Null until both stores
 * have reported, because one store alone would make the rate too high.
 */
export function sharingRate(month: number | null, { stores }: Stores): Rate | null {
  const sinces = stores.flatMap((s) => s.since ?? []).sort();
  const downloads = sum(stores.flatMap((s) => s.totals.map((t) => t.downloads)));
  const [since] = sinces;
  if (month === null || !since || sinces.length < 2 || downloads <= 0) return null;
  return { percent: Math.min(100, (100 * month) / downloads), downloads, since };
}
