// The start of a page's preferences: what an older version stored for saved
// commutes is moved into the times to each terminal, the remembered trips
// and the rest, stored, and only then deleted.
// Rules: docs/domain/commute-model.md, "The old copy is deleted". On the
// board: docs/platforms/web.md, "Moving and deleting saved commutes".

import {
  LEGACY_SCHEMA,
  loadMigrated,
  type Migrated,
  type MigrationContext,
  PREFS_KEY,
  PREFS_SCHEMA,
  storedPrefs,
} from "./prefs";
import { LAST_KEY } from "./route";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";
import { ASKED_KEY, markForgotten, movedKeys, TRIPS_KEY, tripsForgotten } from "./trips";

/** An older version's saved commutes and browse minutes, in `wb:prefs`. */
const OLD_FIELDS = ["commutes", "defaultCommuteId", "browse"];
/** Its manual flip of the direction (a pick is `wb:pick` now). */
const OVERRIDE_KEY = "wb:override";

/**
 * The preferences as a page starts, and the storage it goes on with. A move
 * from saved commutes stores the ask, the trips and the last trip, then the
 * preferences in place of the old copy. While one of the first three doesn't
 * fit, the old settings stay whole and the next start does the move again;
 * until then the page's storage holds the rest.
 * Flow: docs/flows/trip.md#delete-what-an-older-version-stored
 */
export function startPrefs(kv: KV, ctx: MigrationContext, now: number): Migrated & { kv: KV } {
  const migrated = loadMigrated(kv, ctx);
  const { prefs, trip } = migrated;
  const owed = new Map<string, string>();
  if (trip) {
    for (const [k, v] of movedKeys(kv, trip, now)) owed.set(k, JSON.stringify(v));
    owed.set(PREFS_KEY, JSON.stringify(storedPrefs(prefs)));
  }
  const page = owing(kv, owed);
  forgetCommutes(kv);
  return { ...migrated, kv: page };
}

/**
 * Storage that stores what is `owed`, and tries what didn't fit again with
 * each later write or removal. The preferences end the move, so they wait
 * for the rest, with two exceptions. A setting the rider changes is stored
 * in any case, and the rest is then tried in the room the old copy leaves.
 * And once the rider forgets their trips only the old copy can bring them
 * back, so it goes first, or, when it can't, a mark says that they were
 * forgotten (`markForgotten`). The last trip that is owed goes with them.
 *
 * Meanwhile the page reads what is owed as if it were stored, except the
 * preferences, which another tab may have written. What another tab stored
 * is never written over, and nothing is owed any more once one has changed
 * the preferences (Reset, or its own move).
 */
function owing(kv: KV, owed: Map<string, string>): KV {
  /** What this page last saw or stored under each key: anything else there is another tab's. */
  const seen = new Map([...owed.keys()].map((k) => [k, kv.getItem(k)]));
  const owedValue = (k: string) => {
    if (kv.getItem(PREFS_KEY) !== seen.get(PREFS_KEY)) owed.clear();
    if (owed.has(k) && kv.getItem(k) !== seen.get(k)) owed.delete(k);
    return owed.get(k) ?? null;
  };
  const isOwed = (k: string) => owedValue(k) !== null;
  const store = (k: string) => {
    const v = owedValue(k);
    if (v === null) return;
    try {
      kv.setItem(k, v);
    } catch {
      return;
    }
    owed.delete(k);
    seen.set(k, v);
  };
  let forgotten = false;
  const settle = () => {
    forgotten = isOwed(PREFS_KEY) && (forgotten || tripsForgotten(kv));
    if (forgotten) {
      // Also when it was in another tab: that one's mark says so.
      owed.delete(TRIPS_KEY);
      owed.delete(LAST_KEY);
      store(PREFS_KEY);
      markForgotten(kv, isOwed(PREFS_KEY));
    } else if (isOwed(PREFS_KEY)) {
      store(ASKED_KEY);
      store(TRIPS_KEY);
      // The trips are worked out from the last trip stored until now, so that one stays until they are in.
      if (!owed.has(TRIPS_KEY)) store(LAST_KEY);
      if (owed.size === 1) store(PREFS_KEY);
      return;
    }
    for (const k of [...owed.keys()]) if (k !== PREFS_KEY) store(k);
  };
  settle();
  if (owed.size === 0) return kv;
  return {
    get length() {
      return kv.length;
    },
    key: (i) => kv.key(i),
    getItem: (k) => (k === PREFS_KEY ? null : owedValue(k)) ?? kv.getItem(k),
    setItem: (k, v) => {
      if (isOwed(k)) owed.set(k, v);
      settle();
      kv.setItem(k, v);
      owed.delete(k);
      seen.set(k, v);
      if (k === PREFS_KEY) settle();
    },
    removeItem: (k) => {
      if (k === PREFS_KEY) owed.clear();
      if (k === TRIPS_KEY) {
        forgotten = isOwed(PREFS_KEY);
        owed.delete(LAST_KEY);
      }
      owed.delete(k);
      kv.removeItem(k);
      seen.set(k, null);
      settle();
    },
  };
}

/**
 * Deletes the old copy from the stored preferences, and nothing else in
 * them. It goes by the fields, so one that a page of an older build writes
 * back goes too. Never before the move is stored (a schema above
 * LEGACY_SCHEMA says it is), never from a value this build can't read or a
 * newer build wrote.
 */
function forgetCommutes(kv: KV): void {
  const raw = readJSON(kv, PREFS_KEY);
  if (!isRecord(raw) || typeof raw.schema !== "number") return;
  if (raw.schema <= LEGACY_SCHEMA || raw.schema > PREFS_SCHEMA) return;
  kv.removeItem(OVERRIDE_KEY);
  if (!OLD_FIELDS.some((k) => k in raw)) return;
  writeJSON(kv, PREFS_KEY, Object.fromEntries(Object.entries(raw).filter(([k]) => !OLD_FIELDS.includes(k))));
}
