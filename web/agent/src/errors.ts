import type { TerminalEntry } from "./source";

/** A question that can't be answered as asked: an unknown or ambiguous terminal, a value out of range. */
export class UsageError extends Error {
  constructor(
    message: string,
    /** Terminals the asker can choose from instead. */
    readonly candidates: TerminalEntry[] = [],
  ) {
    super(message);
  }
}
