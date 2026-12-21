---
name: whenboat
description: When to leave for a San Francisco Bay ferry (SF Bay Ferry, Golden Gate Ferry, Angel Island, Treasure Island), the next boats and their arrival times, and service notices. Use it when someone asks when to leave for the ferry, when the next boat is, whether they can still make one, or what time they'll arrive, or when a routine checks a rider's usual boat.
---

# WhenBoat: when to leave for the ferry

`whenboat` answers one question: when to leave for the next boat you can
catch. It needs Node 20 or later and no account or key.

```bash
npx -y whenboat <from> <to> --json            # the answer and the next boats
npx -y whenboat timetable <from> <to> --json  # every sailing today (--date YYYY-MM-DD)
npx -y whenboat terminals [name]              # terminals and where each goes
```

Terminals are ids or names: `oakland`, `sf`, `"main street alameda"`,
`larkspur`, `vallejo`. If a name matches several, the command exits 2 and
lists them: ask the rider which one, don't pick.

## Ask well

- `-m <minutes>`: how long the rider takes to reach the terminal. Use what
  you know about them (walking from the office, driving from home) and say
  which number you used. Default 10.
- `--margin <minutes>`: spare time at the terminal. Default 5.
- `--at <instant>`: plan ahead, e.g. `--at 2026-12-21T07:30-08:00` for
  tomorrow morning. Up to a week ahead (a timetable `--date`: up to six
  days ahead).
- `--lang es|zh-Hant|zh-Hans|tl|vi`: answer in the rider's language.

## Say it well

- Quote `headline` and `detail` exactly (`Leave here in 12 min`,
  `Leave by 5:00 · 5:20 ferry`). They are already rounded toward leaving
  early. Don't recompute or round them.
- Give the arrival from the answer's row (`arrival`) when the rider is
  arranging a pickup.
- `spoken` is one sentence for voice.
- Mention each item in `notices`; one labelled `WhenBoat advisory` is the
  WhenBoat team's note, not the operator's.
- `source: "bundled"` means the API couldn't be reached: say live delays
  and notices aren't included.
- Offer `link` (the WhenBoat board for the route) when they want more.

## Routines

For a daily check before a rider's usual boat, run the answer about 30
minutes before they would leave and speak up only when something is new:
a cancelled or delayed boat (`realtime` is `fresh` and the answer
changed), a notice, or a `state` of `noMoreToday`, `noServiceToday` or `expired`.

An assistant that supports MCP can use the hosted server instead:
`https://mcp.whenboat.app/mcp` (tools `find_terminals`, `when_to_leave`,
`ferry_timetable`), or run `npx -y whenboat mcp` locally over stdio.
