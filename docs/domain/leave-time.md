# Leave-time rules

These rules are the product. Each platform implements them natively: Swift in
`apple/WhenBoatKit`, Kotlin in `android/core`, and TypeScript in
`web/src/lib/engine`. Each implementation must pass the hand-written golden
fixtures in [`service/fixtures/`](../../service/fixtures/README.md). If prose
and fixtures disagree, the fixtures win. Fix the prose.

## Inputs

- **Board**: a `DepartureBoard` (the `/departures` response shape). Apps build
  it offline from cached day files; see [Boards](#boards-offline).
- **now**: an injected instant. Nothing reads the system clock directly.
- **Plan**: `accessMinutes`, `marginMinutes` and `placeLabel` (`"work"`,
  `"home"`, or null while browsing).
- **deviceTimeZone** and **clock** (`h12` | `h24`).

## Per sailing

```
estimate      = none | fresh (observed ≤ 600 s ago, inclusive) | stale
effectiveDep  = predicted if (fresh AND predicted < scheduled) else scheduled
leaveBy       = effectiveDep − (accessMinutes + marginMinutes) minutes
retainUntil   = max(scheduled, predicted) if fresh else scheduled
usable        = status == scheduled AND boarding != none AND alighting != none
catchable     = usable AND leaveBy ≥ now          ← inclusive deadline
secondsLeft   = floor((leaveBy − now) / 1 s)      ← rounds toward "leave now"
```

- A delay never grants extra time. A fresh *earlier* estimate brings the
  deadline forward.
- An explicit cancellation or a skipped stop removes the sailing
  immediately. A missing update is not a cancellation.
- Work in instants. Render wall-clock times only in the board's `timeZone`.

## Choosing the answer

`primary` is the first catchable sailing ordered by effectiveDep, then
scheduled departure, then id. `next` is the second.

| Condition (evaluated in order) | state |
|---|---|
| primary exists and (its local departure date or its service date is today) | `leaveNow` if secondsLeft < 60, else `leave` |
| board coverage is null | `unverified` |
| today's date status is `noService` | `noServiceToday` |
| today's date status is `service` | `noMoreToday` |
| coverage end ≤ today | `expired` |
| otherwise | `unverified` |

"Today" means the terminal-local date of `now`.

## Text (English, identical on every platform)

Times in `h12` are `5:20`, with no day period on the main screen. In `h24`
they are `17:20`. Notifications and confirmations add the day period:
`5:20 PM`.

| state | headline | detail | next |
|---|---|---|---|
| leave | `Leave in N min` (< 60 min), `Leave in H hr M min` / `Leave in H hr` (< 3 h), `Leave at 6:50` (≥ 3 h) | `Leave {place} by {leaveBy} · {scheduled} ferry` (`Leave by …` with no place) | `Next option: leave {next.leaveBy}` if next has the same service date, else `Last boat of the day` |
| leaveNow | `Leave now` | as above | as above |
| noMoreToday | `No more boats today` | `Next: {tomorrow\|Mon\|Mon Dec 14} {time} ferry · leave by {leaveBy}`, or `No verified timetable for tomorrow yet`, or `No boats tomorrow` / `No boats in the next N days` | `Last boat today was {time}` |
| noServiceToday | `No boats today` | as noMoreToday | — |
| expired | `Timetable expired` | `Verified timetable ended Sun Dec 6` | `Check the operator for current times` |
| unverified | `Timetable unverified` | `Next: …` if known, else `Coverage unknown · check the operator` | — |

Notes appear only for `leave` and `leaveNow`, in this order:

1. `5:20 ferry cancelled` or `5:20 ferry skips this stop`, for each such
   sailing departing between now and the answer.
2. `Past your usual leave time for the 5:20 ferry`, with ` · est. 5:28`
   appended when a fresh estimate differs. This covers the most recent usable
   sailing whose deadline has passed but which hasn't left yet (now <
   retainUntil). The rider may already be walking.
3. For the answer's own estimate:
   - Later: `Estimated 5:28 departure · still leave by 5:00`.
   - Earlier: `Estimated 5:17 departure · leave by 4:57`.
   - Stale: `Estimate of 5:15 is 28 min old · using timetable`.
4. `Timetable coverage unknown` when coverage is null.

`zoneNote` is `Times in Pacific Time` when the device zone differs from the
board zone.

## Direction

A commute has a home terminal, a work terminal, ISO commute days, and a
morning and evening window `[start, end)` in operator time. Each window has
its own access minutes, margin, mode and place label.

- Automatic choice: **evening** when `morning.end ≤ local time < evening.end`,
  otherwise **morning**. The choice depends only on time of day, so
  browsing at midday shows the evening trip and late at night shows tomorrow
  morning's.
- `inWindow` is true only on a commute day inside the shown direction's
  window. Routine notifications fire only in-window.
- A manual flip lasts until the next window end after it was made, when the
  automatic choice would change anyway. The UI shows
  `MORNING · UNTIL 10:00`.

## Catch this boat (one-off reminders)

- The key is `{region}|{serviceDate}|{tripId}|{originTerminalId}`. Re-arming
  the same key replaces the earlier reminder; it never duplicates.
- `fireAt` equals the per-sailing `leaveBy`. Arm only when `fireAt > now`.
  Otherwise the result is `tooLate`: show `Time to leave now` and up to two
  catchable sailings departing after the chosen one.
- A cancelled sailing returns `cancelled`, with the message `The 5:20 PM
  ferry was cancelled, so its reminder was removed.` and up to two
  alternatives. Pick one explicitly; nothing re-arms automatically.
- Notification title: `Time to leave for the ferry`. Body: `Leave now for the
  5:20 PM ferry from San Francisco to Alameda Seaplane.`
- Show the confirmation `Boat horn set for 5:00 PM` (or `Quiet alert set
  for 5:00 PM`) **only after the OS accepted the schedule request**.
  Otherwise show the real permission or scheduling state.

## Access estimates (optional)

- Default to minutes the rider types.
- Optional walking estimate: path meters × 60 / (pace km/h × 1000), rounded
  **up**. With no pace, show a 4–5 km/h range: `Roughly 15–18 min (1.2 km at
  4–5 km/h) before your boarding margin`. The rider confirms a number; the
  slow end is used only if they choose it.
- A missing, zero or >10 km path gives `Enter your usual minutes`.
  Straight-line distance is never used. Alameda and Oakland are ~650 m apart
  across the Estuary, and there's no 650 m walk between them.
- Drive: ask whether the minutes include parking and the walk to the gate.
  If not, add the extra minutes the rider gives.

## Boards (offline)

Apps cache the manifest, the terminal catalog and a contiguous range of day
files, plus the latest realtime document, and build boards locally:

- A trip yields a sailing for (from, to) when it visits `from` and later
  visits `to`. Boarding comes from the `from` stop's pickup; alighting comes
  from the `to` stop's drop-off.
- Realtime joins on `(serviceDate, tripId)` only. Unknown trips are ignored.
  A trip `cancelled` cancels the sailing. A `skipped` from/to stop marks it
  `skipped`. A prediction at `from` sets `predictedDeparture` and
  `predictionObservedAt`.
- Board coverage is feed coverage ∩ cached range. Window dates outside it are
  `notCovered`, so a phone that has been offline too long says **Timetable
  expired**, never "No boats today".
- Pinned by [`service/fixtures/boards/cases.json`](../../service/fixtures/boards/cases.json).

## Widgets and other surfaces that can't tick

Surfaces that can't update every minute show the absolute leave-by time
(`Leave 5:00`). Each surface schedules its next refresh at
`nextTextChange(answer)`, which is the instant the text would change, and
never polls.
