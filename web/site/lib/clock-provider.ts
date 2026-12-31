// The one place whenboat.com's pages read the system clock (AGENTS.md
// invariant 3). Everything else on them takes `now` as an argument.
//
// The hero clock runs in one of two modes and always says which:
// - pinned: it starts at the "Show a weekday" instant and moves in whole
//   minutes, so "Leave here in 12 min" stays 12 until a real minute has passed;
// - real: the visitor's real time.
// Rules: docs/marketing/site.md, "The hero clock".

/** Milliseconds since the epoch, from the system clock. */
export const systemNow = (): number => Date.now();

export interface DemoClock {
  readonly pinned: boolean;
  now(): number;
  /** Milliseconds until the pinned clock's next whole-minute step. */
  msToNextStep(): number;
}

export function pinnedClock(pin: number, read: () => number = systemNow): DemoClock {
  const base = read();
  return {
    pinned: true,
    now: () => pin + Math.floor((read() - base) / 60_000) * 60_000,
    msToNextStep: () => 60_000 - ((read() - base) % 60_000) + 5,
  };
}

export function realClock(read: () => number = systemNow): DemoClock {
  return { pinned: false, now: read, msToNextStep: () => 60_000 - (read() % 60_000) + 5 };
}
