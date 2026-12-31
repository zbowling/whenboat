# The agent package's code

This code answers an assistant's or a terminal's question about a ferry, in the board's own words. The answer itself, and every word
of it, belongs in [the engine](../../src/lib/engine/AGENTS.md). The build and the skill are in the [folder above](../AGENTS.md).
Start with [`core.ts`](core.ts), where a question becomes a result, then [`mcp.ts`](mcp.ts) for the tools and
[`cli.ts`](cli.ts) for the command.

A question arrives through `cli.ts`, or through `mcp.ts` (hosted by `worker.ts`, or run by `whenboat mcp`). `terminals.ts` finds the
terminal it names, `source.ts` gets the timetable, `core.ts` runs the engine, and `render.ts` lays the result out as text. The rules
are in [agents.md](../../../docs/platforms/agents.md#rules-the-invariants-applied-here).

## Answers

- `core.ts` runs the board's engine and view model only. Every word of an answer is the engine's.
- `render.ts` adds layout, never words of an answer. Its own labels name facts that have no engine words, in English.
- A new field comes from a function in the engine or the board's model, never from code written here.

## Privacy

- Stateless and silent: no session, no storage and no logging of what was asked.
- Each request it makes has a row in [inventory.md](../../../docs/privacy/inventory.md#agents-the-cli-and-the-mcp-server).
- `clock.ts` is the only file of the command and the server that reads the system clock. The card's script reads the browser's,
  to tell when to ask again.

## The answer card

- `ui.ts` is one page with no network. It draws with `textContent` only.
- It links only to `https://whenboat.app/`.
- It makes no request of its own. A tap, or its timer while it is in view, asks again through the host (`tools/call`). How often
  is in [agents.md](../../../docs/platforms/agents.md#the-mcp-server).

## Tools

Every tool keeps `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint`. Connector directories check them,
and so does `test/agent.test.ts`.

<!-- files -->

Up: [web/agent](../AGENTS.md)

## Files, by the doc they follow

### [Agents: the `whenboat` CLI, the agent skill and the MCP server](../../../docs/platforms/agents.md)

- [bin.ts](bin.ts): The `whenboat` command's first file: runs the CLI on the words after the command and exits with its code
- [cli.ts](cli.ts): The `whenboat` command shows ferry leave times in a terminal, for people and for agents with a shell
- [clock.ts](clock.ts): The clock provider for the CLI and the MCP server: the one place either reads the system clock (AGENTS.md invariant 3)
- [core.ts](core.ts): The answer for agents: the CLI and the MCP server both call this
- [errors.ts](errors.ts): The error for a question that can't be answered as asked, with the terminals to choose from instead
- [links.ts](links.ts): The links a result gives the rider, to the board for its route, the Live boats map and the apps
- [mcp.ts](mcp.ts): WhenBoat as a Model Context Protocol server: read-only tools over core.ts and one interactive MCP Apps view (ui.ts)
- [render.ts](render.ts): Writes a result as plain text for a terminal or a chat, in the engine's words and the board's order
- [source.ts](source.ts): Where an answer's timetable comes from
- [terminals.ts](terminals.ts): Turns what a person or an assistant typed into one terminal of the catalog ("oakland", "Main Street", "sf ferry building", "SF")
- [ui.ts](ui.ts): The MCP Apps view (`ui://whenboat/board.html`): the card a host that shows MCP Apps draws in the conversation beside a when\_to\_leave, arrive\_by, plan\_day\_trip…
- [worker.ts](worker.ts): The hosted WhenBoat MCP server (wrangler.mcp.jsonc): Streamable HTTP at POST /mcp, stateless, no authentication (public timetable data only)

### [Release the npm package](../../../docs/release/npm.md)

- [version.ts](version.ts): The package version (agent/package.json; test/agent.test.ts keeps them equal)

<!-- /files -->
