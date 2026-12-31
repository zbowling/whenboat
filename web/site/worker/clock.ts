// The one place whenboat.com's Worker reads the system clock
// (AGENTS.md invariant 3). Everything else takes `now` as a dependency.
// Rules: docs/marketing/beta-signup.md.
export const systemNow = (): Date => new Date();
