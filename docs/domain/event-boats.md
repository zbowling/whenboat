# Event boats

Boats an operator runs to and from a game or a concert. They call at docks the
timetable never does, need their own ticket and aren't in the operator's GTFS
trips. The service lists them at `GET /v1/regions/{region}/events`. No app or
site shows them.

## Where each part comes from

| Part | Source |
|---|---|
| Dates | San Francisco Bay Ferry's GTFS. Services ending in `_no_games` or `_no_late_games` are taken out on Chase Center game dates (`calendar_dates.txt`). Read after every static import. |
| Start times | Entered by hand in `service/src/regions/sfbay.ts` (`events`, `starts`) |
| Usual boats by start time, crossing times, the return rule | Entered by hand from the operator's page, which `source` names with the date it was read |
| How long an event lasts | WhenBoat's estimate: 135 to 165 minutes for a Warriors game |

San Francisco Bay Ferry's website answers automated requests with a browser
check, so nothing reads it on a schedule.

## Rules

- **A date the feed marks is an event date.** A date that also takes out any
  other service is a holiday and is left out. So weekend and holiday games are
  missing: an event that isn't listed is unknown, never "no boat". The feed
  can also mark a date that ends up with no game (2026-12-10), so a date with
  no start time is only a sign that boats may run.
- **Outbound times are the usual ones** for that start time. A start time with
  no known boats gives an empty list, never a guess from another start time.
- **The return is a range.** The boat leaves 30 minutes after the event ends,
  11:30 PM at the latest. `likely` is the start time plus the shortest and
  longest event plus 30 minutes, cut at the latest time. With no start time it
  is null. A countdown is never made from it.
- **A feed that can't be read, or marks no events any more, changes nothing:**
  the last dates stay, and the import log says why. It never holds up the
  timetable.

## Other operators

- **Golden Gate Ferry:** its Chase Center service is suspended. Its Giants
  boats are in a season schedule (PDF), and the 2026 season is over. They
  return 30 minutes after the last out. None are listed.
- **Treasure Island Ferry, Angel Island Tiburon Ferry:** their sites list
  charters and cruises, no public event boats (checked 2026-12-26).

## Upkeep

The import log names each event date with no start time. Add it to `starts`,
and read the operator's page again when a season begins.
