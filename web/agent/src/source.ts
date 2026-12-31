// Where an answer's timetable comes from. `liveSource` reads the public
// WhenBoat API: the same read-only, credential-free GETs the web board makes,
// carrying only the two terminal ids a question names. `snapshotSource`
// reads the timetable bundled with the CLI, the board's own last fallback,
// through the board's own `boardFromCache`; it has no realtime and no
// notices, and never invents either.
// Rules: docs/platforms/agents.md, "Architecture".

import type { PairTerminal } from "../../src/lib/engine/board";
import type { ParkingDoc } from "../../src/lib/engine/parking";
import { addDays, localDate } from "../../src/lib/engine/time";
import type { DepartureBoard } from "../../src/lib/engine/types";
import { boardFromCache, type CacheView, DEFAULT_TIME_ZONE } from "../../src/lib/client/cache";
import type { Terminal, TerminalCatalog } from "../../src/lib/client/contract";
import { withSnapshot, type Snapshot } from "../../src/lib/client/snapshot";
import { isParkingDoc } from "../../src/lib/client/parking";
import { isAlertsDoc } from "../../src/lib/client/advisories";

export type TerminalEntry = Terminal & { destinations?: string[] };

export interface AlertsInput {
  alerts: readonly unknown[];
  /** What the operator's alerts call suspended, as received. */
  suspensions?: unknown;
  /** When the list was confirmed; null if never. */
  fetchedAt: number | null;
}

export interface Source {
  kind: "live" | "bundled";
  /** Every terminal, and retired ids with the terminal that replaced them. */
  terminals(): Promise<TerminalEntry[]>;
  retired(): Promise<{ id: string; replacedBy: string | null }[]>;
  board(from: PairTerminal, to: PairTerminal, now: number): Promise<DepartureBoard>;
  alerts(): Promise<AlertsInput | null>;
  /** The region's parking, or null where it isn't served or can't be read. */
  parking(): Promise<ParkingDoc | null>;
}

export class SourceError extends Error {
  constructor(
    message: string,
    /** True when the API could not be reached at all, so a bundled timetable may answer. */
    readonly unreachable: boolean,
  ) {
    super(message);
  }
}

export const PRODUCTION_API = "https://api.whenboat.com";
const TIMEOUT_MS = 8_000;

export interface LiveOptions {
  region: string;
  apiBase?: string;
  fetch?: typeof fetch;
  /** Sent as User-Agent where the runtime allows it: a product name only. */
  userAgent?: string;
  /** The clock for `fetchedAt`; never read for anything else. */
  now: () => number;
}

export function liveSource(o: LiveOptions): Source {
  const base = (o.apiBase ?? PRODUCTION_API).replace(/\/+$/, "");
  const doFetch = o.fetch ?? fetch;
  const region = encodeURIComponent(o.region);
  let catalog: Promise<TerminalCatalog> | null = null;

  async function get<T>(path: string): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        headers: { accept: "application/json", ...(o.userAgent ? { "user-agent": o.userAgent } : {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new SourceError(`the WhenBoat API could not be reached (${String(err)})`, true);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new SourceError(body?.error?.message ?? `the WhenBoat API answered ${res.status}`, res.status >= 500);
    }
    let text: string;
    try {
      text = await res.text();
    } catch (err) {
      // The headers came but the body didn't: as unreachable as no answer.
      throw new SourceError(`the WhenBoat API could not be reached (${String(err)})`, true);
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new SourceError("the WhenBoat API answered with something that isn't JSON", false);
    }
  }

  // Shared while in flight or loaded; a failed load is forgotten, so the
  // next ask tries the API again.
  const loadCatalog = () =>
    (catalog ??= get<TerminalCatalog>(`/v1/regions/${region}/terminals`).catch((err: unknown) => {
      catalog = null;
      throw err;
    }));

  return {
    kind: "live",
    terminals: async () => (await loadCatalog()).terminals,
    retired: async () => (await loadCatalog()).retired,
    async board(from, to, now) {
      // From yesterday, like the board's own window: a boat after midnight
      // belongs to the earlier service date, and the boat you're on can
      // still be yesterday's.
      const q = new URLSearchParams({ from: from.id, to: to.id, days: "8" });
      q.set("date", addDays(localDate(now, DEFAULT_TIME_ZONE), -1));
      return get<DepartureBoard>(`/v1/regions/${region}/departures?${q.toString()}`);
    },
    async alerts() {
      try {
        const doc = await get<unknown>(`/v1/regions/${region}/alerts`);
        return isAlertsDoc(doc, o.region)
          ? { alerts: doc.alerts, suspensions: doc.suspensions, fetchedAt: o.now() }
          : null;
      } catch {
        // Notices are a banner only: without them the answer still stands.
        return null;
      }
    },
    async parking() {
      try {
        const doc = await get<unknown>(`/v1/regions/${region}/parking`);
        return isParkingDoc(doc) ? doc : null;
      } catch {
        return null;
      }
    },
  };
}

export function snapshotSource(snapshot: Snapshot): Source {
  const empty: CacheView = { manifest: null, versions: new Map(), getDay: () => null, realtime: null };
  const cache = withSnapshot(empty, snapshot);
  return {
    kind: "bundled",
    terminals: () => Promise.resolve(snapshot.terminals.terminals),
    retired: () => Promise.resolve(snapshot.terminals.retired),
    board: (from, to, now) => Promise.resolve(boardFromCache(cache, from, to, now, snapshot.region)),
    alerts: () => Promise.resolve(null),
    parking: () => Promise.resolve(null),
  };
}

/** Runs one whole ask against one Source. */
export type Asker = <T>(ask: (s: Source) => Promise<T>) => Promise<T>;

/** Every ask on `source`, with no fallback (the hosted server). */
export const only =
  (source: Source): Asker =>
  (ask) =>
    ask(source);

/**
 * The live API, or `fallback()` for any question asked while the API can't
 * be reached. One ask never mixes the two: a whole ask is retried on the
 * fallback (see cli.ts).
 */
export function withFallback(live: Source, fallback: () => Source | null): Asker {
  return async (ask) => {
    try {
      return await ask(live);
    } catch (err) {
      const b = err instanceof SourceError && err.unreachable ? fallback() : null;
      if (b) return ask(b);
      throw err;
    }
  };
}
