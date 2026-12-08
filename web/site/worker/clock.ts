// The Worker's clock provider: the only place it reads the system clock
// (AGENTS.md invariant 3). Everything else takes `now` as a dependency.
export const systemNow = (): Date => new Date();
