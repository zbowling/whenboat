# whenboat

When to leave for the ferry, from your terminal. San Francisco Bay ferries:
San Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry and
Treasure Island Ferry.

```console
$ npx whenboat oakland sf
Oakland → San Francisco

Leave here in 12 min
Leave by 5:00 · 5:20 ferry
Next option: leave 5:45

▸ 5:20           leave 5:00 · arrives 5:45
  6:05           leave 5:45 · arrives 6:30

10 min to the terminal + 5 min margin · San Francisco Bay Ferry timetable
https://whenboat.app/?from=oakland&to=sf-ferry-building
```

It is the WhenBoat app's own answer: the same engine, rounded toward
leaving early, with live delays and cancellations when the operator
publishes them. No account, no key.

## Commands

```bash
whenboat <from> <to>               # when to leave for the next boat you can catch
whenboat timetable <from> <to>     # every sailing on a day (--date YYYY-MM-DD)
whenboat terminals [name]          # terminals and where each goes
whenboat mcp                       # a local MCP server over stdio
```

Terminals are ids or names: `oakland`, `sf`, `"main street alameda"`,
`larkspur`. Options: `-m <minutes>` to reach the terminal (default 10),
`--margin <minutes>` (default 5), `--at <instant>` to plan ahead,
`--lang es|zh-Hant|zh-Hans|tl|vi`, `--24h`, `--json`, `--offline`.

Without a network it answers from the timetable bundled in the package,
and says so.

## For AI agents

- **Skill:** `skills/whenboat/SKILL.md` in this package tells an agent with
  a shell how to ask and how to word the answer.
- **MCP, hosted:** `https://mcp.whenboat.app/mcp` (Streamable HTTP, no
  sign-in), with tools `find_terminals`, `when_to_leave` and
  `ferry_timetable`, and an answer card for hosts that show MCP Apps.
- **MCP, local:** `npx -y whenboat mcp`.

## Privacy

The CLI asks the WhenBoat API for the two terminals you name and the
timetable's start date (the day before the day asked about), and nothing
else: no minutes, exact times, location or identifier. The MCP server keeps no
session and stores nothing. Details:
[docs/privacy/inventory.md](https://github.com/zbowling/whenboat/blob/main/docs/privacy/inventory.md)
and https://whenboat.com/privacy.

Timetable data comes from the operators named in each answer.
Source and documentation:
[github.com/zbowling/whenboat](https://github.com/zbowling/whenboat)
(`web/agent/`). Apache-2.0.
