// The admin API's store numbers, from what the ingest Worker last read
// (ingest/stores.ts). The stores' keys are on that Worker, never here.

import { badRequest, unavailable } from "../api/http.ts";
import {
  emptyDoc,
  STORES_KEY,
  type StoreReader,
  type StoresDoc,
  type StoreName,
  type StoreState,
} from "../lib/stores/doc.ts";
import { getJSON, type ObjectStore } from "../lib/store/types.ts";
import { addDays } from "../lib/time.ts";

const MAX_DAYS = 90;
const DEFAULT_DAYS = 28;

function daysAsked(url: URL): number {
  const options = [...url.searchParams];
  if (options.length === 0) return DEFAULT_DAYS;
  const [[name, value]] = options as [[string, string]];
  const days = name === "days" && options.length === 1 && /^\d{1,2}$/.test(value) ? Number(value) : 0;
  if (days < 1 || days > MAX_DAYS) throw badRequest(`the only option is days, from 1 to ${MAX_DAYS}`);
  return days;
}

/** `readFirst` has the stores read again before answering. A store that fails says why in its `error`. */
export async function storeNumbers(
  deps: { objects: ObjectStore; stores?: StoreReader },
  url: URL,
  { readFirst = false } = {},
) {
  const days = daysAsked(url);
  if (readFirst && (!deps.stores || (await deps.stores.read()) === "disabled"))
    throw unavailable("no store's report keys are set here");
  const doc = (await getJSON<StoresDoc>(deps.objects, STORES_KEY))?.value ?? emptyDoc();
  const store = (name: StoreName, state: StoreState) => {
    const held = Object.keys(state.days).sort();
    const last = held.at(-1);
    const dates = last ? Array.from({ length: days }, (_, i) => addDays(last, i - days + 1)) : [];
    const totals = new Map<string, { app: string; downloads: number; updates: number }>();
    const series = new Map<string, { app: string; version: string; downloads: number[]; updates: number[] }>();
    for (const date of held)
      for (const c of state.days[date] ?? []) {
        const total = totals.get(c.app) ?? { app: c.app, downloads: 0, updates: 0 };
        total.downloads += c.downloads;
        total.updates += c.updates;
        totals.set(c.app, total);
        const i = dates.indexOf(date);
        if (i < 0) continue;
        const key = `${c.app} ${c.version}`;
        const s = series.get(key) ?? {
          app: c.app,
          version: c.version,
          downloads: dates.map(() => 0),
          updates: dates.map(() => 0),
        };
        s.downloads[i] = c.downloads;
        s.updates[i] = c.updates;
        series.set(key, s);
      }
    return {
      store: name,
      readAt: state.readAt === null ? null : new Date(state.readAt).toISOString(),
      error: state.error,
      since: held[0] ?? null,
      dates,
      totals: [...totals.values()],
      versions: [...series.values()],
    };
  };
  return { stores: [store("apple", doc.apple), store("google", doc.google)], releases: doc.google.releases };
}
