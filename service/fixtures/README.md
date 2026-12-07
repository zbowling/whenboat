# Golden fixtures

These are hand-reviewable JSON cases that every WhenBoat implementation must
pass: Swift, Kotlin and TypeScript. They are independent of networking. The
service owns them, and each client test suite reads them from here by
relative path.

| Path                                         | What it pins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Consumers                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `scenarios/*.json` (`index.json` lists them) | The leave-time answer: state, chosen sailing, exact leave-by instant, seconds remaining, next option, missed sailing, estimate label, and every display string in 12 h and 24 h                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Apple, Android, web                                      |
| `direction/cases.json`                       | Automatic morning/evening choice, windows, manual override expiry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Apple, Android, web                                      |
| `reminders/cases.json`                       | "Catch this boat": reminder key, alert instant, notification text, confirmation, too-late and cancelled handling (`cases`); reconciling an armed reminder when new data arrives: move earlier, fire now, remove with alternatives, end, keep, and re-keying a renamed trip (`reconcile`, with `rekey`); what an alert the OS delivers (maybe late) shows: show, drop, or the removal (`deliver`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Apple, Android, web                                      |
| `estimates/cases.json`                       | Optional walking estimate (path distance and pace, rounded up), the bay-crossing distance trap, drive-time parking question                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web                                      |
| `boards/cases.json`                          | Offline board building from day files + realtime: stop order, pickup/drop-off, realtime joins, coverage, per-pair date status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Apple, Android, web, service `/departures`               |
| `advisories/cases.json`                      | Owner-written advisory banners: FNV-1a dismissal hash and key, a pair's route ids from cached day files, scope, active periods, severity order, one banner + count, attribution, dismissal, cache age, malformed items, `nextChange` (`hashVectors`, `dismissKeys`, `routeIds`, `cases`); the `/alerts` read path (`serve`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web (all but `serve`); service (`serve`) |
| `labels/cases.json`                          | One wording with day labels: a timetable date's empty line (`dateLines`), an offered alternative (`alternatives`, `Use the 6:05 PM ferry`), the day under a main-screen row from another day (`rowDays`, `tomorrow`), a boat's timetable arrival (`arrivals`, `arrives 5:45`) and the boat you're on (`departedRows`, `departed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Apple, Android, web                                      |
| `glance/cases.json`                          | Glance strings: the absolute title and ferry for a scenario's answer (`answers`, by scenario id), the live countdown line and route (`live`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Apple, Android                                           |
| `connections/cases.json`                     | Shuttle-to-ferry connections in full timetables (`docs/domain/connections.md`): the published rule (`config`, the toFerry rule only in v1); pairing per service date, the first ferry a shuttle makes and the latest shuttle per ferry, the per-terminal date and version gate, realtime only removing, and both directions (`cases`); the operator's published marks on the real timetable's shape with every difference D1–D28, which `build.mjs` checks (`operator`); the visible and heard label forms and the note (`labels`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Apple, Android, web                                      |
| `track/cases.json`                           | Boat progress on the answer panel's track (DRAFT spec, `docs/design/studies/motion/spec-draft.md` revision 2): the constants and the Wave motion strings, `boardingLeadMinutes` (`leads`), the window `W` (`windows`), `boatPhase` at exact instants (`phases`), the lingering departed boat (`departing` on every track: a usable sailing for `TRACK_LINGER_MINUTES` after its `departsAt`, spec §17.2; the `linger-*` cases), the track for every scenario (`scenarios`, by scenario id; fresh-estimate and Woodstock scenarios are listed in `pending` with the owner question they wait for), new cases with their own inputs (`cases`), and where the glyphs are and which are drawn at panel widths 288 to 448 (`layout`: `drawn`, `buoy`, and, with the owner's pose rules of 2026-12-06, `buoyX` and every boat's x in `xs`), and the view rules the two apps share (`motion`: the draw order, no dash in an outline boat, the sail-off window and fade, the bob and its per-role lag and scale; read by the Apple and Android view tests; `motion.playful` holds the tap and linger numbers of spec §17 and the lingering boat's hand-worked poses (`lingerPoses`), read by Apple's `TrackPlayTests` and Android's `TrackPlayfulTest`; the web board draws no track) | Apple, Android, web                                      |
| `operators/cases.json`                       | Several operators in one region (`docs/domain/leave-time.md` "Several operators"): what a device holds (`worlds`), boards for a pair with the catalog's `operators` and `destinations` and the manifest's per-operator ranges (`boards`: per-pair coverage, a lapsed operator reading `notCovered` while the other continues, an older day file deciding its own date, unsold rides, loop trips and dwell, carried-forward dates and holidays, realtime and alerts per operator, a pair two operators run), `pairOperators`, `locationEstimates` (`locationApplies`), and the footnote's operator words (`operatorWords`, `operatorLine`, `operatorAlerts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web, service (`boards`, `pairOperators`) |
| `stay-aboard/cases.json`                     | Stay-aboard through trips: the sfbay junction list (`config`), the day-file trips, order and destinations the importer must produce from `feeds/stay-aboard` (`import`, with positives and negatives), and the realtime fan-out from `realtime/stay-aboard-*.json`, outage included (`realtime`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | service                                                  |
| `feeds/`, `realtime/`                        | GTFS and GTFS-RT inputs for the importer and poller                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | service                                                  |

Must-know cases:

- `evening-12-min`: the 17:20 sailing with a 15-minute walk and a 5-minute
  margin gives a 17:00 leave-by, so at 16:48 the answer is "Leave in 12 min".
- `evening-delay-keeps-leave-time`: a predicted 17:28 still yields 17:00.
- `evening-cancelled-selects-next`: cancelling the 17:20 selects the 18:05.
- `leave-now-25-seconds`, `deadline-*`: the exact second on both sides of
  the deadline.
- `bay-crossing-distance-trap` (estimates): coordinates never produce an ETA.
- `expired-coverage`, `no-verified-timetable-tomorrow`, `unknown-coverage`,
  `weekend-no-service`, `holiday-no-service`: expired data is never confused
  with no service.
- `shuttle-monday-pair-has-no-trips` (boards) and
  `shuttle-monday-no-boats-today`: the region runs boats on Monday but the
  water shuttle doesn't, so the pair's Monday is `noService` and the answer
  is "No boats today", never "No more boats today". Dec 16, past the cache,
  stays `notCovered`. `realtime-never-changes-a-date-status` (boards) keeps a
  day whose only sailing skips the stop `service`.
- `earlier-estimate-moves-alert-earlier` (reminders `reconcile`): the board
  moves to "Leave work by 4:57", so the armed 5:00 alert moves to 4:57.
  `delay-never-postpones-the-alert`, `estimate-gone-keeps-the-earlier-alert`,
  `same-data-again-changes-nothing`: never later, never twice.
  `revised-deadline-passed-fires-now`: a deadline pulled into the past
  sounds the alert once, now. `boat-leaving-early-ends-the-reminder-silently`:
  no "Leave now" for a boat that has gone. `departed-at-exactly-*`,
  `*-and-departed-ends-silently`, `alert-due-exactly-now-is-not-sounded-twice`
  and `alternatives-start-after-the-reminders-sailing`: rule 1 is inclusive
  and comes first, rule 5′ at the boundary, alternatives anchored at the
  sailing.
- `renamed-trip-keeps-the-reminder` (reminders `reconcile`): a new timetable
  renames T1720 to T1720N at the same 5:20, so the reminder follows it
  silently (`rekey`). `renamed-and-retimed-is-gone` and
  `two-same-time-sailings-is-gone`: no unique same-time match, so it's gone.
- `after-the-departure-drops-silently` (reminders `deliver`): an alert the OS
  hands over after the boat left shows nothing. `late-but-the-boat-is-still-in-port-shows-the-alert`
  still says Leave now, and `a-delay-never-revives-a-late-alert` drops it.
- `every-sailing-cancelled-stays-service`,
  `one-way-day-is-no-service-for-the-reverse-pair` and
  `uncovered-day-file-in-hand-stays-not-covered` (boards): realtime never
  changes a date, direction matters, and coverage wins over a day file in
  hand.
- `split-run-at-main-street` (stay-aboard `import`): the operator's one boat
  SF 9:20 → Main Street 9:40 → Oakland 9:55, split in two GTFS trips, gives
  one through trip `OA1-A+OA1-B`. Its nine negatives must give none.
- `water-shuttle-monday-no-trips` (advisories): the shuttle runs nothing on
  Mondays, yet a route-scoped advisory still shows, because route ids come
  from every cached day file (`routeIds.shuttle-on-a-monday`).
- `edited-after-dismissal-reappears` / `non-text-edit-stays-dismissed`
  (advisories): only a header or description edit brings a dismissed banner
  back.
- `malformed-items` (advisories): a missing `terminals` array drops the item.
  It never turns it region-wide.
- `latest-shuttle-wins` and `from-ferry-first-shuttle-wins` (connections):
  one shuttle per ferry, even when an earlier one would make it too.
  `cancelled-ferry-never-moves` and `cancelled-shuttle-never-promotes`:
  realtime only removes a connection, and nothing takes its place.
  `friday-uses-fridays-ferries`: each service date stands alone, so Friday
  pairs the Fri–Sun shuttle with the weekday ferries. `operator-friday`: 16 of
  34 Friday rows differ from the printed schedule, each one listed.

Connections are display only: no scenario, row status or reminder case
depends on them, and no case has a `now`. The web runs them in
`web/test/connections.test.ts`, Android in
`android/core/src/test/kotlin/dev/whenboat/core/ConnectionFixtureTest.kt`,
and Apple in `apple/WhenBoatKit/Tests/WhenBoatKitTests/ConnectionTests.swift`.
The service doesn't check `config` against `sfbay.ts` yet: the rule isn't in
the region config or the terminal catalog
([connections.md](../../docs/domain/connections.md#build-order), step 3).

- `boarding-starts` (track): at 5:10:00, exactly 10 minutes before the 5:20, the boat you're past your leave time for
  reaches the pier and the label says `5:20 likely boarding`; the panel's spoken label adds `The 5:20 PM ferry is likely
boarding` after the notes and before the zone note (`boarding-before-the-zone-note`). `answer.spoken` never changes.
  `boarding-one-second-before` changes the track at 5:10:00.000, a millisecond before the headline's minute.
- `track-close-headway-rule-2-moves-on` (track): rule 2 moves on to the 5:35, but the 5:20 stays at the pier under
  its label until it departs. A boat leaves the track only by departing or leaving the board.
- `track-last-boat-boarding-no-reach` (track): under `No more boats today` the boat still in port stays at the pier,
  but without a reach class there is no label and nothing is spoken, and no boat for tomorrow is ever listed.
  `track-last-boat-boarding-with-reach` shows the label when a reach class is shown.

`stay-aboard` is the service's alone. The service imports `feeds/stay-aboard`
with the real sfbay config (`import`, `config`) and polls the
`realtime/stay-aboard-*.json` inputs against it (`realtime`). Clients see
through trips only as ordinary day-file trips and realtime entries, so they
run nothing new for them.

`glance` reuses scenarios by id: run the scenario's answer, then the glance
function, in 12 h and 24 h. It doesn't pin the `to …` destination line, Demo
markers or layout joins (see `docs/domain/leave-time.md`). Web has no glance
surface and doesn't run it.

Advisories never change an answer, a row or a reminder. No scenario, board
or reminder case depends on them. Rules: `docs/domain/advisories.md`.
The service runs the `serve` cases in `service/test/unit/advisories.test.ts`.
The web runs the client cases (`hashVectors`, `dismissKeys`, `routeIds`,
`cases`) in `web/test/advisory.test.ts`, and Android in
`android/core/src/test/kotlin/dev/whenboat/core/AdvisoryFixtureTest.kt`,
and Apple in `apple/WhenBoatKit/Tests/WhenBoatKitTests/MoreFixtureTests.swift`.
One `serve` case (`ill-formed-text-dropped`) gives the stored object as
raw text (`storedText`): its `\ud800` escape would make a strict JSON parser
refuse the whole fixture file if it were written as JSON.

All fixture boards have `schedule.synthetic: true`. Fixture data is never
served as a production fallback.

## Editing

The JSON is generated from the literal definitions in `build.mjs`. The
expectations there are hand-written, not computed by any implementation.

```bash
node service/fixtures/build.mjs          # regenerate
node service/fixtures/build.mjs --check  # CI: fail if JSON and build.mjs drift
```

Adding a case:

1. Write the expectation by hand.
2. Regenerate the JSON.
3. Make all three clients pass:
   - web: `cd web && npm test`
   - Apple: `cd apple/WhenBoatKit && swift test`
   - Android: `cd android && ./gradlew :core:test`
