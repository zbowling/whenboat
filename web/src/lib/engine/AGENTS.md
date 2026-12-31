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
