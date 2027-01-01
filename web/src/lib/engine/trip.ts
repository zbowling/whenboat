// Which trip is on screen (docs/domain/commute-model.md sections 1 and 2):
// chooseTrip, manual picks, the trip memory, the default destination, the last
// departure, the captions and the one spoken announcement. Pure: no I/O, no
// clock (`now` is always passed in); every date and time of day is the
// terminal's (`timeZone`), never the device's. Pinned by
// service/fixtures/trip/cases.json; Swift and Kotlin implement the same rules.
//
// Each choice lives in one place: `TRIP` (the tuning, and `memoryShape`) and
// `TRIP_CAPTIONS` (the captions' words).

import { type Lang, tr } from "./i18n";
import type { Located, NearDemo } from "./near";
import { addDays, daysBetween, localDate, localParts, parseInstant, zonedInstant } from "./time";
import type { TravelMode } from "./travel";
import type { DateStatus, DepartureBoard, TerminalRef } from "./types";

// ─── The tuning ───

/**
 * What the trip memory keeps. `nearAndEst` keeps the terminal the rider was
 * nearest and the estimate's minutes; `pairsAndTimes` would drop both, and
 * habit is then keyed by FROM.
 */
export type MemoryShape = "nearAndEst" | "pairsAndTimes";

/** Pinned tuning (the fixtures' `constants`). */
export const TRIP: {
  memoryShape: MemoryShape;
  keepHours: number;
  pickGraceMinutes: number;
  noonMinutes: number;
  eveningFloorMinutes: number;
  weights: { picked: number; guessed: number; looked: number };
  scoreDays: number;
  memoryMaxEntries: number;
  newHabit: { picks: number; withinDates: number };
  roundToMinutes: number;
  seededGoAtRealEntries: number;
  direction: {
    marginAccuracyTimes: number;
    marginMinMeters: number;
    nearWithinMeters: number;
    fixMaxAgeMinutes: number;
    futureToleranceSeconds: number;
    movingAboveMps: number;
  };
} = {
  memoryShape: "nearAndEst",
  keepHours: 2,
  pickGraceMinutes: 15,
  noonMinutes: 720,
  eveningFloorMinutes: 1200,
  weights: { picked: 3, guessed: 0, looked: 1 },
  scoreDays: 56,
  memoryMaxEntries: 120,
  newHabit: { picks: 2, withinDates: 14 },
  roundToMinutes: 15,
  seededGoAtRealEntries: 5,
  /**
   * Rule 5: a trip's TO is plainly nearer than its FROM by more than
   * max(3 × accuracy, 150 m), from a fix at most 15 min old, on land, and at
   * walking pace or slower (2 m/s, 7.2 km/h: a brisk walk; a bike, a car, a
   * train or a boat under way is faster, and the rider isn't waiting there).
   */
  direction: {
    marginAccuracyTimes: 3,
    marginMinMeters: 150,
    nearWithinMeters: 20_000,
    fixMaxAgeMinutes: 15,
    futureToleranceSeconds: 5,
    movingAboveMps: 2,
  },
};

export type TripSource = "trip" | "pick" | "near" | "return" | "usual" | "recent" | "timeOfDay" | "none";

/** The caption above the route and its spoken form (engine strings; no times, so the same in 12 h and 24 h). */
export const TRIP_CAPTIONS = {
  near: { caption: "NEAR YOU", spokenCaption: "Near you" },
  demo: { caption: "DEMO LOCATION", spokenCaption: "Demo location" },
  trip: { caption: "ON YOUR WAY", spokenCaption: "On your way" },
  return: { caption: "YOUR WAY BACK", spokenCaption: "Your way back" },
} as const;

// ─── Shapes ───

export interface TripPair {
  from: string;
  to: string;
}

/** Terminals in catalog order, the pairs with service, and the feed's retired ids. */
export interface TripCatalog {
  terminals: TerminalRef[];
  pairs: TripPair[];
  replacedBy: Record<string, string>;
}

/** What chooseTrip needs of a pair's board for one service date. */
export interface TripBoardDay {
  date: string;
  status: DateStatus;
  /** Timetable sailings a rider can board and leave (realtime ignored). */
  sailings: number;
  /** `lastDeparture`'s instant (epoch ms), or null. */
  lastDeparture: number | null;
}

export interface TripBoard extends TripPair {
  days: TripBoardDay[];
}

/** One remembered trip. Never coordinates, accuracy, a distance, a fix's time, a speed or a sailing id. */
export interface Entry {
  /** The terminal-local date, YYYY-MM-DD. */
  date: string;
  /** The terminal the rider was nearest when they looked, or null. */
  near: string | null;
  from: string;
  to: string;
  /** Minutes of the day, rounded down to 15. */
  firstAt: number;
  lastAt: number;
  /** Minutes of the day, rounded up to 15: the departure of the boat shown at the last look, when it leaves that date. */
  boatAt: number | null;
  /** The rider chose this pair. */
  picked: boolean;
  /** Every look was at the app's default guess, and the rider didn't pick. */
  guessed: boolean;
  /** The largest estimate used for it that day. */
  est: { mode: TravelMode; hi: number; floor: number } | null;
  /** Written by migration, not by a visit. */
  seeded: boolean;
}

export interface TripPick {
  from: string;
  to: string;
  /** Epoch ms. */
  setAt: number;
  lastShownAt: number;
  /** Where the rider was when they picked: one terminal, several candidates, or none known yet. */
  at: string[];
}

/**
 * The freshest fix, as chooseTrip reads it (rule 5): its time, its accuracy,
 * its speed, whether it lies on land (near.ts `onLand`) and the straight line
 * from it to each terminal near.ts `journeyCrowMm` can measure, in whole mm.
 * Never coordinates. In memory only, never stored; it never decides a
 * terminal, only which end of a trip is FROM.
 */
export interface TripFix {
  /** Epoch ms. */
  observedAt: number;
  accuracyMeters: number;
  /** The reported speed, or null when unknown. */
  speedMps: number | null;
  /** near.ts `onLand`: false out on the water, or where no path or road reaches. */
  onLand: boolean;
  crowMm: Record<string, number>;
  demo: NearDemo;
}

export interface ChooseTripInput {
  catalog: TripCatalog;
  boards: TripBoard[];
  timeZone: string;
  /** The language of the captions (docs/localization.md); `en` when absent. */
  lang?: Lang;
  now: number;
  /** A trip in progress. */
  trip: TripPair | null;
  /** The stored pick, after settlePick. */
  pick: TripPick | null;
  /** near.ts `located(nearHold)`. */
  located: Located | null;
  /** The most recently recorded last. */
  memory: readonly Entry[];
  /** The fallback's pick or the migrated commute, until memory has entries. */
  seed: TripPair | null;
  /** The freshest fix (rule 5), or null/absent. */
  fix?: TripFix | null;
}

export interface TripChoice {
  from: string | null;
  to: string | null;
  source: TripSource;
  /** True only for a located terminal's default destination. */
  guessed: boolean;
  caption: string | null;
  spokenCaption: string | null;
  /** Epoch ms: the next instant a rule that needs no location may change the answer. */
  nextChange: number | null;
}

// ─── Captions ───

export function tripCaption(args: {
  source: string;
  located: Pick<Located, "confirmed" | "demo"> | null;
  lang?: Lang;
}): {
  caption: string | null;
  spokenCaption: string | null;
} {
  const { source, located } = args;
  const lang = args.lang ?? "en";
  const said = (id: keyof typeof TRIP_CAPTIONS) => ({
    caption: tr(lang, `trip.${id}.caption`),
    spokenCaption: tr(lang, `trip.${id}.spoken`),
  });
  if (source === "near") {
    // Invariant 6: a demo location is always labelled, even on a carried terminal.
    if (located && (located.demo.table || located.demo.location)) return said("demo");
    if (located?.confirmed) return said("near");
  }
  // A pick has none: the rider chose it, and FROM and TO are the controls that change it.
  if (source === "trip" || source === "return") return said(source);
  return { caption: null, spokenCaption: null };
}

// ─── Helpers ───

const MINUTE = 60_000;
const samePair = (a: TripPair, b: TripPair) => a.from === b.from && a.to === b.to;
const reversed = (p: TripPair): TripPair => ({ from: p.to, to: p.from });
const pairKey = (p: TripPair) => `${p.from}>${p.to}`;
/** The timetable has boats from one to the other, whether or not one runs today. */
const serves = (catalog: TripCatalog, pair: TripPair) => catalog.pairs.some((p) => samePair(p, pair));

/** A stored terminal id, followed to its replacement when the feed retired it. */
function current(catalog: TripCatalog, id: string): string {
  let out = id;
  for (let i = 0; i < 8; i++) {
    const next = catalog.replacedBy[out];
    if (next === undefined || next === out) break;
    out = next;
  }
  return out;
}

const currentEntry = (catalog: TripCatalog, e: Entry): Entry => ({
  ...e,
  near: e.near === null ? null : current(catalog, e.near),
  from: current(catalog, e.from),
  to: current(catalog, e.to),
});

/** The instant of a minute of the day on a terminal-local date (1440 is the next midnight). */
const atMinutes = (date: string, minutes: number, timeZone: string) =>
  zonedInstant(date, Math.floor(minutes / 60), minutes % 60, timeZone);

/** A pair's last departure on a service date: not known, none, or the instant (epoch ms). */
export type LastDeparture = { kind: "unknown" | "none"; at: null } | { kind: "at"; at: number };

/** A pair's last departure on a service date, from chooseTrip's board summary. Missing data is never "no boat". */
function lastOf(boards: readonly TripBoard[], pair: TripPair, date: string): LastDeparture {
  const day = boards.find((b) => samePair(b, pair))?.days.find((d) => d.date === date);
  if (!day || day.status === "notCovered" || day.status === "unknown") return { kind: "unknown", at: null };
  if (day.status === "noService" || day.sailings <= 0 || day.lastDeparture === null) return { kind: "none", at: null };
  return { kind: "at", at: day.lastDeparture };
}

const weight = (e: Entry) => (e.picked ? TRIP.weights.picked : e.guessed ? TRIP.weights.guessed : TRIP.weights.looked);

/** An entry with its place in the list, so "most recently" has one order: the date, the last look, then the list. */
interface Placed {
  entry: Entry;
  index: number;
}
const later = (a: Placed, b: Placed) =>
  a.entry.date !== b.entry.date
    ? a.entry.date > b.entry.date
    : a.entry.lastAt !== b.entry.lastAt
      ? a.entry.lastAt > b.entry.lastAt
      : a.index > b.index;
const latest = (list: readonly Placed[]): Placed | null =>
  list.reduce<Placed | null>((best, p) => (best === null || later(p, best) ? p : best), null);

/** The pair with the highest score (ties: the pair looked at most recently), or null when there is no entry. */
function topPair(list: readonly Placed[]): { pair: TripPair; score: number } | null {
  const pairs = new Map<string, { pair: TripPair; score: number; last: Placed }>();
  for (const p of list) {
    const k = pairKey(p.entry);
    const seen = pairs.get(k);
    if (!seen) pairs.set(k, { pair: { from: p.entry.from, to: p.entry.to }, score: weight(p.entry), last: p });
    else {
      seen.score += weight(p.entry);
      if (later(p, seen.last)) seen.last = p;
    }
  }
  let best: { pair: TripPair; score: number; last: Placed } | null = null;
  for (const c of pairs.values()) {
    if (best === null || c.score > best.score || (c.score === best.score && later(c.last, best.last))) best = c;
  }
  return best;
}

// ─── The default destination and the last departure ───

/**
 * The destination a first visit at a terminal shows: the one with the most
 * sailings on today's date; when none has one today, on the next later date
 * that has; ties, and no such date at all, go to the catalog's terminal
 * order. Null when the catalog has no pair from the terminal.
 * Flow: docs/flows/trip.md#guess-the-destination
 */
export function defaultDestination(
  catalog: TripCatalog,
  boards: readonly TripBoard[],
  terminal: string,
  now: number,
  timeZone: string,
): string | null {
  const from = current(catalog, terminal);
  const order = (id: string) => {
    const i = catalog.terminals.findIndex((t) => t.id === id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const destinations = [...new Set(catalog.pairs.filter((p) => p.from === from).map((p) => p.to))].sort(
    (a, b) => order(a) - order(b),
  );
  const first = destinations[0];
  if (first === undefined) return null;
  const daysOf = (to: string) => boards.find((b) => b.from === from && b.to === to)?.days ?? [];
  const count = (to: string, date: string) => {
    const day = daysOf(to).find((d) => d.date === date);
    return day?.status === "service" ? day.sailings : 0;
  };
  const most = (date: string) => {
    let best: string | null = null;
    for (const to of destinations) if (count(to, date) > (best === null ? 0 : count(best, date))) best = to;
    return best;
  };
  const today = localDate(now, timeZone);
  const todays = most(today);
  if (todays !== null) return todays;
  const laterDates = destinations
    .flatMap((to) => daysOf(to))
    .filter((d) => d.date > today && d.status === "service" && d.sailings > 0)
    .map((d) => d.date)
    .sort();
  const next = laterDates[0];
  return (next === undefined ? null : most(next)) ?? first;
}

/**
 * The trip after the rider picks one terminal, `Leaving from` or `Going to`,
 * while `shown` is on screen. The other end stays while the timetable has the
 * pair, and picking the other end's terminal swaps the trip. A new FROM with no
 * boats to TO takes its likely destination. Null changes nothing: no boats
 * that way. The caller makes the result a manual pick (`pickTrip`), also when it is
 * the trip already shown.
 * Flow: docs/flows/trip.md#settle-a-pick
 */
export function pickStop(
  catalog: TripCatalog,
  boards: readonly TripBoard[],
  shown: TripPair | null,
  stop: "from" | "to",
  terminal: string,
  now: number,
  timeZone: string,
): TripPair | null {
  const picked = current(catalog, terminal);
  const trip = shown && { from: current(catalog, shown.from), to: current(catalog, shown.to) };
  if (trip && picked === (stop === "from" ? trip.to : trip.from)) {
    if (serves(catalog, reversed(trip))) return reversed(trip);
  } else if (trip) {
    const pair = stop === "from" ? { from: picked, to: trip.to } : { from: trip.from, to: picked };
    if (serves(catalog, pair)) return pair;
  }
  if (stop === "to") return null;
  const to = defaultDestination(catalog, boards, picked, now, timeZone);
  return to === null ? null : { from: picked, to };
}

/**
 * A pair's last timetable departure on a SERVICE date. `unknown` when the
 * date isn't covered (missing data is never "no boat"); `none` for no
 * service or no sailing a rider can board and leave. Status and predictions
 * are ignored, so realtime never moves the direction.
 * Flow: docs/flows/trip.md#choose-without-a-location
 */
export function lastDeparture(board: DepartureBoard, serviceDate: string): LastDeparture {
  const status = board.dates.find((d) => d.date === serviceDate)?.status;
  if (status === undefined || status === "notCovered" || status === "unknown") return { kind: "unknown", at: null };
  if (status === "noService") return { kind: "none", at: null };
  let at: number | null = null;
  for (const s of board.sailings) {
    if (s.serviceDate !== serviceDate || s.boarding === "none" || s.alighting === "none") continue;
    const departs = parseInstant(s.scheduledDeparture);
    if (at === null || departs > at) at = departs;
  }
  return at === null ? { kind: "none", at: null } : { kind: "at", at };
}

// ─── chooseTrip ───

/**
 * A manual pick is live while the rider keeps coming back to it and hasn't been seen at a different terminal.
 * Flow: docs/flows/trip.md#settle-a-pick
 */
function pickLive(pick: TripPick, located: Located | null, now: number): boolean {
  if (!(now < pick.lastShownAt + TRIP.keepHours * 60 * MINUTE)) return false;
  if (now < pick.setAt + TRIP.pickGraceMinutes * MINUTE) return true;
  const moved =
    located !== null &&
    located.terminal !== null &&
    located.confirmed &&
    located.terminal !== pick.from &&
    !pick.at.includes(located.terminal);
  return !moved;
}

/** `located` with its ids followed through the catalog's retirements. */
const currentLocated = (catalog: TripCatalog, located: Located | null): Located | null =>
  located && {
    ...located,
    terminal: located.terminal === null ? null : current(catalog, located.terminal),
    candidates: located.candidates.map((c) => current(catalog, c)),
  };

/**
 * The trip on screen: FROM and TO (commute-model.md, "Which trip"). The
 * first rule that applies wins: a trip in progress, a live manual pick, a
 * located terminal (the way back today, a habit from here, the default
 * destination), then with no location the trip last looked at, the way back,
 * and the time of day.
 */
export function chooseTrip(input: ChooseTripInput): TripChoice {
  const choice = chooseByRules(input);
  return neverTowardsHere(input, choice);
}

/**
 * Whether a fix still counts for rule 5: a real accuracy, not from the
 * future, at most 15 min old, and plausibly where the rider is waiting: on
 * land, at walking pace or slower (or no speed reported). A fix from the boat
 * out on the water, or from a bike, a car or a train, never turns a trip.
 */
function usableFix(fix: TripFix | null | undefined, now: number): fix is TripFix {
  if (!fix || !(fix.accuracyMeters > 0) || !fix.onLand) return false;
  const d = TRIP.direction;
  if (fix.speedMps !== null && fix.speedMps > d.movingAboveMps) return false;
  return fix.observedAt <= now + d.futureToleranceSeconds * 1000 && now <= fix.observedAt + d.fixMaxAgeMinutes * MINUTE;
}

/**
 * Rule 5 alone, on a choice already made (the board: whether a new fix turns
 * the trip on screen round; the same object back when it doesn't).
 *
 * Rule 5: an automatic choice never shows a trip
 * towards where the rider plainly is. With a located terminal, that is a TO
 * equal to it; with none, a TO whose straight line from the freshest fix is
 * shorter than FROM's by more than max(3 × accuracy, 150 m), from a fix on
 * land at walking pace or slower (`usableFix`). Such a trip is turned round,
 * or failing a pair back, shows the nearer end's default destination. A trip
 * in progress and a pick are the rider's own: unchanged.
 * Flow: docs/flows/trip.md#never-head-towards-the-rider
 */
export function neverTowardsHere(input: ChooseTripInput, choice: TripChoice): TripChoice {
  const { from, to, source } = choice;
  if (from === null || to === null) return choice;
  if (source !== "near" && source !== "recent" && source !== "return" && source !== "timeOfDay") return choice;
  const { catalog } = input;
  const located = currentLocated(catalog, input.located);
  let towards: boolean;
  if (located?.terminal != null) {
    // A located terminal outranks the straight line (across water the line can name the wrong side).
    towards = to === located.terminal;
  } else {
    const fix = input.fix;
    if (!usableFix(fix, input.now)) return choice;
    const crow = new Map(Object.entries(fix.crowMm).map(([id, mm]) => [current(catalog, id), mm]));
    const f = crow.get(from);
    const t = crow.get(to);
    const d = TRIP.direction;
    const margin = Math.max(Math.ceil(d.marginAccuracyTimes * 1000 * fix.accuracyMeters), d.marginMinMeters * 1000);
    // Past 20 km the rider is far from every terminal (near.ts `far`): at neither end.
    towards = f !== undefined && t !== undefined && t <= d.nearWithinMeters * 1000 && f - t > margin;
  }
  if (!towards) return choice;
  const said = tripCaption({
    source: "near",
    located: located ?? (input.fix ? { confirmed: false, demo: input.fix.demo } : null),
    lang: input.lang,
  });
  const turned = (pair: TripPair, guessed: boolean): TripChoice => ({
    ...pair,
    source: "near",
    guessed,
    ...said,
    nextChange: choice.nextChange,
  });
  const back = { from: to, to: from };
  if (serves(catalog, back)) return turned(back, false);
  const next = defaultDestination(catalog, input.boards, to, input.now, input.timeZone);
  return next === null ? choice : turned({ from: to, to: next }, true);
}

function chooseByRules(input: ChooseTripInput): TripChoice {
  const { catalog, boards, timeZone, now } = input;
  const located = currentLocated(catalog, input.located);
  const id = (x: string) => current(catalog, x);
  const result = (
    pair: TripPair,
    source: TripSource,
    nextChange: number | null = null,
    guessed = false,
  ): TripChoice => ({
    from: pair.from,
    to: pair.to,
    source,
    guessed,
    ...tripCaption({ source, located, lang: input.lang }),
    nextChange,
  });

  // Flow: docs/flows/trip.md#keep-a-trip-in-progress
  // 1. A trip in progress keeps its terminals until it ends.
  if (input.trip) return result({ from: id(input.trip.from), to: id(input.trip.to) }, "trip");

  // 2. A manual pick that is still live.
  if (input.pick) {
    const pick: TripPick = {
      ...input.pick,
      from: id(input.pick.from),
      to: id(input.pick.to),
      at: input.pick.at.map(id),
    };
    if (pickLive(pick, located, now)) return result(pick, "pick", pick.lastShownAt + TRIP.keepHours * 60 * MINUTE);
  }
  /** The engine never turns a trip round onto a pair the catalog has no service for. */
  const served = (pair: TripPair) => serves(catalog, pair);

  const today = localDate(now, timeZone);
  const placed: Placed[] = input.memory.map((e, index) => ({ entry: currentEntry(catalog, e), index }));
  const todays = placed.filter((p) => p.entry.date === today);
  const scored = placed.filter((p) => {
    const age = daysBetween(p.entry.date, today);
    return age >= 0 && age <= TRIP.scoreDays;
  });

  // Flow: docs/flows/trip.md#start-from-the-located-terminal
  // 3. A located terminal, or the candidates it is between.
  if (located && (located.terminal !== null || located.candidates.length > 0)) {
    const here = located.terminal !== null ? [located.terminal] : located.candidates;
    const ambiguous = located.terminal === null;
    // Return: today beats habit. Never onto a pair without service.
    const cameHere = latest(todays.filter((p) => here.includes(p.entry.to) && served(reversed(p.entry))));
    if (cameHere) return result(reversed(cameHere.entry), "near");
    // Habit is keyed by where the rider was, not by FROM.
    const byFrom = ambiguous || TRIP.memoryShape === "pairsAndTimes";
    const nearHere = scored.filter(
      (p) => (p.entry.near !== null && here.includes(p.entry.near)) || (byFrom && here.includes(p.entry.from)),
    );
    const dates = new Map<string, { dates: Set<string>; last: Placed }>();
    for (const p of nearHere) {
      if (!p.entry.picked || daysBetween(p.entry.date, today) >= TRIP.newHabit.withinDates) continue;
      const seen = dates.get(pairKey(p.entry));
      if (!seen) dates.set(pairKey(p.entry), { dates: new Set([p.entry.date]), last: p });
      else {
        seen.dates.add(p.entry.date);
        if (later(p, seen.last)) seen.last = p;
      }
    }
    const newHabit = latest([...dates.values()].filter((d) => d.dates.size >= TRIP.newHabit.picks).map((d) => d.last));
    if (newHabit) return result(newHabit.entry, "near");
    const habit = topPair(nearHere);
    if (habit && habit.score > 0) return result(habit.pair, "near");
    // Default: a guess, from the terminal (or the quickest candidate to reach).
    for (const from of here) {
      const to = defaultDestination(catalog, boards, from, now, timeZone);
      if (to !== null) return result({ from, to }, "near", null, true);
    }
  }

  // Flow: docs/flows/trip.md#choose-without-a-location
  // 4. No located terminal: memory and the time of day.
  const midnight = zonedInstant(addDays(today, 1), 0, 0, timeZone);
  const noon = atMinutes(today, TRIP.noonMinutes, timeZone);
  /** Until when the way back applies today: the last boat back, and at least 8 PM. */
  const lastBack = (back: TripPair, date: string): LastDeparture =>
    served(back) ? lastOf(boards, back, date) : { kind: "none", at: null };
  const backUntil = (back: TripPair): { last: LastDeparture; H: number } => {
    const last = lastBack(back, today);
    const H =
      last.kind === "at"
        ? Math.max(last.at, atMinutes(today, TRIP.eveningFloorMinutes, timeZone))
        : last.kind === "unknown"
          ? midnight
          : noon;
    return { last, H };
  };

  const L = latest(todays);
  if (L) {
    const looked = atMinutes(today, L.entry.lastAt, timeZone) + TRIP.keepHours * 60 * MINUTE;
    const boat = L.entry.boatAt === null ? looked : atMinutes(today, L.entry.boatAt, timeZone);
    // An entry is today's only until midnight.
    const keepUntil = Math.min(Math.max(looked, boat), midnight);
    if (now < keepUntil) return result(L.entry, "recent", keepUntil);
    const back = reversed(L.entry);
    const alreadyBack = todays.some((p) => p !== L && samePair(p.entry, back));
    const { last, H } = backUntil(back);
    if (!alreadyBack && last.kind !== "none" && now < H) return result(back, "return", H);
  }

  const morning = topPair(scored.filter((p) => p.entry.firstAt < TRIP.noonMinutes));
  const rest = morning ? null : topPair(scored);
  const first = morning ? morning.pair : rest ? reversed(rest.pair) : null;
  if (first === null) {
    // A seed alone is shown as it is, at any hour.
    if (input.seed) return result({ from: id(input.seed.from), to: id(input.seed.to) }, "timeOfDay");
    return {
      from: null,
      to: null,
      source: "none",
      guessed: false,
      caption: null,
      spokenCaption: null,
      nextChange: null,
    };
  }
  const back = reversed(first);
  const { H } = backUntil(back);
  const yesterday = lastBack(back, addDays(today, -1));
  const carry = yesterday.kind === "at" && now < yesterday.at ? yesterday.at : null;
  const turns = [carry, noon, H, atMinutes(addDays(today, 1), TRIP.noonMinutes, timeZone)].filter(
    (t): t is number => t !== null && t > now,
  );
  const showBack = (noon <= now && now < H) || carry !== null;
  return result(showBack ? back : first, "timeOfDay", Math.min(...turns));
}

// ─── A manual pick ───

/**
 * On every show and every fix, before chooseTrip; the platform stores what it
 * returns, and erases the stored pick when that is null. A pick that has
 * lapsed (two hours after it was last shown) is null, so where the rider was
 * and the exact time of the tap don't stay on the device. Otherwise it fills
 * in where the rider was when they picked, once location knows.
 * Flow: docs/flows/trip.md#settle-a-pick
 */
export function settlePick(pick: TripPick | null, located: Located | null, now: number): TripPick | null {
  if (!pick) return null;
  if (now >= pick.lastShownAt + TRIP.keepHours * 60 * MINUTE) return null;
  const terminal = located?.confirmed ? located.terminal : null;
  if (terminal === null) return pick;
  if (pick.at.length === 0) return { ...pick, at: [terminal] };
  if (pick.at.length > 1 && pick.at.includes(terminal)) return { ...pick, at: [terminal] };
  return pick;
}

/** What a pick gives recordLook; the platform adds `boatAt`, `est` and `replaces`. */
export interface PickedLook extends TripPair {
  near: string | null;
  picked: true;
  guessed: false;
}

/**
 * A flip, a pick in the sheet, Woodstock's switch or an explicit open of a
 * pair. A choice is always a pick, also when it is the trip already shown: a
 * manual pick always wins. `choice` null is `Closest to me`: back to
 * automatic, nothing to record. `at` is where the rider was: a confirmed
 * terminal, else the candidates, else unknown (a terminal only carried from
 * an earlier visit doesn't count; settlePick fills it in).
 * Flow: docs/flows/trip.md#settle-a-pick
 */
export function pickTrip(
  input: ChooseTripInput,
  choice: TripPair | null,
): { pick: TripPick | null; look: PickedLook | null } {
  if (!choice) return { pick: null, look: null };
  const located = input.located;
  const at =
    located === null
      ? []
      : located.terminal === null
        ? [...located.candidates]
        : located.confirmed
          ? [located.terminal]
          : [];
  const near = located === null ? null : (located.terminal ?? located.candidates[0] ?? null);
  return {
    pick: { from: choice.from, to: choice.to, setAt: input.now, lastShownAt: input.now, at },
    look: { near, from: choice.from, to: choice.to, picked: true, guessed: false },
  };
}

// ─── Trip memory ───

export interface Look extends TripPair {
  near: string | null;
  picked: boolean;
  guessed: boolean;
  /** Epoch ms: the departure of the boat shown, or null. */
  boatAt: number | null;
  est: Entry["est"];
  /** Sent with a picked look: the unpicked entry this visit created for the trip the pick corrects. */
  replaces?: { near: string | null; from: string; to: string } | null;
}

const sameSlot = (e: Entry, date: string, k: { near: string | null; from: string; to: string }) =>
  e.date === date && e.near === k.near && e.from === k.from && e.to === k.to;

/**
 * The memory after a look at a trip: one entry per (date, near, from, to),
 * moved to the end of the list, then pruned (56 days, entries dated after
 * today, seeded entries once five real ones exist, at most 120).
 * Flow: docs/flows/trip.md#remember-the-look
 */
export function recordLook(memory: readonly Entry[], look: Look, now: number, timeZone: string): Entry[] {
  const keeps = TRIP.memoryShape === "nearAndEst";
  const slot = { near: keeps ? look.near : null, from: look.from, to: look.to };
  const est = keeps ? look.est : null;
  const date = localDate(now, timeZone);
  const p = localParts(now, timeZone);
  const round = TRIP.roundToMinutes;
  const at = Math.floor((p.hour * 60 + p.minute) / round) * round;

  let boatAt: number | null = null;
  if (look.boatAt !== null && localDate(look.boatAt, timeZone) === date) {
    const b = localParts(look.boatAt, timeZone);
    const whole = b.second === 0 && look.boatAt % 1000 === 0;
    boatAt = Math.ceil((b.hour * 60 + b.minute + (whole ? 0 : 1)) / round) * round;
  }

  const replaces = look.picked ? (look.replaces ?? null) : null;
  let list = memory.filter(
    (e) => !(replaces !== null && !e.picked && sameSlot(e, date, replaces) && !sameSlot(e, date, slot)),
  );
  const stored = list.find((e) => sameSlot(e, date, slot));
  list = list.filter((e) => e !== stored);
  list.push(
    stored
      ? {
          ...stored,
          firstAt: Math.min(stored.firstAt, at),
          lastAt: Math.max(stored.lastAt, at),
          boatAt,
          picked: stored.picked || look.picked,
          guessed: stored.guessed && look.guessed && !look.picked,
          // A null estimate never clears one; an equal one keeps the stored one.
          est: est !== null && (stored.est === null || est.hi > stored.est.hi) ? est : stored.est,
          seeded: false,
        }
      : {
          date,
          ...slot,
          firstAt: at,
          lastAt: at,
          boatAt,
          picked: look.picked,
          guessed: look.guessed && !look.picked,
          est,
          seeded: false,
        },
  );

  // Entries older than 56 days go, and so do entries dated after today (a wrong device clock).
  list = list.filter((e) => {
    const age = daysBetween(e.date, date);
    return age >= 0 && age <= TRIP.scoreDays;
  });
  if (list.filter((e) => !e.seeded).length >= TRIP.seededGoAtRealEntries) list = list.filter((e) => !e.seeded);
  while (list.length > TRIP.memoryMaxEntries) {
    // The oldest goes first: by date, then list order.
    let oldest = 0;
    list.forEach((e, i) => {
      if (e.date < (list[oldest]?.date ?? e.date)) oldest = i;
    });
    list.splice(oldest, 1);
  }
  return list;
}

/** `Forget my trips`: an empty memory (the platform clears the pick and the decision with it). */
export const forgetTrips = (): Entry[] => [];

// ─── The spoken announcement ───

/**
 * What a screen reader hears, once, when the trip changes on its own: `Now
 * showing … to …, near you.` Null on the first draw and when FROM and TO are
 * unchanged. Spoken only, with no times.
 */
export function tripAnnouncement(
  previous: TripChoice | null,
  next: TripChoice,
  catalog: TripCatalog,
  lang: Lang = "en",
): string | null {
  if (!previous) return null;
  if (previous.from === null || previous.to === null) return null;
  if (next.from === null || next.to === null) return null;
  if (previous.from === next.from && previous.to === next.to) return null;
  const name = (id: string) => catalog.terminals.find((t) => t.id === id)?.name ?? id;
  const near = next.caption === tr(lang, "trip.near.caption");
  return tr(lang, near ? "trip.nowShowingNear" : "trip.nowShowing", { from: name(next.from), to: name(next.to) });
}

// ─── Setup ───

/**
 * Whether to show the ask, and whether location is on. `askedAt` is on this
 * device only, so a restore asks again, once; the switch shows what's true,
 * so a restored wish with no grant behaves as location off. `find`: with no
 * trip known, finding the terminal isn't finished.
 * Not called by the app: the board asks from `askedAt` itself, and the location session knows the grant.
 */
export function setupState(args: { useLocation: boolean; askedAt: number | null; granted: boolean; known: boolean }): {
  ask: boolean;
  locationOn: boolean;
  find: boolean;
} {
  const ask = args.askedAt === null;
  const locationOn = args.useLocation && args.granted;
  return { ask, locationOn, find: !ask && locationOn && !args.known };
}
