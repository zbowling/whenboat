// The leave-time engine. Pure: (board, now, plan) → Answer. No I/O, no clock.
// Rules are specified in docs/domain/leave-time.md and pinned by
// service/fixtures/scenarios/*.json. Swift and Kotlin implement the same rules.

import type { Answer, AnswerState, Clock, DepartureBoard, Plan, Sailing } from "./types";
import { absoluteDate, addDays, clockTime, dayLabel, localDate, parseInstant, zoneName } from "./time";

/** An estimate observed at most this long ago is "fresh". Inclusive. */
export const FRESH_ESTIMATE_SECONDS = 600;

export interface Evaluated {
  sailing: Sailing;
  scheduled: number;
  predicted: number | null;
  estimate: "none" | "fresh" | "stale";
  /** Departure used for the deadline: a fresh earlier estimate, else the timetable. */
  effectiveDeparture: number;
  leaveBy: number;
  /** A rider already walking may still make it until this instant. */
  retainUntil: number;
  usable: boolean;
}

export function evaluate(s: Sailing, now: number, plan: Pick<Plan, "accessMinutes" | "marginMinutes">): Evaluated {
  const scheduled = parseInstant(s.scheduledDeparture);
  const predicted = s.predictedDeparture ? parseInstant(s.predictedDeparture) : null;
  let estimate: Evaluated["estimate"] = "none";
  if (predicted !== null) {
    const observed = s.predictionObservedAt ? parseInstant(s.predictionObservedAt) : Number.NEGATIVE_INFINITY;
    const age = Math.max(0, Math.floor((now - observed) / 1000));
    estimate = age <= FRESH_ESTIMATE_SECONDS ? "fresh" : "stale";
  }
  const effectiveDeparture = estimate === "fresh" && predicted! < scheduled ? predicted! : scheduled;
  const leaveBy = effectiveDeparture - (plan.accessMinutes + plan.marginMinutes) * 60_000;
  const retainUntil = estimate === "fresh" ? Math.max(scheduled, predicted!) : scheduled;
  const usable = s.status === "scheduled" && s.boarding !== "none" && s.alighting !== "none";
  return { sailing: s, scheduled, predicted, estimate, effectiveDeparture, leaveBy, retainUntil, usable };
}

/** Whole seconds until leave-by, rounded down (conservative). */
export const secondsUntil = (leaveBy: number, now: number) => Math.floor((leaveBy - now) / 1000);

/** Catchable sailings in departure order: usable and leave-by at or after now. */
export function catchable(
  board: DepartureBoard,
  now: number,
  plan: Pick<Plan, "accessMinutes" | "marginMinutes">,
): Evaluated[] {
  return board.sailings
    .map((s) => evaluate(s, now, plan))
    .filter((e) => e.usable && e.leaveBy >= now)
    .sort(
      (a, b) =>
        a.effectiveDeparture - b.effectiveDeparture ||
        a.scheduled - b.scheduled ||
        (a.sailing.id < b.sailing.id ? -1 : 1),
    );
}

export function headlineFor(seconds: number, leaveBy: number, tz: string, clock: Clock): string {
  if (seconds < 60) return "Leave now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Leave in ${minutes} min`;
  if (minutes < 180) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `Leave in ${h} hr` : `Leave in ${h} hr ${m} min`;
  }
  return `Leave at ${clockTime(leaveBy, tz, clock)}`;
}

export function computeAnswer(args: {
  board: DepartureBoard;
  now: number;
  plan: Plan;
  deviceTimeZone: string;
  clock: Clock;
}): Answer {
  const { board, now, plan, deviceTimeZone, clock } = args;
  const tz = board.timeZone;
  const t = (ms: number) => clockTime(ms, tz, clock);
  const today = localDate(now, tz);
  const all = board.sailings.map((s) => evaluate(s, now, plan));
  const options = catchable(board, now, plan);
  const primary = options[0] ?? null;
  const second = options[1] ?? null;
  const coverage = board.schedule.coverage;
  const todayStatus = board.dates.find((d) => d.date === today)?.status ?? "unknown";

  // Which state are we in?
  let state: AnswerState;
  const primaryIsToday =
    primary !== null && (localDate(primary.effectiveDeparture, tz) === today || primary.sailing.serviceDate === today);
  if (primary && primaryIsToday) {
    state = secondsUntil(primary.leaveBy, now) < 60 ? "leaveNow" : "leave";
  } else if (coverage === null) {
    state = "unverified";
  } else if (todayStatus === "noService") {
    state = "noServiceToday";
  } else if (todayStatus === "service") {
    state = "noMoreToday";
  } else if (coverage.end <= today) {
    state = "expired";
  } else {
    state = "unverified";
  }

  const notes: string[] = [];
  let headline: string;
  let detail: string;
  let nextLine: string | null = null;
  let missed: Evaluated | null = null;

  if (state === "leave" || state === "leaveNow") {
    const p = primary!;
    const seconds = secondsUntil(p.leaveBy, now);
    headline = headlineFor(seconds, p.leaveBy, tz, clock);
    const who = plan.placeLabel ? `Leave ${plan.placeLabel} by` : "Leave by";
    detail = `${who} ${t(p.leaveBy)} · ${t(p.scheduled)} ferry`;
    nextLine =
      second?.sailing.serviceDate === p.sailing.serviceDate
        ? `Next option: leave ${t(second.leaveBy)}`
        : "Last boat of the day";

    // 1. Cancellations / skipped stops between now and the answer.
    for (const e of all) {
      if (e.sailing.status === "scheduled") continue;
      if (e.scheduled > now && e.scheduled < p.scheduled) {
        notes.push(
          e.sailing.status === "cancelled"
            ? `${t(e.scheduled)} ferry cancelled`
            : `${t(e.scheduled)} ferry skips this stop`,
        );
      }
    }
    // 2. The outgoing sailing whose leave time has passed but which has not left.
    missed =
      all.filter((e) => e.usable && e.leaveBy < now && e.retainUntil > now).sort((a, b) => b.leaveBy - a.leaveBy)[0] ??
      null;
    if (missed) {
      const est =
        missed.estimate === "fresh" && missed.predicted !== missed.scheduled ? ` · est. ${t(missed.predicted!)}` : "";
      notes.push(`Past your usual leave time for the ${t(missed.scheduled)} ferry${est}`);
    }
    // 3. Estimate for the answer itself.
    if (p.estimate === "fresh" && p.predicted !== p.scheduled) {
      notes.push(
        p.predicted! > p.scheduled
          ? `Estimated ${t(p.predicted!)} departure · still leave by ${t(p.leaveBy)}`
          : `Estimated ${t(p.predicted!)} departure · leave by ${t(p.leaveBy)}`,
      );
    } else if (p.estimate === "stale") {
      const observed = parseInstant(p.sailing.predictionObservedAt!);
      notes.push(
        `Estimate of ${t(p.predicted!)} is ${Math.floor((now - observed) / 60_000)} min old · using timetable`,
      );
    }
    if (coverage === null) notes.push("Timetable coverage unknown");
  } else if (state === "noMoreToday" || state === "noServiceToday") {
    headline = state === "noMoreToday" ? "No more boats today" : "No boats today";
    if (primary) {
      const day = dayLabel(primary.sailing.serviceDate, today);
      detail = `Next: ${day} ${t(primary.scheduled)} ferry · leave by ${t(primary.leaveBy)}`;
    } else {
      const tomorrow = addDays(today, 1);
      if (!coverage || coverage.end <= tomorrow) detail = "No verified timetable for tomorrow yet";
      else {
        const n = board.dates.filter((d) => d.date > today).length;
        detail = n <= 1 ? "No boats tomorrow" : `No boats in the next ${n} days`;
      }
    }
    if (state === "noMoreToday") {
      const last = all
        .filter((e) => e.sailing.serviceDate === today && e.sailing.status === "scheduled")
        .sort((a, b) => b.scheduled - a.scheduled)[0];
      nextLine = last ? `Last boat today was ${t(last.scheduled)}` : null;
    }
  } else if (state === "expired") {
    headline = "Timetable expired";
    detail = `Verified timetable ended ${absoluteDate(addDays(coverage!.end, -1))}`;
    nextLine = "Check the operator for current times";
  } else {
    headline = "Timetable unverified";
    if (primary) {
      const day = dayLabel(primary.sailing.serviceDate, today);
      detail = `Next: ${day} ${t(primary.scheduled)} ferry · leave by ${t(primary.leaveBy)}`;
    } else detail = "Coverage unknown · check the operator";
  }

  const zoneNote = deviceTimeZone !== tz ? `Times in ${zoneName(tz, now)}` : null;

  return {
    state,
    primary: primary
      ? {
          sailingId: primary.sailing.id,
          leaveBy: primary.leaveBy,
          secondsRemaining: secondsUntil(primary.leaveBy, now),
          sailing: primary.sailing,
        }
      : null,
    next: second ? { sailingId: second.sailing.id, leaveBy: second.leaveBy, sailing: second.sailing } : null,
    missed: missed ? { sailingId: missed.sailing.id, sailing: missed.sailing } : null,
    estimate: primary ? primary.estimate : "none",
    text: { headline, detail, next: nextLine, notes, zoneNote },
  };
}

/**
 * The next instant at which the answer's text can change without new data.
 * Widgets and menu-bar items schedule exactly one refresh at this instant
 * instead of polling.
 */
export function nextTextChange(answer: Answer, now: number): number | null {
  if (!answer.primary) return null;
  const s = answer.primary.secondsRemaining;
  if (answer.state === "leave" || answer.state === "leaveNow") {
    if (s < 0) return now;
    // The minute count drops one millisecond after leaveBy − m·60s.
    const m = Math.floor(s / 60);
    const boundary = answer.primary.leaveBy - m * 60_000 + 1;
    return boundary > now ? boundary : now + 1000;
  }
  return answer.primary.leaveBy + 1;
}
