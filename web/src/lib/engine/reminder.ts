// "Catch this boat" planning. Pure; pinned by service/fixtures/reminders/cases.json.

import { catchable, evaluate } from "./answer";
import { fullTime } from "./time";
import type { Clock, DepartureBoard } from "./types";

export type ReminderSound = "horn" | "quiet";

export interface ReminderPlan {
  result: "armed" | "tooLate" | "cancelled" | "unknownSailing";
  key: string;
  fireAt: number | null;
  alternatives: string[];
  text: {
    title: string | null;
    body: string | null;
    confirmation: string | null;
    summary: string | null;
    message: string | null;
  };
}

export const reminderKey = (region: string, serviceDate: string, tripId: string, originId: string) =>
  `${region}|${serviceDate}|${tripId}|${originId}`;

export function planReminder(args: {
  board: DepartureBoard;
  sailingId: string;
  now: number;
  plan: { accessMinutes: number; marginMinutes: number };
  sound: ReminderSound;
  clock: Clock;
}): ReminderPlan {
  const { board, sailingId, now, plan, sound, clock } = args;
  const tz = board.timeZone;
  const s = board.sailings.find((x) => x.id === sailingId);
  const empty = { title: null, body: null, confirmation: null, summary: null, message: null };
  if (!s)
    return {
      result: "unknownSailing",
      key: "",
      fireAt: null,
      alternatives: [],
      text: { ...empty, message: "That sailing is no longer in the timetable" },
    };
  const key = reminderKey(board.region, s.serviceDate, s.tripId, board.from.id);
  const e = evaluate(s, now, plan);
  const alternatives = catchable(board, now, plan)
    .filter((c) => c.sailing.id !== s.id && c.scheduled > e.scheduled)
    .slice(0, 2)
    .map((c) => c.sailing.id);
  const dep = fullTime(e.scheduled, tz, clock);
  if (s.status !== "scheduled") {
    return {
      result: "cancelled",
      key,
      fireAt: null,
      alternatives,
      text: { ...empty, message: `The ${dep} ferry was cancelled, so its reminder was removed.` },
    };
  }
  if (e.leaveBy <= now) {
    return {
      result: "tooLate",
      key,
      fireAt: e.leaveBy,
      alternatives,
      text: { ...empty, message: "Time to leave now" },
    };
  }
  const fire = fullTime(e.leaveBy, tz, clock);
  return {
    result: "armed",
    key,
    fireAt: e.leaveBy,
    alternatives: [],
    text: {
      title: "Time to leave for the ferry",
      body: `Leave now for the ${dep} ferry from ${board.from.shortName} to ${board.to.shortName}.`,
      confirmation: sound === "horn" ? `Boat horn set for ${fire}` : `Quiet alert set for ${fire}`,
      summary: `${board.from.shortName} → ${board.to.shortName} · ${dep} ferry · ${plan.accessMinutes} min travel + ${plan.marginMinutes} min margin · alert at ${fire}`,
      message: null,
    },
  };
}
