// The boat likely to run each sailing, for the timetable's Likely boat column
// (docs/flows/likely-boat.md). Kept in page memory only. A boat never changes
// an answer, a row's words or a reminder, so a failed request just leaves the
// column as it was until its names are too old to show.

/** One sailing of the API's `/boats`. */
export interface Boat {
  serviceDate: string;
  tripId: string;
  name: string;
  people: number | null;
  bikes: number | null;
}

export interface BoatsBody {
  sailings: Boat[];
}

/** How often the list is asked for while the timetable is on screen. */
export const BOATS_POLL_MS = 60_000;
/** Names older than this are dropped: boats get swapped. */
export const BOATS_MAX_AGE_MS = 15 * 60_000;

export interface BoatsDeps {
  /** One GET of `/boats`; null when it failed. */
  fetch: () => Promise<BoatsBody | null>;
  /** The timetable is on screen, and it is known to be real (never demo data). */
  allowed: () => boolean;
  /** The list changed or went stale: draw the rows again. */
  changed: () => void;
  now?: () => number;
}

const isBoat = (x: unknown): x is Boat => {
  const b = x as Partial<Boat> | null;
  const count = (n: unknown) => n === null || typeof n === "number";
  return (
    typeof b?.serviceDate === "string" &&
    typeof b.tripId === "string" &&
    typeof b.name === "string" &&
    b.name !== "" &&
    count(b.people) &&
    count(b.bikes)
  );
};

export function createBoats(deps: BoatsDeps) {
  const now = deps.now ?? Date.now;
  let boats = new Map<string, Boat>();
  let shown = "[]";
  let fetchedAt = -Infinity;
  let triedAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  const key = (s: { serviceDate: string; tripId: string }) => `${s.serviceDate}|${s.tripId}`;

  function keep(list: Boat[]) {
    const next = JSON.stringify(list);
    if (next === shown) return;
    shown = next;
    boats = new Map(list.map((b) => [key(b), b]));
    deps.changed();
  }

  /**
   * Asks for the list when it is due, then once a minute while allowed.
   *
   * Flow: docs/flows/likely-boat.md#ask-only-while-the-timetable-shows
   */
  function refresh() {
    clearTimeout(timer);
    if (now() - fetchedAt > BOATS_MAX_AGE_MS) keep([]);
    if (!deps.allowed()) return;
    const wait = triedAt + BOATS_POLL_MS - now();
    if (wait > 0 || inFlight) {
      timer = setTimeout(refresh, Math.max(wait, 1_000));
      return;
    }
    inFlight = true;
    triedAt = now();
    void deps
      .fetch()
      .catch(() => null)
      .then((body) => {
        inFlight = false;
        if (Array.isArray(body?.sailings)) {
          fetchedAt = now();
          keep(body.sailings.filter(isBoat));
        }
        refresh();
      });
  }

  return {
    refresh,
    stop: () => {
      clearTimeout(timer);
    },
    /** The boat likely to run a sailing, or null when none is known. */
    of: (s: { serviceDate: string; tripId: string }): Boat | null =>
      now() - fetchedAt > BOATS_MAX_AGE_MS ? null : (boats.get(key(s)) ?? null),
  };
}
