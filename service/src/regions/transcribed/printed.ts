// Helpers for writing a transcription the way an operator prints its tables, so
// each row can be checked against the page by eye (lib/transcription.ts).
// Rules: docs/data-pipeline.md "Transcribed timetables".

import type { TranscribedTrip } from "../../lib/transcription.ts";

/** "7:30am", "12:15pm", "10 am", "1 pm" → "07:30", "12:15", "10:00", "13:00". */
export function clock(printed: string): string {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(printed.trim());
  if (!m) throw new Error(`not a printed time: ${printed}`);
  const h12 = Number(m[1]);
  if (h12 < 1 || h12 > 12) throw new Error(`not a printed time: ${printed}`);
  const pm = (m[3] ?? "").toLowerCase() === "pm";
  const h = (h12 % 12) + (pm ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** "HH:MM" plus whole minutes, on the same day. */
export function plus(hhmm: string, minutes: number): string {
  const total = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + minutes;
  if (total >= 24 * 60) throw new Error(`${hhmm} + ${String(minutes)} runs past midnight`);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** One printed row read as a boat: departure and arrival as the table gives them. */
export const boat = (from: string, depart: string, to: string, arrive: string): TranscribedTrip => ({
  from,
  depart: clock(depart),
  to,
  arrive: clock(arrive),
});
