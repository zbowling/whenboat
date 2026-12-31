# The whenboat package

The `whenboat` package answers AI assistants and terminals, as a command on npm and as the MCP server at mcp.whenboat.app. It
also ships a skill that tells an assistant how to use the command. The code is in [`src/`](src/AGENTS.md), and
this folder holds the build, the package's own README and the skill. No rule about boats belongs here, because every answer is
the board's engine at work. Start with [agents.md](../../docs/platforms/agents.md), then [`build.mjs`](build.mjs) and
[`skills/whenboat/SKILL.md`](skills/whenboat/SKILL.md).

## Commands

Run these in `web/`.

- `npm run build:agent`: bundles the command with esbuild into `agent/dist/`, with the bundled timetable beside it.
- `npm run dev:mcp`: the hosted server on this machine (`wrangler.mcp.jsonc`), reading the production API unless told otherwise.
- `npm test`: `../test/agent.test.ts` checks the package.

## Releasing

- `package.json`'s version and `src/version.ts` change together. The test compares them.
- `.github/workflows/npm-release.yml` stages a version when it changes on main, and a maintainer approves it on npm
  ([npm.md](../../docs/release/npm.md)).

## The skill and the README

Both ship in the package and tell an assistant or a person how to use the command. When a command, a flag or a tool changes, they
change with it.

<!-- files -->

Up: [web](../AGENTS.md)

## Folders with their own guide

- [src](src/AGENTS.md): This code answers an assistant's or a terminal's question about a ferry, in the board's own words

## Files, by the doc they follow

### [Release the npm package](../../docs/release/npm.md)

- [build.mjs](build.mjs): Builds the npm package `whenboat` (web/agent/package.json) into dist/: one self-contained ES module with the engine bundled in, the bundled timetable beside…

<!-- /files -->
