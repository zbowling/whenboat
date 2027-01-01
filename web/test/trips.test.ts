// The device file of the commute model on the web board (client/trips.ts):
// `wb:trips`, `wb:pick` and `wb:asked` in this browser's localStorage, the
// words `Trips WhenBoat remembers` shows, and what the file may never hold.
// Expectations are docs/domain/commute-model.md's ("Trip memory", "Stored
// shape", "Privacy"), never the implementation's.
import { describe, expect, it } from "vitest";
import { type Entry, forgetTrips, recordLook, TRIP, type TripPick } from "../src/lib/engine/trip";
import { defaultPrefs, PREFS_KEY, resetPrefs, savePrefs } from "../src/lib/client/prefs";
import { loadLastRoute, saveLastRoute } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import {
  ASKED_KEY,
  dayHeading,
  entryWords,
  forgetDevice,
  HINT_KEY,
  hintShows,
  keepEstimates,
  loadAsked,
  loadHint,
  loadPick,
  loadTrips,
  markEstimates,
  PICK_KEY,
  saveHint,
  pickWords,
  saveAsked,
  savePick,
  saveTrips,
  TRIPS_KEY,
  TRIPS_TABLE_KEY,
} from "../src/lib/client/trips";

const TZ = "America/Los_Angeles";
const S = "alameda-seaplane";
const F = "sf-ferry-building";
const NAMES: Record<string, string> = { [S]: "Alameda Seaplane", [F]: "San Francisco" };
const name = (id: string) => NAMES[id] ?? id;
const at = (iso: string) => Date.parse(iso);

const entry = (over: Partial<Entry> = {}): Entry => ({
  date: "2026-12-07",
  near: S,
  from: S,
  to: F,
  firstAt: 6 * 60 + 45,
  lastAt: 7 * 60 + 30,
  boatAt: 7 * 60 + 15,
  picked: false,
  guessed: false,
  est: { mode: "walk", hi: 12, floor: 9 },
  seeded: false,
  ...over,
});

describe("wb:trips", () => {
  it("round trip: what recordLook gives is what the next load reads", () => {
    const kv = new MemoryKV();
    expect(loadTrips(kv)).toEqual([]);
    let memory: Entry[] = [];
    memory = recordLook(
      memory,
      {
        near: S,
        from: S,
        to: F,
        picked: false,
        guessed: false,
        boatAt: at("2026-12-07T07:15:00-08:00"),
        est: { mode: "walk", hi: 12, floor: 9 },
      },
      at("2026-12-07T06:52:10-08:00"),
      TZ,
    );
    memory = recordLook(
      memory,
      { near: F, from: F, to: S, picked: true, guessed: false, boatAt: at("2026-12-07T17:20:00-08:00"), est: null },
      at("2026-12-07T16:48:00-08:00"),
      TZ,
    );
    expect(saveTrips(kv, memory)).toBe(true);
    expect(loadTrips(kv)).toEqual(memory);
    // Times are rounded: the look down to 15 minutes, the boat up.
    expect(loadTrips(kv)[0]).toMatchObject({ date: "2026-12-07", firstAt: 6 * 60 + 45, boatAt: 7 * 60 + 15 });
  });
  it("holds only what the page lists: never a position, an accuracy, a distance, a fix's time, a speed or a sailing id", () => {
    const kv = new MemoryKV();
    saveTrips(kv, [entry()]);
    const stored = JSON.parse(kv.getItem(TRIPS_KEY)!);
    expect(Object.keys(stored[0]).sort()).toEqual(
      ["boatAt", "date", "est", "firstAt", "from", "guessed", "lastAt", "near", "picked", "seeded", "to"].sort(),
    );
    expect(Object.keys(stored[0].est).sort()).toEqual(["floor", "hi", "mode"]);
    expect(kv.getItem(TRIPS_KEY)).not.toMatch(/lat|lon|accuracy|speed|observedAt|sailing/i);
  });
  it("a value this build can't read is dropped entry by entry, never thrown on", () => {
    const kv = new MemoryKV();
    for (const junk of ["", "{", "null", "7", '"x"', "{}"]) {
      kv.setItem(TRIPS_KEY, junk);
      expect(loadTrips(kv)).toEqual([]);
    }
    kv.setItem(
      TRIPS_KEY,
      JSON.stringify([
        entry(),
        null,
        "x",
        { ...entry(), from: "Bad Slug" },
        { ...entry(), to: S }, // from = to
        { ...entry(), date: "yesterday" },
        { ...entry(), firstAt: -5 },
        {
          ...entry(),
          latitude: 37.8,
          longitude: -122.3,
          near: 42,
          est: { mode: "swim", hi: 4, floor: 1 },
          boatAt: "soon",
        },
      ]),
    );
    const read = loadTrips(kv);
    expect(read).toHaveLength(2);
    expect(read[0]).toEqual(entry());
    // An unknown field is never carried along; unreadable parts become "not known".
    expect(read[1]).toEqual(entry({ near: null, est: null, boatAt: null }));
    expect("latitude" in read[1]!).toBe(false);
  });
  it('an estimate by bike is kept as a bike (travel-time.md "Bike"), so the usual time can learn from it', () => {
    const kv = new MemoryKV();
    const bike = entry({ est: { mode: "bike", hi: 16, floor: 6 } });
    expect(saveTrips(kv, [bike])).toBe(true);
    expect(loadTrips(kv)).toEqual([bike]);
  });
  it("keeps at most the engine's cap, the most recent", () => {
    const kv = new MemoryKV();
    const many = Array.from({ length: TRIP.memoryMaxEntries + 5 }, (_, i) => entry({ firstAt: 0, lastAt: i % 1440 }));
    saveTrips(kv, many);
    const read = loadTrips(kv);
    expect(read).toHaveLength(TRIP.memoryMaxEntries);
    expect(read.at(-1)).toEqual(many.at(-1));
  });
});

describe("a new travel table and the learned usual time (wb:tripsTable)", () => {
  it("drops the trips' estimates once per table, keeping the trips", () => {
    const kv = new MemoryKV();
    saveTrips(kv, [entry({ est: { mode: "drive", hi: 28, floor: 10 } })]);
    // A browser with no table kept counts as a change.
    expect(keepEstimates(kv, "tt-new")).toEqual([entry({ est: null })]);
    expect(loadTrips(kv)).toEqual([entry({ est: null })]);
    expect(kv.getItem(TRIPS_TABLE_KEY)).toBe('"tt-new"');
    // The same table again changes nothing: a look recorded since keeps its estimate.
    saveTrips(kv, [entry()]);
    expect(keepEstimates(kv, "tt-new")).toBeNull();
    expect(loadTrips(kv)).toEqual([entry()]);
    // A memory with no estimate has nothing to clear: nothing is written.
    const empty = new MemoryKV();
    expect(keepEstimates(empty, "tt-new")).toBeNull();
    expect(empty.getItem(TRIPS_KEY)).toBeNull();
    expect(empty.getItem(TRIPS_TABLE_KEY)).toBeNull();
    // A look recorded with an estimate marks its table, so the next load keeps it.
    markEstimates(empty, "tt-new");
    saveTrips(empty, [entry()]);
    expect(keepEstimates(empty, "tt-new")).toBeNull();
  });
});

describe("wb:pick and wb:asked", () => {
  const pick: TripPick = { from: F, to: S, setAt: 1000, lastShownAt: 2000, at: [F] };
  it("round trip; null erases the pick, so a lapsed one leaves nothing behind", () => {
    const kv = new MemoryKV();
    expect(loadPick(kv)).toBeNull();
    savePick(kv, pick);
    expect(loadPick(kv)).toEqual(pick);
    savePick(kv, null);
    expect(kv.getItem(PICK_KEY)).toBeNull();
  });
  it("an unreadable pick is no pick", () => {
    const kv = new MemoryKV();
    for (const x of [null, 4, {}, { ...pick, to: F }, { ...pick, setAt: "now" }, { ...pick, from: "Bad Slug" }]) {
      kv.setItem(PICK_KEY, JSON.stringify(x));
      expect(loadPick(kv)).toBeNull();
    }
    kv.setItem(PICK_KEY, JSON.stringify({ ...pick, at: [F, 7, "Bad Slug"], extra: 1 }));
    expect(loadPick(kv)).toEqual(pick);
  });
  it("the ask: recorded once, with only when", () => {
    const kv = new MemoryKV();
    expect(loadAsked(kv)).toBeNull();
    saveAsked(kv, 1234);
    expect(loadAsked(kv)).toBe(1234);
    expect(JSON.parse(kv.getItem(ASKED_KEY)!)).toEqual({ askedAt: 1234 });
    kv.setItem(ASKED_KEY, '"yes"');
    expect(loadAsked(kv)).toBeNull();
  });
});

describe("forgetting", () => {
  const filled = () => {
    const kv = new MemoryKV();
    savePrefs(kv, {
      ...defaultPrefs(),
      useLocation: true,
      pace: "quick",
      terminals: { [F]: { typedMinutes: 15, ownTime: false } },
    });
    saveTrips(kv, [entry()]);
    savePick(kv, { from: F, to: S, setAt: 1, lastShownAt: 2, at: [] });
    saveAsked(kv, 5);
    return kv;
  };
  it("`Forget my trips` erases the memory, the pick and the last trip picked, and nothing else", () => {
    const kv = filled();
    saveLastRoute(kv, { from: F, to: S });
    expect(forgetTrips()).toEqual([]);
    forgetDevice(kv, kv);
    expect(kv.getItem(TRIPS_KEY)).toBeNull();
    expect(kv.getItem(PICK_KEY)).toBeNull();
    expect(loadLastRoute(kv)).toBeNull();
    // The settings and the record of the ask stay: forgetting trips isn't a reset.
    expect(loadAsked(kv)).toBe(5);
    expect(JSON.parse(kv.getItem(PREFS_KEY)!)).toMatchObject({ useLocation: true, pace: "quick" });
  });
  it("Reset removes every key: the next visit is a first visit", () => {
    const kv = filled();
    expect(resetPrefs(kv)).toEqual(defaultPrefs());
    expect(kv.length).toBe(0);
  });
});

describe("the list's words: every stored field, in words", () => {
  it("a look with everything", () => {
    expect(entryWords(entry({ picked: true }), name, TZ, "h12")).toEqual({
      title: "Alameda Seaplane → San Francisco",
      detail: "6:45 to 7:30 AM · boat around 7:15 AM · nearest Alameda Seaplane · 12 min walk away · you picked this",
      spoken:
        "Alameda Seaplane to San Francisco, 6:45 to 7:30 AM, boat around 7:15 AM, nearest Alameda Seaplane, 12 minute walk away, you picked this.",
    });
  });
  it("by bike, the engine's word: `bike ride`", () => {
    const w = entryWords(entry({ est: { mode: "bike", hi: 16, floor: 6 } }), name, TZ, "h12");
    expect(w.detail).toBe("6:45 to 7:30 AM · boat around 7:15 AM · nearest Alameda Seaplane · 16 min bike ride away");
    expect(w.spoken).toBe(
      "Alameda Seaplane to San Francisco, 6:45 to 7:30 AM, boat around 7:15 AM, nearest Alameda Seaplane, 16 minute bike ride away.",
    );
  });
  it("only the parts an entry has; 24-hour times when the rider chose them", () => {
    const bare = entry({
      firstAt: 17 * 60 + 45,
      lastAt: 17 * 60 + 45,
      boatAt: null,
      near: null,
      est: null,
      seeded: true,
    });
    expect(entryWords(bare, name, TZ, "h12").detail).toBe("around 5:45 PM · from your old commute");
    expect(entryWords(bare, name, TZ, "h24").detail).toBe("around 17:45 · from your old commute");
    expect(entryWords(entry({ guessed: true, est: null }), name, TZ, "h12").detail).toMatch(/WhenBoat’s guess$/);
    // A look that crosses noon keeps both day periods.
    expect(
      entryWords(
        entry({ firstAt: 11 * 60 + 45, lastAt: 12 * 60 + 15, boatAt: null, near: null, est: null }),
        name,
        TZ,
        "h12",
      ).detail,
    ).toBe("11:45 AM to 12:15 PM");
  });
  it("Spanish puts the time's own article before each time: hacia la 1:00, barco hacia las 5:20", () => {
    const one = entry({ firstAt: 13 * 60, lastAt: 13 * 60, boatAt: 17 * 60 + 20, near: null, est: null });
    expect(entryWords(one, name, TZ, "h12", "es").detail).toBe("hacia la 1:00 p. m. · barco hacia las 5:20 p. m.");
    expect(entryWords(one, name, TZ, "h24", "es").detail).toBe("hacia las 13:00 · barco hacia las 17:20");
    const night = entry({ firstAt: 60, lastAt: 60, boatAt: 80, near: null, est: null });
    expect(entryWords(night, name, TZ, "h24", "es").detail).toBe("hacia la 01:00 · barco hacia la 01:20");
    const pick = { from: F, to: S, setAt: at("2026-12-07T13:00:00-08:00"), lastShownAt: 0, at: [F] };
    expect(pickWords(pick, name, TZ, "h12", "es").detail.startsWith("tu elección a la 1:00 p. m. · ")).toBe(true);
  });
  it("a terminal the catalog no longer names reads as stored", () => {
    expect(entryWords(entry({ from: "old-dock", near: null, est: null, boatAt: null }), name, TZ, "h12").title).toBe(
      "old-dock → San Francisco",
    );
  });
  it("day headings", () => {
    expect(dayHeading("2026-12-07", "2026-12-07", TZ)).toBe("Today");
    expect(dayHeading("2026-12-06", "2026-12-07", TZ)).toBe("Yesterday");
    expect(dayHeading("2026-12-04", "2026-12-07", TZ)).toBe("Friday, December 4");
    // Across the autumn clock change, yesterday is still yesterday.
    expect(dayHeading("2026-11-01", "2026-11-02", TZ)).toBe("Yesterday");
    expect(dayHeading("2026-10-31", "2026-11-01", TZ)).toBe("Yesterday");
  });
  it("the pick is device data too, so the list names it", () => {
    const w = pickWords(
      { from: F, to: S, setAt: at("2026-12-07T16:48:00-08:00"), lastShownAt: 0, at: [F] },
      name,
      TZ,
      "h12",
    );
    expect(w.title).toBe("San Francisco → Alameda Seaplane");
    expect(w.detail).toBe("your choice at 4:48 PM · picked near San Francisco · kept for 2 hours after you last look");
  });
});

describe("`Not your trip? Tap to change.` (wb:hint)", () => {
  const real = [{ seeded: false }];
  const seeded = [{ seeded: true }];
  const fresh = { visits: 0, done: false };
  it("shows only under a trip the board picked itself: located, or from real trips", () => {
    expect(hintShows({ source: "near", memory: [], hint: fresh })).toBe(true);
    expect(hintShows({ source: "trip", memory: real, hint: fresh })).toBe(true);
    expect(hintShows({ source: "return", memory: real, hint: fresh })).toBe(true);
    // The rider's own pick, and a seed or migrated entries alone, never.
    expect(hintShows({ source: "pick", memory: real, hint: fresh })).toBe(false);
    expect(hintShows({ source: "seed", memory: seeded, hint: fresh })).toBe(false);
    expect(hintShows({ source: null, memory: real, hint: fresh })).toBe(false);
  });
  it("goes after the third visit it showed on, or the first use of the picker, and never returns", () => {
    expect(hintShows({ source: "near", memory: [], hint: { visits: 2, done: false } })).toBe(true);
    expect(hintShows({ source: "near", memory: [], hint: { visits: 3, done: false } })).toBe(false);
    expect(hintShows({ source: "near", memory: [], hint: { visits: 0, done: true } })).toBe(false);
  });
  it("stores two numbers and reads anything else tolerantly", () => {
    const kv = new MemoryKV();
    expect(loadHint(kv)).toEqual(fresh);
    saveHint(kv, { visits: 2, done: true });
    expect(JSON.parse(kv.getItem(HINT_KEY)!)).toEqual({ visits: 2, done: true });
    expect(loadHint(kv)).toEqual({ visits: 2, done: true });
    kv.setItem(HINT_KEY, JSON.stringify({ visits: "x", done: "yes" }));
    expect(loadHint(kv)).toEqual(fresh);
    kv.setItem(HINT_KEY, JSON.stringify({ visits: 99 }));
    expect(loadHint(kv).visits).toBe(3);
  });
});
