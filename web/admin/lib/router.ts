// The travel time router's numbers in words.
// Rules: docs/domain/travel-router.md, "Watching it".
import type { Router } from "./api";

export const sum = (counts: number[]): number => counts.reduce((a, b) => a + b, 0);

/** `250 ms`, `2.2 s`, `15 s`. */
export const wait = (ms: number): string =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${Number((ms / 1000).toFixed(ms < 10_000 ? 1 : 0))} s`;

/** `under a minute`, `42 min`, `3 h 5 min`. */
export function length(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (ms > 0 && minutes === 0) return "under a minute";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export const megabytes = (bytes: number): string => `${Math.round(bytes / 1_048_576).toLocaleString("en-US")} MB`;

/** The names of the speed groups, each from where the one before it ends. */
export const speedRows = (speeds: Router["speeds"]): { name: string; total: number }[] =>
  speeds.map(({ underMs, answers }, i) => {
    const from = speeds[i - 1]?.underMs ?? null;
    const name =
      underMs === null
        ? `${wait(from ?? 0)} or more`
        : from === null
          ? `Under ${wait(underMs)}`
          : `${underMs < 1000 ? from : wait(from)} to ${wait(underMs)}`;
    return { name, total: answers };
  });

/** Today so far, in a sentence. */
export function today({ questions }: Router): string {
  const last = (counts: number[]) => counts.at(-1) ?? 0;
  const failed = last(questions.failed);
  const asked = last(questions.answered) + last(questions.nothing) + last(questions.cached) + failed;
  if (asked === 0) return "No questions so far today.";
  const count = `${asked.toLocaleString("en-US")} ${asked === 1 ? "question" : "questions"} so far today`;
  return failed === 0 ? `${count}, all answered.` : `${count}, ${failed.toLocaleString("en-US")} not answered.`;
}
