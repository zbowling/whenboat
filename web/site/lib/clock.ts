// The hero clock on whenboat.com, on the REAL engine and the REAL bundled
// timetable. Nothing here decides anything a rider reads: the board is built
// by the board's own boardFromCache (src/lib/client/cache.ts) over the bundled
// snapshot, exactly as whenboat.app builds it when it falls back to that
// file; the answer comes from computeAnswer (src/lib/engine/answer.ts); rows,
// caption, footnote and headline layout come from the board's view model
// (src/lib/client/model.ts). This file only turns those into plain,
// serializable values for the React island (LeaveClock.tsx), which the page
// server-renders at build time and the browser hydrates.
//
// Pure: no clock reads, no I/O. `now` is always passed in (AGENTS.md
// invariant 3); the clock provider is clock-provider.ts.

import { computeAnswer } from "../../src/lib/engine/answer";
import { absoluteDate, fullTime, isoWeekday, localDate, zonedInstant } from "../../src/lib/engine/time";
import type { DepartureBoard, Plan } from "../../src/lib/engine/types";
import type { PairTerminal } from "../../src/lib/engine/board";
import { operatorLine } from "../../src/lib/engine/labels";
import { boardFromCache, type CacheView } from "../../src/lib/client/cache";
import { withSnapshot, type Snapshot } from "../../src/lib/client/snapshot";
import {
  assumptions,
  headlineLayout,
  headlineParts,
  nextChange,
  rowsFor,
  splitDot,
  upcoming,
} from "../../src/lib/client/model";

export { splitDot };

export const REGION = "sfbay";
export const SNAPSHOT_URL = `/data/${REGION}-snapshot.deflate`;
export const BOARD_URL = "https://whenboat.app";

export interface ClockState {
  from: string;
  to: string;
  /** Minutes to the terminal. */
  access: number;
  /** Minutes of margin. */
  margin: number;
}

export const DEFAULT_STATE: ClockState = { from: "sf-ferry-building", to: "alameda-seaplane", access: 15, margin: 5 };
/** The board's own stepper bounds (settings-ui.ts). */
export const LIMITS = { access: { min: 0, max: 120 }, margin: { min: 0, max: 30 } } as const;

export interface Timetable {
  timeZone: string;
  terminals: Map<string, PairTerminal & { destinations: string[] }>;
  cache: CacheView;
}

/** The bundled snapshot as the board sees it with nothing else cached. */
export function timetable(snapshot: Snapshot): Timetable {
  const empty: CacheView = { manifest: null, versions: new Map(), getDay: () => null, realtime: null };
  const terminals = new Map(
    snapshot.terminals.terminals.map((t) => [
      t.id,
      {
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        destinations: t.destinations ?? [],
        ...(t.operator !== undefined ? { operator: t.operator } : {}),
        ...(t.operators ? { operators: t.operators } : {}),
      },
    ]),
  );
  return {
    timeZone: snapshot.manifest.timeZone,
    terminals,
    cache: withSnapshot(empty, snapshot),
  };
}

// ─── Route pickers ───

export interface Option {
  id: string;
  name: string;
}

export interface Routes {
  /** Terminals with at least one direct ferry, in catalog order. */
  origins: Option[];
  /** Origin id → its direct destinations, in catalog order. */
  destinations: Record<string, Option[]>;
}

export function routes(tt: Timetable): Routes {
  const all = [...tt.terminals.values()];
  const origins = all.filter((t) => t.destinations.length > 0);
  const destinations: Record<string, Option[]> = {};
  for (const o of origins)
    destinations[o.id] = all.filter((t) => o.destinations.includes(t.id)).map(({ id, name }) => ({ id, name }));
  return { origins: origins.map(({ id, name }) => ({ id, name })), destinations };
}

/** A new origin keeps its destination when it can, else takes the first one. */
export function withOrigin(r: Routes, s: ClockState, from: string): ClockState {
  const dests = r.destinations[from] ?? [];
  return { ...s, from, to: dests.some((d) => d.id === s.to) ? s.to : (dests[0]?.id ?? s.to) };
}

/** Flip is offered only when the reverse direction has a direct ferry too. */
export const canFlip = (r: Routes, s: ClockState) => (r.destinations[s.to] ?? []).some((d) => d.id === s.from);

export const step = (s: ClockState, key: "access" | "margin", delta: number): ClockState => ({
  ...s,
  [key]: Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, s[key] + delta)),
});

// ─── Board + answer ───

/** The catalog's entry (it names the pair's operators), or a bare reference for an unknown id. */
function ref(tt: Timetable, id: string): PairTerminal {
  return tt.terminals.get(id) ?? { id, name: id, shortName: id };
}

export function boardAt(tt: Timetable, s: ClockState, now: number): DepartureBoard {
  return boardFromCache(tt.cache, ref(tt, s.from), ref(tt, s.to), now, REGION);
}

const planOf = (s: ClockState): Plan => ({ accessMinutes: s.access, marginMinutes: s.margin, placeLabel: null });

export interface RowView {
  id: string;
  dep: string;
  /** "tomorrow" / "Wed" when the sailing isn't today. */
  day: string | null;
  label: string;
  /** answer: the sailing the headline is about; off: missed/departed/cancelled… */
  tone: "answer" | "catchable" | "off";
}

export type Headline =
  { kind: "figure"; lead: string; parts: { text: string; unit: boolean }[] } | { kind: "line"; text: string };

/** Everything the clock shows, as plain values (serialized into the page). */
export interface ClockView {
  caption: string;
  headline: Headline;
  /** The engine's detail line, split at its middle dots. */
  detail: string[];
  next: string | null;
  notes: string[];
  zoneNote: string | null;
  rows: RowView[];
  foot: string;
  /** The clock the demo is using, in the terminal's zone: "Mon 5:53 PM". */
  clock: string;
  /**
   * The terminal's zone, short ("PT"), when the visitor's differs: the label
   * above the phone then reads "Now: Sun 10:14 AM PT", not a time that looks
   * wrong next to the visitor's own clock. Null when the zones agree (the
   * engine's zoneNote is null), and always null server-side.
   */
  zone: string | null;
  /** Changes only when the answer's sailing does (drives the cross-fade). */
  sailingKey: string;
  /** The earliest instant anything shown can change. */
  nextAt: number;
  /** Plain text for the polite live region. */
  spoken: string;
}

function compute(tt: Timetable, s: ClockState, now: number, deviceTimeZone: string) {
  const board = boardAt(tt, s, now);
  const plan = planOf(s);
  const answer = computeAnswer({ board, now, plan, deviceTimeZone, clock: "h12" });
  return { answer, board, plan, rows: rowsFor(board, now, plan, "h12", answer) };
}

export function clockView(tt: Timetable, s: ClockState, now: number, deviceTimeZone: string): ClockView {
  const tz = tt.timeZone;
  const { answer, board, plan, rows: all } = compute(tt, s, now, deviceTimeZone);
  const { headline, detail, next, notes, zoneNote } = answer.text;
  const layout = headlineLayout(headline);
  return {
    // The board shows a caption only for a trip it picked for a reason it can name (`NEAR YOU`, `YOUR CHOICE`,
    // `YOUR WAY BACK`); a pair picked from the pickers here, with no location and no memory, has none.
    caption: "",
    headline:
      layout.lead && layout.figure
        ? { kind: "figure", lead: layout.lead, parts: headlineParts(layout.figure) }
        : { kind: "line", text: layout.line ?? headline },
    detail: splitDot(detail),
    next,
    notes,
    zoneNote,
    rows: upcoming(all, answer).map((r) => ({
      id: r.sailingId,
      dep: r.dep,
      day: r.day,
      label: r.label,
      tone: r.isAnswer ? "answer" : r.kind === "catchable" ? "catchable" : "off",
    })),
    foot: assumptions({
      mode: null,
      plan,
      // The pair's operator, from the engine; `Demo timetable` never shows here (the bundle is real data).
      operator: operatorLine(board, answer.primary?.sailing.serviceDate ?? localDate(now, tz)),
    }),
    clock: `${absoluteDate(localDate(now, tz)).split(" ")[0] ?? ""} ${fullTime(now, tz, "h12")}`,
    zone: zoneNote ? shortZone(tz, now) : null,
    sailingKey: `${s.from}>${s.to}|${answer.primary?.sailingId ?? answer.state}`,
    nextAt: nextChange(answer, all, now, tz),
    spoken: `${[headline, detail.replaceAll(" · ", ", "), next].filter(Boolean).join(". ")}.`,
  };
}

/** "PT": the zone's short generic name at `now` (Intl, so no table to keep). */
function shortZone(timeZone: string, now: number): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortGeneric" }).formatToParts(now);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

/**
 * The last service day the bundled timetable covers ("2027-02-28"). The hero
 * runs on the visitor's real time, so after this day it reads `Timetable
 * expired` for everyone until the snapshot is rebuilt (`make
 * bundle-timetable`) and the site redeployed; the build warns ahead of it.
 */
export const coverageEnd = (tt: Timetable): string | null =>
  [...new Set([...tt.cache.versions.values()].flat())].sort().at(-1) ?? null;

// ─── The pinned weekday ───

/**
 * The "Show a weekday" instant, derived from the data rather than hard-coded
 * (study A's pickPin): on the first Monday–Friday in the timetable from
 * `today` on, the first sailing after 5 PM on the default route whose
 * "Leave in 12 min" moment comes after the previous boat has left, kept only
 * if the engine really reads "Leave in 12 min" there with no row mid-miss.
 * With no such weekday from `today` on (the timetable ends on a weekend, or
 * `today` is past it), the nearest earlier weekday is used instead, so any
 * build day gets a pin.
 */
export function pickPin(tt: Timetable, today: string, s: ClockState = DEFAULT_STATE): number | null {
  const tz = tt.timeZone;
  const weekdays = [...new Set([...tt.cache.versions.values()].flat())].sort().filter((d) => isoWeekday(d) <= 5);
  const ahead = weekdays.filter((d) => d >= today);
  const behind = weekdays.filter((d) => d < today).reverse();
  const travel = (s.access + s.margin) * 60_000;
  for (const date of [...ahead, ...behind]) {
    const board = boardAt(tt, s, zonedInstant(date, 12, 0, tz));
    const deps = board.sailings
      .filter((x) => x.serviceDate === date && x.status === "scheduled")
      .map((x) => Date.parse(x.scheduledDeparture))
      .sort((a, b) => a - b);
    const evening = zonedInstant(date, 17, 0, tz);
    for (const [i, dep] of deps.entries()) {
      const previous = deps[i - 1];
      if (previous === undefined || dep < evening) continue;
      const pin = dep - travel - 12 * 60_000;
      if (pin <= previous) continue;
      const { answer, rows } = compute(tt, s, pin, tz);
      if (answer.text.headline === "Leave in 12 min" && upcoming(rows, answer).every((r) => r.kind === "catchable"))
        return pin;
    }
  }
  return null;
}

/** "Show a weekday at 5:53 PM": the pinned clock's label, from the pin itself. */
export const pinLabel = (tt: Timetable, pin: number) => `Show a weekday at ${fullTime(pin, tt.timeZone, "h12")}`;

/** whenboat.app for this route. URLs carry from/to only. */
export const boardHref = (s: ClockState) =>
  `${BOARD_URL}/?${new URLSearchParams({ from: s.from, to: s.to }).toString()}`;

/** Everything the island needs to render and hydrate without the timetable. */
export interface ClockProps {
  pin: number;
  pinLabel: string;
  state: ClockState;
  routes: Routes;
  view: ClockView;
}

export function serverProps(tt: Timetable, today: string): ClockProps {
  const state = DEFAULT_STATE;
  const pin = pickPin(tt, today, state);
  if (pin === null)
    throw new Error(`No weekday-evening "Leave in 12 min" moment in the bundled timetable from ${today}`);
  // Server-side there is no visitor zone: render in the terminal's own.
  return { pin, pinLabel: pinLabel(tt, pin), state, routes: routes(tt), view: clockView(tt, state, pin, tt.timeZone) };
}
