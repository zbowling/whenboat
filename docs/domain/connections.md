# Connections: the water shuttle and the Oakland ferry

> **Partly built.** Built and passing: the fixtures
> (`service/fixtures/connections/cases.json`, every section of the
> [Fixture plan](#fixture-plan) except the three Q5 `ours-*` cases), the
> engine functions and strings in all three engines (Build order steps 2
> and 4), and the surfaces (step 6) in all three clients: Woodstock's
> `Full timetable` and WhenBoat's shuttle timetable on Apple and Android,
> and the whenboat.com board's timetable list. Surfaces are timetables
> only, towards Oakland only: the engine's line in `ink2` and the note at
> the top, with no glyph. They use this page's defaults (T 7, M 25, South
> San Francisco included, towards Alameda off). Not done: the design study
> (step 5) was not run, so the glyph is open
> ([Q15](#owner-questions)); and the service rule, catalog field and
> OpenAPI (step 3) are unbuilt. The apps read the six
> published fields from the [region pack](content-packs.md#the-region-pack);
> the web board keeps them in `CONNECTION_RULES` (`web/src/lib/config.ts`).
> A test in each pins the shipped copy to the fixtures' `config`. The numbers come from the bundled timetable
> `sb-2026-12-04-e226a46c` and the local GraphHopper. A longer transfer
> drops the operator's marks: 8 minutes drops four and 10 minutes drops five
> ([How T and M were set](#how-t-and-m-were-set)). Each open decision has
> a default ([Owner questions](#owner-questions)).

Some Woodstock shuttles make a good connection with the Oakland ferry to
San Francisco, and the timetable should highlight them. Woodstock riders mostly catch whichever boat comes next
([woodstock.md](../design/woodstock.md#how-riders-use-it)).
Someone going on to San Francisco is the exception. For them one shuttle is
the right one, and the timetable should point it out without getting in
everyone else's way.

The operator already does this on paper. SF Bay Ferry's water shuttle
schedule page, which the City of Alameda's shuttle page links to, marks the
best shuttle trips for connecting with ferries at the Oakland Ferry Terminal.
WhenBoat doesn't copy those marks. It **computes connections per service
date from the timetable**, with a rule that reproduces every operator mark
the current ferry schedule supports at WhenBoat's cautious transfer time.
The marks are the validation set: they become hand-written fixture cases,
and each place where WhenBoat differs is listed with its reason. The
highlight is always WhenBoat's. It's never presented as the operator's.

Rules on this page follow [leave-time.md](leave-time.md): instants,
scheduled times, the board's time zone and clock, and engine strings pinned
by [`service/fixtures/`](../../service/fixtures/README.md). If prose and
fixtures disagree, the fixtures win.

## In short

- **What it looks like:** in the timetable, a shuttle trip from Alameda
  Landing (`alameda-bohol-circle`) to Jack London Square
  (`jack-london-water-shuttle`) gets one quiet extra line naming the ferry
  it's for, for example `For the 8:40 ferry to San Francisco` under the 8:26.
- **The rule:** a shuttle connects with the first ferry from `oakland` to San
  Francisco (`sf-ferry-building`) or South San Francisco
  (`south-san-francisco`) that leaves at least **7 minutes** and at most **25
  minutes** after the shuttle's scheduled arrival. Each ferry gets one
  shuttle, the latest one that makes it. It's worked out per service date
  from the timetable.
- **The shortest wait, not the only boat that works.** The label marks the
  shuttle with the shortest wait for that ferry. An earlier shuttle with no
  label can make the same ferry with more time: on Tuesday the 8:04 makes the
  8:40 with 29 minutes to spare, while the labelled 8:26 has 7.
- **Against the operator's marks:** it reproduces **10 of the 13 Tuesday to
  Thursday marks** and **11 of the 12 Saturday and Sunday marks**. Every
  difference is [listed with its reason](#every-difference): two 6-minute
  transfers that are shorter than WhenBoat's cautious walk, stale evening
  marks, the maximum wait, an earlier shuttle marked where a later one makes
  the same ferry, two unmarked weekend ferries, and Fridays.
- **Fridays differ most.** On Fridays WhenBoat labels **16 of the 34**
  shuttles differently from the printed schedule, because Friday's ferries
  run the weekday schedule while the shuttle runs its Friday-to-Sunday
  table. For example:

  | Friday shuttle | Printed schedule | WhenBoat |
  |---|---|---|
  | 11:28 | no mark | `For the 12:00 ferry to San Francisco` |
  | 11:50 | `*` | no label: it reaches Jack London at 11:57, 3 minutes before Friday's 12:00 ferry |
  | 13:10 | `*` | no label: Friday's next ferry to San Francisco is the 14:05, 48 minutes later |

- **Where:** only in timetables in v1: Woodstock's `Full timetable`,
  WhenBoat's timetable when the shown pair is the shuttle, and the
  whenboat.com board's timetable list. It isn't shown on main-screen rows,
  widgets, notifications, Live Activities or reminders.
- **Towards Alameda** (the ferry first, then the shuttle) is specified here,
  but it's **off in v1 unless the owner opts in** (Q5). The operator marks
  only the other direction.
- **Text:** the engine gives each row one visible string and one heard
  string, two-ferry rows included, and the note `WhenBoat's connections,
  from the timetable. Not guaranteed.`, shown once at the top of the list.
  Places come from the terminal catalog's short names, never `SF`.
- **It's display only,** like an [advisory](advisories.md). It never changes
  the answer, a leave-by, a row's status, a reminder or a notification.
  Realtime can only remove a connection.

## Evidence

### The operator's marks

Source: sfbayferry.com, the Oakland Alameda Water Shuttle schedule page
(`/routes-schedules/oakland-alameda-water-shuttle/`), read on 2026-12-06. The
City of Alameda's water shuttle page links to it as the format that shows
the best trips for connecting with ferries at the Oakland Ferry Terminal.
Its shuttle times match the city's graphic, `VER. MARCH 10, 2026`, and the
current feed's shuttle trips one for one.

The legend, paraphrased:

- `*`: the best trip to connect with Downtown S.F.-bound departures at the
  Oakland Ferry Terminal.
- `^` on the Tuesday-to-Thursday table: the same for South SF-bound
  departures.
- `^` on the Friday-to-Sunday table: on Fridays, the best trip for the 9:05
  AM Oakland departure to South SF.

Only Alameda Landing → Jack London Square trips are marked. The return
direction has no marks. The marked departures from Alameda Landing (24-hour
time) are:

| Table | `*` Downtown S.F. | `^` South SF |
|---|---|---|
| Tue, Wed, Thu (24 trips) | 7:20, 7:42, 8:26, 8:48, 11:34, 12:32, 13:52, 14:50, 15:34, 16:42, 18:32 | 7:42, 8:48 |
| Fri, Sat, Sun (34 trips) | 8:26, 9:24, 10:30, 11:06, 11:50, 13:10, 14:08, 14:52, 15:50, 18:12, 19:32, 20:38 | 8:48 (Fridays only) |

Page quirks that aren't ours to fix: the page has two Friday-to-Sunday
southbound tables (the second matches the city graphic and the feed), one
arrival is printed as `20:01 PM`, and the walk between the docks is given as
about 0.2 miles.

### The timetable

The bundled snapshot `web/public/data/sfbay-snapshot.deflate` holds version
`sb-2026-12-04-e226a46c` (feed `2026-12-04`, ZIP SHA-256 `43f105a8…`), with
86 day files from Sat 2026-12-05 to Sun 2027-02-28. A trip gives a sailing
for (from, to) when it visits `from` and later `to`, as boards do
([leave-time.md](leave-time.md#boards-offline)). That includes stay-aboard
through trips.

| Piece | In this feed |
|---|---|
| Water shuttle | Route `77075`, `alameda-bohol-circle` ↔ `jack-london-water-shuttle`. Every trip is a 7-minute ride, with normal pickup and drop-off at both docks. |
| Oakland ↔ San Francisco | Route `11114`, `oakland` ↔ `sf-ferry-building`. Oakland → SF takes 25 minutes. SF → Oakland takes 25 minutes direct, or 35 via Main Street Alameda (the weekday 6:25, and every weekend boat). 13 of the 14 weekend SF → Oakland boats are stay-aboard through trips. |
| Oakland ↔ South San Francisco | Route `11112`, weekdays only. Oakland → SSF leaves at 7:05, 8:05, 9:05 and 16:20. The 8:05 comes from Main Street Alameda and waits at Oakland from 7:55. SSF → Oakland leaves at 15:30, 16:20 and 17:30, arriving at 16:10, 17:00 and 18:10. The last two wait at Oakland (until 17:05 and 18:20) and go on to Main Street Alameda. |
| Pier 41 | **No service.** Stop `7210` is in `stops.txt`, but no trip calls there, and the catalog has no `pier-41` terminal. |
| Published transfers | **None.** The feed has no `transfers.txt`, so the operator publishes no timed or guaranteed transfer. |

The shuttle and the ferries run on **separate calendars**. Every date in
coverage falls into one of these five patterns, so the rule has to run per
service date from the day files, never from a weekday pattern:

| Dates | Shuttle | Ferries at Oakland | Dates in coverage |
|---|---|---|---|
| Tue, Wed, Thu | Tue–Thu table: 24 trips each way (Bohol 7:20–19:30, JL 7:31–19:41) | weekday: 19 to SF, 4 to SSF; 20 from SF, 3 from SSF | 36 |
| Fri | Fri–Sun table: 34 trips towards Oakland (7:20–21:36), 33 back (7:31–21:25) | **weekday** | 10 |
| Sat, Sun | Fri–Sun table | weekend: 15 to SF, 14 from SF, no SSF | 26 |
| Mon | none | weekday | 12 |
| Fri Dec 25, Fri Jan 1 | none | none (nothing runs) | 2 |

Before coverage, the feed shows the two calendars moving apart:
`calendar_dates.txt` adds shuttle service on Mon 2026-11-23, and on Fri
2026-11-27 the weekend ferries ran with the Fri–Sun shuttle.

### The transfer walk

All of this was measured on the local GraphHopper (`localhost:8989`, the
travel graph built from OSM data of 2026-12-05). No public routing API was
called.

| Leg | Distance | How |
|---|---|---|
| Shuttle float, far end (OSM node 11067770239) → shuttle stop (GTFS `7215`) | 16 m | `foot` |
| Shuttle stop `7215` → Oakland gate (GTFS `7209`, OSM node 7283301252) | **283 m** | `foot`, the same in both directions. GraphHopper's own time is 3.4 min. |
| Oakland gate → ferry boarding point (OSM node 310688988) | 80 m | `foot_lo`. The gangway is tagged `access=customers`, so `foot` can't route it. |
| **Float far end → boarding point** | **379 m** | `foot_lo`, the same in both directions. GraphHopper's own time is 4.6 min. |
| Straight line, stop to stop | 206 m | for comparison only |
| The operator's figure | about 0.2 mi (about 320 m) | the shuttle page |

The path runs along footways and the Bay Trail boardwalk on the water side
of the Waterfront Hotel. It crosses no street, rail line or steps: the
Embarcadero West tracks run north of both docks. `crossingDelayMinutes` in
`service/src/regions/sfbay.ts` is for walks from the city side, so it
doesn't apply here.

WhenBoat's own walking paces are 4–5 km/h in the
[access-estimate formula](leave-time.md#access-estimates-optional) (metres ×
60 / (km/h × 1000), rounded up), and 4 km/h for the cautious end of the
location estimate ([travel-time.md](travel-time.md), `hi`). So 379 m is **6
min at 4 km/h** and 5 min at 5 km/h. Nobody has timed it, and nothing
here knows when SF Bay Ferry closes the gangway before departure.

## Definitions

- **Connection rule.** One explicit entry in `connections` of
  `service/content/sfbay.tables.json` for each direction. No connection is ever inferred
  ([Where the rule lives](#where-the-rule-lives)). An entry has:
  - `kind`: `toFerry` (shuttle, then ferry) or `fromFerry` (ferry, then
    shuttle);
  - `shown`: the shuttle pair whose rows get the label;
  - `hub`: the ferry terminal, `oakland`;
  - `ferryTerminals`: the ferry terminals that count, in display order;
  - `transferMinutes` (T) and `maxWaitMinutes` (M);
  - `endpoints` (the two GTFS stops the walk was measured between, with their
    positions), `checked` and `evidence`, as stay-aboard junctions have, are
    part of the [unbuilt service rule](#where-the-rule-lives) only, never
    published.
- **Connection pair.** A shuttle sailing S on `shown` and a ferry sailing F,
  matched by the rule below. A ferry belongs to one of these boards:
  - `toFerry`: (`hub` → t), for t in `ferryTerminals`;
  - `fromFerry`: (t → `hub`).
- **Gap.** The time between two scheduled instants on the boards:
  - `toFerry`: `F.scheduledDeparture − S.scheduledArrival`, from the shuttle
    reaching Jack London to the ferry leaving Oakland. A ferry that waits
    at Oakland counts from its departure (the board's `scheduledDeparture`);
    boards don't carry its arrival there.
  - `fromFerry`: `S.scheduledDeparture − F.scheduledArrival`, from the ferry
    reaching Oakland to the shuttle leaving Jack London. A ferry that waits
    at Oakland counts from its arrival (the board's `scheduledArrival`).
- **Minimum transfer T.** WhenBoat's cautious walk plus a buffer. It isn't
  fitted to the operator's marks ([How T and M were set](#how-t-and-m-were-set)):
  - Towards Oakland, **T = 7 min**: the 379 m walk at 4 km/h (6 min), plus 1
    min to step off the shuttle. That's one minute more than the operator's
    two tightest marks (D5, D6), and it is not checked until someone times
    the walk and the gangway close (Q1).
  - Towards Alameda, **T = 9 min**: the same 6-minute walk, plus 3 min to
    get off a ferry at Oakland (not timed; a full boat may take longer).
    There are no operator marks to check it against. It matters only if
    the owner opts in (Q5).
- **Maximum wait M = 25 min,** in both directions. The rule's job is to name
  the right shuttle for a ferry, not to promise a short wait. 25 is the
  operator's longest mark the schedule still supports (weekend 20:38 →
  21:10, for the last ferry). It still drops the half-hour waits: 17:26 →
  18:00 (27) and weekend 17:10 → 17:45 (28), which the operator doesn't mark
  either.
- **Which ferries count.** Exactly the rule's `ferryTerminals`:
  - `sf-ferry-building` (the operator's "Downtown S.F.") and
    `south-san-francisco` (the operator's "South SF");
  - a ferry that calls at Main Street Alameda on the way still counts, by
    its stop at the listed terminal;
  - **Pier 41 doesn't count.** No Oakland boat calls there in this feed. If
    one ever does, a boat that also calls at the Ferry Building already
    counts through it, and a Pier 41-only boat needs an owner decision and
    a config entry;
  - Main Street Alameda, Alameda Seaplane, Harbor Bay and the North Bay
    terminals never count.
- **Order.** Ties are always broken by sailing id:
  - shuttles, `toFerry`: by (`scheduledArrival`, id);
  - shuttles, `fromFerry`: by (`scheduledDeparture`, id);
  - ferries, `toFerry`: by (`scheduledDeparture`, id);
  - ferries, `fromFerry`: by (`scheduledArrival`, id).
- **Which ferry is named.**
  - `toFerry`: the **first** ferry, in its order, that the shuttle makes
    (gap ≥ T).
  - `fromFerry`: the **last** ferry, in its order, that reaches Oakland in
    time (gap ≥ T).

  Each destination is matched on its own, so one shuttle can connect with
  one ferry to San Francisco and one to South San Francisco. That happens
  on Tuesday to Friday for the 7:42 and the 8:48.
- **One shuttle per ferry.**
  - `toFerry`: the **last** shuttle, in its order, that makes the ferry. An
    earlier shuttle that also makes it gets nothing, and it never falls back
    to a later ferry.
  - `fromFerry`: the **first** shuttle, in its order, that the ferry makes.
- **Reverse direction.** `fromFerry` is WhenBoat's own rule. The operator
  doesn't mark it, so there's no validation set.

## The rule

For one rule, one ferry terminal t and one service date D:

```
gate(t, D) = shown's status for D is service
             AND t's board exists, and its status for D is service
             AND shown.schedule.version == t's board.schedule.version
If gate(t, D) is false, t gives null for every shuttle on D.

shuttles = sailings on shown with service date D, boarding ≠ none, alighting ≠ none
ferries  = sailings on t's board with service date D, boarding ≠ none, alighting ≠ none
           (toFerry: hub → t; fromFerry: t → hub)
A pair also needs S's and F's scheduled departures on the same terminal-local date.
Pairing reads the timetable only: status and estimates are ignored here.

toFerry   (shuttles ordered by (scheduledArrival, id), ferries by (scheduledDeparture, id)):
  gap(S, F)  = F.scheduledDeparture − S.scheduledArrival
  named(S)   = the first F with gap(S, F) ≥ T
  connects   = named(S) exists
               AND gap(S, named(S)) ≤ M
               AND no shuttle after S in its order has gap(·, named(S)) ≥ T

fromFerry (shuttles ordered by (scheduledDeparture, id), ferries by (scheduledArrival, id)):
  gap(S, F)  = S.scheduledDeparture − F.scheduledArrival
  named(S)   = the last F with gap(S, F) ≥ T
  connects   = named(S) exists
               AND gap(S, named(S)) ≤ M
               AND no shuttle before S in its order has gap(·, named(S)) ≥ T
```

- **The gate is per terminal.** A missing, unverified or other-version board
  for South San Francisco removes only the South San Francisco labels.
  Every Saturday and Sunday, `oakland` → `south-san-francisco` is
  `noService` for that pair, so weekends have San Francisco labels only. A
  shown date that isn't `service` gets no labels (and usually has no rows).
- T and M are whole minutes. Gaps are compared as instants, and both bounds
  are inclusive: with T = 7 a gap of exactly 7:00 connects and 6:59
  doesn't; 25:00 connects and 25:01 doesn't.
- "No shuttle after S" counts only usable shuttles (the `shuttles` set). A
  shuttle with no drop-off at Jack London neither connects nor takes a
  ferry from an earlier shuttle.
- **The two clauses on today's timetable.** M − T is 18 minutes towards
  Oakland and 16 towards Alameda, both under the shuttle's shortest headway
  of 22 minutes. So any shuttle that the one-per-ferry clause rules out is
  also over M. The real Saturday and Sunday 9:24 is one: the 9:46 makes the
  same 10:05, so the clause rules the 9:24 out, and its 34-minute wait is
  over M as well (D7). No value of M brings it back while the clause
  stands. Fixtures pin the clause on its own with a synthetic timetable
  (`latest-shuttle-wins`, `from-ferry-first-shuttle-wins`).

## Realtime can only remove

The pairing comes from the timetable. Realtime then removes a pair, and
never adds or moves one. Freshness doesn't matter here: any estimate, fresh
or stale, or with `predictionObservedAt` null, is read the same way, and
only in the direction that removes.

```
delay(x) = max(0, x.predictedDeparture − x.scheduledDeparture)    0 without an estimate
early(x) = max(0, x.scheduledDeparture − x.predictedDeparture)    0 without an estimate

toFerry  (S feeds F):
  S or F cancelled or skipped                          → no connection
  arrivalEst(S) = S.scheduledArrival + delay(S)
  departEst(F)  = F.scheduledDeparture − early(F)
  departEst(F) − arrivalEst(S) < T                     → no connection

fromFerry (F feeds S):
  S or F cancelled or skipped                          → no connection
  arrivalEst(F) = F.scheduledArrival + delay(F)
  departEst(S)  = S.scheduledDeparture − early(S)
  departEst(S) − arrivalEst(F) < T                     → no connection
```

- **A cancelled ferry or shuttle has no connection.** The pair goes, and
  nothing takes its place:
  - a shuttle whose ferry was cancelled never moves to the next ferry, even
    one within M;
  - a ferry whose shuttle was cancelled never passes to an earlier shuttle;
  - one destination's cancellation leaves the other destination's
    connection on the same row as it is.

  The row already says `cancelled`, and the timetable shows the rest. A ferry
  or shuttle marked [suspended](suspensions.md) has none either.
- **A late feeder that breaks the transfer has no connection.** That covers
  a late shuttle towards Oakland and a late ferry towards Alameda.
- **An earlier onward boat that breaks it has no connection.** That covers a
  ferry estimated early towards Oakland and a shuttle estimated early
  towards Alameda.
- **Delays never create, extend or rescue a connection.** A late onward
  boat and an early feeder are both ignored, so the realtime gap is never
  more than the timetable gap. A pair that passes the realtime checks is
  still within M.
- **An estimate never makes a connection the timetable doesn't have.** The
  17:48 shuttle reaches Jack London 5 minutes before the 18:00 ferry, so a
  ferry estimated 10 minutes late still gives it nothing.
- **Why freshness doesn't matter.** In leave-time, a stale earlier estimate
  goes back to the timetable time so that the rider isn't hurried by old
  data. Here, an estimate can only take a label away, and a label never
  moves a leave-by, so an old estimate errs towards no label in either
  direction. The label and the row's leave-by can disagree for a while, and
  that's fine: the leave-by is about the shuttle, the label about the
  transfer.
- The label keeps the ferry's **scheduled** departure. Estimates never
  rename the ferry, just as with `5:20 ferry` elsewhere.
- **Known gap: delays that build up along the way.** Boards carry an
  estimate only at `from`. So towards Alameda, `arrivalEst(F)` is the
  ferry's scheduled arrival plus its delay leaving San Francisco. For the
  13 weekend stay-aboard through trips that's the estimate at San
  Francisco. A boat that leaves Main Street Alameda late, or crosses slowly,
  doesn't remove the label, although the realtime document has an entry for
  the Oakland stop. The fix is a contract change: an arrival estimate at
  `to` on board sailings, then `delay` as the larger of the departure and
  arrival delays, with a fixture whose only delay is at arrival. It isn't
  in v1, because realtime is off in production today and this
  direction is off by default (Q5). It's the first follow-up if either
  changes.
- Realtime being off in production means v1 works from the timetable alone
  in practice. The rules still apply to demo and fixture data.

## Day boundaries and no-service days

- **Per service date and local date.** A shuttle and a ferry pair only when
  they share a service date and both their scheduled departures fall on the
  same terminal-local date. A ferry on Wednesday's service date never pairs
  with a Tuesday shuttle. A GTFS 24:05 ferry on Tuesday's service date
  never pairs with a 23:40 shuttle either: it leaves on Wednesday, and an
  undated `12:05` under a 23:40 row would read as noon and describe another
  day's boat ([leave-time.md](leave-time.md), day labels). Two post-midnight
  boats on the same service date and the same local date can pair, and the
  row's own day label covers both. Today nothing on these routes runs
  between 22:50 and 06:25, so none of this changes the real timetable.
- **No-service days give no connections and no message.** Mondays, Dec 25
  and Jan 1 have no shuttle, so there are no rows to label. If the shuttle
  runs and a ferry pair is `noService` on that date, that destination gives
  no label. No sentence says "no ferries": the ferry pair's own board says
  that.
- **Unverified isn't no-service.** If a ferry board's date is `notCovered`
  or `unknown`, or its version differs from the shuttle board's, or the
  board is missing, that destination gives no labels. Nothing suggests the
  ferries don't run. Expired data is never "no ferry".
- **Each date stands alone.** On Fridays the shuttle runs its Fri–Sun table
  and the ferries run the weekday schedule, and the rule pairs whatever
  that date's day file holds. That's what makes Friday right where the
  operator's marks aren't.
- **Departed rows.** The timetable shows connections on every row of a
  date, past ones included: it's a timetable fact. On the apps the one past
  row a timetable lists is the boat you're on (the engine's `departed` row,
  from its departure until its timetable arrival), and it carries its line
  in WhenBoat and in Woodstock alike. Woodstock shows no arrivals, so its
  row reads `departed` and then the line (heard: `6:10 PM ferry, departed.
  For the 6:30 PM ferry to San Francisco`); its main screen still has no
  such row. Without the departed row, a rider who had just boarded would
  lose the boat's line the moment it left.

## Against the operator's marks

Each table lists every Oakland departure. The shuttle column is the latest
shuttle that reaches Jack London at least 7 minutes before that ferry. A
shuttle in parentheses has already been named for an earlier ferry. ✓ means
WhenBoat connects them. `*` and `^` are the operator's marks for that
shuttle. D1–D28 are the differences, listed under
[Every difference](#every-difference).

### Tuesday to Thursday

Oakland → San Francisco:

| Oakland dep | Latest shuttle (Bohol → JL) | Wait | WhenBoat | Operator |
|---|---|---|---|---|
| 6:30 | none | — | — | — |
| 7:35 | 7:20 → 7:27 | 8 | ✓ | `*` |
| 8:00 | 7:42 → 7:49 | 11 | ✓ | `*` |
| 8:40 | 8:26 → 8:33 | 7 | ✓ | `*` |
| 9:10 | 8:48 → 8:55 | 15 | ✓ | `*` |
| 10:05 | (8:48) | 70 | — | — |
| 10:35 | (8:48) | 100 | — | — |
| 10:55 | 10:26 → 10:33 | 22 | ✓ | — (D4) |
| 11:30 | (10:26) | 57 | — | — |
| 12:00 | 11:34 → 11:41 | 19 | ✓ | `*` |
| 12:55 | 12:32 → 12:39 | 16 | ✓ | `*` |
| 14:05 | 13:16 → 13:23 | 42 | — | the operator marks 13:52, which arrives 6 min before (D5) |
| 15:10 | 14:50 → 14:57 | 13 | ✓ | `*` |
| 16:00 | 15:34 → 15:41 | 19 | ✓ | `*` |
| 16:55 | (15:34) | 74 | — | the operator marks 16:42, which arrives 6 min before (D6) |
| 18:00 | 17:26 → 17:33 | 27 | — | — |
| 18:30 | 18:10 → 18:17 | 13 | ✓ | — (D2) |
| 19:35 | 19:08 → 19:15 | 20 | ✓ | — (D3) |
| 22:05 | 19:30 → 19:37 | 148 | — | — |

The operator also marks the **18:32** (D1). It arrives at 18:39, and the
next ferry to San Francisco is the 19:35, 56 minutes later.

Oakland → South San Francisco: the 7:05 has no shuttle in time. The 8:05
gets 7:42 → 7:49 (16, ✓, `^`), the 9:05 gets 8:48 → 8:55 (10, ✓, `^`), and
the 16:20's latest shuttle is 15:34 → 15:41 (39, over M; neither marks it).

**Agreement: 10 of 13 marks** (8 of 11 `*`, 2 of 2 `^`). WhenBoat adds 3. In
all, 6 of the 24 rows differ from the printed schedule.

### Saturday and Sunday

The two days are identical. Most of these boats start at Main Street
Alameda and call at Oakland on the way.

| Oakland dep | Latest shuttle (Bohol → JL) | Wait | WhenBoat | Operator |
|---|---|---|---|---|
| 8:50 | 8:26 → 8:33 | 17 | ✓ | `*` |
| 10:05 | 9:46 → 9:53 | 12 | ✓ | — (D8; the operator marks the 9:24, D7) |
| 10:55 | 10:30 → 10:37 | 18 | ✓ | `*` |
| 11:20 | 11:06 → 11:13 | 7 | ✓ | `*` |
| 12:15 | 11:50 → 11:57 | 18 | ✓ | `*` |
| 13:35 | 13:10 → 13:17 | 18 | ✓ | `*` |
| 14:30 | 14:08 → 14:15 | 15 | ✓ | `*` |
| 14:55 | 14:30 → 14:37 | 18 | ✓ | — (D9) |
| 15:15 | 14:52 → 14:59 | 16 | ✓ | `*` |
| 16:15 | 15:50 → 15:57 | 18 | ✓ | `*` |
| 17:15 | 16:48 → 16:55 | 20 | ✓ | — (D10) |
| 17:45 | 17:10 → 17:17 | 28 | — | — |
| 18:35 | 18:12 → 18:19 | 16 | ✓ | `*` |
| 19:55 | 19:32 → 19:39 | 16 | ✓ | `*` |
| 21:10 | 20:38 → 20:45 | **25** | ✓ | `*` |

No ferries run to South San Francisco on weekends, and the operator marks
none. **Agreement: 11 of 12 marks.** WhenBoat adds 3. In all, 4 of the 34
rows differ.

### Friday

The shuttle runs the Fri–Sun table, and the ferries run the **weekday**
schedule (the same as Tuesday). The operator's single Fri–Sun mark set fits
Saturday and Sunday. On Friday, WhenBoat agrees with it on five `*`
shuttles, but only at the shuttle level: for four of them a weekday ferry
falls in the same shuttle's window at a different time from the weekend
ferry (8:26 → 8:40, weekend 8:50; 11:06 → 11:30, weekend 11:20; 14:52 →
15:10, weekend 15:15; 18:12 → 18:30, weekend 18:35). Only 10:30 → 10:55 is
the same ferry on both.

| Oakland dep | Latest shuttle (Bohol → JL) | Wait | WhenBoat | Operator |
|---|---|---|---|---|
| 6:30 | none | — | — | — |
| 7:35 | 7:20 → 7:27 | 8 | ✓ | — (D18) |
| 8:00 | 7:42 → 7:49 | 11 | ✓ | — (D19) |
| 8:40 | 8:26 → 8:33 | 7 | ✓ | `*` |
| 9:10 | 8:48 → 8:55 | 15 | ✓ | — (D20) |
| 10:05 | 9:46 → 9:53 | 12 | ✓ | — (D21; the operator marks the 9:24, D11) |
| 10:35 | 10:08 → 10:15 | 20 | ✓ | — (D22) |
| 10:55 | 10:30 → 10:37 | 18 | ✓ | `*` |
| 11:30 | 11:06 → 11:13 | 17 | ✓ | `*` |
| 12:00 | 11:28 → 11:35 | **25** | ✓ | — (D23) |
| 12:55 | 12:26 → 12:33 | 22 | ✓ | — (D24) |
| 14:05 | 13:46 → 13:53 | 12 | ✓ | — (D25) |
| 15:10 | 14:52 → 14:59 | 11 | ✓ | `*` |
| 16:00 | 15:14 → 15:21 | 39 | — | — |
| 16:55 | 16:12 → 16:19 | 36 | — | — |
| 18:00 | 17:10 → 17:17 | 43 | — | — |
| 18:30 | 18:12 → 18:19 | 11 | ✓ | `*` |
| 19:35 | 18:56 → 19:03 | 32 | — | — |
| 22:05 | 21:36 → 21:43 | 22 | ✓ | — (D26) |

The operator's Friday `*` marks with no connection to San Francisco (D11–D17),
with where each one actually gets a rider to:

| Mark | Arrives JL | Next ferry to SF on Friday | The weekend ferry it fits |
|---|---|---|---|
| 9:24 | 9:31 | 10:05, 34 min, and the 9:46 makes it too (D11) | 10:05 |
| 11:50 | 11:57 | misses the 12:00 by 3 min; 12:55, 58 min | 12:15 |
| 13:10 | 13:17 | 14:05, 48 min | 13:35 |
| 14:08 | 14:15 | 15:10, 55 min | 14:30 |
| 15:50 | 15:57 | misses the 16:00 by 3 min; 16:55, 58 min. It does connect with the 16:20 to South San Francisco (D28). | 16:15 |
| 19:32 | 19:39 | misses the 19:35; 22:05, 146 min | 19:55 |
| 20:38 | 20:45 | 22:05, 80 min | 21:10 |

Oakland → South San Francisco on Friday: the 8:05 gets 7:42 (16, ✓, no mark,
D27), the 9:05 gets 8:48 (10, ✓, `^`), and the 16:20 gets 15:50 → 15:57
(23, ✓, no mark, D28).

**Agreement: 6 of 13 marks** (5 of 12 `*`, 1 of 1 `^`). In all, **16 of the
34 rows** differ from the printed schedule: 6 marked shuttles get no label
(9:24, 11:50, 13:10, 14:08, 19:32, 20:38), 8 unmarked ones get one (7:20,
7:42, 9:46, 10:08, 11:28, 12:26, 13:46, 21:36), the 8:48 also names a
ferry to San Francisco, and the 15:50 names South San Francisco instead of
San Francisco. That's why the rule works per date.

### Every difference

One entry per (shuttle, ferry terminal) where WhenBoat and the operator
differ. "Operator" is the mark as published. "WhenBoat" is the ferry named,
with the wait in minutes. These entries are the `differences` in the
operator fixture cases, and `make fixtures` checks them
([Operator validation](#operator-validation)).

| # | Days | Shuttle | To | Operator | WhenBoat | Reason |
|---|---|---|---|---|---|---|
| D1 | Tue–Thu | 18:32 | SF | `*` | none | `staleEvening` |
| D2 | Tue–Thu | 18:10 | SF | none | 18:30 (13) | `staleEvening` |
| D3 | Tue–Thu | 19:08 | SF | none | 19:35 (20) | `maxWait`, and possibly `staleEvening` |
| D4 | Tue–Thu | 10:26 | SF | none | 10:55 (22) | `maxWait` |
| D5 | Tue–Thu | 13:52 | SF | `*` | none | `minTransfer` |
| D6 | Tue–Thu | 16:42 | SF | `*` | none | `minTransfer` |
| D7 | Sat, Sun | 9:24 | SF | `*` | none | `earlierShuttle` |
| D8 | Sat, Sun | 9:46 | SF | none | 10:05 (12) | `earlierShuttle` |
| D9 | Sat, Sun | 14:30 | SF | none | 14:55 (18) | `unmarkedFerry` |
| D10 | Sat, Sun | 16:48 | SF | none | 17:15 (20) | `unmarkedFerry` |
| D11 | Fri | 9:24 | SF | `*` | none | `earlierShuttle` |
| D12 | Fri | 11:50 | SF | `*` | none | `fridayFerries` |
| D13 | Fri | 13:10 | SF | `*` | none | `fridayFerries` |
| D14 | Fri | 14:08 | SF | `*` | none | `fridayFerries` |
| D15 | Fri | 15:50 | SF | `*` | none | `fridayFerries` |
| D16 | Fri | 19:32 | SF | `*` | none | `fridayFerries` |
| D17 | Fri | 20:38 | SF | `*` | none | `fridayFerries` |
| D18 | Fri | 7:20 | SF | none | 7:35 (8) | `fridayFerries` |
| D19 | Fri | 7:42 | SF | none | 8:00 (11) | `fridayFerries` |
| D20 | Fri | 8:48 | SF | none | 9:10 (15) | `fridayFerries` |
| D21 | Fri | 9:46 | SF | none | 10:05 (12) | `earlierShuttle` |
| D22 | Fri | 10:08 | SF | none | 10:35 (20) | `fridayFerries` |
| D23 | Fri | 11:28 | SF | none | 12:00 (25) | `fridayFerries` |
| D24 | Fri | 12:26 | SF | none | 12:55 (22) | `fridayFerries` |
| D25 | Fri | 13:46 | SF | none | 14:05 (12) | `fridayFerries` |
| D26 | Fri | 21:36 | SF | none | 22:05 (22) | `fridayFerries` |
| D27 | Fri | 7:42 | SSF | none | 8:05 (16) | `fridayFerries` |
| D28 | Fri | 15:50 | SSF | none | 16:20 (23) | `fridayFerries` |

The reasons:

- **`minTransfer`** (D5, D6): the operator marks a 6-minute transfer (13:52
  → 14:05 and 16:42 → 16:55), which is shorter than WhenBoat's cautious
  walk at 4 km/h. With T = 7 the 14:05 and the 16:55 get no shuttle: the
  one before each waits over M. The operator may well know its own
  gangway timing. If timing shows 6 minutes is enough, T = 6
  restores both (Q1).
- **`staleEvening`** (D1, D2, and possibly D3): the current evening ferries
  are 18:00, 18:30, 19:35 and 22:05, so the marked 18:32 waits 56 minutes,
  and the 18:10 is the shuttle for the 18:30. The marks probably fit an
  older evening schedule: the page's shuttle times are dated March 10,
  2026, and the feed's ferry period appears to begin 2026-11-02 (not
  confirmed).
- **`maxWait`** (D3, D4): the operator never marks a Tuesday-to-Thursday
  wait over 19 minutes, and these are 20 and 22. WhenBoat's 25 keeps the
  operator's weekend 20:38 → 21:10 (25), and no single cap gives both. 10:26
  is the only shuttle within M of the 10:55. The one before it is the 8:48,
  which waits 120 minutes and is already named for the 9:10.
- **`earlierShuttle`** (D7, D8, D11, D21): the operator marks the 9:24 (34
  minutes before the 10:05) when the 9:46 (12 minutes) makes the same
  ferry. WhenBoat names the latest. No value of M reproduces the mark,
  because the one-per-ferry clause rules out the 9:24 by itself; M = 25
  rules it out as well. Only dropping the clause and raising M to 34 or more
  would label it, and then the 9:46 too. Every other current mark follows
  the latest-shuttle pattern, so this one is probably stale against an
  older weekend ferry time (not confirmed). On Friday the weekday and weekend
  10:05 coincide, so the same holds.
- **`unmarkedFerry`** (D9, D10): the operator marks no shuttle for the
  weekend 14:55 and 17:15. Both are the first westbound Oakland departures
  of GTFS block `OA WKND3`, the same boat that runs the 18:35, 19:55 and
  21:10, whose shuttles the operator does mark (18:12, 19:32, 20:38). So the
  boat isn't new to the marks. Why these two aren't marked is unexplained
  (not confirmed): those two departures may have moved, or been added, after
  the marks were made.
- **`fridayFerries`** (D12–D20, D22–D28): Friday's ferries run the weekday
  schedule, and the operator's one Fri–Sun mark set fits the weekend ones
  ([Friday](#friday)).

Where neither side marks a shuttle (17:26 → 18:00 at 27 min, weekend 17:10 →
17:45 at 28, 19:30 → 22:05, South SF 15:34 → 16:20 at 39), the maximum wait
agrees with the operator. 17:48 → 18:00 (5 min) is under T, and the
operator doesn't mark it either.

### How T and M were set

**T is WhenBoat's cautious walk, not a fit to the operator's marks.** The
marks are the validation set, and they show where the operator accepts a
tighter transfer than WhenBoat does.

- **Towards Oakland, T = 7:** 379 m at 4 km/h is 6 minutes (5.69, rounded
  up), plus 1 minute to step off the shuttle. At 5 km/h the walk is 5
  minutes, GraphHopper's own estimate is 4.6, and the operator's two
  tightest marks are 6, so 6 is plausible for a brisk walker. Nothing here
  allows for the gangway closing before departure, because nobody knows
  when it closes (Q1). T is not checked for an average walker until
  someone times it.
- **Towards Alameda, T = 9:** the same 6-minute walk, plus 3 minutes to get
  off a ferry at Oakland (not timed).
- **The lower bound doesn't rest on the operator.** T = 7 comes from the
  walk. It doesn't depend on the operator's not marking 17:48 → 18:00 (5
  min), which is an evening non-mark and may be as stale as D1.

What moving T would cost against the operator's marks, at M = 25 (the
number of marks the rule reproduces):

| T (min) | Tue–Thu (of 13) | Sat/Sun (of 12) | Fri (of 13) | What changes |
|---|---|---|---|---|
| 5 | 12 | 11 | 6 | also adds 17:48 → 18:00 (5 min), which the operator doesn't mark |
| 6 | 12 | 11 | 6 | keeps the operator's two 6-minute marks, 13:52 → 14:05 and 16:42 → 16:55 (the brisk walk) |
| **7** | **10** | **11** | **6** | loses those two (D5, D6) |
| 8 | 9 | 10 | 5 | also loses 8:26 → 8:40 (Tue to Fri) and weekend 11:06 → 11:20 |
| 9, 10 | 8 | 10 | 5 | also loses 7:20 → 7:35 |

The earlier research draft's longer transfer is the 8 and 10 rows: 8 drops
four marks (8:26, 13:52 and 16:42 on Tuesday to Thursday, and the weekend
11:06), and 10 drops five (also 7:20).

Towards Alameda, at M = 25: T = 8 and T = 9 give the same connections. 7
adds weekend 10:35 → 11:17 (7 min). 6 also adds Friday 15:30 → 16:01 and
17:30 → 18:01 (6 min each). 10 drops Friday 12:25 → 12:59 and 16:25 → 16:59
(9 min each).

**M is the smallest cap that keeps every operator mark the schedule
supports at T = 7.** Moving it:

| M (min) | Tue–Thu reproduced / added | Sat/Sun reproduced / added |
|---|---|---|
| 19 | 10 / 1 (18:10) | 10 / 2 (loses 20:38 → 21:10) |
| 20 | 10 / 2 | 10 / 3 |
| 22 | 10 / 3 | 10 / 3 |
| **25** | **10 / 3** | **11 / 3** |
| 27 | 10 / 4 (17:26 → 18:00) | 11 / 3 |
| 28 | 10 / 4 | 11 / 4 (17:10 → 17:45) |

Its costs against the operator are D3 and D4, the two Tuesday-to-Thursday
waits over the operator's 19.

## Towards Alameda

**Off in v1 unless the owner opts in (Q5).** This direction is WhenBoat's
own (T = 9, M = 25). For each ferry it gives the arrival at Oakland, the
first shuttle that leaves at least 9 minutes later, and the wait.

| Days | Connected (ferry dep → Oakland arr → shuttle, wait) | Not connected |
|---|---|---|
| Tue–Thu, from SF (8 of 20) | 7:05 → 7:30 → 7:53 (23); 7:30 → 7:55 → 8:15 (20); 9:35 → 10:00 → 10:15 (15); 11:00 → 11:25 → 11:45 (20); 12:25 → 12:50 → 13:05 (15); 14:35 → 15:00 → 15:23 (23); 16:25 → 16:50 → 17:15 (**25**); 19:05 → 19:30 → 19:41 (11) | 6:25 (31), 8:10 (100), 8:35 (75), 10:05 (53), 10:25 (33), 11:25 (31), 13:35 (39), 15:30 (36), 17:30 (26), 18:00 (32); 20:25 and 21:35 arrive after the last shuttle (19:41) |
| Tue–Thu, from SSF (3 of 3) | 15:30 → 16:10 → 16:31 (21); 16:20 → 17:00 → 17:15 (15); 17:30 → 18:10 → 18:21 (11) | — |
| Fri, from SF (13 of 20) | 7:05 → 7:53 (23); 7:30 → 8:15 (20); 8:35 → 9:00 → 9:13 (13); 9:35 → 10:19 (19); 10:05 → 10:30 → 10:55 (25); 11:00 → 11:39 (14); 11:25 → 11:50 → 12:15 (25); 12:25 → 12:50 → 12:59 (9); 13:35 → 14:00 → 14:19 (19); 16:25 → 16:50 → 16:59 (9); 18:00 → 18:25 → 18:45 (20); 19:05 → 19:43 (13); 20:25 → 20:50 → 21:03 (13) | 6:25 (31), 8:10 (38), 10:25 (27), 14:35 (39); 15:30 and 17:30 (the 16:01 and 18:01 shuttles leave 6 min after them, under T; the next are 42 and 28 min); 21:35 (after the last shuttle, 21:25) |
| Fri, from SSF (1 of 3) | 17:30 → 18:10 → 18:23 (13) | 15:30 (27), 16:20 (39) |
| Sat, Sun, from SF (8 of 14) | 9:20 → 9:55 → 10:19 (24); 11:30 → 12:05 → 12:15 (10); 12:50 → 13:25 → 13:35 (10); 13:45 → 14:20 → 14:41 (21); 14:10 → 14:45 → 15:03 (18); 17:50 → 18:25 → 18:45 (20); 19:10 → 19:45 → 20:05 (20); 20:30 → 21:05 → 21:25 (20) | 10:35 (the 11:17 is 7 min after, under T; the next, 11:39, is 29); 14:30 (34), 15:30 (32), 16:30 (34), 17:00 (26); 22:15 (after the last shuttle) |

- Weekend arrivals are the stay-aboard through trips' Oakland arrivals: SF
  9:20 → Main Street → Oakland 9:55 is one boat.
- On Tuesday to Thursday, the 17:15 shuttle connects with two ferries, the
  16:25 from San Francisco and the 16:20 from South San Francisco.

### Highlights per day

Shuttle trips with at least one connection (a shuttle with two destinations
counts once):

| Days | Towards Oakland | Towards Alameda (if Q5) | Waits, towards Oakland | Waits, towards Alameda |
|---|---|---|---|---|
| Tue–Thu | 11 of 24 (13 connections) | 10 of 24 (11) | median 15, 7–22 min | median 20, 11–25 min |
| Fri | 15 of 34 (17) | 14 of 33 (14) | median 15, 7–25 min | median 16.5, 9–25 min |
| Sat, Sun | 14 of 34 (14) | 8 of 33 (8) | median 17.5, 7–25 min | median 20, 10–24 min |
| Mon, Dec 25, Jan 1 | 0 | 0 | — | — |

Close to half the rows on a day carry a label. So it has to be the quietest
text in the row ([How it looks](#how-it-looks)).

## Engine output

One pure function, the same in every engine (built: `connections()` and
`connectionText()` in `web/src/lib/engine/connections.ts` and
`android/core/…/engine/Connections.kt`, `Connections.rows(…)` and
`Connections.text(…)` in `apple/WhenBoatKit/…/Connections.swift`; the note
is `CONNECTIONS_NOTE` / `Connections.note`):

```
connections(shown, ferries, rule, clock) → [ConnectionRow]

shown    the shuttle pair's board (the rows being labelled)
ferries  boards for the rule's ferry terminals: hub → t (toFerry) or t → hub (fromFerry),
         at most one per terminal; a board for a terminal the rule doesn't list is ignored
rule     one connection rule (Definitions)
clock    h12 | h24

ConnectionRow = { sailingId,              // a sailing on shown, in board order; every sailing appears
                  connections: [Connection],
                  label,                  // the visible line, or null when connections is empty
                  spoken }                // the heard line, or null

Connection    = { sailingId,              // the ferry's sailing id on its board
                  terminal,               // the ferry terminal: destination (toFerry) or origin (fromFerry)
                  departure }             // the ferry sailing's scheduledDeparture, exactly as given
```

- **Dates.** The function groups `shown`'s and each ferry board's sailings
  by `serviceDate` and applies [the rule](#the-rule), its per-(terminal,
  date) gate included, to each date separately. Callers don't pass a date.
  The timetable calls it once for the whole board and matches rows by
  `sailingId`.
- **Time zone.** Times in `label` and `spoken` are rendered in `shown`'s
  `timeZone`.
- **`departure`** is the ferry sailing's `scheduledDeparture` string as the
  board gives it, offset included. Fixtures compare it as an instant.
- **`connections`** lists the non-null results in the rule's
  `ferryTerminals` order (San Francisco first). With only the Ferry
  Building listed, a row has one connection or none. South San Francisco is
  why it's a list: on Tuesday to Friday the 7:42 and the 8:48 connect with
  both. The objects are data only. Rider-facing text is `label` and
  `spoken`, one per row, so no platform joins two strings itself.
- **No `now`.** Nothing in the result depends on the clock (freshness
  doesn't matter: [Realtime can only remove](#realtime-can-only-remove)).
- It isn't part of `computeAnswer`. The answer, `rows` (status words),
  `nextTextChange` and every existing scenario stay exactly as they are,
  and that's how "display only" is enforced.
- **Recomputing.** Every surface that shows labels recomputes them whenever
  any of its boards or the catalog changes: new day files, a new realtime
  document, a status change. Because nothing depends on the clock, no timer
  is needed. A surface that can't recompute when data arrives shows no
  labels.

## Strings (engine)

These are rider-facing, so they come from the engine and are pinned in
`connections/cases.json` `labels`, beside the rest of the cases.

| What | h12 visible | h24 visible | h12 heard | h24 heard |
|---|---|---|---|---|
| Towards Oakland, one ferry | `For the 7:35 ferry to San Francisco` | `For the 07:35 ferry to San Francisco` | `For the 7:35 AM ferry to San Francisco` | `For the 07:35 ferry to San Francisco` |
| Towards Oakland, South SF | `For the 4:20 ferry to South San Francisco` | `For the 16:20 ferry to South San Francisco` | `For the 4:20 PM ferry to South San Francisco` | `For the 16:20 ferry to South San Francisco` |
| Towards Oakland, two ferries | `For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco` | `For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco` | `For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco` | `For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco` |
| Towards Alameda, one ferry (Q5) | `After the 9:20 ferry from San Francisco` | `After the 09:20 ferry from San Francisco` | `After the 9:20 AM ferry from San Francisco` | `After the 09:20 ferry from San Francisco` |
| Towards Alameda, two ferries (Q5) | `After the 4:25 ferry from San Francisco and the 4:20 from South San Francisco` | `After the 16:25 ferry from San Francisco and the 16:20 from South San Francisco` | `After the 4:25 PM ferry from San Francisco and the 4:20 PM from South San Francisco` | `After the 16:25 ferry from San Francisco and the 16:20 from South San Francisco` |
| The note | `WhenBoat's connections, from the timetable. Not guaranteed.` | the same | the same | the same |

- **Time:** the ferry's scheduled departure. For `toFerry` that's its
  departure from Oakland. For `fromFerry` it's its departure from San
  Francisco or South San Francisco, the boat the rider is on. Visible text
  has no day period (`8:00`), as rows do. Heard text has one (`8:00 AM`),
  as spoken rows do.
- **Place:** the ferry terminal's catalog `shortName`, verbatim, from the
  ferry board's `to` (`toFerry`) or `from` (`fromFerry`). The decision is
  `San Francisco`, never `SF` or `S.F.`. Short names are the engine's only
  place names (`no drop-off at Alameda Seaplane`). An abbreviation would be a
  second, hard-coded name, and `S.F.` is the operator's page style.
  Woodstock's dock labels never appear here, as in every engine string.
- **Two ferries:** one sentence, in the rule's terminal order, with `ferry`
  said once and the second time and place after `and the`. A rule lists
  at most two ferry terminals in v1; a third would need a new pinned form.
- **`For` and `After`:**
  - `For the 8:00 ferry …` reads as "the one for that ferry", not as an
    exclusive fact. That matters because the label marks the shortest wait,
    not the only shuttle that works ([In short](#in-short)).
  - `After the 9:20 ferry from …` says why the time is earlier than the
    row's own time (the 10:19 row names the 9:20).
  - These wordings aren't used: `Connects with` (it sounds exclusive, and
    `Connects with the 8:00 ferry to San Francisco` is 263 pt against 201
    pt); `Meets`, which reads as the boats waiting for each other; `best
    trip`, the operator's own judgment and not ours to claim; and `timed`,
    `guaranteed` or `makes the`, which all promise.
  - The label always names the destination or origin. A bare `8:00 ferry`
    is never used: under a shuttle's time it could read as describing the
    shuttle itself.
- **The noun:** `ferry` is right for the onward boat. The shuttle's own noun
  is a [pending owner decision](../design/woodstock.md#pending-owner-decisions)
  and isn't touched here (but see Q14).

## Where it shows

v1 highlights these in the timetable and nowhere else.

| Surface | v1 |
|---|---|
| Woodstock `Full timetable`, Towards Oakland | **Yes**: the label line on each connecting row, plus the note |
| Woodstock `Full timetable`, Towards Alameda | Only if the owner opts in (Q5) |
| WhenBoat's timetable when the shown pair is the shuttle | **Yes**, the same, with the same Q5 rule for Jack London → Alameda Landing |
| whenboat.com board's timetable list, when the selected pair is the shuttle | **Yes**, the same |
| Main-screen rows: Woodstock's, WhenBoat's and the web board's upcoming rows | **No** in v1. A follow-up for a study (Q7). |
| The answer panel, headline, detail, next line, spoken answer, footnote | No |
| Widgets, Lock Screen, Live Activity, Android live update, watch, menu bar | **No, unless the owner says so** |
| Notifications, reminder sheet, confirmations, reconcile and delivery messages | No |
| Boards for the ferry pairs (Oakland → SF and the rest) | No. The reverse view ("a shuttle meets this ferry") isn't proposed. |

The apps need boards for the extra pairs (`oakland` → each ferry terminal,
and back if Q5). They're built from the same cached day files as the
shuttle's, because the snapshot and the synced day files hold every route.
It all works offline, and nothing about the rider leaves the device.

### How it looks

- **Placement.** One extra line under the row, spanning the time and middle
  columns: from the leading edge of the time to the bell column. It sits
  below everything else in the row, so when the row also has `rowDay` (in
  the time column) or an estimate (in the middle column), those come
  first. It uses `rowDay`'s small `ink2` size.
- **Fit.** Rows are 48 pt with columns `64 | flex | 28` and a 24 pt gutter
  (16 pt at 360 pt and narrower) ([tokens.md](../design/tokens.md)). The
  line's span is about 317 pt on a 393 pt phone, 300 pt on a 360 pt one
  and 260 pt on a 320 pt one. Measured with CoreText Helvetica at 13 pt,
  the one-ferry labels are 201–246 pt towards Oakland and 224–269 pt
  towards Alameda, so they take one line on phones from 360 pt wide. The
  two-ferry labels are 416–454 pt and take two lines. That's 2 rows a day
  on Tuesday to Friday (7:42 and 8:48). A labelled row grows by one line
  (two for those), which the timetable can take. The main screen's
  fixed rows are one reason main-screen labels need a study first (Q7).
- **Not a second accent.** In Woodstock, never yellow: yellow means the boat
  and when to leave for it
  ([woodstock.md](../design/woodstock.md#in-one-line)). The words are
  `ink2`. An optional small connector glyph may lead the line, in `sea` in
  Woodstock and `blue` in WhenBoat. It's graphic only and hidden from
  assistive tech, and the words carry the meaning. Whether it's used is
  decided in the study (Build order step 5).
- **Quiet.** Close to half the rows on a day carry the line (11 of 24 on
  Tuesday to Thursday, 15 of 34 on Friday, 14 of 34 on Saturday and
  Sunday), so it must be the quietest text in the row. The operator uses a
  single character for the same information.

### The note

- **Text:** `WhenBoat's connections, from the timetable. Not guaranteed.`
  (327 pt at 12 pt, 354 pt at 13 pt). It says whose reading it is and that
  it isn't a promise.
- **Where:** once, at the top of the list: under the subtitle, below any
  advisory banner, and before the first section header. It shows whenever
  any date in the list has at least one connection, and never depends on
  scroll position. So it's the first thing a reader sees before any label,
  and the first thing a screen reader reads.

### Screen readers

- The connection's heard string is part of the row's one accessibility
  element, after the row's time and status (the leave-by) and before the
  reminder state: `7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to
  San Francisco and the 8:05 AM to South San Francisco. Reminder set for
  7:32 AM.` It's never a separate focus stop, so a day of labels adds no
  swipes. (Today's row speech is `5:20 PM ferry, leave by 5:00 PM, reminder
  set for 5:00 PM`, [motion-accessibility.md](../design/motion-accessibility.md).)
- **Web.** The row button's `aria-label` (`rowEl` in
  `web/src/lib/client/main.ts`) carries the heard string in that position.
  In a row with no
  button, the visible line is `aria-hidden`, and a visually hidden span
  carries the heard string, so `AM` and `PM` are read. The visible order in
  the row is estimate, then connection. (The same button label doesn't
  name `rowDay` yet either. That's an existing gap,
  [components.md](../design/components.md).)
- The note is plain text, read once before the first section header.
- After the build, record the actual VoiceOver, TalkBack and web screen
  reader announcements in `docs/platforms/apple.md`, `android.md` and
  `web.md` (Build order step 7).

## Location and reminders

- **Location.** A connection belongs to the two boats, not the rider. It
  never reads `here`, the plan, the access minutes or the margin.
  - The row's status keeps saying what the rider can do (`leave 7:32`,
    `past leave time`, `can't walk there in time`), and the label keeps
    saying what the boat does. A row the rider can't make keeps its label.
  - Location never times the transfer walk, never guesses the rider is
    heading to San Francisco, and never moves a leave-by for a connection.
- **Reminders.** A reminder for a shuttle with a connection is a reminder
  for that shuttle and nothing more.
  - Its key, `fireAt`, title, body (`Leave now for the 7:42 AM ferry from
    Alameda Bohol Circle to Jack London Water Shuttle.`) and confirmation
    are unchanged. None of them mention the ferry.
  - Reconcile and `deliver` never look at connections. A cancelled ferry
    doesn't remove the shuttle reminder, a broken connection fires nothing,
    and no reminder is ever made for the ferry.
  - The reminder sheet shows no label in v1. A reminder can't promise a
    connection the boats don't promise.

## Honesty and attribution

- **A timetable relationship, never a guarantee.** The feed publishes no
  transfer, and nothing says the boats wait for each other. The label
  states the relationship, and the note says whose reading it is and that
  it isn't guaranteed.
- **The shortest wait, not the only boat.** The label marks the shuttle with
  the shortest wait for each ferry. An unlabelled earlier shuttle may make
  the same ferry with more time to spare.
- **WhenBoat's, never the operator's.**
  - No `*` or `^`, no "best trip", and no "recommended by" or "official".
  - The operator's marks never ship as data: they're a fixture validation
    set. The rule's `evidence` names the operator's page, and it stays in
    `sfbay.ts`. It's never published, so no client can show it as
    attribution.
  - Nothing claims WhenBoat agrees with the operator, or that the operator
    agrees with WhenBoat.
  - Woodstock's About line, `Not affiliated with San Francisco Bay Ferry.`,
    stays. Store and marketing copy must not say "official connections".
- **The transfer time is WhenBoat's cautious walk.** T towards Oakland is 7
  minutes, one more than the operator's tightest published transfer (6),
  and it's not checked for an average walker until someone times the walk
  and the gangway close. Realtime only removes, a delay never helps, a
  cancellation is final, and missing or unverified data gives no label.
- **Synthetic data** gets connections by the same rule, and shows the Demo
  marker as it already does. Advisories never change connections: they're
  banners only.

## Where the rule lives

In `connections` of `service/content/sfbay.tables.json`, the tables of the
[region pack](content-packs.md#the-region-pack), with the six published fields.
`service/src/lib/content/region.ts` reads and checks it. The apps get it with
the pack. The web board has a copy, `CONNECTION_RULES` in
`web/src/lib/config.ts`. A test on each platform compares its copy with the
fixtures' `config`.

The rest of this section is the design of a rule in the service's own config
and the terminal catalog, which isn't built.

The precedent is [stay-aboard through trips](../data-pipeline.md#stay-aboard-through-trips)
(`service/src/lib/through.ts`). That rule joins trips only at junctions
listed in the region config, each with a `checked` date and `evidence`, and
never infers one from block data. Its config isn't published: the snapshot
has no `evidence`. Connections work the same way: explicit entries, and
nothing inferred from proximity. Alameda Landing and Main Street Alameda
look close on a map, but the walk is 2.1 km.

Recommended:

- **Config:** `connections` in `service/src/regions/sfbay.ts`:

  ```ts
  connections: [
    {
      kind: "toFerry",
      shown: { from: "alameda-bohol-circle", to: "jack-london-water-shuttle" },
      hub: "oakland",
      ferryTerminals: ["sf-ferry-building", "south-san-francisco"],
      transferMinutes: 7,
      maxWaitMinutes: 25,
      // Below: sfbay.ts only, never published.
      // The walk was measured between these GTFS stops (stops.txt dated 2026-10-28).
      endpoints: [
        { stop: "7215", e6: [37794170, -122277730] }, // Jack London Water Shuttle
        { stop: "7209", e6: [37795090, -122279760] }, // Oakland
      ],
      checked: "2026-12-06",
      evidence: "379 m float to boarding point on the local GraphHopper (foot_lo); operator's shuttle page marks, validation only",
    },
    // fromFerry (shown jack-london-water-shuttle → alameda-bohol-circle, T 9, M 25,
    // the same hub, terminals and endpoints) only if the owner opts in (Q5).
  ],
  ```

- **Moved stops.** The importer checks each rule's `endpoints` against the
  feed's `stops.txt`. If either stop is missing, or has moved more than 25
  m from its `e6`, it publishes no `connections` and logs a warning (the
  live-feed smoke test fails on warnings, as it does for unmapped stops). A
  temporary dock or a moved gate then stops the labels until someone
  re-measures the walk. A service test covers it: a feed with stop `7209`
  moved 30 m gives no `connections` and one warning; moved 20 m, the rule is
  published.
- **Published** in the terminal catalog (`terminals.json`) as `connections`,
  with these fields only: `kind`, `shown`, `hub`, `ferryTerminals`,
  `transferMinutes` and `maxWaitMinutes`. `endpoints`, `checked` and
  `evidence` stay in `sfbay.ts`, as stay-aboard's do. That way the apps,
  the bundled snapshot and the web board all read one source, offline. The
  owner can retune T or M, or turn on the reverse direction (Q5), with a
  new data version instead of three app releases.
  - It's an API contract change (OpenAPI).
  - The version hash covers it, and `IMPORTER_VERSION` goes up.
  - A catalog without the field gives no connections.
- **Matching runs in the engines.** The realtime removal has to run on the
  device anyway, and the fixtures keep the three copies honest. Engines
  implement both kinds whether or not `fromFerry` ships, because both are
  in the fixtures.

The alternative is engine constants pinned by the fixtures' `config`. It's
less work, but every change needs three releases (Q9).

## Fixture plan

A new `service/fixtures/connections/cases.json`, written in `build.mjs`
first (`make fixtures`), with a row in the fixtures README. **Every
expectation is written by hand** from this page and the operator's marks,
never generated from an implementation. Boards use the existing `board()`
and `sailing()` helpers, with `synthetic: true`. The terminal refs are the
existing `BOHOL`, `JLWS`, `OAK`, `MSA` and `SF`, plus a new `SSF` (`{ id:
"south-san-francisco", name: "South San Francisco Ferry Terminal",
shortName: "South San Francisco" }`).

Sections:

- **`config`**: the rules exactly as published (the six catalog fields),
  matching `sfbay.ts`. The service checks it, as `stay-aboard` `config` is
  checked. If Q5 is no, it holds the `toFerry` rule only.
- **`cases`**: the edges below. Each has `rule`, `shown`, `ferries`, and
  `expect` in `h12` and `h24`. `expect` lists every sailing on `shown`, with
  its `connections` (`sailingId`, `terminal`, `departure`), `label` and
  `spoken`, and `connections: []` with null strings when there are none.
  No case has a `now`.
- **`operator`**: validation against the real timetable's shape
  ([below](#operator-validation)).
- **`labels`**: the strings table, in both clocks, visible and heard, plus
  the note.

**Board defaults.** Unless a case says otherwise: the shown board is
`BOHOL` → `JLWS` (`toFerry`) or `JLWS` → `BOHOL` (`fromFerry`); the only
ferry board is `OAK` → `SF` (`toFerry`) or `SF` → `OAK` (`fromFerry`); every
board has the case's date `service` and version `fixture-1`; every sailing
is `scheduled`, with `boarding` and `alighting` `normal` and no estimate.
A shuttle arrives 7 minutes after it leaves. Each case lists every sailing
on every board it uses. Dates: Mon 2026-12-07, Tue 2026-12-08, Wed
2026-12-09, Fri 2026-12-11 and Sat 2026-12-12, all PST (−08:00).
"Shuttle 11:34 (11:41)" means it leaves at 11:34 and arrives at 11:41. A
ferry time is its departure; towards Alameda each ferry also gives its
arrival at Oakland. "observed" is `predictionObservedAt`.

### Edges, towards Oakland (T = 7, M = 25)

Timetable pairing:

| id | Boards | Expect |
|---|---|---|
| `minimum-transfer-exactly` | Tue. Shuttle 8:26 (8:33:00). SF: 8:40:00. | 8:26 → SF 8:40 (7:00): `For the 8:40 ferry to San Francisco` / `For the 08:40 ferry to San Francisco`, heard `For the 8:40 AM ferry to San Francisco`. A real operator `*` mark. |
| `minimum-transfer-one-second-short` | Tue. Shuttle 8:26 arriving 8:33:01. SF: 8:40, 9:10. | none: 6:59 is short, and the 9:10 is 36:59, over M |
| `operator-six-minute-transfer` | Tue. Shuttle 13:52 (13:59). SF: 14:05. | none (6 min). The operator marks it `*` (D5). |
| `maximum-wait-exactly` | Sat. Shuttle 20:38 (20:45:00). SF: 21:10:00. | 20:38 → 21:10 (25:00). A real `*` mark. |
| `maximum-wait-one-second-over` | Sat. Shuttle 20:38 arriving 20:44:59. SF: 21:10. | none (25:01) |
| `latest-shuttle-wins` | Sat. Shuttles 9:38 (9:45) and 9:46 (9:53). SF: 10:05. | 9:46 → 10:05 (12). 9:38: none, although 20 is within M. The 9:38 is synthetic. This clause is also what rules out the real 9:24 (D7). |
| `same-arrival-tie-break` | Sat. Shuttles `S0946A` and `S0946B`, both 9:46 (9:53). SF: 10:05. | `S0946B` → 10:05, the last in (arrival, id) order. `S0946A`: none. |
| `earliest-ferry-is-named` | Tue. Shuttle 8:48 (8:55). SF: 9:10, 9:15. | 8:48 → 9:10 only. The 9:15 gets no shuttle. |
| `same-departure-ferry-tie-break` | Tue. Shuttle 8:48 (8:55). SF: `F0910A` and `F0910B`, both 9:10. | 8:48 → `F0910A` |
| `two-destinations` | Tue. Shuttle 8:48 (8:55). SF: 9:10. SSF: 9:05. | [SF 9:10, SSF 9:05], in rule order: `For the 9:10 ferry to San Francisco and the 9:05 to South San Francisco`, heard `For the 9:10 AM ferry to San Francisco and the 9:05 AM to South San Francisco`. A real `*` and `^`. |
| `ferry-waits-at-oakland` | Tue. Shuttle 7:42 (7:49). SF: 8:00. SSF: 8:05 (the trip reaches Oakland at 7:55; the board carries only the 8:05 departure). | [SF 8:00 (11), SSF 8:05 (16)]. The gap uses the departure. Its 7:55 arrival would give 6, under T. A real `*` and `^`. |
| `ferry-no-boarding-is-not-a-candidate` | Tue. Shuttle 13:52 (13:59). SF: 14:10 with `boarding: none`, 14:20. | 13:52 → 14:20 (21). The timetable decides the pairing. |
| `ferry-no-drop-off-is-not-a-candidate` | Tue. Shuttle 13:52 (13:59). SF: 14:10 with `alighting: none` (no drop-off at San Francisco), 14:20. | 13:52 → 14:20 (21) |
| `shuttle-no-drop-off-is-not-a-candidate` | Tue. Shuttles 11:30 (11:37), and 11:34 (11:41) with `alighting: none` at Jack London. SF: 12:00. | 11:30 → 12:00 (23). 11:34: none, and it doesn't take the 12:00 from the 11:30. Repeat with the 11:34 `boarding: none` instead: the same. |
| `unlisted-terminal-is-ignored` | Tue. Shuttle 11:34 (11:41). Ferries: only an `OAK` → `MSA` board, with 12:00. | none |

Realtime (only removes):

| id | Boards | Expect |
|---|---|---|
| `cancelled-ferry-never-moves` | Tue. Shuttle 11:34 (11:41). SF: 12:00 `cancelled`, 12:05. | none. The 11:34 never moves to the 12:05 (24, within M). Control without the cancellation: 11:34 → 12:00. |
| `cancelled-shuttle-never-promotes` | Tue. Shuttles 11:30 (11:37), and 11:34 (11:41) `cancelled`. SF: 12:00. | none for either. The 11:30 (23) isn't promoted. |
| `skipped-ferry`, `skipped-shuttle` | As `minimum-transfer-exactly`, with the ferry, then the shuttle, `skipped`. | none |
| `one-destination-cancelled` | As `two-destinations`, with the SF 9:10 `cancelled`. | [SSF 9:05]: `For the 9:05 ferry to South San Francisco` |
| `shuttle-delay-breaks-it` | Tue. Shuttle 11:34 (11:41), predicted 11:47 (observed 11:40). SF: 12:00. | none (6 min) |
| `shuttle-delay-exactly-fits` | As above, predicted 11:46:00. | 11:34 → 12:00 (7:00). The label stays `12:00`. |
| `shuttle-delay-one-second-over` | As above, predicted 11:46:01. | none (6:59) |
| `stale-shuttle-delay-still-breaks-it` | As `shuttle-delay-breaks-it`, observed 10:00. Repeat with observed null. | none |
| `ferry-early-estimate-breaks-it` | Tue. Shuttle 11:34 (11:41). SF: 12:00, predicted 11:47 (observed 11:40). | none (6 min) |
| `ferry-early-estimate-exactly-fits` | As above, predicted 11:48:00. | connects (7:00). `departure` and the label stay 12:00. |
| `stale-ferry-early-estimate-still-removes` | As `ferry-early-estimate-breaks-it`, observed 10:00. Repeat with observed null. | none. Freshness never matters here. |
| `ferry-delay-keeps-the-timetable-time` | Tue. Shuttle 11:34 (11:41). SF: 12:00, predicted 12:10 (observed 11:55). | connects. `departure` and the label stay 12:00. |
| `ferry-delay-never-creates-one` | Tue. Shuttles 17:48 (17:55) and 18:10 (18:17). SF: 18:00, predicted 18:10 (observed 17:50), and 18:30. | 17:48: none. 18:10 → 18:30 (13). Real times. |
| `shuttle-early-estimate-never-creates-one` | Tue. Shuttle 17:48 (17:55), predicted 17:46 (observed 17:44). SF: 18:00. | none |
| `ferry-delay-never-rescues` | Tue. Shuttle 11:34 (11:41), predicted 11:50 (observed 11:45). SF: 12:00, predicted 12:10 (observed 11:45). | none: 3 min, not 13. An engine that reads the ferry's later estimate would connect. |
| `early-shuttle-never-rescues` | Tue. Shuttle 11:34 (11:41), predicted 11:30 (observed 11:25). SF: 12:00, predicted 11:46 (observed 11:40). | none: 5 min, not 9. An engine that reads the shuttle's early estimate would connect. |

Dates, versions and boards:

| id | Boards | Expect |
|---|---|---|
| `no-ferry-that-day` | Tue. Shuttle 11:34 (11:41). SF: Tue `noService`, no sailings. | none |
| `ferry-date-not-covered` | Tue. Shuttle 11:34 (11:41). SF: Tue `notCovered`, with a 12:00 sailing on Tue's service date. | none |
| `ferry-date-unknown` | Wed. Shuttle 11:34 (11:41) on Wed. SF: Wed `unknown`, with 12:00 on Wed's service date. | none |
| `schedule-versions-differ` | As `minimum-transfer-exactly`, with the SF board on version `fixture-2`. | none |
| `missing-ferry-board` | As `two-destinations`, with no SF board. | [SSF 9:05] |
| `weekend-south-sf-no-service-keeps-sf` | Sat. Shuttle 20:38 (20:45). SF: 21:10. SSF: Sat `noService`, no sailings. | [SF 21:10]. With no SSF board at all: the same. |
| `south-sf-unverified-keeps-sf` | Tue. Shuttles 7:42 (7:49) and 8:48 (8:55). SF: 8:00, 9:10. SSF: Tue `notCovered`, with 8:05 and 9:05. | 7:42 → [SF 8:00]; 8:48 → [SF 9:10]. Repeat with the SSF board on Tue `service` but version `fixture-2`, and with no SSF board: the same. |
| `shown-date-not-service` | Tue. Shuttle 11:34 (11:41), with the shown board's Tue `notCovered` (a day file in hand). SF: 12:00. | 11:34: none |
| `monday-no-shuttle` | Mon. Shown: Mon `noService`, no sailings. SF: 7:35, 8:00. | `[]` (no rows) |
| `friday-uses-fridays-ferries` | Shown: Fri and Sat both `service`, each with 11:28 (11:35) and 11:50 (11:57). SF: Fri and Sat both `service`; Fri 12:00 and 12:55, Sat 12:15. | Fri: 11:28 → 12:00 (25); 11:50 none (3 min to the 12:00, 58 to the 12:55). Sat: 11:50 → 12:15 (18); 11:28 none (40). Pairing Saturday's ferries on Friday, or Friday's on Saturday, flips both. |
| `never-across-a-service-date` | Tue and Wed `service` on both boards. Shown: 23:40 (23:47) on Tue's service date. SF: 00:05 Wed on **Wed's** service date. | 23:40: none |
| `never-across-a-local-date` | As above, with the ferry on **Tue's** service date (GTFS 24:05, 00:05 Wed). | 23:40: none. The ferry leaves on another local date than the shuttle. |
| `after-midnight-same-local-date` | Tue's service date. Shown: GTFS 24:10 (00:10 Wed, arriving 00:17). SF: GTFS 24:30 (00:30 Wed), Tue's service date. | connects (13): `For the 12:30 ferry to San Francisco` / `For the 00:30 ferry to San Francisco`, heard `For the 12:30 AM ferry to San Francisco`. Both leave on Wednesday. |

### Edges, towards Alameda (T = 9, M = 25)

Written into `cases` like the rest. The engines pass them whether or not the
owner turns this direction on (Q5).

| id | Boards | Expect |
|---|---|---|
| `from-ferry-minimum-exactly` | Sat. SF: 11:30 arriving 12:05:00. Shuttle 12:14:00. | 12:14 ← 11:30 (9:00): `After the 11:30 ferry from San Francisco` / `After the 11:30 ferry from San Francisco`, heard `After the 11:30 AM ferry from San Francisco` |
| `from-ferry-one-second-short` | Sat. SF: 11:30 arriving 12:05:01. Shuttles 12:14 and 12:37. | none: the 12:14 is 8:59, and the 12:37 is 31:59, over M |
| `from-ferry-maximum-wait-exactly` | Tue. SF: 16:25 arriving 16:50:00. Shuttle 17:15:00. | 17:15 ← 16:25 (25:00). Real times. |
| `from-ferry-maximum-wait-one-second-over` | Tue. SF: 16:25 arriving 16:49:59. Shuttle 17:15. | none (25:01) |
| `from-ferry-first-shuttle-wins` | Sat. SF: 9:20 arriving 9:55. Shuttles 10:05 and 10:19. | 10:05 ← 9:20 (10). 10:19: none. The 10:05 is synthetic. |
| `from-ferry-same-departure-tie-break` | Sat. SF: 9:20 arriving 9:55. Shuttles `S1019A` and `S1019B`, both 10:19. | `S1019A` ← 9:20, the first in (departure, id) order. `S1019B`: none. |
| `from-ferry-latest-ferry-is-named` | Tue. SF: 11:25 arriving 11:50, and 11:40 arriving 12:05. Shuttles 11:55 and 12:15. | 12:15 ← 11:40 (10). 11:55: none (5 min). The 11:25 gets no shuttle. |
| `from-ferry-waits-at-oakland` | Tue. Ferries: an `SSF` → `OAK` board, with 17:30 arriving 18:10 (the trip leaves Oakland at 18:20; the board carries the 18:10 arrival). Shuttle 18:21. | 18:21 ← SSF 17:30 (11): `After the 5:30 ferry from South San Francisco`. The 18:20 departure would give 1. Real times. |
| `from-ferry-two-origins` | Tue. SF: 16:25 arriving 16:50. SSF: 16:20 arriving 17:00. Shuttle 17:15. | [SF 16:25 (25), SSF 16:20 (15)]: `After the 4:25 ferry from San Francisco and the 4:20 from South San Francisco`. Real times. |
| `from-ferry-through-trip` | Sat. SF: `OA1-A+OA1-B`, 9:20 arriving 9:55 (a stay-aboard through trip, two stops). Shuttle 10:19. | 10:19 ← 9:20 (24) |
| `from-ferry-ferry-not-usable` | Sat. SF: 11:20 arriving 11:55, and 11:30 arriving 12:05 with `boarding: none` at San Francisco. Shuttle 12:15. | 12:15 ← 11:20 (20). Repeat with the 11:30 `alighting: none` at Oakland: the same. |
| `from-ferry-shuttle-not-usable` | Sat. SF: 11:30 arriving 12:05. Shuttles 12:15 with `boarding: none` at Jack London, and 12:25. | 12:25 ← 11:30 (20). The 12:15 doesn't take it. |
| `from-ferry-delay-breaks-it` | Sat. SF: 11:30 arriving 12:05, predicted 11:32 (observed 11:31). Shuttle 12:15. | none (8 min) |
| `from-ferry-delay-exactly-fits` | As above, predicted 11:31:00. | 12:15 ← 11:30 (9:00) |
| `from-ferry-delay-one-second-over` | As above, predicted 11:31:01. | none (8:59) |
| `from-ferry-stale-delay-still-breaks-it` | As `from-ferry-delay-breaks-it`, observed 10:00. Repeat with observed null. | none |
| `from-ferry-shuttle-early-estimate-breaks-it` | Sat. SF: 11:30 arriving 12:05. Shuttle 12:15, predicted 12:13 (observed 12:10). Repeat with observed 10:00, and with observed null. | none (8 min) |
| `from-ferry-shuttle-delay-never-creates-one` | Fri. SF: 15:30 arriving 15:55. Shuttle 16:01, predicted 16:06 (observed 15:57). | none (the timetable gap is 6). Real times. |
| `from-ferry-shuttle-delay-never-rescues` | Sat. SF: 11:30 arriving 12:05, predicted 11:34 (observed 11:33). Shuttle 12:15, predicted 12:22 (observed 12:10). | none: 6 min, not 13 |
| `from-ferry-early-ferry-never-rescues` | Sat. SF: 11:30 arriving 12:05, predicted 11:27 (observed 11:25). Shuttle 12:15, predicted 12:12 (observed 12:05). | none: 7 min, not 10 |
| `from-ferry-cancelled-ferry` | As `from-ferry-minimum-exactly`, with the ferry `cancelled`. | none |
| `from-ferry-cancelled-shuttle-never-promotes` | Sat. SF: 11:30 arriving 12:05. Shuttles 12:15 `cancelled`, and 12:25. | none for either. The 12:25 (20) isn't promoted. |
| `from-ferry-one-origin-cancelled` | As `from-ferry-two-origins`, with the SF 16:25 `cancelled`. | [SSF 16:20]: `After the 4:20 ferry from South San Francisco` |
| `from-ferry-versions-differ` | As `from-ferry-minimum-exactly`, with the SF board on version `fixture-2`. | none |
| `from-ferry-date-not-covered` | As `from-ferry-minimum-exactly`, with the SF board's Sat `notCovered` (its 11:30 sailing still there). | none |
| `from-ferry-never-across-a-service-date` | Tue and Wed `service` on both boards. SF: 23:30 arriving 23:55, Tue's service date. Shuttle 00:05 Wed, Wed's service date. | none |
| `from-ferry-never-across-a-local-date` | Tue and Wed `service` on both boards. SF: 23:50 arriving GTFS 24:15 (00:15 Wed), Tue's service date. Shuttle GTFS 24:30 (00:30 Wed), Tue's service date. | none: the ferry leaves on Tuesday, the shuttle on Wednesday |

### Operator validation

Real timetable times, copied by hand from the feed and the operator's page,
on synthetic boards with no estimates. **Each case's expected set is the
operator's published marks plus or minus the hand-reasoned
[differences](#every-difference)**, written out row by row. It isn't a
script's output.

Each case has:

- `marks`: the operator's marks as published, by ferry terminal, as shuttle
  departure times (`{ "sf-ferry-building": ["7:20", …],
  "south-san-francisco": ["7:42", "8:48"] }`);
- `differences`: the D-entries for that case, each `{ id, dayType,
  shuttle, terminal, operator: "*" | "^" | null, whenboat: "HH:MM" | null,
  reason }`, with `reason` one of `minTransfer`, `staleEvening`,
  `maxWait`, `earlierShuttle`, `unmarkedFerry`, `fridayFerries`;
- `expect`: every shuttle's connections, as in `cases`.

**`build.mjs` checks them and fails `make fixtures` on any mismatch.** For
each operator case, let E be the (shuttle, terminal) pairs in `expect` and
P the pairs in `marks`:

- E − P must be exactly the entries with `operator: null`;
- P − E must be exactly the entries with `whenboat: null`;
- every entry with `whenboat` set must match the ferry named in `expect`;
- every entry's `dayType` must match the case.

So an edited expectation and an edited D-entry can't drift apart.

| id | Boards | Expect, every shuttle | Marks and differences |
|---|---|---|---|
| `operator-tue-thu` | Tue. Shuttles out: 7:20, 7:42, 8:04, 8:26, 8:48, 10:26, 11:34, 11:56, 12:32, 12:54, 13:16, 13:52, 14:14, 14:50, 15:12, 15:34, 16:42, 17:04, 17:26, 17:48, 18:10, 18:32, 19:08, 19:30. SF: 6:30, 7:35, 8:00, 8:40, 9:10, 10:05, 10:35, 10:55, 11:30, 12:00, 12:55, 14:05, 15:10, 16:00, 16:55, 18:00, 18:30, 19:35, 22:05. SSF: 7:05, 8:05, 9:05, 16:20. | 7:20 → SF 7:35; 7:42 → SF 8:00 and SSF 8:05; 8:26 → SF 8:40; 8:48 → SF 9:10 and SSF 9:05; 10:26 → SF 10:55; 11:34 → SF 12:00; 12:32 → SF 12:55; 14:50 → SF 15:10; 15:34 → SF 16:00; 18:10 → SF 18:30; 19:08 → SF 19:35. The other 13 shuttles: none. (13 connections on 11 shuttles.) | Tue–Thu `*` and `^`. D1–D6. |
| `operator-sat-sun` | Sat. Shuttles out: 7:20, 7:42, 8:04, 8:26, 8:48, 9:24, 9:46, 10:08, 10:30, 11:06, 11:28, 11:50, 12:26, 12:48, 13:10, 13:46, 14:08, 14:30, 14:52, 15:14, 15:50, 16:12, 16:48, 17:10, 17:50, 18:12, 18:34, 18:56, 19:32, 19:54, 20:16, 20:38, 21:14, 21:36. SF: 8:50, 10:05, 10:55, 11:20, 12:15, 13:35, 14:30, 14:55, 15:15, 16:15, 17:15, 17:45, 18:35, 19:55, 21:10. SSF: Sat `noService`, no sailings. | 8:26 → 8:50; 9:46 → 10:05; 10:30 → 10:55; 11:06 → 11:20; 11:50 → 12:15; 13:10 → 13:35; 14:08 → 14:30; 14:30 → 14:55; 14:52 → 15:15; 15:50 → 16:15; 16:48 → 17:15; 18:12 → 18:35; 19:32 → 19:55; 20:38 → 21:10, all SF. The other 20 shuttles: none. | Fri–Sun `*` (the `^` is Fridays only). D7–D10. Sunday is identical. |
| `operator-friday` | Fri. Shuttles out as Sat. SF and SSF as Tue. | 7:20 → SF 7:35; 7:42 → SF 8:00 and SSF 8:05; 8:26 → SF 8:40; 8:48 → SF 9:10 and SSF 9:05; 9:46 → SF 10:05; 10:08 → SF 10:35; 10:30 → SF 10:55; 11:06 → SF 11:30; 11:28 → SF 12:00; 12:26 → SF 12:55; 13:46 → SF 14:05; 14:52 → SF 15:10; 15:50 → SSF 16:20; 18:12 → SF 18:30; 21:36 → SF 22:05. The other 19 shuttles: none. (17 connections on 15 shuttles.) | Fri–Sun `*`, and the Friday `^` on 8:48. D11–D28. |
| `operator-monday` | Mon. Shown: Mon `noService`, no sailings. SF and SSF as Tue. | `[]` | none |

If Q5 is yes, three more cases check the reverse direction on the real
shape (no operator marks, so no `marks` or `differences`):

| id | Boards | Expect, every shuttle |
|---|---|---|
| `ours-tue-thu-from-ferry` | Tue. Shuttles back: 7:31, 7:53, 8:15, 8:37, 10:15, 11:23, 11:45, 12:21, 12:43, 13:05, 13:41, 14:03, 14:39, 15:01, 15:23, 16:31, 16:53, 17:15, 17:37, 17:59, 18:21, 18:57, 19:19, 19:41. From SF (departure, arriving at Oakland 25 min later, the 6:25 35 min later via Main Street): 6:25, 7:05, 7:30, 8:10, 8:35, 9:35, 10:05, 10:25, 11:00, 11:25, 12:25, 13:35, 14:35, 15:30, 16:25, 17:30, 18:00, 19:05, 20:25, 21:35. From SSF (arriving 40 min later): 15:30, 16:20, 17:30. | 7:53 ← SF 7:05; 8:15 ← SF 7:30; 10:15 ← SF 9:35; 11:45 ← SF 11:00; 13:05 ← SF 12:25; 15:23 ← SF 14:35; 16:31 ← SSF 15:30; 17:15 ← SF 16:25 and SSF 16:20; 18:21 ← SSF 17:30; 19:41 ← SF 19:05. The other 14: none. |
| `ours-friday-from-ferry` | Fri. Shuttles back: 7:31, 7:53, 8:15, 8:37, 9:13, 9:35, 9:57, 10:19, 10:55, 11:17, 11:39, 12:15, 12:37, 12:59, 13:35, 13:57, 14:19, 14:41, 15:03, 15:39, 16:01, 16:37, 16:59, 17:39, 18:01, 18:23, 18:45, 19:21, 19:43, 20:05, 20:27, 21:03, 21:25. Ferries as Tue. | 7:53 ← SF 7:05; 8:15 ← SF 7:30; 9:13 ← SF 8:35; 10:19 ← SF 9:35; 10:55 ← SF 10:05; 11:39 ← SF 11:00; 12:15 ← SF 11:25; 12:59 ← SF 12:25; 14:19 ← SF 13:35; 16:59 ← SF 16:25; 18:23 ← SSF 17:30; 18:45 ← SF 18:00; 19:43 ← SF 19:05; 21:03 ← SF 20:25. The other 19: none. |
| `ours-sat-sun-from-ferry` | Sat. Shuttles back as Fri. From SF: 9:20, 10:35, 11:30, 12:50, 13:45, 14:10, 14:30, 15:30, 16:30, 17:00, 17:50, 19:10, 20:30, 22:15, each arriving 35 min later. 13 of them are through trips, so use `+` ids. | 10:19 ← 9:20; 12:15 ← 11:30; 13:35 ← 12:50; 14:41 ← 13:45; 15:03 ← 14:10; 18:45 ← 17:50; 20:05 ← 19:10; 21:25 ← 20:30. The other 25: none. |

## Build order

1. **Owner answers** to Q1–Q6 below, or acceptance of the defaults.
2. **Fixtures:** `connections/cases.json` from `build.mjs` (`config`,
   `cases`, `operator`, `labels`), the operator check in `build.mjs`, the
   README row, then `make fixtures` and `make test-contracts`.
3. **Service:**
   - a `ConnectionRule` type and `connections` in `sfbay.ts`, with
     `endpoints`, `checked` and `evidence`;
   - the moved-stop check in the importer, with its test;
   - the catalog field (the six published fields only), OpenAPI and the
     version hash, and an `IMPORTER_VERSION` bump;
   - a test against `config`;
   - rebuild the bundled snapshot (web and both apps' copies).
4. **Engines,** web first: `connections()` and the label, heard and note
   strings in `web/src/lib/engine`, then `android/core`, then
   `apple/WhenBoatKit`. All three must pass every section.
5. **Design study,** with the `whenboat-design` skill, before any surface:
   the Tuesday-to-Thursday and Friday timetables in Woodstock's Harbor
   night (light and dark) and in WhenBoat's Sky panel, at the default text
   size and at AX1, with the label line, the optional glyph and the note.
   Get it approved.
6. **Surfaces** (timetables only):
   - the boards for the ferry pairs, from the cached day files;
   - Woodstock's `Full timetable` (Apple and Android);
   - WhenBoat's timetable for the shuttle pair;
   - the web board's timetable list for the shuttle pair, with the row
     button's `aria-label`;
   - the row's accessibility element, as in [Screen readers](#screen-readers).
7. **Verify** with the `whenboat-verify` skill (screenshots of the
   Tue–Thu and Friday timetables in both apps and on the web). Record the
   actual VoiceOver, TalkBack and web announcements in
   `docs/platforms/apple.md`, `android.md` and `web.md`. Then update
   [woodstock.md](../design/woodstock.md), a pointer from
   [leave-time.md](leave-time.md), [docs/README.md](../README.md) and the
   fixtures README. Mark this page built.

## Owner questions

Each has a default, so building can start without the answers.

1. **T towards Oakland = 7** (379 m at WhenBoat's cautious 4 km/h, plus 1
   minute). Please time it: step off the shuttle at Jack London, walk to the
   Oakland boarding point, and find out how long before departure SF Bay
   Ferry closes the gangway. If 6 minutes is enough, T = 6 brings back the
   operator's 13:52 and 16:42 marks (D5, D6). If it takes more than 7, raise
   T: 8 also loses 8:26 → 8:40 and the weekend 11:06 → 11:20
   ([T table](#how-t-and-m-were-set)). A trade-off to weigh with it: the
   label marks the shortest wait, so a small T points riders at the
   tightest transfer. The unlabelled earlier shuttle often makes the same
   ferry with more time (Tuesday 8:04 makes the 8:40 with 29 minutes to
   spare; the labelled 8:26 has 7).
2. **T towards Alameda = 9** (ours; it matters only with Q5). Please time a
   full weekend ferry unloading at Oakland, plus the walk to the shuttle
   float. 8 gives the same connections; 7 would add weekend 10:35 → 11:17;
   10 would drop Friday 12:25 → 12:59 and 16:25 → 16:59.
3. **M = 25.** It keeps the operator's 20:38 → 21:10 and adds 10:26 → 10:55
   and 19:08 → 19:35 on Tuesday to Thursday (D3, D4). M = 19 would agree on
   those two and lose the 20:38.
4. **South San Francisco: included.** The operator marks it, and the rule
   reproduces both Tuesday-to-Thursday `^` marks and the Friday one. It
   affects a few weekday trips. The other choice is the Ferry Building
   only, which makes a row's output a single connection or none.
5. **Towards Alameda: off in v1 unless turned on.** The need is the
   connection to the Oakland ferry to San Francisco, and the operator
   marks only that direction. Turning it on adds labels to 10 of 24 rows on
   Tuesday to Thursday, 14 of 33 on Friday and 8 of 33 on Saturday and
   Sunday in Towards Alameda. Its wording is `After the 9:20 ferry from San
   Francisco`, so an earlier time under a later row reads naturally. The
   rule, strings and fixtures are ready, so turning it on is a data change.
6. **The wording:** `For the 7:35 ferry to San Francisco`, `After the 9:20
   ferry from San Francisco`, the two-ferry form, and the note
   `WhenBoat's connections, from the timetable. Not guaranteed.` The
   alternative is `Connects with the 7:35 ferry to San Francisco`: longer
   (it wraps on most phones), and it sounds like the only boat that works.
7. **Main-screen rows: not in v1.** v1 highlights them in the timetable
   only. Whether main-screen rows should carry
   the label too is a follow-up, to be answered from a study. On Tuesday to
   Thursday, 18 of the 22 three-row windows would contain a labelled row
   (25 of 32 on Friday, 31 of 32 on weekends), fixed 48 pt rows would
   change height as labelled rows leave, and the note would need a place on
   the main screen. Default: timetable only.
8. **Widgets, Live Activity, notifications: none** in v1. Please confirm.
9. **Where the rule lives:** the terminal catalog (recommended) or engine
   constants.
10. **Tell the operator?** The Friday marks (D11–D28) and the evening marks
    (D1) look wrong for the current ferries. It's their page, so this is
    only your call.
11. **Show the wait** (`12 min at Oakland`)? It's useful, but longer. Not in
    v1.
12. **A cancelled latest shuttle:** should the earlier one take over?
    Default no: realtime only removes, and the row already says
    `cancelled`.
13. **Fridays and the paper schedule.** On Fridays WhenBoat labels 16 of 34
    shuttles differently from the printed sheet (and 6 of 24 on Tuesday to
    Thursday, 4 of 34 on weekends). Is a short FAQ on the whenboat.com
    support page enough? Default: yes, with no in-app text, to keep the
    screen calm.
14. **The shuttle's noun.** Connections make the pending decision about
    calling the shuttle a `ferry`
    ([woodstock.md](../design/woodstock.md#pending-owner-decisions)) more
    pressing. A row now reads `7:42 AM ferry, leave by 7:32 AM. For the
    8:00 AM ferry to San Francisco`: two different boats, both called
    `ferry`. The label always names the destination, and never uses a bare
    `8:00 ferry`, so the visible text stays unambiguous either way.
15. **The glyph:** an optional connector glyph before the label (`sea` in
    Woodstock, `blue` in WhenBoat). The study (Build order step 5) shows it
    both ways for your approval.

## How these numbers were made

- **The timetable:** the snapshot was inflated with Node's
  `zlib.inflateRawSync` (raw DEFLATE JSON), and each of the 86 day files
  was walked with the board sailing test above. Waits are whole minutes
  between scheduled instants. Every GTFS time here is a whole minute.
- **The operator's marks** were read from the operator's page on
  2026-12-06 and checked against the city's graphic version.
- **The walks** used `/route` on the local GraphHopper (`foot`, `foot_lo`),
  and OSM tags from the local extract. No public routing API was called.
- **Label widths** were measured with CoreText, Helvetica at 12 and 13 pt.
- **Two independent implementations agree on every table cell:** a
  TypeScript one over the snapshot's day files, and a Python one over the
  raw GTFS (its own calendar and stay-aboard handling). They agree on
  Tuesday, Friday, Saturday and Sunday in both directions, South San
  Francisco, the T and M sweeps, the medians, the five date patterns and
  Pier 41's zero calls, at T = 6/8 and at T = 7/9. The scripts are
  analysis-only scratch scripts (not in the repo):
  `conn3/analysis.mjs`, `conn3/alldates.mjs`, `conn3/windows.mjs`,
  `conn3/measure.swift`, `critique/rule.js`, `critique-gt/gt.py` (with
  `conn3/gt79.py` to run it at T = 7/9) and `connections/fit.py`.
- **The fixture expectations are not their output.** Each is written by
  hand from the rule, the marks and the D-list on this page.
- **A new feed version** can change every table here. It can't change the
  rule, but it can turn up new differences from the operator's marks. Re-run
  the comparison when the ferry period changes (the current one ends
  2027-02-28).
