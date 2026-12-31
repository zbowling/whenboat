# The TypeScript engine

The engine works out which boat a rider can catch and writes every word of the answer, on the web and as the reference for Swift
and Kotlin. It is pure: it reads no clock, storage, network or page, and takes the time as `now`. Drawing, fetching and
saving belong in [the board's runtime](../client/AGENTS.md). Start with the rules in
[leave-time.md](../../../../docs/domain/leave-time.md), then [`answer.ts`](answer.ts) (`computeAnswer`) and
[`board.ts`](board.ts) (`buildBoard`), then [`commute.ts`](commute.ts) and [`trip.ts`](trip.ts) for the trip and its plan.

## The fixtures are the spec

- `../../../../service/fixtures/` holds hand-written cases that this engine, Swift's and Kotlin's all pass. The opening
  comment of a file with rules names the cases that pin them.
- An edit to formatting only is fine. To change what the engine does or says, change the fixtures first
  ([add-a-feature.md](../../../../docs/guides/add-a-feature.md)). Never write an expected value from what the engine gives.
- `commutePlan` has no fixture as a whole. Its parts do, in `pace/cases.json`, and `test/commute-answer.test.ts` checks the whole
  against examples worked by hand.
- `sameSailing`, `sheetUnlisted`, `removalHolds` and `sheetCannotLine` in `reminder.ts` are also checked in
  `test/engine.test.ts`.

## Every word comes from here

- Text goes through the string catalog (`tr` in `i18n.ts`), in the `lang` a caller passes. A new string goes in the catalog's
  source, never in code ([localization.md](../../../../docs/localization.md#engine-strings-one-catalog-three-engines)).
- `computeAnswer` also gives the spoken sentence, the footnote's segments and each row's status words. The board takes its rows'
  words from `rowStatus` and its footnote from `footnotePlan`.
- `here` is optional. The board passes it from page memory while location is on.

## What the web doesn't show

- `live.ts`, `voice.ts` and `flag.ts` are for what only the apps have: the Live Activity, Siri and Shortcuts, and the too-far
  flag. They are the reference the apps' engines follow, and the web shows nothing from them.
- `track.ts` holds two tracks. `continuum()` and `continuumLayout()` are the rail the board draws. `track()` still gives the
  `Likely boarding` label and its sentence ([track-continuum.md](../../../../docs/design/track-continuum.md)).
- An exported name that only tests use fails `make code-map-check`, unless its comment says `Not called by the app:` and why
  ([code map](../../../../docs/code-map/README.md#code-that-only-tests-call)).

## Rules the apps download

`../rules/index.ts` exports rules from here as a script the apps can download. After a change to one of them, or to what it calls,
run `npm run rules`. The bundle fails if a rule reads the clock.

## Several operators

One region can hold several operators' boats, such as Golden Gate Ferry beside San Francisco Bay Ferry. The rules are in
[leave-time.md](../../../../docs/domain/leave-time.md#several-operators), pinned by `operators/cases.json`.

- `buildBoard` takes the catalog's terminals (their `operators` and `destinations`) and the manifest's `schedule.operators`.
- `operatorLine` writes the footnote's operator words: `Golden Gate Ferry timetable`, or `… usual schedule` on a carried-forward
  date. UI code never names an operator itself.
- `operatorAlerts` gives an operator's alerts only on a pair with an operator that has realtime.
- `locationApplies` allows a location estimate only to the gates the travel table holds. Any other pair gets the usual time, as a
  terminal with no table does.
- `operatorRanges` gives each operator's last date, for Settings → About.
- The credits in the static HTML come from the bundled manifest ([`operators.ts`](../build/operators.ts)), and the live one
  replaces them.
- `e2e/operators.spec.ts` tests the board on two operators' data (`e2e/support/two-operators.ts`).

<!-- files -->

Up: [web](../../../AGENTS.md)

## Files, by the doc they follow

### [Architecture](../../../../docs/architecture.md)

- [time.ts](time.ts): Reads and words times for the engine

### [Directions to the terminal](../../../../docs/design/directions.md)

- [directions.ts](directions.ts): Directions to the terminal: the point, the link each map app opens, which app a tap opens, and the words

### [The track continuum (the stable rail)](../../../../docs/design/track-continuum.md)

- [track.ts](track.ts): The answer panel's track, which shows boat progress

### [Advisories (owner-written banners)](../../../../docs/domain/advisories.md)

- [advisory.ts](advisory.ts): Advisory banners: which notice a view shows, pinned by service/fixtures/advisories/cases.json

### [Arrive by a time](../../../../docs/domain/arrive-by.md)

- [arrive.ts](arrive.ts): The boat that gets a rider somewhere by a time they set

### [The commute model: where you are, where you're going and your time to the terminal](../../../../docs/domain/commute-model.md)

- [commute.ts](commute.ts): The commute model joined to the answer: the plan a trip's answer takes, built from the pace functions, the board summary chooseTrip reads, and the migration…
- [journey.ts](journey.ts): The journey line: one quiet line above FROM, `You · 0.6 mi away · 15 min walk`
- [near.ts](near.ts): Which terminal the rider is at or nearest to: at a terminal, which of two is nearer, the closest terminal across the whole travel table, and the hold that…
- [pace.ts](pace.ts): How many minutes the rider needs to the terminal: their pace on the estimate, the floor it can never go below, the way of getting there, the usual time, the…
- [trip.ts](trip.ts): Which trip is on screen: chooseTrip, manual picks, the trip memory, the default destination, the last departure, the captions and the one spoken announcement
- [types.ts](types.ts): Types mirror service/contracts/openapi.yaml (DepartureBoard) and the golden fixtures in service/fixtures

### [Connections: the water shuttle and the Oakland ferry](../../../../docs/domain/connections.md)

- [connections.ts](connections.ts): Shuttle-to-ferry connections: which ferry a water-shuttle row is for, as one visible and one heard line for the full timetable

### [Leave-time rules](../../../../docs/domain/leave-time.md)

- [answer.ts](answer.ts): The leave-time engine
- [direction.ts](direction.ts): Picks between a saved commute's two legs
- [estimate.ts](estimate.ts): Works out a walk's minutes from the length of a path
- [labels.ts](labels.ts): One wording, with a day label, for a timetable date that has nothing to list, for a sailing offered instead of another, and for the day under a row from…

### [Live Activity: the leave countdown and "On my way"](../../../../docs/domain/live-activity.md)

- [live.ts](live.ts): The Live Activity's content

### [Terminal parking](../../../../docs/domain/parking.md)

- [parking.ts](parking.ts): What a rider reads about parking at a terminal

### [Siri, Shortcuts and Spotlight (phase 1)](../../../../docs/domain/siri.md)

- [voice.ts](voice.ts): What Siri, Shortcuts and Spotlight say

### [Suspended boats](../../../../docs/domain/suspensions.md)

- [suspension.ts](suspension.ts): Boats an operator's alert calls suspended

### [Travel time from where you are](../../../../docs/domain/travel-time.md)

- [exact.ts](exact.ts): The router's answer for where the rider is: when it is asked, and how an answer narrows the travel table's band
- [flag.ts](flag.ts): The too-far flag: the one short value the app saves for the surfaces that never see a location (widgets, the watch, the Live Activity, the Android tile)
- [travel.ts](travel.ts): Travel time from where you are: the bundled travel table, the lookup from a fix to a band of minutes, the band labels and the hold that keeps a leave-by from…

### [How full the boat usually is](../../../../docs/flows/how-full.md)

- [busy.ts](busy.ts): How full a boat usually is, from past counts

### [Cars in the ferry lots](../../../../docs/flows/parked-cars.md)

- [lots.ts](lots.ts): How busy a ferry terminal's parking lot looks on the 3D Bay

### [The reminder: a horn before it's time to go](../../../../docs/flows/reminder.md)

- [reminder.ts](reminder.ts): "Catch this boat" planning, reconciling and delivering, and the reminder sheet's default travel minutes

### [Share a boat: show someone where it is](../../../../docs/flows/share-a-boat.md)

- [boat-share.ts](boat-share.ts): What a rider shares from Live boats: the words on the picture, the message and the link, and what that link says later

### [The terminal picker](../../../../docs/flows/terminal-picker.md)

- [picker.ts](picker.ts): The terminal picker's sheet: the list's sections, a row's second line, what the map opens on, and which dots and names fit on it

### [Timetable data: an answer with no signal](../../../../docs/flows/timetable-data.md)

- [board.ts](board.ts): Offline board building: cached day files + optional realtime → DepartureBoard

### [After an On my way trip](../../../../docs/flows/trip-check.md)

- [trip-check.ts](trip-check.ts): After a trip started with `On my way`: one notification that asks whether the rider made the boat, and reminds a rider who drove to pay for parking on a day it…

### [Localization](../../../../docs/localization.md)

- [i18n.ts](i18n.ts): The engine's language input

<!-- /files -->
