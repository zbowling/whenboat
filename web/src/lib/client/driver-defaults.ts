// Driver defaults the board needs without the travel table
// (docs/domain/travel-time.md, "Driver defaults", owner decision 2026-12-07,
// provisional): each terminal's usual park-and-walk minutes and its
// boarding-line windows, bundled from the region config
// (src/data/sfbay-driver-defaults.json, pinned to
// service/src/regions/sfbay.ts by the service's
// test/unit/driver-defaults.test.ts, which also checks the shipped travel
// table against the same config).
//
// The travel table carries the same numbers, but it loads only while
// `Estimate from my location` is on. A typed drive commute needs the line
// with the switch off, and its editor needs the terminal's parking, so both
// come from here: the same bytes for everyone, no request, nothing about
// where the rider is. Whether a sailing takes the line, and every word about
// it, is the engine's (`lineMinutes`, `footnotePlan`).

import bundled from "../../data/sfbay-driver-defaults.json";
import { REGION } from "../config";
import type { LineWindow, PlanLine } from "../engine/types";
import { DEFAULT_PARKING_MINUTES } from "./prefs";

interface TerminalDefaults {
  parkAndWalkMinutes: number;
  line?: LineWindow[];
}

const TERMINALS: Record<string, TerminalDefaults | undefined> = bundled.region === REGION ? bundled.terminals : {};

/** The terminal's usual park-and-walk minutes, or null for a terminal with no entry. */
export const usualParking = (terminal: string | null): number | null =>
  terminal ? (TERMINALS[terminal]?.parkAndWalkMinutes ?? null) : null;

/**
 * The terminal's usual parking as a commute editor may use it, or null. Only
 * a terminal whose driver defaults the owner approved counts, which for now
 * reads as: it lists a boarding line (Alameda Seaplane alone). Every other
 * terminal's number is still the band's estimate and nothing more, so its
 * editor keeps the 5 it always had (owner question D3).
 */
export const commuteUsual = (terminal: string | null): number | null =>
  terminal && (TERMINALS[terminal]?.line?.length ?? 0) > 0 ? usualParking(terminal) : null;

/**
 * Where a commute's `Parking and walk to the gate` starts for a drive from
 * `terminal`: the approved usual minutes (`commuteUsual`), never under the 5
 * every terminal started at before (a default only ever moves a leave-by
 * earlier); 5 everywhere else. A number the rider saved is never rewritten.
 */
export const parkingDefault = (terminal: string | null): number =>
  Math.max(DEFAULT_PARKING_MINUTES, commuteUsual(terminal) ?? 0);

/**
 * A plan's `line` for a board from `terminal`: the bundled windows, with the
 * loaded travel table's (`table`, the engine's `planLine`) beside them. The
 * engine takes the largest matching window, so two copies of one window
 * change nothing and a differing pair resolves to the earlier leave-by.
 */
export function lineFor(terminal: string, timeZone: string, table: PlanLine | null = null): PlanLine | null {
  const windows = [...(TERMINALS[terminal]?.line ?? []), ...(table?.windows ?? [])];
  return windows.length ? { timeZone, windows } : null;
}

/** The largest line allowance any of the terminal's bundled windows gives (0: none), for the commute editor's help line. */
export const largestLine = (terminal: string | null): number =>
  Math.max(0, ...((terminal ? TERMINALS[terminal]?.line : null) ?? []).map((w) => w.minutes));
