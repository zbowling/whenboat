// Boats an operator's alert calls suspended (docs/domain/suspensions.md).
// Pure: GET /alerts lists the routes and until when, and a board built on this
// device marks the sailings in that time. The answer and the rows do the rest.
// Pinned by service/fixtures/suspensions/cases.json.

import { parseInstant } from "./time";
import type { BoatSuspension, DepartureBoard } from "./types";

/** `suspensions` of GET /alerts, checked. */
export interface Suspension extends BoatSuspension {
  route: string;
  /** Null: already under way. */
  start: string | null;
  until: string;
}

const isInstant = (x: unknown): x is string => typeof x === "string" && !Number.isNaN(Date.parse(x));

/** The well-formed entries of a list as received; a list an older server doesn't send is empty. */
export function readSuspensions(list: unknown): Suspension[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x): x is Suspension => {
    if (typeof x !== "object" || x === null) return false;
    const s = x as Record<string, unknown>;
    return (
      typeof s.route === "string" &&
      (s.start === null || isInstant(s.start)) &&
      isInstant(s.until) &&
      (s.service === "ferry" || s.service === "shuttle") &&
      (s.state === "suspended" || s.state === "unconfirmed")
    );
  });
}

/**
 * The board with its suspended sailings marked: those of a listed route whose
 * timetable departure is in `[start, until)`. `suspended` wins over
 * `unconfirmed`. A mark isn't a cancellation: the sailing keeps its status.
 * Flow: docs/flows/suspensions.md#mark-the-boats
 */
export function markSuspended(board: DepartureBoard, list: readonly Suspension[]): DepartureBoard {
  if (list.length === 0) return board;
  return {
    ...board,
    sailings: board.sailings.map((s) => {
      const departs = parseInstant(s.scheduledDeparture);
      const on = list.filter(
        (x) =>
          x.route === s.routeId &&
          (x.start === null || parseInstant(x.start) <= departs) &&
          departs < parseInstant(x.until),
      );
      const by = on.find((x) => x.state === "suspended") ?? on[0];
      return by ? { ...s, suspension: { state: by.state, service: by.service } } : s;
    }),
  };
}
