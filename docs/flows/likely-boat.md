# Which boat is likely to come

A rider looks at the next sailings and wants to know which boat is coming
and whether it is a big one. The timetable's `Likely boat` column names the
boat and the most people and bikes it carries.

No feed says which boat runs a later sailing. The service works it out from
the boats that are out and the runs they are planned to make, and the
screens call it likely everywhere. A likely boat never changes an answer, a
row's words or a reminder.

```mermaid
flowchart TD
  A[A timetable is on screen] -->|once a minute| B[GET /boats]
  B --> C[Newest boat positions]
  C --> D[Remember which boat reported which sailing]
  D --> E{Did a boat report this sailing?}
  E -->|yes| N[Name it]
  E -->|no| F{Did a boat report an earlier sailing of the same run?}
  F -->|yes| G{Has it been seen on another run since?}
  G -->|no| N
  G -->|yes| H
  F -->|no| H{Does one boat wait alone where it leaves next?}
  H -->|yes| N
  H -->|no| X[Leave the row without a boat]
  N --> S[Likely boat: Argo, 400 people, 50 bikes]
```

## On the service

### Remember who ran what

Each boat's position report names the sailing it is on. Every time the
poller fetches positions it records the last boat to report each sailing,
for the two latest service dates, and the last sailing each boat reported.
When boats are swapped, the newest report wins, by the time each boat
reported.

The record holds only what was fetched. The poller fetches while a rider
has Live boats or a timetable open, so with nobody looking it learns
nothing. The feed and the poller are in
[data-pipeline.md](../data-pipeline.md); the endpoint is in
[api.md](../api.md).

### Name the likely boat

A sailing that hasn't finished takes the first of these that is true:

1. **Reported.** A boat has reported this sailing.
2. **Run.** A boat reported an earlier sailing of the same run. The
   operator's timetable groups the day's sailings into runs, each planned
   for one boat (GTFS `block_id`, `block` in the day file).
3. **Dock.** One boat waits alone at the terminal this sailing leaves from
   next, within 30 minutes.

A sailing with none of them has no name. That is every sailing of a later
day, every run whose boat hasn't reported, and every operator without a
live feed.

The capacity comes from the operator's fleet page and is the most the boat
carries, never the free space. A boat that isn't in the fleet list has a
name and no numbers.

### Let go of a boat that moved

A run keeps its boat only while that run is the last thing the boat
reported, on any service date. A boat that has reported another run since
has been swapped, so the rest of its old run loses the name.

## On the screens

### Ask only while the timetable shows

The apps and the web board ask once a minute while the timetable's rows are
on screen. They never ask in the background, behind Live boats, Settings or
the first run's setup, or with the demo timetable. The list is kept in memory
only. A failed request changes nothing, and names older than 15 minutes are
dropped.

Woodstock never asks: it has one boat, and the app is named after it.

### Show it as a guess

The column head says `Likely boat`, and a screen reader hears `likely the
Argo, up to 400 people and 50 bikes` after the arrival. The words are the
engine's, pinned by `service/fixtures/labels/cases.json` `boats`.

At text sizes too large for column heads, `Likely boat` is written over the
name in each row.

The column is there only when a listed sailing has a likely boat. A row
without one leaves its cell empty. Layout is in
[components.md](../design/components.md#rows).

Not on: widgets, the watch, Siri, notifications and the Live Activity. They
answer one question, and the boat isn't part of it.
