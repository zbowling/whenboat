# Golden fixtures

These are hand-reviewable JSON cases that every WhenBoat implementation must
pass: Swift, Kotlin and TypeScript. They are independent of networking. The
service owns them, and each client test suite reads them from here by
relative path.

| Path                                         | What it pins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Consumers                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `scenarios/*.json` (`index.json` lists them) | The leave-time answer: state, chosen sailing, exact leave-by instant, seconds remaining, next option, missed sailing, estimate label, and every display string in 12 h and 24 h                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Apple, Android, web                                      |
| `direction/cases.json`                       | Automatic morning/evening choice, windows, manual override expiry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Apple, Android, web                                      |
| `reminders/cases.json`                       | "Catch this boat": reminder key, alert instant, notification text, confirmation, too-late and cancelled handling (`cases`); reconciling an armed reminder when new data arrives: move earlier, fire now, remove with alternatives, end, keep, and re-keying a renamed trip (`reconcile`, with `rekey`); what an alert the OS delivers (maybe late) shows: show, drop, or the removal (`deliver`); the reminder sheet's travel default and its cannot line (`sheet`, `sheetCannot`) and the sailing the Android tile and `Remind me` shortcut open it for (`remindTarget`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Apple, Android, web                                      |
| `estimates/cases.json`                       | Optional walking estimate (path distance and pace, rounded up), the bay-crossing distance trap, drive-time parking question                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web                                      |
| `boards/cases.json`                          | Offline board building from day files + realtime: stop order, pickup/drop-off, realtime joins, coverage, per-pair date status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Apple, Android, web, service `/departures`               |
| `advisories/cases.json`                      | Owner-written advisory banners: FNV-1a dismissal hash and key, a pair's route ids from cached day files, scope, active periods, severity order, one banner + count, attribution, dismissal, cache age, malformed items, `nextChange` (`hashVectors`, `dismissKeys`, `routeIds`, `cases`); the `/alerts` read path (`serve`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web (all but `serve`); service (`serve`) |
| `labels/cases.json`                          | One wording with day labels: a timetable date's empty line (`dateLines`), an offered alternative (`alternatives`, `Use the 6:05 PM ferry`), the day under a main-screen row from another day (`rowDays`, `tomorrow`), a row in the timetable's columns and the day over its rows (`tableCells`, `tableDays`), the likely boat (`boats`, `likely the Argo, …`, `Likely boat: Argo`) and which reported boat it is (`boatFinds`), a boat's own facts in Live boats (`boatFacts`, `445 people · 24 bikes`), a boat's timetable arrival (`arrivals`, `arrives 5:45`), the boat you're on (`departedRows`, `departed`), the footnote's typed plan segment (`footnotePlans`), a sailing's boarding-line allowance (`lineMinutes`) and the journey line above FROM (`distanceUnits`, `hereDistances`, `legLabels`, `youLocations`, `youLines`: `You · 0.6 mi away · 15 min walk`)                                                                                                                                                                                                    | Apple, Android, web                                      |
| `glance/cases.json`                          | Glance strings: the absolute title and ferry for a scenario's answer (`answers`, by scenario id), the live countdown line and route (`live`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Apple, Android                                           |
| `connections/cases.json`                     | Shuttle-to-ferry connections in full timetables (`docs/domain/connections.md`): the published rule (`config`, the toFerry rule only in v1); pairing per service date, the first ferry a shuttle makes and the latest shuttle per ferry, the per-terminal date and version gate, realtime only removing, and both directions (`cases`); the operator's published marks on the real timetable's shape with every difference D1–D28, which `build.mjs` checks (`operator`); the visible and heard label forms and the note (`labels`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Apple, Android, web                                      |
| `track/cases.json`                           | Boat progress on the answer panel's track (`docs/design/studies/motion/spec-draft.md`): the constants and the Wave motion strings, `boardingLeadMinutes` (`leads`), the window `W` (`windows`), `boatPhase` at exact instants (`phases`), the lingering departed boat (`departing` on every track: a usable sailing for `TRACK_LINGER_MINUTES` after its `departsAt`, spec §17.2; the `linger-*` cases), the track for every scenario (`scenarios`, by scenario id; fresh-estimate and Woodstock scenarios are listed in `pending` with the open question they wait for), new cases with their own inputs (`cases`), and the view rules the panels share besides the rail's (`motion`: no dash in an outline boat, the bob and its per-role lag and scale; `motion.playful` holds the tap and splash numbers of spec §17, read by Apple's `TrackPlayTests`, Android's `TrackPlayfulTest` and the web's `track-motion.test.ts`). The panels take only `boarding` and `panelSpoken` from it and draw `track/continuum.json`; `windows` also pins the Live Activity bar's window | Apple, Android, web                                      |
| `track/continuum.json`                       | The track continuum, the stable rail (`docs/design/track-continuum.md`, built by `track-continuum.mjs`): `typicalHeadwayMinutes` (`headways`), the window W (`windows`), the rail for hand-worked instants on the study's Alameda timetable, a 15-minute route and Woodstock's shuttle (`cases`: roles, looks, minutes, the buoy, every caption and spoken sentence in both clocks, `nextChange`, and positions and crowding at 239 to 448 pt in `layout`), the four modes at one instant and sweeps across the day for every pair of plans on six boards, zero movement but for your own boat's look (`invariance`), one mark for every caption row in es, zh-Hant, zh-Hans, tl and vi, bike and drive included (`languages`), `groupLabels`, `captionWidest`, and the mode-switch timing (`motion`: `lookDelays`, `lightHops`). Every panel draws it; the panels keep only `boarding` and `panelSpoken` from `track()`                                                                                                                                                      | Apple, Android, web                                      |
| `picked/cases.json`                          | A sailing picked from the rows (`docs/domain/leave-time.md`, A picked sailing): the scenario it starts from, the picked id, the answer in both clocks and the rail's lit, next and listed boats; `like` cases expect the scenario's own answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Apple, Android, web                                      |
| `trip-check/cases.json`                      | The notification after an On my way trip ([docs/flows/trip-check.md](../../docs/flows/trip-check.md), `trip-check.mjs`): when it is due, its words in six languages, no question for a boat that won't sail or can't be reached, and the parking reminder on paid days only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web                                      |
| `parking/cases.json`                         | Terminal parking ([docs/domain/parking.md](../../docs/domain/parking.md), `parking.mjs`), on invented lots. What a rider reads (`text`, `textLangs`, `nothing`), run by every client. The rest runs in the service alone: which records are refused and why (`records`), corrections in any order of arrival (`corrections`), what may be served as live and until when (`live`), and sessions rebuilt from payments, extensions and refunds (`sessions`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `gates/cases.json`                           | The gate a boat leaves from (`docs/domain/leave-time.md`, The gate): its label in each language, then answers, at-the-terminal text and Live Activity cases that start from another fixture and put gates on its board                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Apple, Android, web                                      |
| `push/cases.json`                            | Route alert pushes ([docs/domain/route-alerts.md](../../docs/domain/route-alerts.md)): one check of the alerts list against what was already pushed (`plans`: routes, edits, wider scope, sound, expiry, holds) and the FCM topic for a route (`topics`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | service (`plans`, `topics`), Android (`topics`)          |
| `operators/cases.json`                       | Several operators in one region (`docs/domain/leave-time.md` "Several operators"): what a device holds (`worlds`), boards for a pair with the catalog's `operators` and `destinations` and the manifest's per-operator ranges (`boards`: per-pair coverage, a lapsed operator reading `notCovered` while the other continues, an older day file deciding its own date, unsold rides, loop trips and dwell, carried-forward dates and holidays, realtime and alerts per operator, a pair two operators run), `pairOperators`, `locationEstimates` (`locationApplies`), and the footnote's operator words (`operatorWords`, `operatorLine`, `operatorAlerts`)                                                                                                                                                                                                                                                                                                                                                                                                                   | Apple, Android, web, service (`boards`, `pairOperators`) |
| `stay-aboard/cases.json`                     | Stay-aboard through trips: the sfbay junction list (`config`), the day-file trips, order and destinations the importer must produce from `feeds/stay-aboard` (`import`, with positives and negatives), and the realtime fan-out from `realtime/stay-aboard-*.json`, outage included (`realtime`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | service                                                  |
| `travel/cases.json`                          | Travel time from where you are (`docs/domain/travel-time.md`): the shipped table format on a synthetic table (`tables`, incl. a future `apiVersion`), decoding each layer (`decode`), `travelBand`'s fix → band rule and every reason it gives no band, in order (`lookup`), the band labels shown and spoken (`labels`), `holdBasis` sequences (`hold`) and a terminal's boarding-line windows from the table, `planLine` (`line`, the driver defaults)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Apple, Android, web                                      |
| `near/cases.json`                            | Where you are (`docs/domain/commute-model.md` section 2, built on its recommended defaults): the synthetic `tables.direction` (two docks across an estuary, a cross-bay end, a fenced-port pair) and `tables.twins`; `atTerminal` (30 m and 100 m, a tie, no overflow far away); `nearerEnd` for a pair, step by step (at, walk, drive, bridge, line) with every gate at its boundary; `nearestTerminal` across all five terminals (one winner, ambiguous with ordered candidates capped at 3, far, on the water); `nearHold` sequences (two fixes 20 s apart between close terminals, the 15-minute keep), `located`, `nearYou` (the FROM picker's `Near you` rows: the held terminal, then every terminal whose quickest way there is at most 30 minutes, quickest first, at most 4, none when that is one terminal), `crow` (the journey line's distance, null past 60 km on either axis) and `onLand` (`land`)                                                                                                                                                            | Apple, Android, web (engine functions only)              |
| `pace/cases.json`                            | The time to the terminal (commute-model.md section 3): the pace steps in one table (`paces`: label set A, 80 / 100 / 125) and the arithmetic per percent (`percent`, `pace`, `paceEffect`); the floor (`floor`); the way of getting there and `Not walking?` (`mode`, `beyondWalk`), per terminal (`gettingThereFor`, and Settings' label `gettingThereFrom`); the usual time, typed, default or learned from five dates (`usual`), and what a look contributes to it (`lookEstimate`); the candidate, the hold and the basis (`candidate`, `hold`, `basis`, `rowBasis`); the boarding line on the usual time and per row (`usualLine`, `rowTravel`) and when the next fix is due (`refixAt`); the buffer (`leaveBy`); the footnote's travel segment (`footnote`) and the at-the-terminal state (`atFrom`, `atTerminalText`), each string in 12 h, 24 h and spoken                                                                                                                                                                                                            | Apple, Android, web (engine functions only)              |
| `trip/cases.json`                            | Which trip is on screen (commute-model.md sections 1 and 2): `chooseTrip` precedence (a trip, a manual pick, a located terminal with return, habit and default, then recent, the way back and time of day), with the 2-hour, waits-for-the-boat, 15-minute, noon, last-boat, 8 PM, after-midnight and DST boundaries; the pick (`pickTrip`, `settlePick`); the trip memory (`recordLook`: what is stored, rounding, guesses, the 56-day and 120-entry prune, seeded entries); `defaultDestination`; `lastDeparture`; the captions and the one spoken announcement (`captions`, `tripAnnouncement`); the ask and the restore case (`setup`)                                                                                                                                                                                                                                                                                                                                                                                                                                    | Apple, Android, web (engine functions only)              |
| `migration/cases.json`                       | Saved commutes to the commute model (commute-model.md section 8, fixture plan H): `tripFromCommutes` from one platform-neutral legacy shape: the seed and its seeded entries (dated the day before, windows read across midnight), each terminal's typed time (the longest, `drove` when any leg drove), Woodstock's dock times, a changed browse time carried to every terminal, `gettingThere`, the buffer (the largest margin anywhere) and the heads-up note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Apple, Android, web (engine functions only)              |
| `live/cases.json`                            | The Live Activity, the Dynamic Island and the Android live update (live-activity.md, built on its recommended options): `liveContent` for the countdown with no location (`countdown`: the instants, leave-by, Leave now, the next-boat switch at last call, latched rolls, cancellations, the last boat, never later, midnight, DST, buffer 0), resolving the sailing (`follow`: re-key, keep, gone, late relaunch, GTFS 24:30), On my way (`trip`: You have then Departs in, On track for / Might make / Can't walk to … in time, two precise fixes before a move, the move back, expiry, arrival at the terminal, the last boat, the pace, the cap, a delay) and Woodstock's next shuttle (`woodstock`); every field, the whole fallback, h12, h24 and spoken                                                                                                                                                                                                                                                                                                              | Apple, Android, web (engine functions only)              |
| `siri/cases.json`                            | What Siri, Shortcuts and Spotlight say ([docs/domain/siri.md](../../docs/domain/siri.md)): the route line (`routes`), the spoken answer as `IntentDialog(full:supporting:)` with the route, the terminal phrase's `also` and the demo marker (`answers`, by scenario), the next three rows heard (`nextFerries`), the one-terminal rule (`terminals`: usual destination, else the most served, naming up to two others), the reminder confirmation with the route (`reminded`), cancelling an alert (`cancel`), `SailingEntity`'s title and subtitle (`sailingEntities`), the failure messages (`messages`) and Woodstock's next shuttle both ways (`shuttle`)                                                                                                                                                                                                                                                                                                                                                                                                                | Apple, Android, web (engine functions only)              |
| `strings/<lang>.json`                        | The engine catalog, one per language (`en` is the spec; `es`, `zh-Hant`, `zh-Hans`, `tl`, `vi`): every rider-facing engine string by stable key, whole-sentence templates with named `{placeholders}` and plural words like `{n\|minute}` ([docs/localization.md](../../docs/localization.md)). `build.mjs` validates them (same keys and placeholders, every form defined) and generates `web/src/lib/engine/catalog.ts`, `apple/WhenBoatKit/Sources/WhenBoatKit/EngineCatalog.swift` and `android/core/src/main/kotlin/dev/whenboat/core/engine/EngineCatalog.kt`; `--check` fails when one is stale                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Apple, Android, web (generated data)                     |
| `l10n/cases.json`                            | The engine text in each language, hand-written from the catalogs (`l10n.mjs`): answers (every state family, a Next: line on another day, notes, the zone note, footnotes, rows), dates, weekdays and h12/h24 times, date lines, alternatives (`a la 1:20`), a reminder's text, Live Activity lines and a pace line. Each case reuses an English case's input and adds `lang`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Apple, Android, web                                      |
| `directions/cases.json`                      | Directions to the terminal ([docs/design/directions.md](../../docs/design/directions.md), `directions.mjs`): the FROM terminal's access point from the travel table per way of getting there (`points`), the six-decimal locale-free coordinate (`coordinates`, German and Arabic locales), the link each map app opens for each way, Waze drive-only, the `geo:` label's encoding (`links`), the button's label and hint in each language (`words`), the iPhone and iPad tap, sheet and Settings choices (`choices`) and the web board's app (`web`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Swift, Kotlin, TS (`choices` Swift only, `web` TS only)  |
| `live-map/cases.json`                        | Where the Live boats map opens when it knows where the rider is ([docs/flows/live-boats.md](../../docs/flows/live-boats.md#open-on-the-rider-and-their-dock), `live-map.mjs`): the closest dock, the middle of the 2D view (never the rider) and how far it reaches (`cases`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Apple, Android, web                                      |
| `live-map/berths.json`                       | Where a boat lies at each dock on the 3D Bay (`live-berths.mjs`): a boat's place beside one (`place`) and which berth each boat takes (`moor`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Apple, Android, web                                      |
| `live-map/sun.json`                          | Where the sun stands over the 3D Bay, which lights it (`live-sun.mjs`), at published rise, set, twilight and noon times                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | web                                                      |
| `content/bay.json`                           | The Bay pack the apps download ([docs/domain/content-packs.md](../../docs/domain/content-packs.md), `content.mjs`): what a reader takes or refuses (`read`), each boat's model (`model`), which copy is used (`use`), when to download (`download`) and which files (`need`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `content/region.json`                        | The region pack ([docs/domain/content-packs.md](../../docs/domain/content-packs.md#the-region-pack), `content.mjs`): what a reader takes or refuses, and the shuttle connections it gives (`read`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `content/app.json`                           | The app pack ([docs/domain/content-packs.md](../../docs/domain/content-packs.md#the-app-pack), `content.mjs`): what a reader takes or refuses (`read`), which templates are laid over the catalog (`words`) and which settings over the built-in ones (`settings`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `content/rules.json`                         | What the apps take from the answers of a downloaded [rule](../../docs/domain/content-packs.md#the-rules)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `flag/cases.json`                            | The too-far flag ([docs/domain/travel-time.md](../../docs/domain/travel-time.md#the-too-far-flag), `too-far-flag.mjs`): what a surface without location takes from it (`read`: fresh, 10 minutes, clock edge, another terminal or way), the answer then (`surfaces`, like a `too-far-*` scenario) and what the app saves or clears (`write`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Swift, Kotlin, TS                                        |
| `review/cases.json`                          | When the apps may ask for a store rating ([docs/flows/store-review.md](../../docs/flows/store-review.md), `review-ask.mjs`): the numbers (`config`), how a day is counted (`opened`) and whether a good moment may ask (`due`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Swift, Kotlin                                            |
| `age/cases.json`                             | The rider's age group from the app store's answer ([docs/flows/age.md](../../docs/flows/age.md), `age.mjs`): the ages (`config`), the group (`group`) and what each group may be offered (`allows`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Swift, Kotlin                                            |
| `sharing/cases.json`                         | The rider's choice to help improve WhenBoat ([docs/flows/sharing.md](../../docs/flows/sharing.md), `sharing.mjs`): what may be sent (`send`), when the app asks (`ask`), how each answer is saved (`apply`), and the range a distance is sent as (`miles`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Swift, Kotlin                                            |
| `feeds/`, `realtime/`                        | GTFS and GTFS-RT inputs for the importer and poller                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | service                                                  |

Must-know cases:

- `evening-12-min`: the 17:20 sailing with a 15-minute walk and a 5-minute
  margin gives a 17:00 leave-by, so at 16:48 the answer is "Leave here in 12 min".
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
The service doesn't check `config` against `sfbay.ts`: the rule isn't in
the region config or the terminal catalog
([connections.md](../../docs/domain/connections.md#build-order), step 3).

- `boarding-starts` (track): at 5:10:00, exactly 10 minutes before the 5:20, the boat you're past your leave time for
  reaches the pier and the label says `Likely boarding` (no time; `glyph: warning`, a small warning sign before it); the panel's spoken label adds `The 5:20 PM ferry is likely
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

### The commute model: `near`, `pace`, `trip`

Three families pin [commute-model.md](../../docs/domain/commute-model.md)
sections 1 to 3 and its captions. The spec is a **draft**: the cases are
built on its "(recommended)" choices, and each open choice sits in one
place (`pace/cases.json` `paces` and `gettingThere`, and each file's
`constants`, which includes the trip memory's `memoryShape`). The functions
take the band, plan and board values as inputs.

How to run them, table-driven:

- Every group is `{ description, cases }`. The description is the function's
  signature and its rule in one paragraph; each case has an `id`, a one-line
  `note` with the reason, the inputs by name and `expect`.
- Sequences (`near` `nearHold`, `pace` `hold`) are `{ start, steps: [{ call,
expect, why }] }`: feed each step's result into the next.
- Shared inputs are listed once and named by key, as travel cases name a
  table: `near` `tables`, `trip` `catalogs` and `boards`.
- Strings are `{ h12, h24 }` pairs for `text` and `spoken`; captions and the
  announcement have no times and are plain strings. Instants are compared as
  instants, not as text.
- `near` `decode` shows the synthetic table's grids for a reviewer. Decoding
  is already pinned by `travel/cases.json`.

Must-know cases:

- `fenced-port-trap` and `walk-tie-stops` (near `nearerEnd`): the straight
  line never beats the walk table, and it abstains on fenced land.
- `nearest-ambiguous-walk-order` and `nearest-ambiguous-keeps-three` (near):
  ambiguous is normal between terminals a short way apart, and the list is
  ordered and capped.
- `close-first-fix-waits` (near `nearHold`): between close terminals one fix
  is never enough, and 19.999 s is too soon for the second.
- `pace-floor-wins` and `floor-keeps-pads` (pace): however quick the pace,
  the answer is never below the floor.
- `not-firm-never-more-time` and `held-below-band-expired` (pace): more time
  than the usual time needs a firm fix that is current.
- `usual-one-low-date-keeps-typed` and `usual-five-dates-replace` (pace): a
  learned time can only add time until five dates agree.
- `mode-default-long-walk-never-drives` (pace): WhenBoat never assumes a
  car.
- `located-return-beats-habit`, `located-one-pick-against-long-habit` and
  `located-two-picks-are-a-new-habit` (trip): today beats habit; one pick
  doesn't overturn a habit, two do.
- `pick-before-first-fix-stays`, `pick-grace-inside` and
  `pick-ends-at-another-terminal` (trip): nothing changes under the rider's
  thumb, and a pick made at home is gone at the office.
- `return-waits-for-the-boat` and `return-boundary-at` (trip): the way back
  two hours after the last look, never before the boat shown has left.
- `not-covered` and `board-missing-is-unknown` (trip): missing data is never
  "no boat".
- `dst-spring-forward-noon` and `dst-fall-back-keeps-two-real-hours` (trip):
  noon is a wall-clock time on the terminal's date; the keep is two real
  hours.
- `restore-empty-device-file` (trip), `restore` (trip `setup`) and
  `usual-restored-no-grant` (pace): a restore asks once and behaves as
  location off until it is answered.

Not in these files: the full answer scenarios with a pace (plan E), the
reminder sheet (F), the in-app minute forms of on the way (G; the Live
Activity's content is in `live/cases.json`, below) and the widgets.
`floorMinutes`, `precise` and `agrees` are inputs here, not outputs of
`travelBand`.

### Bike

[travel-time.md "Bike"](../../docs/domain/travel-time.md#bike) makes bike an
estimated way of getting there, like walk and drive. The cases are built on
its default decisions B1 to B6. `travel` `lookup` has `transit-not-estimated`
and `other-not-estimated` (no `bike-not-estimated`), and `pace`
`gettingThere` has `bike` and labels `other` `Custom time` (the
stored id stays `other`).

- `travel`: `constants.bike`; the synthetic t-dock gains `bikeBoardingMinutes`
  and a `bike` layer (minutes, the walk grid), t-shore has none (`noTable`);
  `decode` `t-dock-bike`; 16 `lookup` cases (`bike-*`); five bike `labels`.
- `pace`: `gettingThere`, and bike cases in `floor`, `mode`, `usual`,
  `lookEstimate`, `usualLine`, `rowTravel`, `refixAt`, `footnote` and
  `atFrom`.
- `near`: `tables.directionWithBike`, whose bike layers contradict the walk
  table; `atTerminal`, `nearerEnd` and `nearestTerminal` never read them.
- `trip` `recordLook`, `migration` (a commute ridden both ways keeps its
  typed times), `live` `trip-bike-*`, scenarios `here-bike` and
  `here-bike-cannot` (with their track), and reminders `sheet-cannot-bike`.

Must-know cases: `bike-estuary-trap` (travel: never the straight line across
the water), `bike-no-layer-no-table` and `mode-bike-no-bike-band` (no bike
layer is the usual time, never a walk or drive figure), `usual-bike-own-time`
and `bike-legs-keep-their-minutes` (a rider's typed bike minutes stay until
they opt in), `trip-bike-arrived` (a bike is at the gate at reach 0).

### The Live Activity: `live`

`live/cases.json` pins [live-activity.md](../../docs/domain/live-activity.md)'s
one engine function, `liveContent(board, follow, now, settings, alert,
here, memory) → { status, content, follow, memory }`, for the iPhone Live
Activity, the Dynamic Island and the Android live update. The spec is a
**draft**: the cases are built on its "(recommended)" options, its
wording (`You have`, then `Departs in`; `On track for` / `Might make` /
`Can't walk to … in time`) and the readings its "Pinned (fixtures,
2026-12-07)" list gives. `glance` is unchanged.

How to run them:

- Four groups, `countdown`, `follow`, `trip` and `woodstock`, each `{
description, cases }`. A case has an `id`, a one-line `note`, `input` and
  `expect`; `input.board` is a key into the file's `boards` (null: no
  board).
- Run every case twice, in 12 h and in 24 h: every string field is a Line,
  `{ text: { h12, h24 }, spoken: { h12, h24 } }`, with `timer: { target }`
  and `plain` on an old-boat line. `content.spoken` and an alert's title and
  body are `{ h12, h24 }` strings.
- Every expected content pins every field, its whole `fallback` included.
  Pass back the `follow` and `memory` a call returned; the cases that do
  (`*-latched`, `trip-cannot-again`, `trip-third-boat-second-fix`) show
  that rolls and the one alert are idempotent.
- Bands are inputs with `floorMinutes`, `precise` and `agrees`, as in
  `pace/cases.json`; `travelBand` doesn't emit them.

Must-know cases:

- `countdown-at-last-call`: the switch to the next boat comes at last call,
  a minute before the rider's own minutes would only just reach the boat,
  and last call is exclusive (`countdown-just-before-last-call` is still
  `Leave now`). The old boat keeps its own timer; the word "missed" never
  appears. `countdown-buffer-0-before-leave-by`: with no margin, leave-by is
  last call, so the leave post's fallback is already the switch.
- `countdown-earlier-estimate-expires`: never later. Once a leave-by of 4:57
  has shown, it stays 4:57 after the estimate goes stale, and so do `P` and
  last call. `countdown-estimate-expiry-no-unroll-latched`: a roll is never
  undone by data.
- `trip-cannot-single-fix`: one precise fix never says can't; it is
  recorded and shown as `Might make`, with the arrival withheld.
  `trip-cannot-next-boat` needs a second precise, agreeing fix at least 20 s
  later, moves the trip and sends the trip's only alert.
- `trip-stale`: a claim expires with its fix (`observedAt + maxAge + 1 ms`)
  and the timetable content shows; `trip-unconfident`: an unconfident band
  says nothing at all.
- `trip-last-boat-cannot-expired`: after a last-boat can't, no arrival is
  ever offered again, even once the fix behind it has expired.
- `woodstock-next-shuttle`: Woodstock moves on calmly, with no note and no
  old-boat line.

All fixture boards have `schedule.synthetic: true`. Fixture data is never
served as a production fallback.

## Editing

The JSON is generated from the literal definitions in `build.mjs` and, for
the commute model and the Live Activity, the modules it imports
(`commute-near.mjs`, `commute-pace.mjs`, `commute-trip.mjs`,
`commute-migration.mjs`, `live-content.mjs`). The expectations there are
hand-written, not computed by any implementation.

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
