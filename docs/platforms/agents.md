# Agents: the `whenboat` CLI, the agent skill and the MCP server

WhenBoat's answer, `Leave here in 12 min`, for AI assistants and the people who
use them. An assistant asks WhenBoat the same question a rider asks the
app, and gets the engine's own words back, with the next boats, any
notices, and a link to the web board for the route. Three pieces share one
core, and whenboat.com/assistants introduces them to riders:

| Piece             | What it is                                                                                                                                                           | Where                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `whenboat` CLI    | An npm package: answers in a terminal, `--json` for scripts and coding agents, the bundled timetable when offline, and `whenboat mcp`, a local MCP server over stdio | `web/agent/` (`npx whenboat oakland sf`)                                     |
| Agent skill       | `SKILL.md` for agents with a shell: when to call the CLI and how to word the answer                                                                                  | `web/agent/skills/whenboat/` (shipped in the npm package)                    |
| Hosted MCP server | A Cloudflare Worker speaking MCP over Streamable HTTP, no sign-in, with an MCP Apps answer card                                                                      | `web/agent/src/worker.ts`, `web/wrangler.mcp.jsonc`, host `mcp.whenboat.app` |

## The moments it serves

The core moments ([product.md](../product.md#3-the-core-moments)) reached
through an assistant instead of an app:

- **At the office:** "When do I need to leave to catch a boat home?" The
  assistant calls `when_to_leave` and reads back the headline, the leave
  time and the arrival, the pickup time the rider passes on.
- **Planning tomorrow:** "When should I leave tomorrow for the morning
  boat?" The same tool with `at` set to the morning.
- **Proactive checks:** assistants that run routines on a schedule can
  call `when_to_leave` before the rider's usual boat and speak up only
  when something is new: a cancellation, suspended service, a delay that moves
  the answer, a `WhenBoat advisory`. The server is stateless; the routine and
  its schedule live in the assistant.
- **Visitors:** "How do I get from the Ferry Building to Sausalito?"
  `find_terminals`, then `ferry_timetable`.
- **A day with a fixed time in it:** "I have a 9:00 meeting on Market
  Street" is `arrive_by`; "lunch in Sausalito, back after 4" is
  `plan_day_trip`; "can I park at Seaplane Lagoon?" is `terminal_info`.

Each answer leads back to WhenBoat: its text ends with the route's link and
its Live boats link, and the card has buttons for the route, the Live boats
map and the apps.

## Rules (the invariants, applied here)

- **Strings come from the engine** (AGENTS.md invariant 2). The core
  (`web/agent/src/core.ts`) runs the web board's own engine and view model
  (`computeAnswer`, `computeArriving`, `rowsFor`, `arrivingRows`,
  `selectAdvisories`, `parkingText`) and passes
  their words through unchanged, in any engine language (`lang`). The
  plain-text layout (`render.ts`) adds only line breaks, the board's `·`
  join and a `▸` on the answer's row. The model is told to quote the
  headline and detail as given (`INSTRUCTIONS` in `mcp.ts`).
- **The plan.** `minutes_to_terminal` and `margin_minutes` are the board's
  two numbers, with its defaults (10 and 5) and bounds (0–180, 0–60).
  Minutes the asker gives count as the rider's own (`ownMinutes`); with
  none, the plan is the two defaults
  (`scenarios/browsing-without-commute.json`). The way of getting there is
  unknown, so the footnote names none. No location: the travel table and
  `Use my location` stay on the rider's device.
- **Whose times.** The footnote's operator words
  ([leave-time.md](../domain/leave-time.md#several-operators)) are about the
  answer's boat. In a timetable they are about the day listed, so
  `whenboat timetable --date` and `ferry_timetable` say `usual schedule` for a
  day that repeats it.
- **Conservative, honest data.** The answer is the engine's: rounded down,
  delays never add time, expired data is never `no service`. Demo data
  carries the engine's demo marker in the footnote. Advisories are notices
  beside the answer, labelled `WhenBoat advisory`, never an input to it.
- **Suspended boats** are marked from the operator's alert, as on the board
  ([suspensions.md](../domain/suspensions.md)). While the next boat is one of
  them the `state` is `suspended`, `leaveBy` is null, and the headline has the
  engine's lead in front: `Ferry service: Suspended`.
- **No rider data** (invariant 5). The MCP server keeps no session and
  stores nothing; Workers Logs are off. Its only outbound calls are the
  public API's GETs: the pair asked about, and the region's terminals,
  notices and parking. The CLI sends the same GETs
  with a `whenboat-cli/<version>` user agent. Every call is in
  [privacy/inventory.md](../privacy/inventory.md#agents-the-cli-and-the-mcp-server).
- **Injected clock** (invariant 3): `clock.ts` is the only place either
  reads the system clock.
- **Links carry only `from` and `to`:** a result's `link` is the board's
  share link (`shareUrl`), and the Live boats link is the same with
  `#live-boats` (`links.ts`). An answer about no pair links to the board.
- **An arrive-by time is set when it is asked.** The engine's `setAt` is
  the moment of the question, because the server remembers no earlier one.
- **A day with nothing to offer says so.** For a time on another day with no
  boat to offer, the result has that day's line as its `headline` (`No boats
  tomorrow`), no rows and a null `leaveBy`, never the next boat now. A day
  trip's way back does the same, counted from now: once that day's boats have
  gone it names the last one.

## Architecture

The code is part of the web product because it runs the TypeScript
reference engine; nothing is copied. `web/agent/src/`:

| File               | Role                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core.ts`          | `terminals`, `whenToLeave` (with `by`, arriving by a time), `dayTrip`, `timetable`, `serviceNotices`, `terminalInfo`: one ask in, plain values out                                                                                                                                                                                                                                                      |
| `source.ts`        | Where the timetable comes from. `liveSource`: `GET /v1/regions/{r}/terminals`, `/departures?from&to&date=<yesterday>&days=8` (realtime overlay included), `/alerts` and `/parking`. `snapshotSource`: the bundled snapshot through the board's own `boardFromCache` (no realtime, notices or parking). `withFallback`: the bundled timetable only when the API can't be reached at all, never for a 4xx |
| `terminals.ts`     | Name to terminal: ids (and retired ids, through `retired[].replacedBy`), whole names, then every word typed, with a few aliases (`sf`, `ssf`, `st`, `jls`). Several matches are never guessed: the error lists them                                                                                                                                                                                     |
| `mcp.ts`           | The MCP server, transport-neutral: `handle(message) → reply`                                                                                                                                                                                                                                                                                                                                            |
| `ui.ts`            | The MCP Apps view (`ui://whenboat/board.html`, also served at its first address, `ui://whenboat/when-to-leave.html`)                                                                                                                                                                                                                                                                                    |
| `links.ts`         | The whenboat.app links an answer carries                                                                                                                                                                                                                                                                                                                                                                |
| `worker.ts`        | Streamable HTTP: `POST /mcp`, JSON responses, `202` for notifications, `405` for `GET` (no server stream), CORS open, a 64 KiB request cap                                                                                                                                                                                                                                                              |
| `cli.ts`, `bin.ts` | The CLI and `whenboat mcp` (stdio, newline-delimited JSON-RPC)                                                                                                                                                                                                                                                                                                                                          |

`npm run build:agent` (`agent/build.mjs`) bundles `bin.ts` with esbuild into
`agent/dist/whenboat.mjs`, one ES module with no runtime dependencies, and
copies the bundled snapshot beside it.

## The MCP server

Endpoint `https://mcp.whenboat.app/mcp`, no authentication (public
timetable data only). Protocol revisions: `2025-03-26`, `2025-06-18`,
`2025-11-25` through `initialize`, and the stateless `2026-07-28` through
`server/discover` and per-request `_meta`. Every result carries
`resultType: "complete"`; list and read results carry `ttlMs` and
`cacheScope: "public"`. Capabilities: tools, resources, and the MCP Apps
extension `io.modelcontextprotocol/ui`.

Tools (all `readOnlyHint: true`, `destructiveHint: false`,
`idempotentHint: true`, `openWorldHint: false`, each with a `title`):

| Tool              | Arguments                                                                                                                                                                                                                          | Returns                                                                                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find_terminals`  | `query?`                                                                                                                                                                                                                           | `source`, and terminals (id, name, short name) with the terminals each has a direct boat to                                                                                                                                                                                                     |
| `when_to_leave`   | `from`, `to`, `minutes_to_terminal?`, `margin_minutes?`, `at?` (up to 7 days ahead), `boat?` (a row's `id`, to ask about that boat), `lang?`, `clock?` (`12h`, `24h`), `time_zone?` (the rider's zone, for the engine's zone note) | `LeaveResult`: state, headline, detail, next, notes, zone note, spoken sentence, `leaveBy`, up to four rows, the answer's among them (departs, arrival, gate, the engine's row words and any fresh `est.`, timetable ISO instants), notices, footnote, realtime status, `synthetic`, link. Card |
| `arrive_by`       | as `when_to_leave` without `at`, plus `there_by` and `minutes_after_ferry?` (from the ferry to the place, default 0)                                                                                                               | `LeaveResult` for the boat that gets there in time, with `arrive`: `Arrive by 9:00 AM`, `There about 8:52 · 8 min early`, or why no boat makes it and the soonest that does. Each row says when it gets there and how early or late. Card                                                       |
| `plan_day_trip`   | as `arrive_by` without `boat`, plus `back_after` and `minutes_back_to_terminal?`                                                                                                                                                   | The answer there, that day's boats back from `back_after`, and the last boat back. Card                                                                                                                                                                                                         |
| `ferry_timetable` | as `when_to_leave` without `boat`, plus `date?` (yesterday to six days ahead)                                                                                                                                                      | `TimetableResult`: every sailing that service date as the board's rows, the last boat, the days to choose from, and the engine's date line (`No service on Sun`). Card                                                                                                                          |
| `service_notices` | `terminal?`, `at?`, `lang?`, `clock?`                                                                                                                                                                                              | Notices in effect, each with its source's label and the terminals it names, or that they could not be read                                                                                                                                                                                      |
| `terminal_info`   | `terminal`, `at?`, `lang?`, `clock?`                                                                                                                                                                                               | Direct boats, wheelchair boarding, the terminal's page, and its parking as the apps word it (price, spaces, ways to pay). A terminal with no parking listed says so, never `no parking`                                                                                                         |

Each result has a text block (the CLI's text) and `structuredContent` (the
JSON). A question that can't be answered as asked (an unknown or ambiguous
terminal, no direct boat, a value out of range, an argument the tool doesn't
take) is a tool error
(`isError: true`) whose text names the terminals to choose from, so the
model can ask the rider or retry.

**The answer card** is an MCP Apps view: one self-contained HTML page with
no network access (`csp` with no domains), drawn from the tool result's
`structuredContent` with `textContent` only, in the Calm v3 tokens, light
and dark from the host's `theme`. It shows the answer, notices, rows and
footnote in the answer's language.

- **Buttons back to WhenBoat:** `Open WhenBoat` (the route), `Live boats`
  (the route's map) and `Get the apps` (`whenboat.app/apps`), through
  `ui/open-link`, only for `https://whenboat.app/` links.
- **Changes in place,** where the host lets a card call its server's tools
  (`hostCapabilities.serverTools`): switch direction, change the minutes to
  the terminal, tap another boat, open the timetable and pick a day. Each
  calls the same read-only tools, then tells the assistant what the card
  shows (`ui/update-model-context`), so its next reply matches. Without
  `serverTools` those controls don't show.
- **A countdown never goes stale.** The card asks again each minute while
  it is visible, for 30 minutes after the rider last touched it. After that,
  or when it can't ask, the leave time replaces the countdown.

Hosts without MCP Apps show the text block. Captures (in a test host):
[light](../screenshots/agents/answer-card-light.png),
[dark](../screenshots/agents/answer-card-dark.png), and a day out in
[light](../screenshots/agents/day-trip-light.png) and
[dark](../screenshots/agents/day-trip-dark.png).

## Distribution

| Where                               | What it takes                                                                                                                                                                                                                                                                                                                                                                  | Status                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| npm, package `whenboat`             | A version change on `main`, then an approval on npmjs.com ([release/npm.md](../release/npm.md))                                                                                                                                                                                                                                                                                | [state.md](../state.md#agents) |
| Claude connectors directory         | Remote server over HTTPS; every tool with `title` and `readOnlyHint`; no auth is accepted for public data; documentation URL, privacy policy URL, support contact, icon; 3–5 PNG screenshots of the card at least 1000 px wide with their prompts; allowed link URIs `https://whenboat.app` so the card's link opens without a prompt. Submitted at claude.ai/directory/manage | as above                       |
| ChatGPT apps                        | MCP server with MCP Apps UI; `readOnlyHint`, `destructiveHint` and `openWorldHint` set explicitly on every tool; CSP domain lists; a privacy policy; a verified developer                                                                                                                                                                                                      | as above                       |
| Other assistants and MCP registries | The same server URL; most take a remote MCP URL directly                                                                                                                                                                                                                                                                                                                       | as above                       |
| Agent skills                        | `skills/whenboat/SKILL.md` ships in the npm package; it also fits a plugin that pairs the skill with the hosted server                                                                                                                                                                                                                                                         | as above                       |

## Tests

`web/test/agent.test.ts` (in `npm test`):

- Every golden scenario without location (`service/fixtures/scenarios`)
  through `whenToLeave`: state, the five answer lines, the spoken sentence
  and the leave-by equal the fixture word for word, in 12- and 24-hour
  time, and the printed text carries them unchanged.
- The arrive-by golden cases (`service/fixtures/arrive`) a question can
  express: the time, the arrival or the reason it can't be made.
- The rows: a boat that doesn't run keeps its place, the headline's boat is
  always among them, and they are heard in the board's order.
- Day trips, notices for one terminal, missing parking data, and the links
  back to the board on every answer about a pair.
- The agent's default plan is the one in
  `scenarios/browsing-without-commute.json`; the demo marker survives.
- Terminal names: ids, names, aliases, retired ids, and no guessing.
- The live source's request (only the pair, from yesterday) and the
  fallback rule.
- MCP: `initialize` negotiation, `server/discover`, notifications, unknown
  methods, every tool's annotations, tool errors, the card's resource and
  its no-network check; the Worker's HTTP rules.
- The CLI's argument parser and the package version.

## Not built

- **Location.** An assistant often knows where the rider is; the server
  takes no position, so no `from here` estimate. Adding one means a
  position in a request, a privacy change first.
- **Woodstock.** The shuttle pair answers like any pair; the Woodstock
  wording (`dock`, the shuttle noun) is not offered.
- **Boat positions.** Answers link to the Live boats map; no tool returns
  `GET /v1/regions/{r}/vessels`.
- **How full a boat usually is.** Not in the agent's answers.
- **Alerts pushed to an assistant.** The server never sends anything on its
  own; a routine asks again.
- **The CLI's own words** are English only (its help, errors and the
  offline line); the answers follow `--lang`.

<!-- files -->

## Code that follows this page

- **Web:** [assistants.astro](../../web/site/pages/assistants.astro), [assistants.ts](../../web/site/lib/assistants.ts), [bin.ts](../../web/agent/src/bin.ts), [cli.ts](../../web/agent/src/cli.ts), [clock.ts](../../web/agent/src/clock.ts), [core.ts](../../web/agent/src/core.ts), [errors.ts](../../web/agent/src/errors.ts), [links.ts](../../web/agent/src/links.ts), [mcp.ts](../../web/agent/src/mcp.ts), [render.ts](../../web/agent/src/render.ts), [source.ts](../../web/agent/src/source.ts), [terminals.ts](../../web/agent/src/terminals.ts), [ui.ts](../../web/agent/src/ui.ts), [worker.ts](../../web/agent/src/worker.ts)

<!-- /files -->
