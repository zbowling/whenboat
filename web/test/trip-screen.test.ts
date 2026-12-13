// The trip on screen, from what a browser has stored: the board's storage
// (prefs.ts, trips.ts, route.ts) joined to the engine's `chooseTrip`, as
// main.ts joins them. Each case is a situation docs/domain/commute-model.md
// names ("Precedence", "Without a located terminal", "A manual pick",
// "Ambiguous, on the boat, far away", section 8's "What a migrated rider
// sees"); the expected trip is that page's, never the implementation's.
import { describe, expect, it } from "vitest";
import { tripBoard } from "../src/lib/engine/commute";
import type { Located } from "../src/lib/engine/near";
import { parseInstant } from "../src/lib/engine/time";
import {
  chooseTrip,
  type ChooseTripInput,
  pickTrip,
  recordLook,
  settlePick,
  tripAnnouncement,
  type TripCatalog,
} from "../src/lib/engine/trip";
import { boardFromCache, DataCache } from "../src/lib/client/cache";
import { loadMigrated, PREFS_KEY, savePrefs } from "../src/lib/client/prefs";
import { loadLastRoute, saveLastRoute } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import { applyMigration, loadPick, loadTrips, savePick, saveTrips } from "../src/lib/client/trips";
import { catalog as mockCatalog, COMMUTE_PREFS, dayFile, manifest, T0 } from "../e2e/support/mock-data";

const TZ = "America/Los_Angeles";
const S = "alameda-seaplane";
const F = "sf-ferry-building";
const at = (hhmm: string, date = "2026-12-07") => parseInstant(`${date}T${hhmm}:00-08:00`);

// The timetable in hand: Monday 2026-12-07 and Wednesday 12-09 have service, Tuesday 12-08 has none.
const cache = new DataCache(new MemoryKV());
const m = manifest();
cache.setManifest(m, '"m1"', parseInstant(T0));
for (const d of ["2026-12-07", "2026-12-08", "2026-12-09"]) cache.putDay(m.schedule.version, d, dayFile(d)!);
const view = {
  manifest: m,
  versions: cache.versions(),
  getDay: (v: string, d: string) => cache.getDay(v, d),
  realtime: null,
};
const terminals = mockCatalog().terminals;
const CATALOG: TripCatalog = {
  terminals: terminals.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName })),
  pairs: terminals.flatMap((t) => (t.destinations ?? []).map((to) => ({ from: t.id, to }))),
  replacedBy: {},
};
const ref = (id: string) => CATALOG.terminals.find((t) => t.id === id)!;

/** What main.ts does at boot and on a show: migrate once, then choose from what is stored. */
function screen(kv: MemoryKV, now: number, located: Located | null = null) {
  const migrated = loadMigrated(kv, { lastRoute: loadLastRoute(kv), replacedBy: {}, today: "2026-12-07" });
  if (migrated.trip) applyMigration(kv, migrated.trip, now);
  if (migrated.trip) savePrefs(kv, migrated.prefs);
  const pick = settlePick(loadPick(kv), located, now);
  savePick(kv, pick);
  const input: ChooseTripInput = {
    catalog: CATALOG,
    boards: CATALOG.pairs.map((p) => tripBoard(boardFromCache(view, ref(p.from), ref(p.to), now, "sfbay"))),
    timeZone: TZ,
    now,
    trip: null,
    pick,
    located,
    memory: loadTrips(kv),
    seed: loadLastRoute(kv),
  };
  const choice = chooseTrip(input);
  if (choice.source === "pick" && pick) savePick(kv, { ...pick, lastShownAt: now });
  return { choice, input, trip: choice.from && choice.to ? `${choice.from} > ${choice.to}` : null };
}
const migratedCommute = () => {
  const kv = new MemoryKV();
  kv.setItem(PREFS_KEY, JSON.stringify(COMMUTE_PREFS));
  return kv;
};
const AT = (terminal: string): Located => ({
  terminal,
  candidates: [],
  confirmed: true,
  demo: { table: false, location: false },
});

describe("no location (off, refused, approximate, no fix, far away)", () => {
  it("a first visit with nothing stored: no trip, so the board says `Choose your route`", () => {
    const r = screen(new MemoryKV(), at("16:48"));
    expect(r.choice).toMatchObject({ from: null, to: null, source: "none", caption: null });
  });
  it("a terminal picked in the fallback (the seed) and no memory yet: that trip as it is, at any hour", () => {
    for (const hhmm of ["06:30", "12:30", "16:48", "23:30"]) {
      const kv = new MemoryKV();
      saveLastRoute(kv, { from: F, to: S });
      const r = screen(kv, at(hhmm));
      expect(r.trip, hhmm).toBe(`${F} > ${S}`);
      expect(r.choice.caption, hhmm).toBeNull();
    }
  });
  it("a migrated commute on the day of the update: out in the morning, back from noon, out again after the last boat", () => {
    // Home is Alameda Seaplane and work is San Francisco; the old windows were 06:30–10:00 and 16:00–19:30.
    expect(screen(migratedCommute(), at("07:30")).trip).toBe(`${S} > ${F}`);
    expect(screen(migratedCommute(), at("11:59")).trip).toBe(`${S} > ${F}`);
    // Noon, not the old 4 PM window: the page's "the direction now follows the seeded memory".
    expect(screen(migratedCommute(), at("12:00")).trip).toBe(`${F} > ${S}`);
    expect(screen(migratedCommute(), at("16:48")).trip).toBe(`${F} > ${S}`);
    // Never before 8 PM, and the last boat home has long gone by 11:30: tomorrow's first trip.
    expect(screen(migratedCommute(), at("19:59")).trip).toBe(`${F} > ${S}`);
    expect(screen(migratedCommute(), at("23:30")).trip).toBe(`${S} > ${F}`);
    // No caption: nothing was picked and nothing located.
    expect(screen(migratedCommute(), at("16:48")).choice).toMatchObject({ caption: null, guessed: false });
  });
  it("a look this morning turns into the way back two hours later (or when that boat has left)", () => {
    const kv = migratedCommute();
    screen(kv, at("07:00"));
    const look = { near: null, from: S, to: F, picked: false, guessed: false, est: null };
    saveTrips(kv, recordLook(loadTrips(kv), { ...look, boatAt: at("07:30") }, at("07:00"), TZ));
    expect(screen(kv, at("08:59")).choice).toMatchObject({ from: S, to: F, source: "recent" });
    const back = screen(kv, at("09:00")).choice;
    expect(back).toMatchObject({ from: F, to: S, source: "return", caption: "YOUR WAY BACK" });
    expect(back.spokenCaption).toBe("Your way back");
    // The same morning, shown a boat at 10:15: no turn before it has left.
    const late = migratedCommute();
    screen(late, at("07:00"));
    saveTrips(late, recordLook(loadTrips(late), { ...look, boatAt: at("10:15") }, at("07:00"), TZ));
    expect(screen(late, at("10:14")).trip).toBe(`${S} > ${F}`);
    expect(screen(late, at("10:15")).trip).toBe(`${F} > ${S}`);
  });
});

describe("a manual pick always wins", () => {
  it("a flip is a pick at once, with no caption, stays while the rider keeps coming back, and lapses two hours after the last look", () => {
    const kv = migratedCommute();
    const first = screen(kv, at("16:48"));
    expect(first.trip).toBe(`${F} > ${S}`);
    savePick(kv, pickTrip(first.input, { from: S, to: F }).pick);
    const picked = screen(kv, at("16:48"));
    expect(picked.choice).toMatchObject({ from: S, to: F, source: "pick", caption: null });
    // Each visit that shows it renews it: 18:30 is within two hours of 16:48, 20:15 within two of 18:30.
    expect(screen(kv, at("18:30")).choice.source).toBe("pick");
    expect(screen(kv, at("20:15")).choice.source).toBe("pick");
    // Two hours after the last look it has lapsed, and nothing of it is left stored.
    const lapsed = screen(kv, at("22:15"));
    expect(lapsed.choice.source).not.toBe("pick");
    expect(loadPick(kv)).toBeNull();
  });
  it("it wins over a located terminal, until the rider is seen at a different terminal from where they picked", () => {
    const kv = migratedCommute();
    const here = screen(kv, at("16:48"), AT(F));
    savePick(kv, pickTrip(here.input, { from: F, to: "oakland" }).pick);
    expect(screen(kv, at("16:50"), AT(F)).choice).toMatchObject({ to: "oakland", source: "pick", caption: null });
    // Standing at another terminal while a pick shows this one, within the 15 minutes after the tap: the pick stays.
    expect(screen(kv, at("16:55"), AT(S)).choice.source).toBe("pick");
    // After them, seen at a different terminal: location decides again.
    expect(screen(kv, at("17:10"), AT(S)).choice).toMatchObject({ from: S, source: "near" });
  });
  it("a shared link is a pick: it opens on the link's pair whatever is stored", () => {
    const kv = migratedCommute();
    const r = screen(kv, at("07:30"));
    savePick(kv, pickTrip(r.input, { from: "oakland", to: F }).pick);
    expect(screen(kv, at("07:30")).choice).toMatchObject({ from: "oakland", to: F, source: "pick" });
  });
});

describe("a located terminal", () => {
  it("a first visit at a terminal: that terminal and its busiest destination, `NEAR YOU`, marked as the app's guess", () => {
    const r = screen(new MemoryKV(), at("16:48"), AT(F));
    expect(r.choice).toMatchObject({ from: F, source: "near", guessed: true, caption: "NEAR YOU" });
    expect(r.choice.to).not.toBeNull();
    // An unconfirmed terminal (carried from an earlier visit) is shown without the caption.
    const carried = screen(new MemoryKV(), at("16:48"), { ...AT(F), confirmed: false });
    expect(carried.choice).toMatchObject({ from: F, caption: null });
  });
  it("just off the boat at the far terminal: the way back", () => {
    const kv = new MemoryKV();
    const look = { near: S, from: S, to: F, picked: false, guessed: false, est: null, boatAt: at("07:30") };
    saveTrips(kv, recordLook([], look, at("07:10"), TZ));
    saveLastRoute(kv, { from: S, to: F });
    expect(screen(kv, at("08:05"), AT(F)).choice).toMatchObject({
      from: F,
      to: S,
      source: "near",
      caption: "NEAR YOU",
    });
  });
  it("one pick near a terminal is learned: the next visit there shows it", () => {
    const kv = new MemoryKV();
    const look = { near: S, from: S, to: "oakland", picked: true, guessed: false, est: null, boatAt: null };
    saveTrips(kv, recordLook([], look, at("07:10", "2026-12-04"), TZ));
    // Only when the catalog has that pair; otherwise the default destination stands.
    const has = CATALOG.pairs.some((p) => p.from === S && p.to === "oakland");
    const r = screen(kv, at("07:10"), AT(S));
    expect(r.choice.from).toBe(S);
    if (has) expect(r.choice).toMatchObject({ to: "oakland", guessed: false });
  });
  it("location moving the trip is said once: `Now showing …`", () => {
    const kv = migratedCommute();
    const before = screen(kv, at("07:30"));
    const after = screen(kv, at("07:30"), AT(F));
    expect(after.choice.from).toBe(F);
    const said = tripAnnouncement(before.choice, after.choice, CATALOG);
    // Full terminal names, and `near you` for a confirmed terminal.
    expect(said).toMatch(/^Now showing San Francisco Ferry Building to .+, near you\.$/);
    // The same trip again says nothing.
    expect(tripAnnouncement(after.choice, after.choice, CATALOG)).toBeNull();
  });
});
