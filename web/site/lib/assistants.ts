// The facts whenboat.com's /assistants page states about the agent package
// (agent/, docs/platforms/agents.md). The tool list is the MCP server's own,
// so the page names exactly what the server offers.
import { TOOLS } from "../../agent/src/mcp";

export const ASSISTANTS_PAGE = "/assistants";
/** The hosted MCP server's endpoint (wrangler.mcp.jsonc's production route). */
export const MCP_URL = "https://mcp.whenboat.app/mcp";
export const NPM_PACKAGE = "whenboat";
export const NPM_URL = `https://www.npmjs.com/package/${NPM_PACKAGE}`;

export const tools = TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description }));
