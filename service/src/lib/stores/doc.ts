// What the app stores report: downloads and updates by day and app version,
// and Google Play's releases (docs/operations.md "Store numbers"). Totals
// only: neither store's report holds anything about a person.

export const STORES_KEY = "state/stores.json";

/** The stores' ids of each app. */
export const APPS = [
  { app: "whenboat", appleId: "6843750387", androidPackage: "com.whenboat.app" },
  { app: "woodstock", appleId: "6843750368", androidPackage: "com.whenboat.woodstock" },
] as const;
export type AppName = (typeof APPS)[number]["app"];
export type StoreName = "apple" | "google";

export interface Count {
  app: AppName;
  /** Apple: the version, such as `1.3.0`. Google: the build number. */
  version: string;
  downloads: number;
  updates: number;
}
/** A date without a report is absent; a day without downloads is an empty list. */
export type Days = Record<string, Count[]>;

export interface Release {
  app: AppName;
  /** `production`, or a testing track. */
  track: string;
  name: string;
  builds: number[];
  state: string;
}

export interface StoreState {
  /** When the store last answered everything asked of it. Epoch ms. */
  readAt: number | null;
  error: string | null;
  days: Days;
}
export interface StoresDoc {
  schema: 1;
  apple: StoreState;
  google: StoreState & { releases: Release[] };
}

/** How a read of the stores went. `disabled`: no store has its keys. */
export type StoresRead = "disabled" | "ok" | "failed";
/** Has the stores read now, into the bucket. */
export interface StoreReader {
  read: () => Promise<StoresRead>;
}

export const emptyDoc = (): StoresDoc => ({
  schema: 1,
  apple: { readAt: null, error: null, days: {} },
  google: { readAt: null, error: null, days: {}, releases: [] },
});

/** Adds counts of the same app and version together, and leaves out the ones that are all zero. */
export function merged(counts: Count[]): Count[] {
  const by = new Map<string, Count>();
  for (const c of counts) {
    const key = `${c.app} ${c.version}`;
    const sum = by.get(key) ?? { ...c, downloads: 0, updates: 0 };
    sum.downloads += c.downloads;
    sum.updates += c.updates;
    by.set(key, sum);
  }
  return [...by.values()].filter((c) => c.downloads !== 0 || c.updates !== 0);
}

/** The rows of a table with a header line, each as column name to text. */
export function rows(text: string, separator: "\t" | ","): Record<string, string>[] {
  const [head, ...lines] = text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => l.split(separator).map((v) => v.trim()));
  if (!head) return [];
  return lines.map((l) => Object.fromEntries(head.map((name, i) => [name, l[i] ?? ""])));
}

/** A row's column. A report without it has changed, and is refused rather than read as zero. */
export function column(row: Record<string, string>, name: string): string {
  const v = row[name];
  if (v === undefined) throw new Error(`the report has no "${name}" column`);
  return v;
}
export function count(row: Record<string, string>, name: string): number {
  const v = column(row, name);
  const n = Number(v);
  if (v === "" || !Number.isFinite(n)) throw new Error(`"${name}" isn't a number`);
  return n;
}
