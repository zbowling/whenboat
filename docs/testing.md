# Testing and verification matrix

**Where each check ran, and when.** Anything not listed as run is listed
under [Needs a runner or a human](#needs-a-runner-or-a-human-not-verified-yet).
All screenshots are taken at Mon 2026-12-07 16:48 PT on synthetic demo data,
unless a case pins another instant or says it used the real bundled
timetable.

Last full pass: **2026-12-06** on a local macOS arm64 machine
(Xcode 27.2, JDK 21, Node 24), after the shared-rules follow-up (a renamed
trip's re-key, late delivery, the day under another day's row, stay-aboard
through trips, the Android QA fixes) and, before it, the reconcile,
per-pair date status, shared labels, glance and native advisory banner
work. Then, the same day, **Woodstock by WhenBoat**, the water-shuttle
variant: [its own section](#woodstock-by-whenboat), plus the WhenBoat
checks it touched. Unless a row says CI, every result below is from the
dev machine, its simulators or its emulators.

**GitHub Actions** has one workflow per product. Each runs on a push to
`main` that touches the paths it lists, so a docs-only push starts none of
them. The Actions tab has the current results. Current state of the
apps: [state.md](state.md).

## Shared spec (golden fixtures)

`service/fixtures/` holds the hand-written cases. The counts below are
from when each family was first written up and several have grown since;
for today's count read the family's JSON (for scenarios,
`service/fixtures/scenarios/index.json`). Families not listed here
(`trip/`, `migration/`, `near/`, `pace/`, `travel/`, `live/`,
`connections/`, `operators/`, `realtime/`) are described in
[service/fixtures/README.md](../service/fixtures/README.md).

| Family | Cases | Read by |
|---|---|---|
| `scenarios/` leave-time scenarios | 89 on 2026-12-07 (32 when first written), each in 12 h and 24 h | web, Apple, Android |
| `direction/` | 11 direction cases (with captions) and 5 commute validations | web, Apple, Android |
| `reminders/` plans | 7, each in 12 h and 24 h | web, Apple, Android |
| `reminders/` `reconcile` (an armed reminder meets new data, including a renamed trip's `rekey`) | 35, each in 12 h and 24 h | web, Apple, Android |
| `reminders/` `deliver` (the OS hands over a due alert, maybe late: show, drop or the removal) | 11, each in 12 h and 24 h | web, Apple, Android |
| `labels/` | 11 timetable date lines, 6 alternatives (`Use the 6:05 PM ferry`) and 7 row days (`rowDays`) | web, Apple, Android |
| `glance/` | 12 answers and 4 live lines (`Leave by 5:00 · 5:20 ferry`) | Apple, Android |
| `track/` (boat progress) | the track of 58 scenarios (9 more `pending`: fresh estimates wait for owner question 10, Woodstock for question 3), 20 cases with their own inputs, 10 phases at exact instants, 4 leads, 7 windows, 6 layout cases at 5 widths (glyphs drawn, and with the owner's pose rules of 2026-12-06 the buoy's x and every boat's x); tracks in 12 h and 24 h | web, Apple, Android |
| `boards/` offline boards, including per-pair date status | 12 | web, service, Apple, Android |
| `estimates/` | 8 walking estimates and 5 access cases | web, Apple, Android |
| `advisories/` | 7 hash vectors, 4 dismissal keys, 6 route-id cases, 35 selection cases (each in 12 h and 24 h), 7 `serve` cases | web, Apple, Android; `serve` is service only |
| `stay-aboard/` (the importer's stay-aboard through trips, from the synthetic `feeds/stay-aboard`) | the sfbay junction `config` (exactly route 11114 at Main Street Alameda, 15 min); an `import` (coverage, no warnings, 3 days with their exact trip order and 3 through trips, destinations, 2 positives, 9 negatives); 4 `realtime` cases (cancellations, A's estimate and B's skip, an outage) | service |

| Implementation | Command | Result | Ran on |
|---|---|---|---|
| TypeScript (web) | `cd web && npm test` | 432 passed in 8 files: every family the web reads (`reconcile` with `rekey`, `deliver`, `rowDays`), client modules, and the web's hand-written re-key and delivery corners | macOS dev machine, 2026-12-06 06:18 |
| Swift (WhenBoatKit) | `swift test` in `apple/WhenBoatKit` (also inside `verify.sh apple`) | 112 tests in 25 suites passed after the Apple fixes for Woodstock's Monday, Reset and the timetable's Demo marker (2026-12-06 09:42; the 2 new are Reset's, in `AppLogicTests`); 110 after the Woodstock fixes (09:22; 109 after the Woodstock work, 100 in 24 suites before it; the 10 `WoodstockTests` are new) (`reconcile` ×70, `deliver` ×22): every family Apple reads (`reconcile` with `rekey`, `deliver`, `rowDays`), plus app logic, sync (offline coverage, staged replacement, realtime after manifest sync), the shipped snapshot, the advisory cache and model, reminder confirmations and renamed trips (`RenamedTripTests`) | macOS dev machine (Xcode 27.2), 2026-12-06 06:19 |
| Kotlin (`:core`) | `make test-android` (via `verify.sh android`) | 394 passed: every family Android reads, in h12 and h24 (`ReconcileFixtureTest` 70 with `rekey`, `DeliverFixtureTest` 22, `LabelFixtureTest` 48 with `rowDays`), the 4 re-key edges (`RekeyEdgesTest`) and 11 engine extras | macOS dev machine, 2026-12-06 06:19 |
| Service | `cd service && npm test` | the 12 boards cases and the `stay-aboard` family inside 274 passed | macOS dev machine, 2026-12-06 06:12 |
| Fixture drift | `.agents/skills/whenboat-verify/scripts/verify.sh fixtures` (`node service/fixtures/build.mjs --check`) | up to date | macOS dev machine, 2026-12-06 06:12 |
| Track engine (boat progress, `track/cases.json`), branch `motion-track` | `cd web && npm test`; `swift test` in `apple/WhenBoatKit`; `cd android && ./gradlew :core:test` | web 1168 passed (204 in `test/track.test.ts`); Swift 193 tests in 40 suites (`TrackTests`: 6 tests, 330 argument cases), both re-run after the pose rules of 2026-12-06; Kotlin 603 passed (`TrackFixtureTest` 6) before the pose rules, re-run by the Android build; fixtures up to date; web, Swift and Kotlin lint clean | macOS dev machine, 2026-12-06 |
| Track views, fixes (2026-12-06), branch `motion-track`: the buoy in front of the boats on Android; Woodstock's later mark as a whole small outline boat; a stale answer rests; one glide rule (exactly one minute on an unchanged scale) and one 10 s sail-off window on both; the panel's height eases at the switch and the sail-off; the label inside the cold-launch entrance; `-WBStartNow` (debug) and `apple/scripts/track-motion.sh`; the demo store's fallback on an unsigned Mac build | `swift test` in `apple/WhenBoatKit`; `./gradlew :app:testWhenboatDebugUnitTest :app:verifyRoborazziWhenboatDebug` and the Woodstock twins; `apple/scripts/track-motion.sh` on new iPhone 17 and iPad Pro 13" simulators (iOS 27.2) | Swift 198 tests in 40 suites; Android goldens re-recorded (`track_switch*`, `track_past_leave*`, `track_stale_rests`, Woodstock main screens); the recordings show the switch, boarding label, sail-off and a minute step on iPhone and iPad. **Not verified:** the Mac window and popover on screen (the unsigned demo build launches, but the run had no window server access), Android on a device after these fixes, `@ScaledMetric` at AX2 on a 320 pt Apple device | macOS dev machine and simulators, 2026-12-06 |
| Track views, more fixes (2026-12-06), branch `motion-track`: one draw order on both apps (the glyph board's: buoy behind the boats), no speed dash in an outline boat on either, one bob rule (the later-sailing mark at 70 %), the shared numbers pinned in `track/cases.json` `motion`; Android snaps on a new width and cross-fades the buoy on a route swap; Apple ends in-flight transitions when Reduce Motion turns on; the cold launch's draw-on isn't spent on a foot at rest (both); `track()` never throws on an answer and a board that disagree (Kotlin, TypeScript) | `verify.sh fixtures apple android web service`; Swift `TrackSharedRulesTests`, `TrackDrawingTests`; Android `TrackModelTest`, `TrackMotionTest` (Robolectric), `:core` `TrackFixtureTest`; web `track.test.ts` | All green: Swift 206 tests in 41 suites; web 1169 unit tests; Android both flavors with goldens re-recorded (`track_switch*`, `track_sail_off_500ms`, `main_past_leave_time`, `here_main_cant_make_it`, Woodstock `track_past_leave*`, `track_switch_150ms`). **Not verified:** any of it on a simulator, emulator or device (unit, pixel and Roborazzi checks only); `TrackFoot.launched` and the label's staged entrance after a foot at rest are read from the code, not run in the app | macOS dev machine, 2026-12-06 |
| Playful touches, fixes (2026-12-06), branch `b3-playful`: the lingering boat never looks catchable (never above 55 %, clear of the pier within 2 to 4 s, fading over its second minute; `motion.playful` and its `lingerPoses` first); a departed boat with no outline fades in place on both platforms (`linger-beside-the-next-boat-in`); the wobble's 0.15 s rise on Android; one audio owner for the splash and the horn preview on Apple; Android's `whenboat.startNow` running demo clock; the `_remove_animations` goldens now show the end state | `verify.sh fixtures android apple web` (full), then `FAST=1 verify.sh fixtures apple android`, Android Lint and the web lint and e2e again after the last edits; `TrackTests` UI tests `testDepartedBoatLingers`, `testDepartedBoatFades`, `testTappingTheBoatAndBuoyChangesNothing` and `WoodstockTrackTests/testDepartedShuttleLingers` on a new iPhone 17 simulator (iOS 27.2); the departure recorded running with `-WBStartNow` there and with `whenboat.startNow` on a throwaway API 36 emulator, both apps | all green: Swift 309 tests in 53 suites; Android goldens re-recorded (`track_linger*`, two new, `track_switch_remove_animations`, and the main and `here_main` screens that show a lingering boat); web e2e 189 passed after `location.spec.ts:360` was made to wait for the location request (it raced on a busy machine, unrelated to this change). **Not verified:** the splash by ear (nobody has heard it), the haptic, the silent switch and Do Not Disturb, the horn-preview overlap on an iPad or Mac, the Mac click, Reduce Motion, VoiceOver and TalkBack on a device | macOS dev machine, simulator and emulator, 2026-12-06 |

The new cases were also checked the other way on 2026-12-06. Before the
per-pair change, web, service, Swift and Kotlin each failed exactly the two
new per-pair cases (`shuttle-monday-pair-has-no-trips`,
`seaplane-saturday-pair-has-no-trips`), and the web and service
mutants (effective vs scheduled departure, `<=` vs `<`, the after-filter on
alternatives, labelling by today instead of the departure date, and
others) each failed at least one case. Before the re-key was built, web,
Swift and Kotlin each failed exactly the two renamed-trip cases
(`renamed-trip-keeps-the-reminder`, `renamed-trip-then-the-normal-rules`,
in 12 h and 24 h) and passed the two that end as gone, the 9 new reconcile
edges and the 3 new boards cases (12 of 12 on Apple and Android). The
service's stay-aboard importer and fan-out were run against plausible wrong
versions in a scratch copy: 14 of 18 failed a test in the first round; the
4 that passed (the layover measured from A's departure or to B's arrival,
ordering by A's first departure, a negative layover, which part a cancelled
through trip takes `observedAt` from) are now pinned by hand-written service
tests, and all 12 mutants of the second round failed.

**Cases the shared fixtures don't pin yet.** Each was found by a mutant
that passed every fixture. They are checked in some implementations only,
hand-written from [domain/leave-time.md](domain/leave-time.md), and belong
in `service/fixtures/build.mjs`:

| Case | Checked in | Not checked in |
|---|---|---|
| Delivery `show` body when the board doesn't list the sailing: web words it from a board that doesn't verify the date and leaves it null with no board (the platform's saved body); Kotlin leaves it null whenever the board doesn't list the sailing; Swift always words it (from the saved terminals and zone with no board) | web (`test/engine.test.ts`) | not pinned: the three engines differ |
| A date whose sailings are all cancelled stays `service` through a realtime outage (the `boards` fixture now pins all-cancelled, the one-way day and the uncovered day file in hand, with realtime in hand) | service (`test/unit/api.test.ts`) | web, Swift, Kotlin |
| Stay-aboard (a service-only family, so these only need the service): the layover runs from A's arrival to B's departure, 0 to 15 min, and a negative one never joins; a through trip sorts by its boarding departure; a cancelled through trip takes A's `observedAt` first; a ride needs a timed boarding and alighting stop (an implementation guard, not a spec rule) | service (`test/unit/import.test.ts`, `realtime.test.ts`; each was failed by its mutant) | `build.mjs`, if they become spec rules |

The re-key edges this table used to list are fixture cases now (added
2026-12-06 after mutants showed them unpinned): `reconcile`
`renamed-trip-on-a-board-that-doesnt-verify-the-date-is-not-rekeyed`,
`renamed-trip-that-has-left-is-rekeyed-and-ends`,
`renamed-trip-ends-at-its-own-earlier-estimate`,
`same-instant-on-another-service-date-is-not-the-same-sailing`, and
`deliver` `renamed-trip-*-with-the-rekey` for show, drop and remove. Web,
Swift and Kotlin passed all seven on first run, since each already
handled them by hand (web `test/engine.test.ts`, Kotlin `RekeyEdgesTest`,
Swift `RenamedTripTests`).

The five reconcile edges this table used to list (rule 1 at exactly the
departure, from the saved departure, before a removal; rule 5′ at exactly
now; alternatives after the sailing) are `reconcile` fixture cases now
(`departed-at-exactly-*`, `*-and-departed-ends-silently`,
`alert-due-exactly-now-is-not-sounded-twice`,
`alternatives-start-after-the-reminders-sailing`). The web retired its
hand-written copies; Kotlin's `EngineExtrasTest.reconcileEdgesTheFixturesDontPinYet`
still repeats them.

Three location rules no fixture pinned (with the old Swift lines put back
on 2026-12-06, every fixture still passed) are fixture cases now,
written from [travel-time.md](domain/travel-time.md): `here-off-denied`,
`here-off-approximate` and `here-off-not-estimated` (near departure, those
reasons never say `no estimate from here`); `here-departs-today-by-estimate`
(Tuesday's 12:05 AM boat with a fresh 11:58 PM estimate departs today by its
effective departure, so it is near: `Leave here by 11:32`); and
`here-denied-ignores-hold`, `here-approximate-ignores-hold` and the reminders
`sheet-denied-ignores-hold` (a hold in memory counts as none while location
is denied or approximate: the typed answer and the sheet's typed default).
The hold cases needed an engine change on all three platforms (`notInUse`):
before it, web failed exactly the 6 new checks, Kotlin 6 and Swift both
scenarios in 12 h and 24 h. Checked the other way afterwards (dev machine,
15:00–15:20): Swift with `departsToday` by the scheduled date fails
`here-departs-today-by-estimate` (12 h and 24 h); Swift without the
off-reason gate fails the three `here-off-*` cases and both hold cases;
Kotlin without `notInUse` fails 6. Web `npm test` 956 passed in 11 files,
Swift 167, Kotlin `:core` 597. 67 scenarios now.

## Apple

The iPhone simulator checks that the answer panel starts and stops a Live
Activity, hides `On my way` at the terminal and omits it for tomorrow's
boat. The later-ferry check starts a trip on the 6:05, returns to the
5:20, then picks the 6:05 again and stops the trip. The [device checks](domain/live-activity.md#probes-still-to-run)
cover background location and the Lock Screen.

| Check | Where | Result |
|---|---|---|
| Directions to the terminal in 1.1 (build 6), rebased onto the per-terminal way of getting there (docs/design/directions.md, "The way: FROM's own"): fixtures `directions/` in all three engines; Apple UI `DirectionsTests` (with `testTheWayIsFromsOwn`: Drive chosen at San Francisco opens Apple Maps driving, Alameda Seaplane after the swap walks) and `WoodstockDirectionsTests`; Android `DirectionsTest.theWayIsFromsOwn` (FROM's own Drive, the default Bike, another terminal's Drive ignored, an own-way FROM is transit) and the re-recorded `directions_*` and `trip_*` goldens of both flavors; web e2e `directions.spec.ts` (per terminal, own way is transit) and `row-tap.spec.ts` "the directions link and the rows never take each other's taps" in the `e2e` (Chromium) and `webkit` (mobile WebKit) projects | `verify.sh fixtures service web android apple` (all ok; service's workerd step failed once under load beside the web build and passed alone), 2026-12-09; `DirectionsTests` 6 of 6 and `WoodstockDirectionsTests` 2 of 2 on a new iPhone 17 Pro simulator (iOS 27.2) | ✅ Web screenshots regenerated (`docs/screenshots/web/`). Found: WebKit (Playwright's, and Safari) hands a `maps.apple.com` link to the Maps app instead of a tab, so the row-tap check opens Google Maps' link. **Not verified:** a real Google Maps or Waze install, Android's maps app on a device, the iPad flows and screenshots (`apple/scripts/directions-acceptance.sh` not run in full) |
| The way of getting there remembered per terminal (branch `remove-walk-or-drive`): fixtures `pace` `gettingThereFor`, `gettingThereFrom`, the per-terminal `usual` and `usualLine` cases, `migration` `gettingThere` and `notLater` (no leave-by later at a driven terminal), and the mixed-commute cases; WhenBoatKit `GettingThereMigrationFixtureTests`, `WalkOrDriveRemovedTests` (schema 6, the app's pending half, one terminal's choice); UI tests `LocationTests.testGettingThereRowIsPerTerminal` (Drive at San Francisco, Walk at Seaplane, Drive again on the way back) and `testGettingThereRow` (Settings' `From San Francisco Ferry Building`); Android `TripMigrationTest` (v10), `TravelModeRowTest`, `TripAppTest`; web `location.test.ts`, `commute-migration.test.ts`, e2e `mode-row.spec.ts` (per terminal) and `settings.spec.ts` | `verify.sh fixtures service web android apple` (all ok) after the rebase onto `main`; `LocationTests` 13 of 13 (1 skipped, the real-location run) and `WoodstockLocationTests` 6 of 6 on a new iPhone 17 simulator (iOS 27.2), 2026-12-08 | ✅ Screenshots `docs/screenshots/ios/location-settings-on.png`, `getting-there-settings-per-terminal.png`, `woodstock/ios/location-settings-on.png`, web `mobile-location-settings-{on,bike}.png`, Android `trip_settings_timing`, `bike_settings_timing`, Woodstock `trip_settings_bike`. **Not verified:** an upgrade from a real 1.0 install with `Walk or drive` stored (the migration ran in unit tests and fixtures only), TalkBack and VoiceOver reading the `From` line on a device |
| **iPad: `LocationTests.testGettingThereRow` fails, on `main` too** (investigated 2026-12-08 on a new iPad Pro 11-inch (M5) simulator, iOS 27.2, the branch and `main` at `f710b488`): two failures, neither from the per-terminal change. (1) Intermittent, `missing: drive from here`: the drive answer is right (`Leave by 4:55 PM for the 5:20 PM ferry`), but by the time the test looks, the footnote has turned into `20 min to the terminal + 5 min early` (no `Demo location` marker): the look recorded after 10 seconds, or a lapsed fix, puts the basis on the usual time, which the same 20 minutes reads as `to the terminal` (commute-model.md "Without an estimate"). The iPad run is slower (`swipeUp` over the two-column layout), so it crosses that point; `testLocationOnLeavesFromHere` already asserts only what both forms share. (2) Every run, at the end: `scrolled to Any (First Match)`, the Settings `Drive` row never becomes hittable after `swipeUp` on the iPad's Settings sheet (the same test passes on iPhone 17). Open: the test should assert the leave-by rather than the footnote's words, and scroll the sheet itself on iPad | new iPad Pro 11-inch (M5) simulator, 2026-12-08 | ❌ on iPad only (branch and `main`); ✅ on iPhone 17 |
| Siri phase 1 (docs/domain/siri.md): WhenBoatKit `IntentAnswersTests` (the NextFerriesIntent fix: the same terminal twice and a pair no boat joins are said, never the rider's trip; one terminal: options counted today + 6 days, the most served or the remembered other end from the decision and the setup pair, `also` only in `full`; Woodstock both ways, the shown one first) and `AppShortcutsTests` (5 and 2 App Shortcuts, every phrase names the app, one parameter per phrase, terminals the only indexed type, no hand-built words, Woodstock compiles only its own intents); XCUITest `SiriTests` and `WoodstockSiriTests` through AppIntentsTesting (Spotlight finds real terminals, opening Harbor Bay shows Harbor Bay → San Francisco, the intents run, both Settings show the Siri tip) | dev machine and a new iPhone 17 simulator (iOS 27.2), 2026-12-07 | ✅ dialogs not heard (AppIntentsTesting returns no dialog); not on a device; the Mac control not run |
| Third parity pass after TestFlight build 3 (2026-12-07; docs/domain/live-activity.md "Built: one rule on both platforms", commute-model.md "Reminders, glance surfaces and the location footer"). Apple: `LiveActivityRunTests` (`aDriveTripIgnoresAStoredLegacyParking`, `aRelaunchResumesWithTheModeChosenAtTheTap`, `theArrivalIsNeverShownTwice` on fixture `trip-cannot-next-boat`, `removingAnAlertEndsTheCountdownThatFollowsItsBoat`), `AppLogicTests.theNextDaysBoatCanBeRemindedOf`, `TripParityTests.aTypedLegKeepsTheLongerMinutes`. Android: `LiveTripChosenTest`, `LiveTripSourceTest.aTripNeverReadsTheStoredLegacyParking`, `LiveTripTest.withoutNotificationsNothingChanges` and `noLocationBeforeThisDevicesSetupAskIsAnswered`, `TripModelTest.theWidgetSaysTheTimetablesZoneAwayFromIt`, `AccessibilityTest.theSheetSaysTheTimetablesZoneAwayFromIt`, `WoodstockModelTest.theWidgetSaysTheZoneAndTurnsAtTheDecisionsNextLeg`. `verify.sh apple android web` | dev machine, 2026-12-07 | ✅ Apple 9 of 9 (460 Swift tests), Android 6 of 6 (after a detekt fix, rerun alone), web 8 of 8. Not run: a simulator or device run of the Lock Screen's button row and arrival column, a relaunch by Core Location (both pinned by unit tests only), the No more boats panel's remind action on a simulator |
| `verify.sh apple`: swift-format + SwiftLint (strict), WhenBoatKit vs fixtures, xcodeproj in sync with `project.yml`, iOS Simulator, macOS and watchOS builds (unsigned); since Woodstock also the Woodstock (iOS) build and build-for-testing of `WhenBoatUITests` and `WoodstockUITests` | macOS dev machine, 2026-12-06 05:54; again after Woodstock round 2; again at 09:43 after the Woodstock Monday, Reset and timetable Demo marker fixes | ✅ all ok, 9 of 9 in the last run (see the note on the watch scheme below) |
| iPhone 17 simulator (iOS 27.2), demo mode: main light, dark, 24 h, largest text, 15:30 caption wrap, timetable, reminder sheet, settings, setup; the real bundled timetable offline, and with a local stub service cancelling a sailing | dev machine, 2026-12-05 and 06 | ✅ `docs/screenshots/ios/` (`timetable.png`, `advisory-timetable.png` and `timetable-no-boats-weekend.png` recaptured 2026-12-06 with `Demo timetable` under the subtitle, otherwise as before) |
| Timetable Demo marker (XCUITest `TimetableDemoMarkerTests`): in demo mode `Demo timetable` sits right under the subtitle of the timetable sheet (`wbFootnote`, `ink2`, from `schedule.synthetic` as the footnote's marker); on the real bundled timetable there is none | new iPhone 17 simulator, 2026-12-06 09:40 | ✅ 2 of 2. Seen by eye in the iPad Pro 13" (M5) right-hand column (demo, 4:48 PM; not saved to `docs/screenshots/ipad/`). The Mac window's column is the same `TimetableView`, built for macOS only, not run |
| Engine strings and travel time (WhenBoatKit `swift test`, 135 tests in 31 suites): all 61 scenarios in h12 and h24 with `here`, `expect.spoken`, `footnoteSegments`, `footnoteSpoken` and `rows`; `travel/cases.json` (constants, decode ×4, lookup ×53, labels ×16, hold ×12); labels `footnotePlans` ×9; reminders `sheet` ×12 and `remindTarget` ×2; the location types print redacted (interpolation, `String(reflecting:)`, `dump`, `Mirror`) | dev machine, 2026-12-06 11:20 | ✅ Before this, the 21 new scenarios failed in both clocks (42 cases) |
| From where you are, WhenBoatKit (`swift test`, 165 tests in 35 suites, all passing): `HereLocationTests` (adapter conversion on fixed clocks: 5 s, zero and negative ages, a pinned `-WBFixedNow`; microdegrees half-up; no fix for accuracy ≤ 0, Apple's negative or NaN; the switch is the only prompt; denied → `Location is off`, approximate → `Precise Location is off`, neither takes a fix and the answer and footnote stay today's; a lapsed Allow Once turns the switch off without asking; a `rough` fix gets one retry at best; walk asks 10 m, drive 100 m; no table → `noTable`, no fix, `no estimate from here`; no fix in time → `noFix`, no re-fix loop; pending shows nothing and is cancelled on hide; the re-fix waits while visible, not hidden; pull to refresh fixes again; a bike window → no `here`; the hold survives hide and show, goes with the switch, and a show 15 min + 1 ms after its band releases it; everything prints redacted), `HereDemoTests` (the demo screens' exact strings, footnote and sheet default 39 with its caption; with a hold in memory every typed surface (`ClockState.make` with and without the pair, `CatchGlance`, `Engine.catchable`) equals the typed answer; the bundled table refused on a wrong SHA-256, size or version, or when synthetic; the pipeline's real table in `service/.data/travel` loads and passes its sidecar), `HereChecksTests` (no estimate only for the listed off reasons; `departsToday` by the effective departure; CoreLocation imported only by the adapter; no persistence or log APIs in the location code; no location state in widget, watch, menu bar, intent or Live Activity sources; purpose strings exact, no Always, no background location, nothing in the extensions' plists) | dev machine, 2026-12-06 13:00 | ✅ With the two old Swift lines put back (checked 13:10), both alignment tests fail: by the scheduled date the just-after-midnight boat isn't `near` and the answer isn't from here; `denied`, `approximate` and `notEstimated` each showed `no estimate from here` |
| `verify.sh apple` after location: lint, WhenBoatKit vs fixtures, iOS Simulator, macOS, watchOS and Woodstock builds, build-for-testing of both UI test schemes | dev machine, 2026-12-06 13:07 | ✅ 8 of 9; `xcodeproj in sync` FAIL only because the regenerated project isn't staged (the step diffs the working tree against the index): regenerating twice gives the same `project.pbxproj`, whose only changes are the six new files, and the watch scheme was restored from the index |
| **Location acceptance** (`apple/scripts/location-acceptance.sh`, new iPhone 17 simulator, iOS 27.2): demo `LocationTests` 4 of 4 and `WoodstockLocationTests` 4 of 4 (location on, can't make it, off then on, iOS denied), then CoreLocation for real (`testRealLocation`, not demo, Mon 4:30 PM, Oakland → San Francisco): the switch's When In Use prompt (no Always), Allow While Using App, a one-shot fix from `simctl location set 37.812345,-122.276543`, `Leave here by 5:06 · 6:00 ferry` on the pipeline's table via `-WBTravelTable`; then both apps stopped and the digits (decimal and E6) searched in both apps' data and App Group containers (files and plists) and 93,719 unified-log lines | dev machine, 2026-12-06 13:03–13:06 | ✅ 9 of 9; no position anywhere. Screenshots `docs/screenshots/ios/location-*` and `docs/screenshots/woodstock/ios/location-*`. Not run: a run from the bundled table (it has shipped since, `tt-261205-b30d9b2a`, the same file this run read through `-WBTravelTable`, and the regenerated project copies it into WhenBoat and Woodstock; see the 2026-12-06 follow-up row below); a real device; iPad (same code, the wide layout's footnote); process death with a hold (the hold is a stored property of an object that dies with the process; no restore path exists to test); a device backup |
| **Location off, Apple** ([mode-picker.md](design/mode-picker.md#with-location-off)): `LocationOffTests`; `LocationTests.testLocationOffInvitesAndKeepsCustomTime` (the greyed ways, both sheets, a custom time, `Open Settings` reaching the Settings app) and `WoodstockLocationTests` | dev machine, iPhone 17 simulator, 2026-12-22 | ✅ `WhenBoatKit` 727, Woodstock 6 of 6. `LocationTests` 14 passed and 1 skipped (`testRealLocation`). Not checked: a real iPhone, turning location on in Settings and coming back, the sheet in Woodstock, and the widgets, watch and Siri on screen |
| **Too far from here, Apple** ([travel-time.md](domain/travel-time.md#too-far-from-here)): `TooFarTests` (walk and bike: the headline, the live mode row, a row's boat, the reminder sheet, no `On my way`, the footnote; drive never too far), `LocationTests`, `BrowseFerriesTests`, `WoodstockLocationTests`; a medium widget on the bundled timetable before and after the first estimate | dev machine, iPhone 17 simulator, 2026-12-23 | ✅ `WhenBoatKit` 733. The widget read `Departs at 6:00`, then `Leave 6:33` after one look. Not checked: a real iPhone, the watch and Siri on screen |
| **Gates, Apple** ([leave-time.md](domain/leave-time.md#the-gate)), with gates added to the demo data for the check only: the answer, the rows, the full timetable, `On my way`, the Lock Screen countdown and trip, and the expanded Dynamic Island, light and dark; VoiceOver labels read by a UI test | dev machine, iPhone 17, iPhone SE (3rd generation) and iPad Pro 13-inch simulators, 2026-12-23 | ✅ `WhenBoatKit` 736; 18 UI tests passed, 4 skipped for the other device. `Gate G` is never cut or split, in Spanish and at the largest accessibility text size (main screen and timetable) and at extra-extra-large text on the Lock Screen and in the island. Not checked: a real iPhone, VoiceOver by ear, and gates from the live API |
| **Arrival gate in Live boats, Apple** ([live-boats.md](flows/live-boats.md)), on a made-up `/vessels` report: a boat under way, one docked and one with a stop before its last | dev machine, iPhone 17 and iPhone SE (3rd generation) simulators, 2026-12-23 | ✅ `Gate F` stays whole at the default and the largest accessibility text size; VoiceOver label `Zalophus, To San Francisco · due 5:33 · Gate F, 24 kn`. Not checked: a real iPhone, and gates from the live API |
| Location follow-up (2026-12-06): rider copy (`What stays on this device` → Never: `No account, no advertising, no third-party analytics, no tracking across apps. WhenBoat never sends or saves your location.`; the stopwatch footer `Keep this screen open while you walk. The stopwatch doesn't use your location.`); the engine's `notInUse` hold rule; `HereLocationTests` `aHoldInMemoryIsIgnoredWhileDeniedOrApproximate` (the hold stays in memory, the answer and footnote are today's) and `aFreshWoodstockDockTimeIsTheRidersOwn` (fresh install: `T` 10, `ownMinutes`, a demo band that brackets 10 keeps `Leave by …`); the project regenerated with the travel table; `verify.sh fixtures android apple` | dev machine, 2026-12-06 15:12–15:16 | ✅ `swift test` 167 tests in 35 suites; lint and all six builds ok. The built `WhenBoat.app` (iOS Simulator and macOS) and `Woodstock.app` carry `sfbay-travel.deflate` (SHA-256 `f9a13196…`, the shipped file) and its sidecar; no extension and not the watch app. `xcodeproj in sync` FAIL only because the regenerated project isn't staged: regenerating again gives the same `project.pbxproj`, whose diff from HEAD is only the location files and `Travel`; the watch scheme was restored from the index. Not run: a simulator run reading the bundled table (unit tests load the same file from `service/.data/travel`) |
| Estimate expiry wakes every ticking surface: `RefreshTests` (`ClockState.nextRefresh` at 4:55:01 for the last boat's expiring 5:10 estimate, 13:08:01 for the next boat's), and the scenarios' `nextChange`; the widget timeline also steps at each fresh estimate's expiry | `swift test`, dev machine, 2026-12-06 | ✅ The two `nextRefresh` tests failed first (17:20 and 13:15:00.001) |
| Saved reminders, overlapping writers (2026-12-06): `SavedRemindersTests`: a re-key against 300 concurrent arms loses none; `armed`, `version`, `changed`, `snapshot` wait for a writer's lock and a snapshot is never torn; arming during a reconcile ends with the rider's request in the OS queue; a refused request restores what was armed; two arms of one sailing end with the saved one; a withdrawal can't take a re-arm's request; a resubmit follows a re-arm (or removal) made while it awaited the OS | `swift test`, dev machine, 2026-12-06 | ✅ Nine failed first against the earlier order (OS first, then save), the unlocked reads and re-key, the withdrawal after the lock and the resubmit that only looked before |
| Reminder scheduler and the OS queue: `ReminderQueueTests` with a fake `AlertQueue`: a refused replacement leaves the armed request pending and unchanged, an accepted one replaces it (and the routine heads-up), a refused first request keeps the heads-up; `ReminderPlanner.merge`: a removal during reconcile stays removed and its request is withdrawn, an edit is kept and resubmitted, a removal during a re-key withdraws the new key, untouched reminders take reconcile's outcome | `swift test`, dev machine, 2026-12-06 | ✅ Six of the seven failed first against the old order (remove, then add) and the old merge (`keep` + `armed` not seen) |
| After the engine strings, the estimate expiry and the reminder queue fixes: `verify.sh apple` (9 of 9 ok); `woodstock-acceptance.sh` (8 of 8, the footer now checked as heard, `8 minutes to the dock, plus 2 minutes' margin`); `reminder-acceptance.sh` grant (one 5:00 PM `horn.caf` request), panel, rename and late delivery (5:00 → 4:57 → back to one request under the renamed key), deny | new iPhone 17 simulators (iOS 27.2), 2026-12-06 11:23–12:02 | ✅ except `testRenamedTripKeepsTheLockScreenChoice`, failed in all three runs that reached it; ⚠️ flaky launch, not this change: in four reminder runs one test each time (the lockscreen test, or the panel test) got an app launched without its launch arguments (real data on Sun Dec 6, `BROWSING`, no demo), with no crash report. The same happened on a clean HEAD worktree (the panel test), so it predates this work; it follows a test that left a Live Activity running |
| No route counts in v1 (`Telemetry.available` false), unit: `TelemetryTests` sends through a stubbed `URLSession` with an earlier build's stored `telemetryEnabled: true`, with `shareRouteCounts` on and with `enabled: true` outright: no request, no marker; with the flag forced on, only an opted-in rider sends (once a day); earlier markers are removed. `AppLogicTests`: an earlier build's on decodes as off, Reset stores the defaults at once | `swift test` (WhenBoatKit), dev machine, 2026-12-06 | ✅ With the gate removed (`guard enabled` only) `noRequestWithTheFlagOffEvenWhenStoredSettingsSayOn` fails: one request, one marker |
| Reset, and no route counts in Settings (XCUITest `SettingsResetTests`, real data): no `route count` label anywhere in the form or the privacy summary, no switch; boarding margin 5 → 6, `Reset WhenBoat`, `Reset`: 5, and 5 again on a new launch. Woodstock: `testSettingsSayNothingAboutRouteCounts` (no switch, no Privacy or Reset footer about route counts) | new iPhone 17 Pro simulator (iOS 27.2), 2026-12-06 11:11 | ✅ both; `docs/screenshots/woodstock/ios/settings.png` and `settings-about-small-text.png` retaken without the switch. Until 2026-12-06 this test checked that Reset kept route counts off (they were on by default). The Mac shares `SettingsView` and `AppModel.resetEverything`; built, not run |
| WhenBoat unchanged by Woodstock's Monday layout: demo main at 4:48 PM and San Francisco → Harbor Bay on Sat Dec 12 at 10:00 (`No boats today`, the no-action panel's 32 pt), captured from this build and pixel-compared with `ios/main-light.png` and `ios/main-no-boats-today-pair.png` | new iPhone 17 simulator, 2026-12-06 09:31 | ✅ main: only the status bar differs; Harbor Bay: the panel identical, the rows below it differ only by the `Mon` day labels added earlier the same day (`main-rows-other-days`), which that older shot predates; WhenBoat still lists its rows (correction 2026-12-07: the panel did not offer `Remind me to leave` on `No boats today` then, as `main-no-boats-today-pair.png` shows; it does since the third parity pass, `AppLogicTests.theNextDaysBoatCanBeRemindedOf`) |
| iPad Pro 13" (M5) simulator (iPadOS 27.2): two-column clock + timetable, light and dark; the large widget, light and dark | dev machine, 2026-12-06 | ✅ `docs/screenshots/ipad/` |
| Apple Watch Series 11 (46 mm) simulator: the watch app; one manifest and one realtime request per activation against a local stub advertising realtime every 15 s, none in the background | dev machine, 2026-12-06 | ✅ `docs/screenshots/watch/app.png` |
| Watch countdown, Apple Watch Series 12 (46 mm) simulator (watchOS 27.2): demo at 4:48 PM, `Start countdown` → `Boat horn set for 5:00 PM` and `Stop countdown`; real data (Larkspur → San Francisco, Sun Dec 20 12:55 PM), a started countdown read by the complications from the watch App Group: Modular's rectangular `Leave here in 17:36` · `1:30 ferry · San Francisco` and the circular ring draining, Infograph's corner `16:09` under `LEAVE IN`, all counting with the system timer; at 1:15 PM the alert `Time to leave for the ferry` / `Leave now for the 1:30 PM ferry from Larkspur to San Francisco.` and then the corner `LEAVE NOW` | dev machine, 2026-12-20 | ✅ `docs/screenshots/watch-countdown/`. Not run: the inline complication on a face, the alert's sound and haptic (the simulator plays neither), the horn with the app on screen |
| **Reminder acceptance** (`apple/scripts/reminder-acceptance.sh`: the grant flow, the panel's own `Reminder set · 5:00 PM` after arming the answer's sailing (new with Woodstock), then on the same simulator a renamed trip with late delivery and a renamed trip's Lock Screen choice, and the deny flow on a simulator of its own), iPhone 17, iOS 27.2 | dev machine, 2026-12-06 05:51; again at 08:32 on new simulators; again at 09:46–09:51 after the Woodstock Monday, Reset and Demo marker fixes | ✅ all five each time (one `horn.caf` request at `2026-12-08T01:00:00Z` per arm); details below |
| Advisory banner (XCUITest `AdvisoryBannerTests`: banner, `1 other notice` list, ✕ promotes the next notice, `Leave here in 12 min` unchanged) and `CommuteSetupTests`, new iPhone 17 simulator | dev machine, 2026-12-06 | ✅ |
| Advisory screenshots: iPhone light, dark (no service), 24 h, AX5, list (light, dark), timetable; iPad light and dark (no service) | dev machine, 2026-12-06 | ✅ `docs/screenshots/ios/advisory-*`, `docs/screenshots/ipad/advisory-*` |
| Per-pair date status: San Francisco → Harbor Bay (weekdays only) browsed on Sat Dec 12 at 10:00: `No boats today`, `Next: Mon 4:40 PM ferry · leave by 4:25 PM`; the timetable's `No boats today` and `No boats tomorrow` | dev machine, 2026-12-06 | ✅ `ios/main-no-boats-today-pair.png`, `ios/timetable-no-boats-weekend.png` |
| Surfaces outside the app (`WhenBoatUITests/SurfaceScreenshots`): Live Activity on the Lock Screen and in the Dynamic Island, the medium widget on the Home Screen (demo, and installed by the widget itself), the widget's flip, the control and its first tap | dev machine, 2026-12-06 | ✅ (the flip and installed-by-widget shots recaptured on the real bundled timetable, Sunday: `No boats today` for San Francisco ↔ Alameda Seaplane, per-pair status) |
| Rows from another day: San Francisco → Harbor Bay (weekdays only) browsed on Fri Dec 11 at 6:00 PM: `6:40` with no day, then `4:40` and `5:40` with `Mon` under the time | dev machine, 2026-12-06 | ✅ `ios/main-rows-other-days.png` |
| Advisory fetch against the real service; the Mac window's banner | — | Not run: fetch is tested with a stubbed `URLSession`; capturing the Mac needs Screen Recording permission |

**Watch scheme.** `verify.sh apple` regenerates the project with the pinned
XcodeGen and passed at 04:10. With Xcode open on the dev machine, Xcode
rewrote `WhenBoatWatch.xcscheme` in the working tree one second later
(version 1.7 → 1.3, and a few attributes dropped). The staged copy matches
a fresh XcodeGen generation (checked 04:13 by generating into a scratch
folder), so restore the scheme from the index (or quit Xcode and run
`cd apple && mise exec -- xcodegen`) before committing, or CI's project
check will fail. Still so at 06:15: the working tree has Xcode's 1.3
scheme again, the index XcodeGen's 1.7.

The reminder acceptance test drives the real UI on a fresh install, with
the clock pinned to 15:30, while the 4:35 boat is still catchable. The
rider opens the timetable, picks the **5:20** (15 min travel, 5 min margin,
alert at 4:55 PM), taps Set leave alert and allows notifications in
context. The grant test fails unless the permission prompt appears. The OS
queue, read back by the debug dump after each step:

| # | Step | Pending |
|---|---|---|
| 1 | arm the 5:20 | **exactly one**: `sfbay\|2026-12-07\|SEA-sf--1720\|sf-ferry-building` at `2026-12-08T00:55:00Z` (16:55 PT), sound **`horn.caf`**, time-sensitive; the screen says "Boat horn set for 4:55 PM" |
| 2 | duplicate tap | the same one |
| 3 | Remove reminder | none; the confirmation and the bell go |
| 4 | arm it again | the 00:55Z request |
| 5 | relaunch with a fresh 5:17 estimate | moved to `2026-12-08T00:52:00Z`; only then "Boat horn set for 4:52 PM" with the summary |
| 6 | Remove reminder | none; that confirmation goes too |
| 7 | arm it again (now 4:52) | the 00:52Z request |
| 8 | relaunch with the 5:20 cancelled | none; "The 5:20 PM ferry was cancelled, so its reminder was removed." with `Use the 6:05 PM ferry` / `Use the 7:00 PM ferry`; the row reads `cancelled` |
| 9–10 | arm the 5:20 again, relaunch with its trip renamed (`-WBDemoRename`) | the same 00:55Z request, `horn.caf`, now under `…\|SEA-sf--1720-renamed\|…`, the old one gone; the row keeps its bell, no notice; the Live Activity moves to the new key with its timer start unchanged |
| 11 | the alert handed over at 5:12 (`-WBDemoDeliverAt`) | the banner `Time to leave for the ferry` / `Leave now for the 5:20 PM ferry …`; the reminder stays (`reminder-8-late-delivery-in-port.png`) |
| 12 | handed over at 5:21, after the boat left | no banner, no bell, none pending (`reminder-9-late-delivery-gone.png`) |
| 13–15 | arm the 5:20 and the 6:05, take the 5:20 off the Lock Screen, rename both | both requests under their renamed keys at the same instants; only the 6:05's activity, under its new key; the 5:20 still offers `Show on Lock Screen` (`reminder-10-…`, `reminder-11-…`) |

The late-delivery steps judge the alert at the given instant while the
app's clock stays at 3:30, so `deliver`, not reconcile, ends the reminder
at 5:21. The same Lock Screen test failed on a fresh simulator with the
earlier `LiveActivities.rekey` (the renamed 5:20's activity came back).
Full queue and activities per step: [platforms/apple.md](platforms/apple.md#reminder-acceptance-ios).

On a separate fresh install, denying permission shows "Notifications are
off for WhenBoat, so no alert was set." Nothing is pending and no armed
state appears. Screenshots: `docs/screenshots/ios/reminder-*.png`. Why
earlier runs timed out waiting for the prompt (a reused or just-booted
simulator, never the app) is in
[platforms/apple.md](platforms/apple.md#reminder-acceptance-ios).

```bash
apple/scripts/reminder-acceptance.sh   # grant, panel, rename + late delivery, Lock Screen choice, a cancelled boat's notice and notification, a day with no timetable, deny; prints the OS queue after each step
```

## Bay study

On 2026-12-21 Chromium rendered the shared Bay model at regional and
street scales. Close views covered both airports, the Yerba Buena
tunnel, the Alameda crossings, the Ferry Building, the waterfront
venues, Treasure Island and the Golden Gate Ferry landings. The larger
model still needs a frame rate and memory check on a physical Quest.

On 2026-12-20 the public API returned 16 vessels including Woodstock.
Meta Spatial Simulator 210 showed the live map and opened its unsupported
immersive activity dialog on a tap of the 3D button. It has no OpenXR
runtime. A physical Quest still needs to confirm the 3D axes, boat headings,
panel input, selection on launch, keyboard focus on return to the panel,
comfort, frame rate and pause behavior.
A geometry check cast rays from 27 eye positions near the starting pose
to 16 reported boat positions. Each of the nine enlarged hulls cleared
all 16 positions after moving the model higher and farther away.
The [render](design/miniatures.md) is from Blender. The web board showed
the 16 portraits at 390 px in light and dark and hid them at 320 px.
The simulator showed the portraits in the panel. In Chromium the web
board opened in 3D with live reports. A link with coordinates opened in
2D without requesting models. Switching views preserved the selection.
The animation test checked the position halfway through a glide, at rest
and with reduced motion. Blocking the Bay mesh brought
back the 2D map and list in Chromium. Losing WebGL during the download
preserved the saved 2D view. With positions off or unavailable, the board
loaded MapLibre. Arrow keys panned the model and Shift + arrow keys turned
it. Switching to Spanish updated the zoom buttons and the Oracle Park
caption. The model fit above the expanded phone sheet.
With Woodstock selected, zoom
reached 96× and Whole bay restored the overview. At 390 px the selected
boat covered part of the shoreline. At the Ferry Building the gate roofs
cover part of a docked boat.
Check touch gestures on a phone and the WebGL fallback in mobile Safari.

The native Live boats rows were checked on 2026-12-20 against a local
replay of the public vessels response, with an added long name, an
"MV" prefix, Bay Breeze, a two-digit speed, a missing heading, a
shared berth and a waiting boat. iOS 27.2 simulators covered an
iPhone SE (3rd generation), an iPhone 17 and an iPad Air 11-inch.
Android API 36 emulators covered a small phone (WhenBoat and
Woodstock) and a Pixel Tablet. In light and dark, the portraits
matched their classes and unknown names showed the generic ferry.
Wrapped names keep the status dot on their first line. Portraits hid
at the first accessibility text size and at font scale 1.5. The iOS
accessibility tree gave each row one label with the name, line and
speed and no image. On Android each row is one clickable node over
its texts and the image has no description. No screen reader was run.
Picking from a row centred the boat above the list and showed Whole
bay on the iPhone 17 and the Android phone. On the iPhone 17, a
marker pick, the same row again and Whole bay also worked. On the
Android phone, polls did not move the scrolled list, and empty,
unavailable, off and failing feeds showed their messages. Demo mode
sent no vessels request on either platform. The phone and Woodstock
APKs carry the nine portraits and no Spatial SDK or immersive activity,
and no release manifest has them. Rotation, split view, the
Mac sidebar, reduced motion, a saved zoom across relaunch, a picked
boat that leaves the feed and physical devices are not covered.

The Live boats status line and unselect were checked on 2026-12-21 with the
live feed on an iPhone 17 simulator (iOS 27.2), an Android API 36 phone
emulator and a Mac window. The age and the countdown moved every second
through `Updating…` and back to 15. The flash played, and did not with
Reduce Motion (iPhone), Remove animations or Wave motion off (Android).
The ✕, the row again, open water in 3D and 2D, `Whole bay` and, on the Mac,
Escape each unselected the boat. The line wraps at the largest text sizes in
English and Spanish on both phones. Woodstock's shuttle was not running:
`Both docks` was checked on Android with a boat added to the feed. Escape on
an iPad, Wave motion off on the iPhone, the flash settings on the Mac, a
picked boat in Woodstock on the iPhone, screen readers and physical devices
are not covered.

Woodstock's one-boat panel is covered by `WoodstockLiveBoatTest` on Android:
one boat, a boat in its place, none reporting, no positions, two boats, a
wide screen and the largest text size, over the plain chart. On 2026-12-23 it was checked on an
iPhone 17 and an iPad Pro 13-inch simulator (iOS 27.2), in light and dark,
against a local replay of the vessels response with Woodstock docked at Jack
London Square, and once on each with the live feed passed through. The boat is
the title, and nothing in the part-open sheet is behind the tab bar. A drag
from the boat's row moves the sheet between its stops, and a tap centers the
boat in 3D and 2D and leaves the sheet where it is. The iPad's card is as tall
as its words, upright and on its side. Two boats bring the list back, and none
shows the message. At the largest accessibility text size the title scrolls
with the rest, and the last line can be reached. VoiceOver, Reduce Motion, an iPad under 13 inches, a narrow iPad window,
an iPhone Duo and physical devices are not covered.

The native Bay was checked on 2026-12-20 with the public vessels response,
replayed locally. `LiveBoatsTests` passed on an iPhone 17 and an iPad Pro
13-inch simulator (iOS 27.2): a pick from the list, zoom, pinch, twist, pan,
Whole bay and both map switches. On an API 36 emulator, at phone and tablet
sizes, a pick, zoom, pan, Whole bay, the switch to 2D and back, dark mode,
a return from the Home Screen and a tab change worked. With the replayed
boats moving, screenshots after a poll showed the picked boat and its ring
glide and stop while the camera stayed put. With the models removed from
each app, the 2D map opened with no 2D/3D switch. Pinch, twist and tilt on
Android are checked by `BayHandsTest`, not on the emulator. Physical
phones and tablets, frame rate, battery use, VoiceOver, TalkBack, Reduce
Motion and iPad windows are not covered.

The Bay drawn with Filament was checked on 2026-12-26. On an Apple silicon Mac, frames
taken while the map turned, panned, zoomed and tilted over the Port of Oakland at 1:57
PM, and turned there at 4:20 PM and at the San Francisco dock, were laid over each other
on the ground: the shadows stayed in place. On an API 36 emulator the whole Bay, a
picked boat at its dock and a drag were looked at. The iPhone simulator can't compare
depths, so its shadows are a softer kind than a device's. A physical Android phone, an
iPad, battery use and memory on a phone are not covered.

A 3D map that stops drawing was checked on 2026-12-28 on iPhone 17 Pro Max and iPhone Duo
simulators (iOS 27.2). A test library left out the GPU signal of one frame: without the
fix the map stayed blank after a switch to 2D and back, and with it the map drew again.
The simulator allows GPU work off screen, so what loses the signal on a phone is not
covered. Android's rule is checked by `BayPatienceTest` only.

On an iPhone Duo simulator (iOS 27.2), closed, half-open and open, the Bay
fills the screen and is framed clear of the list, the status area and the
tab bar at the side. Folding it from open to closed kept the picked boat
centred. Split screen on the Duo is not covered.

The strip beside the clock was checked on 2026-12-27 on an iPhone Duo
simulator (iOS 27.2), open and upright, in WhenBoat and Woodstock:
`Next boat`, the 2D and 3D maps over a saved copy of the live feed, and
Settings. Half-open and upright looks the same. `Next boat` was also checked
in dark mode, at the largest standard and accessibility text sizes, and
through a launch. `TopBandUITests` passed there. Folded, on its side,
half-open on its side, on an iPhone 17 and on an iPad Pro 13-inch held
upright, the layout matched the one without the strip.

The first run was checked there on 2026-12-28 in both apps: the ask,
`Finding your terminal…` and the list, in light and dark, at the default and
the largest standard and accessibility text sizes, scrolled and through a
launch. Folded and on its side it matched the one without the strip. An
iPhone 17 was not rerun with it.

The simulator has no Display Zoom setting. `Next boat`, Live boats and the first
run were laid out at 604 by 859 pt with a 74 pt top inset in a test harness,
an estimate of its larger-text size. That is not a check of Display Zoom, and
Split View, an iPad on its side, VoiceOver and a physical Duo are not covered.

Boat facts were checked on 2026-12-24 with a saved copy of the live feed and
the fleet list added to it, on the 3D map: in WhenBoat on an iPhone 17
simulator (iOS 27.2) in light, dark and an accessibility text size, and on an
iPad Pro 11-inch simulator in light; in Woodstock on the iPhone in the same
three; and on the web board at 390 px (light and dark) and 1200 px wide.
Woodstock's panel on Android is in its reference images. With the iPhone's
sheet part open, the tab bar covers the line on the boat's name, and in
Woodstock the lower half of the boat; opening the sheet shows them. On the Mac
the app builds and the picked boat's view was drawn by itself. The Mac window
with a boat picked, Woodstock with two boats, facts from a deployed API,
languages other than English on screen, screen readers and physical devices are
not covered.

On an unfolded iPhone Duo simulator with the live feed, Live boats held
upright shows the list as a sheet with the bay framed above it, in 3D and 2D
and with a boat picked. Turned on its side it shows the sidebar, and turned
back, the sheet. Recordings of the tab opening upright show no sidebar first.

The opening on the rider and their dock was seen on the web board with the
live feed, in a 390 × 844 window, from San Francisco, Berkeley, Alameda and
the Ferry Building dock: 3D and 2D each showed the rider and the dock clear
of the buttons and the list. On an iPhone 17 simulator (iOS 27.2) WhenBoat
did the same from San Francisco and Alameda, and Woodstock showed the rider
and both docks. `Whole bay`, a pan in 2D, a pick from the list, a rider far
from every dock and location off each behaved as described in
[where the map opens](design/studies/bay/README.md#where-the-map-opens).
The rules run in all three engines' tests. An iPad, a physical phone and
Android's maps have not been seen opening this way.
`XCUIDevice.orientation` does not turn an unfolded Duo simulator, so
`testTheListFitsTheWidth` was run there twice, started upright and started on
its side.

Woodstock was checked with the public vessels response. On an iPhone 17
and an iPad Pro 13-inch simulator it opened in 3D with both docks and MV
Woodstock in view. On an API 36 emulator a pick, zoom, `Both docks` and the
switch to 2D worked. A pick worked on the iPhone simulator too.

## Android

How the tests are set up, and what is not verified:
[platforms/android.md](platforms/android.md#tests-and-checks).

| Check | Where | Result |
|---|---|---|
| `verify.sh android`: spotless/ktlint + detekt, `:core` vs golden fixtures (380), `:app` unit tests (197) + `:app:verifyRoborazziDebug`, Android Lint, debug APK | macOS dev machine, 2026-12-06 05:58 | ✅ all ok; then two forced reruns of `:app:testDebugUnitTest`, 197/197 each. Since the flavors it runs per flavor; last run (after the Woodstock Monday review's tests, 2026-12-06 09:53) all six ok, WhenBoat 204, Woodstock 62 ([below](#woodstock-by-whenboat)) |
| `:app` JVM tests (Robolectric, Roborazzi): 197. New in the shared-rules follow-up: a renamed trip (`ReminderRekeyTest`, 9: the reminder, its alarm and notices move to the new key silently, the notification id stays, a refused new alarm keeps the old key, no alarm set only to be taken back; `GlanceSurfacesTest`: a sounded alert retargeted, not brought back once dismissed); every alert Android hands over goes through `deliver` (`ReminderManagerTest`, 28: nothing after departure, the removal notice, the alert stamped with its delivery instant, a delay never revives it, an alert missed while off checked first); restricted battery use is never confirmed as on time; keyboard focus returns to the control that opened a screen, pane titles, steppers read "1 minute" (`AccessibilityTest`, 16); every Robolectric test runs on `TestWhenBoatApplication`, whose `afterTest` leaves no startup running (`TestHarnessTest`; the CI flake fix). From before: reconcile in the app (moved earlier only after AlarmManager accepted it, fire now once, a cancellation after the alert still notifies, never twice), the `/alerts` cache (200/304/failures, 60 s gap, dismissals ≤ 50, reset) and banner placement (never on widget, tile, countdown or notifications), the countdown read from the cached board and never later than the alert, rows naming another day's boat, the rider's opt-out kept through Reset, and 34 screenshot goldens | macOS dev machine, 2026-12-06 | ✅ |
| The five reconcile edges (fixture cases now) and the re-key edges the fixtures don't pin (above) | macOS dev machine, 2026-12-06 | ✅ `:core` `EngineExtrasTest`, `RekeyEdgesTest` (4); deriving the notification id from the new key, or always arming under it, fails `ReminderRekeyTest`; dropping the focus request fails `AccessibilityTest` |
| Emulator API 36 (emulator-5566), debug APK, the Android QA follow-up: keyboard focus (`input keyevent` TAB / ENTER / BACK, read with `uiautomator dump`) returns to the gear, the commute row and `Full timetable` on the way back, and by touch nothing is left focused; restricted battery use (`cmd appops set com.whenboat.app RUN_ANY_IN_BACKGROUND ignore`): the sheet's `Alert set for 5:00 PM, but battery use for WhenBoat is restricted, …`, the panel's `Reminder set · battery use restricted` and the row, with the struck-through bell, and Settings → Leave alerts; the sheet has no drag-handle node; malformed sailing links (`2026-13-45`, `notadate`, the https form, `9999-12-31`) open without a crash | dev machine emulator, 2026-12-06 | ✅ `android/focus-returns-to-*.png`, `android/*-battery-restricted.png` |
| Emulator AVD `whenboat-qa-3` (API 36, emulator-5566): synthetic cancel of an armed 5:20 → `Reminder removed` + `Use the 6:05 PM ferry` / `Use the 7:00 PM ferry`; per-pair status on the bundled timetable (the shuttle's Monday: `No boats tomorrow`); advisory banner, list, dismissal, dark mode, timetable banner and 304 against an on-device `/alerts` stub; rows naming `Mon` under each time on a Friday night; the countdown `Leave by 5:00 · 5:20 ferry` on the new path | dev machine emulator, 2026-12-06 | ✅ `docs/screenshots/android/` |
| Emulator AVD `whenboat-api36` (API 36.0, emulator-5554): full disk, cold start, two alerts due at once, widget refresh alarms, exact alarms revoked, notifications revoked (struck-through bell), the route picker, the widget at 200 % | dev machine emulator, 2026-12-06 | ✅ |
| Emulator AVD `whenboat-api361` (API 36.1): shortcuts, the promoted live countdown with its chip, the horn replacing it, the tile | dev machine emulator, 2026-12-06 | ✅ |
| Emulator API 36.0: the same countdown with `ProgressStyle`, posted again after an app update | dev machine emulator, 2026-12-06 | ✅ not promoted there, so no chip |
| The wave's drift and bob on an API 36 emulator, by two captures 3 s apart: still with Remove animations, with Battery Saver, with `Wave motion` off and behind the route picker, and moving again after each | dev machine emulator, 2026-12-06 | ✅ |
| Connections on the real bundled timetable, API 36 emulator, both apps: the labels and the note towards Oakland, none towards Alameda, none on the main screen; row descriptions read with `uiautomator dump` | dev machine emulator, 2026-12-06 | ✅ Not checked there: the 24-hour clock, 200 % text and a reminder on a labelled row (JVM only) |
| Finding the terminal through Android's own location, API 36 emulator, a fresh install and a simulated position: each request ended with its first reading after about 4 s, and the main screen named the terminal about 30 s after the tap; `Approximate` and `Don't allow` never showed `Finding your terminal…` | dev machine emulator, 2026-12-07 | ✅ The emulator never reports a reading over 30 m, so the wait for a precise one is tested only in Robolectric (`AndroidLocationSourceTest`, `FindingTerminalTest`) |
| Reset and the route-count opt-out (Apple's Reset bug, checked on Android): `SettingsStore.reset` is one DataStore update that writes the kept choice with the defaults and never clears the file first; when nothing else changed, DataStore skips the write and the file already says off | JVM (`AppGraphTest`), macOS dev machine, 2026-12-06 | ✅ can't happen; `resetKeepsAnOptOutThatWasTheOnlyChangeThroughAReopen` (route counts off as the only change, Reset twice, reopen, view a route: no request) passes with no code change |
| From where you are, Android (`verify.sh android`, both flavors): `:core` 583 with `RedactionTest` (Fix, Band, Hold, Here print redacted; `nearDeparture` on four `here-*` scenarios); `:app` WhenBoat 284, Woodstock 73, all passing. `LocationAdapterTest` (fixed clocks: 1.5 s, zero and negative ages, a pinned demo clock; microdegrees half-up; no fix without a positive accuracy or with NaN; walk fused → gps → network, drive fused → network → gps), `AndroidLocationSourceTest` (Robolectric LocationManager on API 36 with a `LocationRequest`, and the compat path on 30 and 29; nothing asked without a precise grant; device location off), `BundledTravelTableTest` (the shipped table loads through its sidecar and every layer decodes; a mismatched SHA-256, size or version, or a synthetic table, is no table), `HereSessionTest` (one request with a 15 s timeout; no table → `noTable` and no request; `noFix`; a second trigger joins the first; hide cancels; a fix landing after the switch went off is dropped; a route change looks the fix in memory up), `HereModelTest` (switch off, denied, device off, approximate and pending are exactly the typed answer and footnote; denied, device off and approximate stay so with a hold in memory (fresh or expired band) and the hold applies again with the grant; a band gives `Leave here by 4:42 · 5:20 ferry` and the linked attribution; `noTable`/`noFix` say `no estimate from here` only near departure; a closer fix keeps the hold, `from where you were at 4:36`; a show 15 min + 1 ms later releases it; a hold is per route, mode and `T`; a might-make-it row opens the sheet), `HereReminderTest` (showing the screen takes one fix and a bike window none; the sheet starts at the hold, 33, with its caption; the saved sheet keeps 15; moving the stepper drops the caption; another day's boat gets 15; `Remind me` and the tile open the 6:05 under the hold and that sheet never reaches the activity's saved state, the typed 5:20 with the switch off is saved as before; moving the demo's injected fix while visible takes a fix there at once), `HereScreenshotTest`/`WoodstockHereScreenshotTest` semantics (TalkBack reads the main footnote, the sheet caption and Woodstock's footer in the engine's spoken forms, `17 to 33 minutes' walk from here, plus 5 minutes' margin. … Copyright OpenStreetMap contributors`, with the attribution a link and an action that opens openstreetmap.org/copyright; the typed footer `8 minutes to the dock, plus 2 minutes' margin. Demo timetable`), `HereTypedSurfacesTest` (widget and tile text equal the typed ones with a hold in memory; no typed-only source names the location code), `HerePrivacyTest` (no persistence or log API in the location code; `Location` only in the adapter; backup still only `settings.json`; coarse + fine, no background, no foreground service, no Play services), settings v4 → v5 and Reset, `WoodstockHereTest` (dock time as `T`, `Getting there` by car, the widget typed, no `Can't walk` at the other dock). Goldens: 13 new `here_*`; `settings.png` (both) and Woodstock's `settings_dark.png` re-recorded for the section (none changed by the fixes) | dev machine, 2026-12-06 13:05, last run 14:59 after the fixes | ✅ all six steps ok. The two new behaviour tests fail with the old code put back (the hold applied under denied, device off and approximate; the moved demo fix never located) |
| **Location acceptance, Android**: demo on emulator-5562 (`whenboat-qa-1`, API 36), both flavors, through the real permission dialogs: off, `Don't allow` (`Location is off for WhenBoat` / `… for Woodstock` + `Open Settings`, typed answer), Approximate (`Precise Location is off`), the upgrade to precise (`Leave here by 4:42 · 5:20 ferry`; Woodstock `Leave here by 5:05 · 5:26 ferry`), the sheet at 33 min with its caption, can't make it (5:10 PM from 2.2 km: `Can't walk to the 5:20 ferry in time`). Then live on emulator-5564 (`whenboat-qa-2`): `adb emu geo fix -122.276543 37.812345`, Oakland → San Francisco on the pipeline's real table added to a local APK copy: `Leave here by 1:36 · 2:30 ferry`, `21–49 min walk from here`; an alert armed; "Don't keep activities", Home, `am kill`; the digits (decimal and E6) searched in every app file (`run-as`) and logcat | emulators, 2026-12-06 13:07–13:17 | ✅ no position anywhere; only `reminders.json`'s `accessMinutes: 49`; after the kill the first screen is typed (no hold). `docs/screenshots/android/location-*`, `docs/screenshots/woodstock/android/location-*`. A balanced fused request never got the emulator's fix; walks now ask for high accuracy (API 31+). After the ship step wrote `assets/travel` (13:17), the standard debug APK with the bundled table (sidecar-checked) gave the same band at 13:26. Not run: `bmgr`, a network capture, a real device, API 29–35 images (Robolectric only) |
| **Location off, Android**: `LocationOffTest`, `LocationOffScreenshotTest`, and every unit test of both flavors and `:core` | cloud container, 2026-12-22 | ✅ 884, 138 and 2,778 passed. Not run on a device or emulator |
| Location follow-up, Android (2026-12-06): Woodstock's dock time is the rider's own also before it is set (`RouteModel.browsePlan`, as Apple's `ClockState`); `WoodstockHereTest.aFreshInstallsDefaultDockTimeIsTheRidersOwn` (fresh install: `T` 10 with `ownMinutes`, the demo band brackets 10, held at 10, the typed answer and footer `10 min to the dock + 5 min margin`) and `WoodstockModelTest` updated; `:core` with the new location fixtures and `Here.notInUse`; `verify.sh fixtures android` | dev machine, 2026-12-06 15:16 | ✅ all seven steps ok: `:core` 597, WhenBoat 284, Woodstock 74, goldens unchanged. With the old `ownMinutes = … && own != null` both Woodstock tests fail; `:core` without `notInUse` fails the 6 new hold checks |
| **Location, Android, fixes** on emulator-5566 (`whenboat-qa-3`, API 36), the 14:50 debug APKs: live, Oakland → San Francisco, `adb emu geo fix -122.276543 37.812345`, precise grant: `Leave here by 3:21 PM for the 4:15 PM ferry`, `21–49 min walk from here`; then the device's location off (`cmd location set-location-enabled false`), Home and back with the hold in memory: the typed `Leave by 3:00 · 3:15 ferry` and typed footnote, Settings `Location is off for WhenBoat`; location on again: the hold applies again. `whenboat://remind` under the hold opened the 4:15 with 49 min and its caption; after Home + `am kill` no sheet came back. Demo at 4:36 PM with the screen kept resumed: `--es whenboat.demo.location` to 37795000,-122395000,10 then 37782500,-122418000,10 (delivered to the running activity): the second gave `30–57 min walk from here` and `Leave here by 5:03 · 6:05 ferry` with no hide and show. TalkBack text from `uiautomator dump`: `21 to 49 minutes' walk from here, plus 5 minutes' margin. San Francisco Bay Ferry timetable. Copyright OpenStreetMap contributors`, the sheet caption `21 to 49 minutes' walk from here. Copyright OpenStreetMap contributors`, Woodstock's footer `9 to 19 minutes' walk from here, plus 2 minutes' margin. Demo timetable. Copyright OpenStreetMap contributors. Demo location. Demo travel times`, the typed footnote `10 minutes to the terminal, plus 5 minutes' margin. San Francisco Bay Ferry timetable` | emulator, 2026-12-06 14:50–14:59 | ✅ no crash; the fix digits in no logcat line. A saved sheet never survives process death on a cold start anyway (pre-existing: `MainActivity` closes a sheet whose day board isn't loaded yet), so the saved state is checked by `HereReminderTest`, not on the device. Not run: TalkBack itself |
| Not run on Android: a renamed trip on a device (the demo can't publish a second timetable version; `ReminderRekeyTest` and `GlanceSurfacesTest` cover it); a real late alarm under Doze (the `deliver` fixtures and `ReminderManagerTest` cover the rules); TalkBack itself, including its first focus in the reminder sheet; `/alerts` from the real service (local or staging; the emulator couldn't reach the host); the 5-minute advisory poll and `Details` watched on a device; a moved-earlier alert, fire-now and the estimate-driven countdown on a device (the demo can't publish an estimate); exact alarms on the QA AVD (`SCHEDULE_EXACT_ALARM` never granted there, so alerts were inexact and said so); API 29–35 (only API 36 images are installed) | — | gap |

### Accessibility audit (Android)

Build 4 (2026-12-07). `AccessibilityAuditTest` (WhenBoat) and
`WoodstockAccessibilityAuditTest` run Google's Accessibility Test Framework
(ATF 4.1.1, the checks behind Espresso's `AccessibilityChecks` and Compose's
`enableAccessibilityChecks`) under Robolectric on every screen below, in
light and dark at default and 200 % text, plus what ATF can't judge on Compose
(`AccessibilityAudit.kt`): text contrast on the rendered pixels (ATF can't read
a Compose text colour), icon-button contrast, labels on actions, progress
semantics, truncation, and the main screen's rules (the answer is one stop,
never a live region, first at 200 %; the rail speaks only through its
buttons, so its resting label and caption are never stops of their own).
A self-test proves the harness catches a faint caption and an unlabelled
action. Screens: main (commute, past leave time, boarding, on the boat,
cancelled, last boat, no more boats, no boats today, advisory, at the
terminal, location on, off and far away, can't make it, both ends of the trip)
and its two sheets, first-run setup and the route picker, Settings (location off and on), `Your timing`
(also with location denied), `Trips WhenBoat remembers`, licenses, the advisory list, the
reminder sheet (set, new, notifications off, with the countdown and On my
way), the full timetable, both widgets, the countdown and On my way
notifications; Woodstock's main (both directions, Monday, leave now, no more
boats, advisory, location on), timetable, Settings, location, reminder sheet
and widgets.

The open failures are the baselines `android/app/src/test/a11y/whenboat.txt`
and `android/app/src/testWoodstock/a11y/woodstock.txt` (one line per screen,
look and node): the suites pass while they stand and fail on anything new or
fixed. Re-record with `WHENBOAT_A11Y_RECORD=1`; the full report (INFO results,
each look's TalkBack stops) is `android/app/build/reports/a11y/<flavor>.md`,
and `WHENBOAT_A11Y_PIXELS=<dir>` keeps the pixels judged. ATF results that are
not issues never go in a baseline: `AccessibilityAudit.notAnIssue` names each
rule with its measured reason (one check, on the elements the reason is
about), and the report keeps them as `NOT AN ISSUE <id>` notes. A text field's
outline is measured on the pixels (`PIX Field outline`, 3:1).

Fixes, 2026-12-08 (build 4): WhenBoat's baseline went from 136 lines to 84;
Woodstock's 130 were already only AND-03 and AND-05. What remains is AND-02,
AND-03, AND-05 and AND-11, each waiting on a decision outside the app.

| Id | Where | Finding | Status |
|---|---|---|---|
| A11Y-AND-01 | WhenBoat main (advisory banner), advisory list | `Details` and `1 other notice` measured 38 dp tall to accessibility services: `overlappingTargets()` laid the 48 dp links out one text line tall, so the attribution drawn after covered 10 dp of them and their targets overlapped the header's own | **Fixed**: the link row has its whole 48 dp (the trim is gone; the banner is 18 dp taller). Screenshots `main_advisory*`, `advisory_list`, `timetable_advisory` re-recorded |
| A11Y-AND-02 | Advisory list | Each notice's ✕ is `Dismiss`: with two notices TalkBack hears two identical buttons | **Open on every client (A11Y-ALL-01), needs fixtures**: `Dismiss` is pinned by the advisory fixture's `labels` (and Apple's and the web's `Advisories.dismiss`). Proposal: a label naming the notice, such as `Dismiss: <header>`, in `service/fixtures/build.mjs` first, then all three clients |
| A11Y-AND-03 | Full timetable, both flavors | A row's spoken label has no day, so the same sailing on each day reads identically (WhenBoat: up to six copies across the week; Woodstock: today and tomorrow). Day headings are headings, so heading navigation works | **Open on every client (A11Y-ALL-02), needs fixtures**: speaking the day on rows after today (`5:20 PM ferry tomorrow, leave by 5:00 PM`, `… on Wed, …`, the engine's `dayLabel` as `spokenDay` already says it for a boat past midnight) is new spoken wording on every surface, so it starts in `service/fixtures/build.mjs` |
| A11Y-AND-04 | Commute editor (commute era) | Morning and evening shared labels: `Drive`, `Transit`, `Other` radios and the `Boarding margin` steppers | **Fixed**: every control in a window names it for TalkBack (`Drive, evening`, `Less: Boarding margin, morning`, `Window starts, morning, 6:30 AM`); visible text unchanged; Android-only screen, chrome strings (`in_morning`, `in_evening`). `AccessibilityTest` pins them |
| A11Y-AND-05 | Widgets, both flavors | Text is set in dp at min(font scale, 1.3) × its design size: at 200 % system text it is 130 %, and from 1.3 the small widget drops `to …` (ATF TextSizeCheck: dp units at 200 %, captions of 11 to 15 sp "small" at 100 %). The root's description carries the answer | **Open, owner decision** (RM-9, every line whole): raise the cap where a layout has room, or keep it and note it |
| A11Y-AND-06 | WhenBoat widgets | The wave, boat and route-line ImageViews measure 2.2 to 2.8 : 1 in light (ATF ImageContrastCheck) | **Not an issue** (`decorative-image`): `importantForAccessibility="no"`, so 1.4.11 doesn't apply |
| A11Y-AND-07 | Countdown, On my way notifications | ATF on the system templates: `android:id/expand_button_icon` (1.5 and 1.9 : 1), `NotificationProgressBar` class name, the fixed-height `status_bar_latest_event_content` frame | **Not an issue** (`system-template`): SystemUI's layouts as Robolectric draws them, not the app's. Still to check on a device: the small icon and accent colour |
| A11Y-AND-08 | Commute editor | ATF TextContrastCheck on the name field estimated the outline as the text colour | **Not an issue** (`field-outline`); the field's text passes the pixel check |
| A11Y-AND-09 | Commute editor fields, day chips, steppers, off switches (both flavors) | Control outlines were `rule` (1.19 : 1 light, 1.34 dark; WCAG 1.4.11 asks 3 : 1), the contrast audit's finding A | **Fixed**: the derived `control` role (tokens.md, `ink2` mixed toward `bg`, 75 % light, 60 % dark, as the web's `--control`) on the text fields, the day chips, the stepper circles, the off switch's border and Material's `outline`. Measured `PIX Field outline` 3.24 : 1 light, 3.40 dark (WhenBoat). Screenshots with steppers, switches and the commute editor re-recorded |
| A11Y-AND-10 | Main screen's rail, both flavors (track-continuum.md §6) | The pixel check for icon-only controls reads each rail element's 48 dp box, which is mostly the wave (`sea`, 2.84:1 in light), not its glyph | **Not an issue** (`rail-glyph`, noted in the report): the wave is decorative; each glyph is `ink` or `ink2` on `panel` (5.1:1 and up, tokens.md), too small in the box for the swatch to pick |
| A11Y-AND-11 | Main screen with location off (`ends-cannot-be-met`) | The greyed walk, bike and drive are 1.91:1 in light and 2.48:1 in dark; WCAG 1.4.11 asks 3:1 unless a control is inactive, and a tap on these opens the location sheet | **Open**: the grey is the mode picker's ([design/mode-picker.md](design/mode-picker.md#with-location-off)), on every client. TalkBack hears `Needs your location` |

Passed everywhere (no finding): touch targets of 48 dp elsewhere (Compose
widens a small target to 48 dp where nothing overlaps it), every icon button
labelled and decorative icons silent, text contrast (lowest measured: `blue`
on `panel`, 4.70 : 1, `Remind me to leave`; the hidden boarding caption,
`ink2` on `panel`, is 5.08 : 1 light and 6.60 dark, Woodstock 6.06 and 6.64
by tokens), no truncation at 200 %, no progress semantics, the answer one
stop and never live, first at 200 %. **Not verified:** TalkBack itself (what
it speaks, its traversal as opposed to tree order, focus after a sheet),
the increased-contrast themes, the QS tile and shortcuts.

### Accessibility audit (Apple)

Build 4. `AccessibilityAuditTests` (WhenBoat) and
`WoodstockAccessibilityAuditTests` run Xcode's `performAccessibilityAudit`
with every audit type, plus WhenBoat's label checks (no unnamed button, no SF
Symbol name, no image read on its own, no `min`, `·` or short time in a row
or the answer), on every screen in light and dark at the default size and
AX5: `apple/scripts/accessibility-audit.sh` on a new iPhone 17 Pro, deleted
afterwards. Screens: the main screen (location off and on, at the terminal,
boarding, no more boats, advisory), notices, the trip picker, the first-run
ask, Settings and its pages, the reminder sheet and the full timetable;
Woodstock's main screen both ways, Monday, at the dock, the reminder sheet,
Settings, the timetable and the first-run ask. A finding that waits goes in
`A11yFindings.known` as an expected failure under its id; any other issue
fails, unless `A11yFindings.notAnIssue` filters it.

| Id | Where | Finding | Status |
|---|---|---|---|
| A11Y-IOS-01 | Main screen footnote, reminder sheet caption | The footnote was a 14 pt element with actions even without a link; with `© OpenStreetMap contributors` the link was a 14 pt target | **Fixed**: plain static text without a link. With one, the element is at least 44 pt tall (room under the words), and (review) the link's own tap area reaches 14 pt above and below its words (`DotSeparatedText.linkReach`), so a finger gets 44 pt too, not only the audit. Drawing the element's frame past its words over its neighbours instead (no added room) made Xcode's audit time out on the screen every time, so it is not done |
| A11Y-IOS-02 | Settings, `From where you are` | `About this data` was a 15 pt footer link | **Fixed**: a full-height row |
| A11Y-IOS-03 | Every form (Settings and its pages, reminder sheet, trip picker, Woodstock) | Section headers, footers and values in the system secondary label, 3.29:1 on the grouped ground in light | **Fixed**: `ink2` (`wbFormNote`, `WBValueRow`) |
| A11Y-IOS-04 | Settings, trip picker | `Forget my trips`, `Reset WhenBoat`, `Reset Woodstock` in system red, 3.57:1 | **Fixed**: in the tint; the confirmation is the guard (components.md, Settings) |
| A11Y-IOS-05 | Full timetable | The pinned day header was see-through | **Fixed**: opaque `bg`, edge to edge, and (review) 6 pt under its words, so a row's clipped glyphs never touch them |
| A11Y-IOS-06, 07 | Full timetable at AX5 | The title broke as `Timetabl` / `e` beside Done, and the title block held the screen | **Fixed**: the title block scrolls with the list and Done has its own line. Review fix: `Demo timetable` is pinned on Done's line, because the list can open scrolled to a sailing (invariant 6); `expectDemoMarkerPinned` checks it before and after the scroll at every size |
| A11Y-IOS-08 | Advisory banner, notices list, reminder notices (review) | ✕ `Dismiss` was a 32 pt target, which the hitRegion audit doesn't flag | **Fixed**: a 44 pt target that keeps its 32 pt footprint, reaching 6 pt past it on each side |
| A11Y-IOS-09 | Widgets, Live Activity, watch, Siri snippet (review) | The static wave stayed at 70 % under Increase Contrast; the track goes to 100 % | **Fixed**: `WaveFoot` draws `sea` under Increase Contrast |

| Run | Where | Result |
|---|---|---|
| `apple/scripts/accessibility-audit.sh`, both apps, light and dark, default and AX5, after the fixes (A11Y-IOS-01 to 09) | new iPhone 17 Pro simulator, iOS 27.2, deleted afterwards; 2026-12-08 | ✅ 38 of 38 test cases passed (`testLiveActivity` skipped: opt-in), `A11yFindings.known` empty, 418 issues logged, none new. Two pages went unaudited (the audit timed out three times): Woodstock's reminder sheet at AX5, one page near the bottom, light and dark. The same test alone, on a fresh simulator, audited every page (and on the code before the fixes too), so it is the audit's timing late in a long run, not the page |
| The same, on the build 4 integration branch (with Siri phase 1's tip in Settings and the timetable that opens centered on the next boat) | new iPhone 17 Pro simulator, iOS 27.2, deleted afterwards; 2026-12-08 | First run: 30 of 38 passed. Not regressions in the app: `testSettings` (both apps) met the system `SiriTipView` (filtered, above), and `testTimetable` (both) didn't find the title at AX5 because the list now opens centered on the next boat past the title row (the test now scrolls back to the top first, so the audit covers the list from the top as before). Those four tests rerun, light and dark: all passed. Unaudited after a timeout: the reminder sheet at light AX5 (both apps), as in the run above |

**What `notAnIssue` lets through** (each filter sits next to its reason).
Narrowed (2026-12-08):

- `dynamicType`: the wordmark; "partially unsupported" (rows, notices and
  supporting text cap at AX3 by design, toolbar buttons at the system's
  cap); an issue with no element named; and "unsupported" at the default
  size only. A named text that doesn't scale at AX5 now fails.
- `textClipped`: only the texts listed in `A11yFindings.drawnWhole`, each
  checked drawn whole on this run's screenshots (labels longer than their
  visible text, wrapping rows, the timetable title's small shrink). Any other
  named clipped text fails.
- `Close` / `Done` contrast: the system's glass toolbar button only
  (`XCUIElement.ElementType.button`).
- Settings' `SiriTipView` (Siri phase 1, met in the build 4 integration):
  its ✕ (`xmark`, `Close`, an 11 pt hit area) and its phrase's
  `textClipped` (drawn whole, wrapping at AX5). App Intents draws the tip;
  the app can't size it, and `Siri & Shortcuts` stays below it.
- Contrast of text under the glass tab bar, on the main screen and Settings:
  the audit samples the bar's blur. The issue is held. After the pages, the test
  scrolls from the top again in short steps, auditing contrast alone, until
  the same text passes clear of the bar. One still held at the end fails the
  run, and a step the audit timed out on clears nothing.
- The status bar and home indicator bounds are an iPhone 17 Pro's
  (`A11yFindings.screen`); `a11yLaunch` now fails on any other screen size.

Still a known gap: `contrast` and `textClipped` issues for which the audit
names no element (about 45 per full run). The screens' text pairs are
token pairs measured at AA, but these issues are not examined one by one.

**Open on every client** (not Apple-only; each needs fixture wording first,
in `service/fixtures/build.mjs`, then Apple, Android and the web together):

- **A11Y-ALL-01** (Android's A11Y-AND-02): every ✕ reads `Dismiss`
  (`labels.dismiss`, Apple's `Advisories.dismiss`, the web's), so two
  notices are two identical buttons.
- **A11Y-ALL-02** (Android's A11Y-AND-03): a timetable row's spoken label
  (`row.spokenLabel`, Apple's `Rows.swift`, the web's row) has no day, so the
  same sailing on different days reads identically under its day heading.

### Accessibility audit (web)

Build 4. `web/e2e/a11y.spec.ts`: axe (WCAG 2.0 to 2.2 AA and best practice,
serious and critical fail) on the board, Settings and the reminder sheet in
all four token sets (light, dark and both increased-contrast sets), the
location ask and estimate, a first visit, a migrated rider's Settings, the
legal pages; keyboard only; 200 % zoom and 32 px text at 390 px with no
horizontal scroll; RTL. New in build 4: `field and stepper outlines reach
3:1 against the sheet` measures each outlined control's painted border in
all four sets (axe doesn't check non-text contrast; it failed on the old
`rule` outlines, 1.19:1). Fixed: fields, the time select, picker faces and
stepper circles use `--control`.

| Run | Where | Result |
|---|---|---|
| `verify.sh web` after the fixes: lint, astro check, unit + golden fixtures, build, Playwright e2e (axe in all four looks, the 3:1 outline check), the screenshots project, `test:site` | dev machine (Chromium), 2026-12-08 | ✅ e2e 235 passed, screenshots project 48, site 79. No new axe finding; nothing in the web changed in the review |

## Woodstock by WhenBoat

The water-shuttle variant ([design/woodstock.md](design/woodstock.md)),
built 2026-12-06: the Apple targets `Woodstock` and `WoodstockWidgets`, and
the Android flavor `woodstock`. Each platform had two rounds; the second
fixed what checks of the first found. It adds no fixture and no engine rule, so the shared fixture runs
above cover its answers; the fixtures stayed in sync throughout
(`node service/fixtures/build.mjs --check`). After the Woodstock docs
changed, `verify.sh fixtures service web` passed again at 08:42 (fixtures
in sync; service 274; web 432 unit and fixture tests, 108 board e2e
including the privacy check that reads the inventory, 44 site tests).
Details:
[platforms/apple.md](platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant),
[platforms/android.md](platforms/android.md#woodstock-by-whenboat-the-woodstock-flavor).

**Icons.** `make assets` generates Woodstock's icons from
`web/brand/woodstock-harbor.svg`. Run twice after the change, WhenBoat's 42
generated files stayed byte-identical (SHA-256); `actool` compiled the
Woodstock catalog for iPhone and iPad (iOS 18) with no warnings; `aapt2`
36.1.0 compiled the 5 flavor resources; the 1024 render matches the
study's icon panel. ✅ dev machine.

**Apple** (iPhone 17 simulators, iOS 27.2, and an iPad Pro 13" (M5)):

| Check | Where | Result |
|---|---|---|
| `verify.sh apple` with the `build Woodstock (iOS)`, `build WhenBoatUITests` and `build WoodstockUITests` steps | dev machine, round 2; again after the fixes, 2026-12-06 09:22; again at 09:43 after Monday's layout | ✅ 9 of 9 each time |
| `WoodstockTests` (10, in WhenBoatKit): the fixed pair's shaping and Reset, minutes per dock, WhenBoat's settings encoding unchanged, the demo shuttle (no Monday, 7-minute ride) and the bay demo unchanged, the study's answers (`Leave by 5:16 · 5:26 ferry`, `Next option: leave 5:38`, Monday `No boats today`), WhenBoat's colour roles equal its old tokens, Harbor-night contrast (text ≥ 4.5:1 in all four sets, sea ≥ 3:1), a direction shown for a moment uses its own dock's minutes; since the review, a timetable without the shuttle's docks gives no answer through `ClockState.make(…, only:)` in either way, for a tapped alert or another route, while WhenBoat (`only: nil`) keeps the shared fallback (`neverAnotherRouteWhenTheTimetableLacksTheShuttle`) | dev machine, 2026-12-06 09:10 | ✅ |
| `apple/scripts/woodstock-acceptance.sh`, `WoodstockFlowTests` on a new simulator: the switch changes the answer and survives a relaunch, its segments' accessibility frames sit on the switch; AX5 stacks the halves; an alert for the other direction (8 min to Alameda Landing, 20 to Jack London Square) shows `Leave by 5:15 PM for the 5:37 PM ferry` and `20 min to the dock + 2 min margin`, and tapping the remembered half goes back; a horn alert from the panel (`Reminder set · 5:16 PM`, the row's bell, then removed) | dev machine, 2026-12-06 08:25 | ✅ 4 of 4. The OS queue: one request `sfbay\|2026-12-08\|20261102_20270228_oas_twt_oas_37\|alameda-bohol-circle` at `2026-12-09T01:16:00Z`, `horn.caf`, time-sensitive, then none after Remove reminder |
| Fixes, `apple/scripts/woodstock-acceptance.sh` on a new simulator: `WoodstockFlowTests` 6 of 6, with two new tests. `testATimetableWithoutTheShuttleShowsNoOtherRoute` (Debug `-WBDemo YES -WBDemoNetwork bay`, the demo bay without the shuttle): `Getting the timetable…` under `Towards Oakland`, then `Towards Alameda`, with no `San Francisco`, `Alameda Seaplane`, `Leave by`, `min to the dock` or `Remind me to leave`. `testDeniedNotificationsRowFollowsIOSSettings`: `Don’t Allow` in context, the Settings sheet's `Notifications are off for Woodstock, so your leave alerts can't sound.`, `Turn on notifications`, then `Allow Notifications` on, off and on in iOS Settings; back in Woodstock each time the sheet is still open and the row goes, comes back and goes | dev machine, 2026-12-06 09:18 | ✅ 6 of 6; the horn test after it still arms one `horn.caf` request at `2026-12-09T01:16:00Z`. The same run with both fixes taken out (09:22): those two fail (`the empty panel`; `turned on: the row goes without closing the sheet`) and the other four pass. On the just-booted simulator iOS Settings opened at its root rather than Woodstock's notification page, so the test goes Apps › Woodstock › Notifications when it has to; where the button lands on hardware isn't checked. The widget's empty state without the shuttle is covered by the unit test only |
| After Monday's layout, `apple/scripts/woodstock-acceptance.sh` on a new simulator: `WoodstockFlowTests` 7 of 7, with `testMondayShowsNoRowsAndNoRemindAction` new | dev machine, 2026-12-06 09:43–09:46 | ✅ 7 of 7; the OS queue: one `horn.caf` request at `2026-12-09T01:16:00Z` while armed, then none |
| Branch `store-app-fixes`, after its review: `apple/scripts/woodstock-acceptance.sh` on a new simulator, clock pinned to Tue 2026-12-08 5:04 PM on 2026-12-09 (a day already past: the alert's request moves by `AppConfig.alertShift`); `testDeniedNotificationsRowFollowsIOSSettings` now scrolls Settings to the Leave alerts row, which sits past the first screen since the location rows | dev machine, iPhone 17 (iOS 27.2), 2026-12-09 | ✅ `WoodstockFlowTests` 12 of 12; the OS queue: one `horn.caf` request at `2026-12-09T01:16:00Z` (the app's clock) while armed, its body `Leave now for the 5:26 PM ferry from Alameda Landing to Jack London Square.`, then none. Before the shift every alert test pinned to Dec 7 or 8 failed with `The system didn't keep the alert`. Also `ReminderAcceptanceTests` on a new simulator: `testThePanelSaysReminderSetForItsOwnSailing` ✅; `testArmThe520WithHornAtExactly500` now gets past every OS-accepted step (5:00 PM, moved to 4:57 PM, re-armed) but ❌ at the cancellation notice (the 5:20 shows `cancelled`, the request and the bell are gone, no `was cancelled, so its reminder was removed` notice): **not diagnosed**; the step had not run since the pinned day passed |
| Real delivery: a demo 8:16 AM sailing armed on the real clock | simulator, 2026-12-06 08:06 | ✅ delivered at 08:06:00, time-sensitive, `horn.caf`, a banner from `Woodstock`: `Time to leave for the ferry` / `Leave now for the 8:16 AM ferry from Alameda Bohol Circle to Jack London Water Shuttle.` The sound itself wasn't heard |
| Engine strings: Woodstock and WhenBoat on the same pair at 10 + 5 min, compared through the accessibility tree at 7 instants × 2 directions (Tue 5:04 PM, Tue 5:10:30 PM `Leave now`, Tue 5:00 AM, Tue 11:30 PM, Mon 9:12 AM, Sun 8:00 AM, Sat 9:50 PM) | simulator | ✅ 14 of 14: every answer, headline, detail, next line, `rowDay` and row label identical; only WhenBoat's own chrome differs |
| Monday on the real bundled timetable, Mon 2026-12-07 9:12 AM (10 + 5) | simulator | ✅ `No boats today` / `Next: tomorrow 7:20 AM ferry · leave by 7:05 AM` (Towards Alameda: 7:31 / 7:16), as in WhenBoat |
| Monday as in study D: on `noServiceToday` no rows and no `Remind me to leave`, 30 pt between the panel's words and the wave, `Full timetable ›` 6 pt under the panel; the switch, route and footer stay. UI test `testMondayShowsNoRowsAndNoRemindAction` (Mon 9:12 AM, 8 + 2, real bundled timetable): no row buttons, no remind action, `Full timetable` present and exactly 30 + 34 + 6 pt below the words, and the timetable it opens lists Tuesday's 7:20. `testSwitchChangesTheAnswerAndIsRemembered` now also checks Tuesday's three rows and its remind action | new iPhone 17 simulator, 2026-12-06 09:38 | ✅ 2 of 2. With the quiet layout taken out (`isQuiet` false) the Monday test fails: `no rows on a day with no boats` (3, not 0). `monday-no-service.png` and `-dark` recaptured (9:12, 8 + 2) and compared by eye with the study's Monday panel: same order and spacing, no rows; the Tuesday screen is pixel-identical to `main-light.png`. iPad Pro 13" (M5): the answer column has the 30 pt panel and no remind action, the timetable column stays (seen, not saved) |
| Study D (signed simulator builds): colours sampled in light, dark and both increased-contrast sets | iPhone 17, iPad Pro 13" | ✅ every token exact, including the light number in ink `#0B1626` and the boat's ink edge; captures pixel-identical to `ios/main-light.png` and `main-dark.png`. Gaps: no ride line, Monday's rows |
| Kept apart from WhenBoat: App Groups `group.com.whenboat.woodstock` vs `group.com.whenboat.shared` in the signed entitlements, separate OS notification queues, background task `com.whenboat.woodstock.refresh`, no URL types or associated domains, widget kind `WoodstockLeave`; with both apps' small widgets on one Home Screen, each opens its own app; no `Show on Lock Screen` in Woodstock | simulator | ✅ |
| Widgets: small and medium added through the gallery (`SurfaceScreenshots/testAddWidget`, `TEST_RUNNER_WB_WIDGET_APP=Woodstock`); the small one's caption follows the app's direction | simulator | ✅ the same dark set on light and dark Home Screens. The dark `panel` draws as a lighter gradient (`#2E3F51`→`#203046`), probably iOS 27's widget material; not investigated |
| Lock Screen: `LockScreenWidget` placed the rectangular accessory | new iPhone 17 simulator, 2026-12-06 08:20 | ✅ `Leave 5:16` / `5:26 ferry` / `Demo timetable`; the gallery offers the circular one (`LEAVE 5:16 DEMO`). No test places the inline one |
| Accessibility (XCUITest dumps): one segmented control, the chosen half `Selected`, segments 181 × 44 on the 370 × 44 switch (12 of 12 dumps; 98 pt tall over the route before the round-2 fix); at AX5 the stacked halves are the elements (370 × 46.7 each); the route is one element with the official names (`From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, Jack London Square Water Shuttle Dock`); the masthead one heading, `Woodstock by WhenBoat` | simulator | ✅ VoiceOver's speech not checked |
| Settings and About: `Time to Alameda Landing` and `Time to Jack London Square` (kept per dock), Margin, `Sound, Boat horn`, `Preview boat horn`, Privacy, `Woodstock by WhenBoat, 1.0.0`, `Timetable data from San Francisco Bay Ferry. Not affiliated with San Francisco Bay Ferry.`, Terms, `Licenses & data sources`, Support, `Reset Woodstock` | simulator | ✅ |
| Advisory banners: demo notices on route 77075 (`-WBDemoAdvisory YES\|noService`), and in non-demo runs an owner advisory on route 77075 served by the local API (`localhost:8787`) | simulator (author, verifier) | ✅ a banner above the answer, the answer unchanged |
| WhenBoat unchanged: screens built from HEAD (`git archive`) and from this tree, 12 captures (main light, dark, 24 h, AX5, timetable, settings, reminder sheet, two advisory states, the shuttle pair, its Monday); `ReminderAcceptanceTests/testArmThe520WithHornAtExactly500` | simulators; main light again after round 2 | ✅ pixel-identical except the sheets' toolbar glass, which differs between two captures of one build too; 0 differing pixels for main light after round 2 |

Found in the first checks and fixed, each now with a test
that fails on the old code: after arming the answer's own sailing, the
panel kept `Remind me to leave` in **both apps** (the split-out panel read
the scheduler, which SwiftUI can't observe; now `AppModel.armedReminders`,
`ReminderAcceptanceTests/testThePanelSaysReminderSetForItsOwnSailing`);
after a tapped alert showed the other direction, tapping the remembered
half did nothing (`endingTransient`; the same fix covers WhenBoat's route
picker and `Back to my commute`); that direction used the remembered
direction's dock minutes, which isn't conservative (`FixedPair.showing`);
the segments' accessibility frames covered the route. `WoodstockFlowTests`
now clears any alert left armed, so a failed run can't make the next pass.

Found in a later review and fixed on Apple, each with a test that
fails without the fix: a timetable without the shuttle's docks (a
suspension retires them) made the app and widget show the catalog's first
route (in the demo bay, San Francisco → Alameda Seaplane) with Alameda
Landing's minutes under `Towards Oakland`, and let an alert be armed for
that boat; now both compute with `ClockState.make(…, only: fixedPair)` and
show their empty state, as Android does. And the Settings sheet's
`Notifications are off for Woodstock` row was read once when the sheet
appeared, so it stayed wrong after the rider changed the permission in iOS
Settings with the sheet open; now it is read each time the scene becomes
active.

**Android** (macOS arm64; emulator-5562, AVD `whenboat-qa-1`, API 36 and
36.1):

| Check | Where | Result |
|---|---|---|
| `verify.sh android`: spotless/ktlint + detekt, `:core:test`, WhenBoat unit + screenshots, Woodstock unit + screenshots, Android Lint (both flavors), both debug APKs | dev machine, round 2; again after the Monday change, 2026-12-06 09:32; again at 09:53 after the review's Monday tests | ✅ all six each time; round 2: Woodstock 58 JVM tests (WoodstockModelTest 20, WoodstockSurfacesTest 9, WoodstockScreenshotTest 29 goldens), WhenBoat 199; after the Monday change: Woodstock 60 (WoodstockScreenshotTest 31), WhenBoat 202; at 09:53: Woodstock 62 (WoodstockScreenshotTest 33), WhenBoat 204 (`NoBoatsTodayPanelTest` 2); `git status android/app/src/test/screenshots` empty each time |
| WhenBoat unchanged: its existing tests and goldens pass unmodified; all 33 goldens re-recorded after the change are byte-identical (SHA-1) to a re-record before it; merged debug and release manifests identical | dev machine | ✅ (`advisory_list.png` re-records differently from the committed file on this machine before and after; it verifies within the 1 % threshold) |
| Demo, Tue 5:04 PM, light and dark: `Leave here in 12 min`, `Leave by 5:16 · 5:26 ferry`, rows 5:26 / 5:48 / 6:10; Mon 9:12 AM `No boats today`, `Next: tomorrow 7:10 AM ferry · leave by 7:00 AM`; `Towards Alameda` switches route, answer and footer and survives a force-stop; 200 % stacks the switch, puts the panel first and breaks the footer at its dot | emulator | ✅ `docs/screenshots/woodstock/android/` |
| Monday as the study: on the engine's `noServiceToday` no rows and no `Remind me to leave` (neither the action nor the panel's tap), 30 dp from the words to the wave, `Full timetable ›` right under the panel, in both layouts (route first; answer first at large text or in a short window); WhenBoat unchanged (`AnswerPanel`'s `quietWithoutService` is off unless Woodstock passes it) | emulator-5562 (`whenboat-qa-1`, API 36), JVM | ✅ demo Mon 9:12 AM `Towards Oakland` ([main-monday-no-service.png](screenshots/woodstock/android/main-monday-no-service.png)), compared by eye with `d-harbor-night-3.png`: same structure and spacing; differences are the demo's 7:10 (the study's 7:20), no `7 min ride`, the footer's `· Demo timetable`, and the detail wrapping between words where woodstock.md (shared `DotSeparatedText`) and Apple break it at its dot (an older Android gap in both flavors, not changed here: docs/platforms/android.md, Differences from the design doc). uiautomator: the panel node is `clickable=false`; the wave's box starts 79 px (30 dp) under it. JVM: `mondayShowsNoRowsAndNoRemindAction`, `mondayIsQuietWhenLargeTextPutsTheAnswerFirst` and `mondayIsQuietWhenAShortWindowPutsTheAnswerFirst` (no rows, no remind text or click label, a panel without a click, `Full timetable`, and the words 30 ± 0.25 dp above the wave's box, which the 1 %-threshold goldens can't see); `tuesdayHasRowsAndTheRemindAction` is the control; WhenBoat's `NoBoatsTodayPanelTest` (2) pins its no-service panel (tap, action between the words and the wave, rows). In a scratch copy each fails with its part taken out: flag off in both calls or rows always shown (the three Monday tests and both goldens), the old 20 dp (the three, `actual <29.0>`; goldens pass), flag off in the answer-first call only (both answer-first tests), `quiet` without the day check (the control), WhenBoat's default on (both). Only `main_monday_no_service` and `…_dark` re-recorded; WhenBoat's goldens unchanged. Open for the owner: a reminder armed for tomorrow's boat isn't shown on Monday's main screen (only in `Full timetable`) |
| Leave alert on the live bundled timetable: set for 7:21 AM | emulator | ✅ posted at 7:21 on `leave_alerts`, sound `raw/whenboat_horn`, accent `#4A78B8`, `Time to leave for the ferry` / `Leave now for the 7:42 AM ferry from Alameda Bohol Circle to Jack London Water Shuttle.`; only the two leave-alert channels exist and no countdown was posted. The sound wasn't heard |
| Only the shuttle (round 2): `woodstock://board` and `https://whenboat.com/board` for another pair, and `woodstock://commute/evening`, change nothing; a stored other pair starts on `Towards Oakland`. WoodstockSurfacesTest (Robolectric, Woodstock's merged manifest): no `whenboat://`, https or `woodstock://` filter, launcher only, no shortcuts, tile or Live Update permission | emulator, JVM | ✅ |
| Widget: added from the Pixel launcher's picker at 2 × 2 and 4 × 2; dark in night mode too; a tap opens Woodstock; `No boats today` after a leave state is `ink`, not yellow (round-2 fix, `widgetHeadlineIsYellowOnlyForTheLeaveTime`) | emulator, JVM | ✅ |
| WhenBoat's medium widget after `Set up your commute` (fix): the caption-less route's 8 dp gap above the TO name is set back to 0 on every update, so once a commute is set `Alameda Seaplane` sits under `TO` as before Woodstock (`WidgetRouteGapTest`, 2: reapplies one state onto another's views; both fail without the fix) | emulator-5564 (API 36, Pixel launcher), JVM | ✅ widened to 4 × 2 on `Set up your commute`, then the demo commute: the widget is pixel-identical to the same widget inflated afresh after a launcher restart |
| TalkBack 16.0.0, explore by touch | emulator, round 2 | ✅ masthead `Woodstock by WhenBoat`, `Heading`; the chosen half `selected`, `Towards Oakland`, `Tab`, `1 of 2`; the other `Towards Alameda`, `Tab`, `2 of 2`, `Double-tap to activate`; the route with the official names; double-tap switches. The route's live region isn't announced after a switch (read when focused) |
| Advisory on route 77075 as a banner only, the answer unchanged | JVM (WoodstockModelTest) | ✅; not from a served `/alerts` on the emulator |
| Release APKs (R8, resource shrinking, lint vital) | dev machine | built, not run |

**Not verified for Woodstock yet:** anything on hardware (the horn heard,
locked, silent, Focus; VoiceOver's speech; TalkBack on a phone); the Lock
Screen inline accessory; Android 10–11 widget sizing; a release build on a
device; a signed device build (the App IDs aren't registered); CI. The
ride line isn't built (it waits on an engine label in `service/fixtures`).

## Service

| Check | Where | Result |
|---|---|---|
| `verify.sh service`: ESLint + Prettier, typecheck, 274 tests in 13 files (unit, contract and inside workerd) | macOS dev machine, 2026-12-06 06:12 | ✅ |
| Stay-aboard through trips (importer 3): the `stay-aboard` family (`config` exact; the `import` with every day's trip order and the through trips compared field for field, with no `stopSequence`; both positives, none of the 9 negatives; the 4 `realtime` cases through `pollRealtime` and a fake 511, `after` chains replayed); hand-written: recovering A, B and the visits from a day file alone, the version hash, a colliding id, the layover measure, sort order, `observedAt`, untimed stops, an update naming a through trip counted as unknown, visit alignment on a revisited terminal, a kept through-trip cancellation surviving a duplicate feed; `/days`, `/terminals` and `/departures` with through trips (SF → Oakland, Pier 41 → Oakland, Main Street → Oakland) against the contract | macOS dev machine, 2026-12-06 | ✅ 14 of 18 first-round mutants failed a test, the other 4 are pinned now, and all 12 second-round mutants failed |
| Stay-aboard on the real feed (scratch runs on a saved copy of the live ZIP, nothing committed): imported with the real sfbay junction and with none, then every pair's sailings diffed on every covered date. Only San Francisco → Oakland gains: 13 boats on each of 17 Saturdays, 17 Sundays and Fri 2026-11-27 (the feed runs the weekend service that day), 455 rows; 0 feed trips changed, the same (no) warnings, 0 rows repeating a pair A or B serves. Sat 2026-12-12 goes from 1 row (10:15 PM) to 14: 9:20, 10:35, 11:30, 12:50, 1:45, 2:10, 2:30, 3:30, 4:30, 5:00, 5:50, 7:10 and 8:30, each 35 min to Oakland, then the 10:15 PM direct trip. Reproduced independently with a separate script over the raw GTFS tables (no repo code) and end to end through the API and realtime | dev machine, 2026-12-06 | ✅; the 13 times were not compared with the operator's published table in this run (sfbayferry.com answered 403 to the automated fetch); they were later the same day, in a browser: row for row ([data-pipeline.md](data-pipeline.md#stay-aboard-through-trips)) |
| Per-pair date status on `/departures`: the boards cases (9 then, 12 now), 4 more board unit tests (all sailings cancelled keeps `service`, also with realtime unavailable; one-way days; pickup or drop-off doesn't matter; an uncovered date with its day file stays `notCovered`) and 3 `/departures` tests through the real poller and handler (statuses per pair while day files keep the region's; all four SF → Harbor Bay sailings cancelled stays `service` through a 511 outage; a fresh earlier estimate delivered as is and replaced by the next feed). Each was failed by a matching mutant | macOS dev machine, 2026-12-06 | ✅ |
| Local API (`npm run demo:seed`, `npm run dev` on :8787, curl): SF → Harbor Bay Fri–Mon Dec 11–14 `service` (4), `noService`, `noService`, `service` (4); 2027-10-29 … 11-02 `service`, `noService`, `noService`, `notCovered`, `notCovered`; `/days/2026-12-12` stays `service` with 24 trips; `from=to` is 400 | dev machine, 2026-12-06 | ✅ |
| The previous bundled snapshot (`sb-2026-12-04-dbd47722`, importer 2) through the service's board builder: the water shuttle is `noService` on Mon Dec 7 while the region runs boats; SF → Seaplane and SF → Harbor Bay are `noService` on weekends; SF → Seaplane from 2027-03-01 is `notCovered` | dev machine, 2026-12-06 | ✅ |
| Real-feed smoke (`npm run test:feed`): live SF Bay Ferry GTFS imported, weekday and weekend boards non-empty, 304 on refetch, and now the through trips: none repeats a row A or B serves, every one traced back to its parts, counts per pair recorded (`.data/feed-smoke/provenance.json`) | dev machine, 2026-12-06 06:03 | ✅ version `sb-2026-12-04-e226a46c`, coverage 2026-11-02 → 2027-03-01, 11 terminals, 119 day files, no warnings, `stayAboard` {San Francisco → Oakland: 455} |
| Bundled snapshots rebuilt (`npm run bundle`, 06:01) with importer 3 | dev machine, 2026-12-06 | All four copies (`apple/WhenBoat`, `apple/WhenBoatWatch`, `android`, `web/public/data`) are `sb-2026-12-04-e226a46c`, 86 days 2026-12-05 → 2027-03-01, the same sha256 (checked 06:15); `bundle.test.ts` passes inside the 274. The bundle step's diff against the old snapshot: only San Francisco → Oakland changes (1 → 14 rows on 26 weekend dates), no status or feed-trip changes |
| Golden Gate Ferry turned on in the config; bundled snapshots rebuilt with both operators (`make bundle-timetable`, 07:59) | dev machine, 2026-12-07 | All four copies are `sfbay-0e64bb2d`, 344,645 B deflated (was 309,951), 85 days 2026-12-06 → 2027-03-01, the same sha256 (`2361f889…`). `verify.sh all` (CI=1): fixtures; web lint, check, 1,569 unit, build, 211 e2e, 46 in the screenshots project, 68 for whenboat.com; service lint, typecheck, 550 tests (with the District's real ZIP for `golden-gate-feed.test.ts`); Apple lint, WhenBoatKit's tests, six builds; Android lint, core, both flavors' unit and screenshot tests, Android Lint, both APKs: all ok. `RoutePickerTests` (UI, 2 tests) passed on a new iPhone 17 simulator, iOS 27.2. TestFlight beta 2's engine (commit `f275ace`) and today's were run side by side on the 07:23 build of this snapshot, which differs only in `feedVersion` ([data-pipeline.md](data-pipeline.md), "Before production", item 1). Not run: the two-operator import against a real bucket, `import --add-sources` over S3, and the hold through the Actions workflow (unit tests on a memory store only). Nothing deployed, nothing published |
| Local preview: `demo:seed` + `dev`, every endpoint, 400/404/304, telemetry 204 | dev machine | ✅ |
| Import measured: Node 22–44 ms wall, 28–89 ms CPU; workerd 18–37 ms | dev machine | Exceeds the Free plan's 10 ms CPU, so import runs in GitHub Actions |
| Advisory CLI: validation, the CLI helpers and a directory store; the wrangler-backed store's bucket names and exit codes | dev machine (unit tests) | ✅; never run against staging or production R2 |
| API rate limit and basemap range cache: unit tests (429 on every route over the allowance and against the contract, cache hits never counted; bad parameters, unknown routes, preflight, invalid or oversized telemetry, `Sec-GPC` telemetry and a malformed basemap `Range` never counted; the key per IPv4 and IPv6 /64, no limit without `CF-Connecting-IP` or for WhenBoat's own zones' Workers, other zones' Workers keyed by zone, a failing limiter lets requests through, a cached range answered as a 206 without storage; a whole file kept and answered as a 200; HEAD, 416 and files over 8 MiB never kept); workerd (the `API_LIMIT` binding admits a client, a range kept in the real Cache API comes back as a 206); `wrangler deploy --dry-run` lists `API_LIMIT` for local, staging and production; `npm run lint`, `typecheck`, `npm test` | cloud container, 2026-12-20 | ✅ 643 passed, 4 skipped. Not run on Cloudflare: a deployed Worker reaching its limit, and the zone rule ([operations.md](operations.md#abuse-and-rate-limits)) |
| The router ([domain/travel-router.md](domain/travel-router.md)): `router.test.ts` (the point grammar, the route requests per mode and direction, a shared terminal's gates, reading answers, `/travel` over a fake router against the contract: nothing kept, rate limit, 400, 404, 413, a drive over a toll bridge, `not_covered`, 503, both limits, nothing of a question logged; the day's count; the deployment config) and `test/router/router.test.ts` in workerd (no question past the day's allowance reaches the container). `npm run router:check` against the image on Linux, held to 1 GiB and a quarter of a CPU | cloud container and staging, 2026-12-28 | ✅ 42 tests. The check: every terminal answers a walk from each point; 12 lines to look at, all explained by the map: a point on a San Francisco pier and one on a Sausalito dock that only a walk reaches (8), and rides between Alameda and Oakland that go around by the bridges where the walk uses the tube (4). No path between Tiburon or San Francisco and Angel Island, where every way takes a ferry. The image is 947 MB; it answered 0.7 s after starting, the check took 15 s, a 100 km ride up to 2.9 s, and it held 178 MiB. On staging (2026-12-28, `basic`): a start took 1.9 and 2.5 s, and 15.6 s for the first question after a new image; a new question 0.13 to 0.6 s, and 1.3 to 3.1 s where the walk and the ride go around the Bay (Treasure Island to San Francisco); a cached one 0.03 to 0.06 s; the container stopped about two minutes after the last question; memory peaked at 680 MB; logged URLs had no query string. The limit per client, from one address: a burst of 60 new questions in 6 s all passed, 46 of the next 120 in 6.5 s got the 429, cached answers never did, and new questions passed again after 65 s. **Not run:** the daily cap on Cloudflare. The automated tests run the Durable Object without a container, so only its daily limit (`test/router/`). |
| Address search ([domain/address-search.md](domain/address-search.md)): `search.test.ts` (words, questions, rows from map features and lists, a crowded index part, what is found, `/search` against the contract: nothing cached, logged or repeated, 400, 404, 405, 413, 429, 503, a newer index taken after ten minutes); the whole Bay's index built and asked 2,000 business addresses, 2,000 listed addresses and 56 places; `wrangler dev` with the index in local R2 | cloud container, 2026-12-30 | ✅ 25 tests. Business addresses: 90% the exact number within 200 m, 5% the nearest, 3% within 500 m. Places: 54 of 56 first, all in the list. A letter typed took 1.5 ms to answer (median) and 9 ms at most, reading 31 kB in five or six ranges. **Not run:** on Cloudflare, where each range read adds its own delay. |

## Web

| Check | Where | Result |
|---|---|---|
| **A time that can't be met, said in words** ([design/arrive-by.md](design/arrive-by.md)): `Can't make 5:30 PM` with the soonest arrival, AM or PM and the day in the form, a time tomorrow once tonight's boats are gone, and the time kept when only FROM changes. `verify.sh` for flows, fixtures, web, Android and Apple; `EndsTests` on new iPhone 17 and iPad Pro 13" simulators, light and dark; the demo on a new API 36 emulator at 4:48 PM and 10:12 PM, and at 200 % text | dev machine, 2026-12-29 | ✅ all ok; `EndsTests` 64 of 64. Not checked: a real phone, VoiceOver and TalkBack by ear, an open iPhone Duo, and the Mac app on screen (it builds) |
| **Both ends of the trip, web** ([design/arrive-by.md](design/arrive-by.md)): `e2e/ends.spec.ts`, `e2e/untimed.spec.ts` and the specs the new route block changed, `test/ends.test.ts`, `test/arrive.test.ts` | dev machine (Chromium), 2026-12-28 | ✅ e2e 426 passed, vitest 5,158 passed, service 1,114 passed. Pictures in `docs/screenshots/web/arrive-by-*.png`. Not checked: Safari and Firefox, a screen reader, the pin map on the live basemap, and the translations by native speakers |
| **Both ends of the trip, Apple** ([design/arrive-by.md](design/arrive-by.md), [platforms/apple.md](platforms/apple.md#both-ends-of-the-trip)): `apple/scripts/ends-screenshots.sh` (`EndsTests`, new iPhone 17 and iPad Pro 13" simulators, iOS 27.2, light and dark), the main-screen UI tests, WhenBoat's accessibility audit of the main screen, pickers, reminder sheet and timetable, Woodstock's UI tests, and `swift test`; `EndsTests` again on 2026-12-28, there and on an open iPhone Duo simulator | dev machine, 2026-12-27 and 2026-12-28 | ✅ `EndsTests` 40 of 40 (one iPad tap missed while the sheet scrolled, and passed on new simulators), WhenBoatKit 914 passed. On the Duo held upright the 8 tests of the time passed; on its side the 3 tests that set a time failed, because their swipes don't scroll the sheet there. By hand it scrolls to − and + with one swipe. Pictures in `docs/screenshots/ios/arrive-by-*.png` and `docs/screenshots/ipad/arrive-by-*.png`. Not checked: a real iPhone or iPad, VoiceOver on a device, and the Mac's running window (it builds). Known failures without this change too: `testNearYouListsTheClosestTerminalsFirst`, Woodstock's audit `testSettings` (`Follow the time` clipped), and on iPad `testLocationOnLeavesFromHere` and `testARowTapScrollsThePanelIntoView` |
| **Both ends of the trip, Android** ([design/arrive-by.md](design/arrive-by.md), [platforms/android.md](platforms/android.md#both-ends-of-the-trip)): every unit suite, all Roborazzi goldens, the accessibility audit, spotless, detekt and Android Lint; then the demo on a new API 36 emulator, with the pin on the live basemap | dev machine, 2026-12-27 | ✅ `:core` 2,943, WhenBoat 1,158 (both on 2026-12-28), Woodstock 146, Quest 11 passed; no earlier golden changed. On the emulator: a tap and a drag move the pin, both sheets, a time that can't be met, a tapped boat and the way back, a restart keeps it all, airplane mode, light, dark and 200 % text. Pictures in `docs/screenshots/android/arrive-by-*.png`. Not checked: a real phone, TalkBack, the system's location ask from `Where you are now`, a tablet, and a Quest headset |
| **Location off, web**: `e2e/untimed.spec.ts` and the specs it changed, and vitest | cloud container (Chromium), 2026-12-22 | ✅ vitest 4,466 passed. The full e2e run had 21 failures, all from specs that assumed the old default time; each spec passes since the fix |
| `verify.sh web`: ESLint + Prettier (including the legal pages), `astro check` (board and site), vitest (418), build (board and site), Playwright e2e (108), and now, as in CI, the whenboat.com site tests (44) | dev machine (Chromium), 2026-12-06 06:13, on the rebuilt importer-3 snapshot | ✅ all ok |
| The 108 e2e tests cover axe (no serious or critical issues), keyboard use, 200 % zoom, RTL, 24 h, offline, ETag, no route counts in v1 (no request even with an earlier build's "on", no switch, GPC harmless), every network call against [privacy/inventory.md](privacy/inventory.md), an alert at exactly 17:00, per-pair status and the timetable's date lines, and reconcile: a 5:17 estimate moves the 5:00 alert to 4:57 and it sounds at 16:57:00, once; a deadline pulled into the past sounds it now, once; the same data again adds nothing; a cancellation after it sounded shows the removal message with `Use the … ferry` offers; a sounded or late notice and the "Leave now" tab title end when the boat goes (17:20:00, or a fresh 5:17 estimate), on the alert's own timer; a sheet open on a sailing a new timetable drops offers what the notice offers; a late alert (17:03 after a hidden tab) shows its own words with no horn and one notification; a new timetable that renames the 5:20's trip re-keys the alert silently (the open sheet follows it and keeps its confirmation), and a sheet open on the unarmed 5:20 follows the rename and arms the renamed boat. The reconcile and notice-ending tests each fail with the old code. | dev machine (Chromium), 2026-12-06 | ✅ |
| No route counts in v1 (`TELEMETRY_AVAILABLE` off): vitest pins the flag, the `wb:prefs` schema 3 migration (an earlier "on" becomes off), reset writing nothing back and the opt-in rules behind the flag; e2e (`data.spec.ts`, `privacy.spec.ts`): no `POST` or `OPTIONS /v1/telemetry` with an earlier build's "on", an earlier build's `wb:telemetry` removed on load, no switch, GPC note or route-count words in Settings (with GPC on), reset then reopen sends nothing; the Privacy link moved to About (`board.spec.ts`) | dev machine (Chromium), 2026-12-06 | ✅ (`verify.sh fixtures web service`: web e2e 113 and site 61 passed; the web lint and `test/engine.test.ts` `here-*` failures and the service Prettier warnings were in other engine and routing work in progress then, not these files) |
| Re-key and delivery corners the fixtures don't pin (above), 7 engine tests, plus the client's engine-words-over-saved-words delivery check | dev machine, 2026-12-06 05:25 | ✅ each matching wrong implementation fails them (a re-key without the date check or the service date, `rekey` null on `departed` or at delivery, a null body whenever the board doesn't list the sailing, the saved body always) |
| whenboat.com site: `npm run test:site` (the hero clock, CSP, pages, `/licenses` against the shipped scripts, a11y), with `/licenses` now naming the apps' components | dev machine (Chromium), 2026-12-06 06:13 (inside `verify.sh web`) | ✅ 44 passed. Also in CI (`.github/workflows/web.yml`, after the board e2e) |
| whenboat.com home page: the hero clock on the visitor's real time by default (switch off; the labelled weekday only as the no-JS first paint, a failed load, or opt-in), drawn as the app inside a CSS phone; the minute moving while the answer doesn't; `PT` in the label for another zone; the first screen at 1280 × 720 to 1536 × 864 (headline, button and whole phone, nothing moving on load); eight pictures from real app screenshots (`screens.spec.ts`: hashes pinned, build-time crops, dark iPad in dark mode); `npm run build:site`, `test:site`, `screenshots:site`, `lint`, `check:site`, `vitest site/test` | dev machine (Chromium), 2026-12-06 10:10; again after the critique fixes, 2026-12-06 | ✅ 61 passed (22 unit). The minute test fails with the old timer (checked by reverting it). `docs/screenshots/site/` recaptured and checked by eye at 320, 390, 768, 1280 × 800, 1366 × 768 and 1440, light and dark. Not yet in CI |
| whenboat.com home page: the Mac in "Wherever you glance", the owner's capture of the menu bar window (`mac/menu-bar-popover.png`) hanging from a drawn menu bar (only the site's mark, highlighted and in one color, and the capture's clock); `screens.spec.ts` pins its hash, counts nine pictures and seven devices, keeps `Demo timetable` out of its alt text, and checks the drawn bar in light and dark (`aria-hidden`, no picture, the header's mark, `Sun 12:35 PM`, the `--device` color, the window just under it and centred under the mark); `npm run build:site`, `test:site`, `screenshots:site`, `lint`, `check:site`, `vitest site/test` | dev machine (Chromium), 2026-12-06 12:49 | ✅ 62 passed (22 unit), with axe (WCAG 2.2 AA) in light and dark at 390 and 1440, no horizontal scroll at 320, 390, 768, 1024 and 1440, and no third-party requests. The new Mac test fails with the window moved off centre and with the mark's speed dash left blue (checked by changing the CSS). `docs/screenshots/site/` recaptured; the Mac checked by eye at 320, 390, 768, 1024 and 1440, light and dark. Not yet in CI |
| whenboat.com home page: Apple's and Google's store badges in all six languages (white App Store badge in dark mode), Google Play linked for both apps, the Woodstock card on the first screen at 1280 × 720 to 1536 × 864, the web board in a drawn browser window, Woodstock on Android; `npm run lint`, `check:site`, `vitest site/test`, `test:site` and `screenshots:site` | cloud container (Chromium), 2026-12-12 | ✅ 142 passed (vitest site/test 142 passed). Not checked in Safari: the Smart App Banner and the dark-mode badge swap there. |
| Board client JS size (`node scripts/size.mjs`) | dev machine, 2026-12-06 05:27 | 24.2 KB gzip (71.5 KB raw); CSS 5.9 KB gzip |
| Screenshots (`npm run screenshots`) | dev machine, 2026-12-06 | `docs/screenshots/web/` |

## Screenshots

Checked by eye on 2026-12-06 against the calm v3 studies
(`docs/design/studies/v3/calm-3.png`, `calm-4.png`): 39 of the 43 iPhone
shots there were before the shared-rules follow-up, all 6 iPad shots, the
watch, 28 of the 50 Android shots, 15 of the 37 web shots (with
`web/mobile-alert-late.png`) and the whenboat.com hero (`site/hero.png`).
For this page, at 06:15, also the three recaptured widget shots
(`ios/widget-medium-flip-0-before.png`, `-1-after.png`,
`ios/widget-medium-installed-by-widget.png`: `No boats today`, per-pair),
`ios/main-rows-other-days.png`, `ios/reminder-8-late-delivery-in-port.png`
and `android/main-reminder-battery-restricted.png`. There are now 48
iPhone and 54 Android shots; `ios/reminder-9`, `-10`, `-11` and three of
the four new Android shots were not looked at for this page. Every one sampled is the v3 "Sky panel" design (one panel, Helvetica
or Arimo, one wave with the boat); none shows the previous design. These
show behaviour that has since changed:

| File | Shows | Built now |
|---|---|---|
| `android/main-next-another-day.png` | Sat 10:00, rows `7:10`, `8:40`, `4:35` with no day | Rows name another day's boat (`Mon` under each time), as in `android/main-rows-other-days.png` |
| `android/reminder-sheet-cancelled.png` | Offers `6:05 PM ferry · leave 5:45 PM`, `7:00 PM ferry · leave 6:40 PM` | `Use the 6:05 PM ferry` (the engine's `alternativeLabel`) |
| `android/main-zone-change.png` | `Reminder set · notifications are off` with a filled bell, and a filled bell on the 5:20 row | A struck-through bell on both, as in `android/main-reminder-notifications-off.png` |
| `android/settings-2.png` | The `Share anonymous route counts` switch | No such switch: v1 has no route counter |

From the Android emulator runs of 2026-12-06, on no other page: in
`docs/screenshots/android/`, `advisory-banner`, `advisory-banner-dark`,
`advisory-list`, `advisory-dismissed-promotes-next`, `advisory-timetable`,
`timetable-shuttle-monday-no-boats`, `main-shuttle-no-boats-today-demo`,
`reminder-cancelled-alternatives`, `full-disk-existing-cache`,
`full-disk-cleared-data`, `main-after-reset-offline`, `main-24h`,
`main-large-font`, `main-landscape`, `route-picker`, `widget-home*`,
`widget-picker-preview`, `shortcuts`, `live-update*` and
`quick-settings-tile*`; in `docs/screenshots/woodstock/android/`,
`link-other-route-ignored`, `main-font-200-footer`, `talkback-towards-*` and
`widget-medium-monday-after-leave`.

**Store screenshots for 1.1**
([ship-a-build.md section 7](release/ship-a-build.md#7-screenshots)), run
2026-12-09 with every scene passing its words and edges and every set
assembled from the manifest: WhenBoat and Woodstock on an iPhone simulator
in en, es, zh-Hant, zh-Hans and vi, the Lock Screen excepted; the Android
phone in all six languages for both apps; the Mac in en and zh-Hans. Not
run: the iPad story, the Lock Screen's live run and its date check
(listed below). The Mac checks no words or edges.

`android/settings-gear-before-after.png` is a deliberate before/after of
the gear fix, not a current screen. Some Android and watch status bars show
the real time (they can't be pinned). The Roborazzi goldens in
`android/app/src/test/screenshots/` (WhenBoat) and
`android/app/src/testWoodstock/screenshots/` (Woodstock) are separate and
are verified by `:app:verifyRoborazziDebug`, which now runs both flavors.

Woodstock's device shots, `docs/screenshots/woodstock/ios/` (25) and
`docs/screenshots/woodstock/android/` (22), were compared with study D
(`docs/design/studies/woodstock/d-harbor-night-all.png`) when they were
taken. On 2026-12-06 these were also checked by eye:
`ios/main-light.png`, `ios/monday-no-service.png`,
`ios/widgets-small-medium-home-light.png`, `android/main-dark.png` and
`android/widget-medium.png`. All match the study except the known gaps: no
`7 min ride` line, and Monday shows tomorrow's rows (on iOS no longer:
`ios/monday-no-service.png` and `-dark` were recaptured 2026-12-06 with no
rows, as in the study). The iOS shots use the
real bundled timetable, except the widgets, Lock Screen and advisory shots;
most Android shots are demo and say `Demo timetable`.

Ten of these files are also whenboat.com's marketing pictures:
`ios/widget-small-render.png`, `ios/widget-small-dark-render.png`,
`ios/live-activity-lock-screen.png`, `ios/reminder-3-armed.png`,
`android/main-dark.png`, `ipad/main-light.png`, `ipad/main-dark.png`,
`watch/app.png`, `woodstock/ios/main-dark.png` and
`mac/menu-bar-popover.png`
([docs/marketing/site.md](marketing/site.md#screenshots-on-the-home-page)).
The home page's alt text and captions state what each one shows, and four
are cropped at fixed rectangles, so `web/site/e2e/screens.spec.ts` pins
them by SHA-256: after a recapture, look at the new picture, re-check its
alt text, caption and crop, then update the hash. The two small-widget
renders (offscreen `ImageRenderer`, 2026-12-06 00:27) predate three
commits to the widget code; on 2026-12-06 they were compared by eye with
the current `LeaveBlock` (`apple/Shared/Widgets/WidgetParts.swift`): the
same lines in the same order and weights (`Leave`, the time, `5:20 ferry`,
`to Alameda Seaplane`, `Demo timetable`, the wave with the boat). They
were not re-rendered.

## Needs a runner or a human (not verified yet)

- **The terminal picker's map.** Tests cover the list, the words, where the
  dots and names go, and the map on the web board. Not checked on a real
  phone: dragging and pinching the map inside the sheet, the rider's dot
  outdoors, and the map coming back after the connection does.

- **Small moves.** Watched on an iPhone simulator, in rendered Android
  frames and in Chromium; `MovesTest` (Android) and `moves.spec.ts` (web)
  pin them. Not watched on a real phone, an emulator, iPad, the Mac window,
  Woodstock's iPhone app or Safari, nor the bell under Reduce Motion on
  iPhone.

- **The first location reading.** How soon it comes, and how far the minutes
  move when the sharper one lands, on a real iPhone and a real Android phone.
  Tests hand the readings over by hand, and the simulator gives only a
  precise one.

- **Counting an open on a cold launch, Apple.** On iOS and macOS 26.4 or
  later the store answers about the rider's age after the app is on screen,
  and the open counts only once it has. No unit test reaches the store. On a
  device with counts shared: open the app from its icon after quitting it, and
  check that one open is counted.

- **Countdowns, trips and the terminal, on real phones.** `live/holder.json`
  pins whose countdown shows, not what the system does with it.
  - Two alerts, the first boat gone: on Android the second countdown comes from
    its alarm with the app closed, also under Doze. On iPhone it comes when the
    app is next opened.
  - A sooner alert set later replaces the first alert's countdown.
  - The main screen during `On my way`: a countdown swiped away gives the flip
    button and the pickers back.
  - The track when the rider arrives at the terminal: the buoy goes, no boat
    moves, and the captions fit at 200 % text in every language.

- **Settings, alerts and widgets on real devices.** Tests cover the rules, not
  what the system does with them.
  - Back online: turn the connection off, open the app with an old timetable,
    then turn it on. The timetable updates at once, on iPhone, the watch and
    an Android phone.
  - The silent notification when a leave alert's boat is cancelled or dropped,
    after a real background refresh, also when the alert is already in
    Notification Center.
  - On the Mac, an alert's row in Settings brings the main window forward with
    its sheet.
  - The circular, corner and rectangular watch faces with no leave time, the
    watch's `Pick your terminal` button, and VoiceOver on the inline and corner
    accessories.
  - `Remind me to leave` opening the app from Siri and Control Center.
  - Settings, About and the privacy summary at a large text size.

- **Play uploads through the API.** `play-upload.mjs` has run only
  offline: dry runs for both apps and a token request with a throwaway
  key. The bundle upload, mapping, track update (completed and draft) and
  commit haven't run against the real Play Developer API.

- **Too far from here.** Pinned by the `too-far-*` scenarios, travel
  `straight`, pace `refixAt` and directions `hidden` in all three engines,
  and by `web/test/too-far.test.ts`, Swift `TripHereTests` and Android
  `JourneyModelTest`; drawn in the web board's `journey-far` screenshot and
  Android's `trip_main_far_away` golden. On an iPhone simulator
  `TooFarTests` walks the main screen and the reminder sheet. Not run on an
  emulator or a real device, and the Woodstock dock wording is pinned only
  by the engine.

- **The store screenshots' iPhone Lock Screen.** The Lock Screen
  scene is a manual run on a store afternoon
  ([ship-a-build.md](release/ship-a-build.md#platform-notes)); its date
  check hasn't met a live Lock Screen.

- **Siri by voice, and the Mac control.** The phase 1 intents ran through
  AppIntentsTesting on an iPhone 17 simulator (iOS 27.2), not by voice on a
  device; the spoken dialogs were never heard. The Mac Remind control
  (macOS 26) needs a signed build in Control Center.

- **Two operators on screen.** `TwoOperatorStateTests` runs with `swift test`
  only, and `TwoOperatorModelTest` and `TwoOperatorScreenshotTest` under
  Robolectric. Not run on a simulator or an emulator.

- **Android's journey line and directions button.** Robolectric only
  (`JourneyModelTest`, `DirectionsTest`, `DirectionsScreenshotTest` and the
  `trip_*` goldens). Not tapped on a device or an emulator.

- **The large widget with another day's boat, Apple.** The day under a row's
  time hasn't been captured: the demo widgets are pinned to an instant when
  every row is today's.

- **Audible horn on real hardware.** On an iPhone and an Android phone,
  locked, with the app in the background, silent mode off and on, and
  under Focus / Do Not Disturb; and the watch haptic. No physical device
  was used; the Android emulators ran with `-no-audio`. Nobody has heard the
  splash a tapped boat makes either, on any platform.
- **Real Lock Screen placement.** Widgets placed on a simulator Home Screen
  were captured, but no Lock Screen accessory was placed (it needs manual
  Lock Screen editing; `widget-lock-rectangular-render.png` is an offscreen
  render). The Live Activity was captured on the simulator only. The
  Android countdown on a locked phone was not seen (the emulators had no
  lock screen set).
- **TalkBack and VoiceOver used by a person**, on hardware. Automated
  checks and uiautomator cover the labels.
- **Android Doze and a real reboot** on hardware: when an inexact alert's
  window or its idle backup actually arrives, and re-arming after
  `BOOT_COMPLETED` (covered by JVM tests; `TIME_SET` was exercised on the
  emulator). Android 10–15 devices.
- **Mac window, menu bar and Mac widgets.** They build locally. One Mac
  screenshot now exists, supplied by the owner on 2026-12-06:
  `docs/screenshots/mac/menu-bar-popover.png` (678 × 1369), the menu bar's
  window in dark mode on the real bundled timetable at Sun 12:35 PM,
  cropped to the window with its corners transparent (no other apps' menu
  bar icons, no wallpaper). whenboat.com shows it. Nothing else on the Mac
  has been captured or checked: the main window, the menu bar label with a
  time (`12 min`, `Leave 5:00`), light mode, the Mac widgets. Automated
  runs can't capture the Mac screen (no Screen Recording permission). The
  capture reads `No more boats today` for San Francisco Ferry Building →
  Alameda Seaplane on a Sunday, where per-pair date status gives `No boats
  today` (the web engine on the same timetable, and the iPhone's Sunday
  widget shots above); not investigated.
- **Production R2**: S3 conditional writes and publish/rollback against
  real R2, and any staging or production deploy. Both need the owner's
  account and approval.
- **511 realtime against the live feed.** Needs the owner to turn 511 on,
  and a token.
- **The advisory CLI against staging or production**
  (`--env staging|production`, remote R2 under the owner's login), and
  `/alerts` from a real service on any app.
- **Release builds against `https://api.whenboat.com`**, and a shared boat's
  link opening the Android app (needs a build from Google Play).
- **GitHub Actions**: runs on `main` now (see the top of this page). The
  Android test-isolation fix (`TestWhenBoatApplication`) answers a flake
  seen only on Linux CI, so it needs a few more green runs there before it
  counts as fixed.
- **A renamed trip and a late alert on hardware.** Apple ran both on a
  simulator only (`-WBDemoRename`, `-WBDemoDeliverAt`); Android only in JVM
  tests (the demo can't publish a second timetable version), and a real
  late alarm under Doze was not re-run. The web ran both in Chromium e2e.
- **Cold-start time and app bundle size** on hardware. Android cold start
  was measured on the emulator only: 0.61 to 0.73 s by `am start -W` with 15
  days saved (2026-12-06).
- **Woodstock on hardware**: the horn from its leave alerts, VoiceOver on
  the direction switch (default size and from AX1), TalkBack on a phone,
  the Lock Screen inline accessory, Android 10–11 widget sizing, and a
  signed or release build on a device
  ([Woodstock by WhenBoat](#woodstock-by-whenboat)).
- **`LocationTests.testRealLocation`** (real CoreLocation on a simulator)
  was rewritten for the first-run ask when the commute model replaced the
  Settings switch (2026-12-07). It gets its fix, then fails waiting for
  `Remind me to leave`: the bundled timetable no longer covers the date it
  pins.
- **Live Activity and On my way on a device**: the probes in
  [live-activity.md](domain/live-activity.md#probes-still-to-run),
  among them the Lock Screen layout at the largest text sizes (P11), the
  buttons' 44 pt tap area (P17), VoiceOver reaching the button beside
  `lines[1]` (P18), and the location fix timings on an Android phone (A7).
- **Tuning and placeholders, not field-measured.** The engines' tuning
  constants (the `constants` of `live`, `near`, `pace`, `travel` and `trip`
  in `service/fixtures/`, among them the trip's 15 s fix interval) and the
  travel table's minutes (`parkAndWalkMinutes`, `approachDelayMinutes`,
  `crossingDelayMinutes`, `bikeBoardingMinutes`, and every minute for Golden
  Gate Ferry and the two transcribed operators) are the spec's placeholders
  ([travel-time.md](domain/travel-time.md), `fieldChecksOpen`). Boarding
  about ten minutes before departure is a rider's report, not a timing. On
  Angel Island, the 4 km/h walk ignores the trails' climb, and why neither
  bike profile snaps on the island (its OSM bike tags, or a network under
  GraphHopper's 200-edge minimum) is not known.
- **The journey line's sizes and opacities** on built screens at 320 pt,
  at AX2 and in dark ([design/components.md](design/components.md#the-journey-line)).
- **Fixes (2026-12-06), what was and wasn't run.** Run: the service
  suite (a forced publish correcting a live replacement, the stale-writer
  interleaving, the catalog give-up, future-dated failures); the web unit
  and Chromium e2e (a terminal renamed under an open reminder sheet, focus
  when `Set leave alert` is disabled, the sheet when its own alert sounds,
  the first location switch-on); the Swift kit tests (settle on the injected
  clock, armed reminders following a rename, the parking round trip, no ATS
  exception); `WoodstockFlowTests.testTheBoatYouAreOnKeepsItsLineInTheFullTimetable`
  on an iPhone 17 simulator (iOS 27.2); the Android JVM tests for both
  flavors (read-time rename following and the older-catalog case, reminder
  re-key on a renamed terminal, Woodstock's departed row, the widget's
  shadow-radius headroom). Not run: an armed reminder following a renamed
  terminal on a simulator or emulator (kit and JVM tests only); the commute
  editor's Drive → Walk → Drive round trip in a simulator; a Debug build
  reaching a plain-http host from a physical Apple device or the watch
  simulator without an ATS key; the widgets' number on an API 29–34
  runtime; a past calendar trigger on a real device (the reason
  `SavedReminders.settle` never places one is inferred).

<!-- files -->

## Code that follows this page

- **Apple:** [Diagnostics.swift](../apple/WhenBoat/Services/Diagnostics.swift)

<!-- /files -->
