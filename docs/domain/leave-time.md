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
| noMoreToday | `No more boats today` | `Next: {day} {time} ferry · leave by {time}` (see "Another day" below), or `No verified timetable for tomorrow yet`, `No boats tomorrow`, `No boats in the next N days`, or `No verified timetable after Tue Dec 8` | `Last boat today was {time}` |
| noServiceToday | `No boats today` | as noMoreToday | — |
| expired | `Timetable expired` | `Verified timetable ended Sun Dec 6` | `Check the operator for current times` |
| unverified | `Timetable unverified` | `Next: …` if known, else `Coverage unknown · check the operator` | — |

**Another day.** In the `Next: …` detail the sailing is labelled by the
terminal-local date it *departs* (`today`, `tomorrow`, `Mon`, `Mon Dec 14`),
not by its service date, and both times include the day period in 12-hour
time: `Next: Mon 7:00 AM ferry · leave by 6:40 AM`. When the leave-by falls
on a different day from the departure, it gets its own day label:
`Next: Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.

**No catchable sailing ahead.** Look at the board dates after today, in
order. Only `service` and `noService` count as verified:

- The first date is unverified (or there are none): `No verified timetable
  for tomorrow yet`.
- Every date is verified: `No boats tomorrow` (1) or `No boats in the next
  N days`.
- A run of verified dates is followed by an unverified one: `No verified
  timetable after {last verified date}`.

Verified no-service days are never stretched over unverified ones.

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
  automatic choice would change anyway.
- Caption above the route: `EVENING · AUTOMATIC` (in window), `MORNING ·
  UNTIL 7:30` (manual flip; `UNTIL 19:30` in 24-hour time), `EVENING ·
  OUTSIDE COMMUTE HOURS` (commute, outside its window). A route the rider
  picked without a commute shows `BROWSING`.
- Commute validation (`validateCommute`) returns these messages, in this
  order, and saving is blocked until the list is empty. Windows are same-day
  `[start, end)` with start < end, and the evening window starts at or
  after the morning one ends.
  1. `Pick at least one day`
  2. `Home and work need different terminals`
  3. `The morning window must end after it starts, on the same day`
  4. `The evening window must end after it starts, on the same day`
  5. `The evening window must start after the morning window ends`
- Pinned by `service/fixtures/direction/cases.json` (`cases`, with
  captions, and `validation`).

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
- Owner-written [advisories](advisories.md) never enter boards. They are
  banners only and don't change anything on this page.

## Widgets and other surfaces that can't tick

Surfaces that can't update every minute show the absolute leave-by time
(`Leave 5:00`). Each surface schedules its next refresh at
`nextTextChange(answer)` and never polls.

`nextTextChange` is the earliest of these:

- The next **terminal-local midnight**. "Today" changes there, and states
  like `No more boats today` flip to the morning's first `Leave …`.
- In `leave`/`leaveNow` states, the countdown's next minute boundary,
  `leaveBy − ⌊seconds/60⌋·60 s + 1 ms`. While the headline is absolute
  (3 h or more), it's the 3-hour boundary, `leaveBy − 3 h + 1 ms`.
- In other states with a primary, its `leaveBy + 1 ms`.

Notes may lag by at most one minute in leave states. Every scenario pins it
as `expect.nextChange`. Widgets and complications also add the commute's
next direction change (`nextAutoChange`).
