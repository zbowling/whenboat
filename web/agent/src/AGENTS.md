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
