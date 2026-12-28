// The router's daily allowance: how many questions one region's container
// answers in a UTC day, whoever asks (docs/domain/travel-router.md). Pure: the
// Durable Object keeps the count, which holds a day and a number and nothing
// of any question.

/** Questions a region's router answers in a UTC day. Edge cache hits never reach it. */
export const DAILY_QUESTIONS = 5000;

const DAY_MS = 86_400_000;

export interface DayCount {
  /** Whole UTC days since 1970. */
  day: number;
  asked: number;
}

/** The router has answered its day's questions: ask again after this many seconds. */
export interface Spent {
  retryAfter: number;
}

/** Counts one more question at `now`: the count to keep, or `Spent` when the day's allowance is used. */
export function countQuestion(kept: DayCount | undefined, now: number): DayCount | Spent {
  const day = Math.floor(now / DAY_MS);
  const asked = kept?.day === day ? kept.asked : 0;
  if (asked >= DAILY_QUESTIONS) return { retryAfter: Math.ceil(((day + 1) * DAY_MS - now) / 1000) };
  return { day, asked: asked + 1 };
}
