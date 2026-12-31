// The error for a question that can't be answered as asked, with the terminals to choose from instead.
// Rules: docs/platforms/agents.md, "Rules".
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
