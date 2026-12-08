// Test helper: the plan the board builds for a trip with no location in use
// (the usual time and the buffer), through the engine's own `commutePlan`.
import { commutePlan } from "../src/lib/engine/commute";
import type { Usual } from "../src/lib/engine/pace";
import type { Plan, PlanLine } from "../src/lib/engine/types";

export function usualPlan(args: {
  from: string;
  minutes: number;
  source?: Usual["source"];
  bufferMinutes?: number;
  drives?: boolean;
  line?: PlanLine | null;
}): Plan {
  return commutePlan({
    from: args.from,
    usual: { minutes: args.minutes, source: args.source ?? "typed", mode: null, pastDate: false } as Usual,
    pace: "usual",
    bufferMinutes: args.bufferMinutes ?? 0,
    accessTo: "terminal",
    line: args.line ?? null,
    mode: "none",
    near: false,
    held: null,
    hereBand: null,
    beyondWalkDrive: null,
    atTerminal: null,
    drives: args.drives ?? false,
  });
}
