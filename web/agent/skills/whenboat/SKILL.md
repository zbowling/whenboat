---
name: whenboat
description: When to leave for a San Francisco Bay ferry (SF Bay Ferry, Golden Gate Ferry, Angel Island, Treasure Island), the next boats and their arrival times, which boat arrives by a given time, day trips with the boats back, terminal parking, and service notices. Use it when someone asks when to leave for the ferry, when the next boat is, whether they can still make one, what time they'll arrive, or which ferry fits a plan or an appointment, or when a routine checks a rider's usual boat.
---

# WhenBoat: when to leave for the ferry

`whenboat` says when to leave for the next boat you can catch, or for the
boat that gets you there by a time. It needs Node 20 or later and no account or key.

```bash
npx -y whenboat <from> <to> --json            # the answer and the next boats
npx -y whenboat <from> <to> --by 9:00 --json  # the boat that gets there by a time
npx -y whenboat trip <from> <to> --by 13:00 --back 16:00 --json  # there and back
npx -y whenboat timetable <from> <to> --json  # every sailing today (--date YYYY-MM-DD)
npx -y whenboat notices [terminal] --json     # closures, holidays, other news
npx -y whenboat terminal <name> --json        # boats, wheelchair access, parking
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
- `--by <time>`: when they have to be there, for a meeting, a show or a
  reservation. Add `--after <minutes>` for the way from the ferry to the
  place. `HH:MM` is the next time the ferry's clock reads it; for a later
  day give the instant with its offset.
- `--at <time>`: plan ahead, e.g. `--at 2026-12-21T07:30-08:00` for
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
- With `--by`, quote `arrive.there` (`There about 8:52 · 8 min early`), or
  every line of `arrive.problem` when no boat makes it.
- For a day out, say `lastBoatBack`: it is the boat they can't miss.
- `parking: null` means WhenBoat has nothing listed, not that there is no
  parking.
- Give `link` (the WhenBoat board for the route) with the answer. For where
  the boat is now, give the same link with `#live-boats`; `--open` opens the
  route in the rider's browser when they ask for it.

## Routines

For a daily check before a rider's usual boat, run the answer about 30
minutes before they would leave and speak up only when something is new:
a cancelled or delayed boat (`realtime` is `fresh` and the answer
changed), a notice, or a `state` of `suspended`, `noMoreToday`,
`noServiceToday`, `expired` or `unverified`.

`suspended` means the operator's own alert says these boats may not run, not
that they are cancelled. Quote the headline as given
(`Ferry service: Suspended`).

An assistant that supports MCP can use the hosted server instead:
`https://mcp.whenboat.app/mcp` (tools `find_terminals`, `when_to_leave`,
`arrive_by`, `plan_day_trip`, `ferry_timetable`, `service_notices`,
`terminal_info`), or run `npx -y whenboat mcp` locally over stdio.
