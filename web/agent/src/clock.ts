// The clock provider for the CLI and the MCP server: the one place either
// reads the system clock (AGENTS.md invariant 3). Everything else takes `now`.
// Rules: docs/platforms/agents.md, "Rules".

export type Now = () => number;

export const systemNow: Now = () => Date.now();
