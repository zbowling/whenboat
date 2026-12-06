# Testing and verification matrix

**Where each check ran, and when.** Anything not listed as run is listed
under [Needs a runner or a human](#needs-a-runner-or-a-human-not-verified-yet).
All screenshots are taken at Mon 2026-12-07 16:48 PT on synthetic demo data,
unless a case pins another instant or says it used the real bundled
timetable.

Last full pass: **2026-12-06** on the owner's macOS arm64 dev machine
(Xcode 27.2, JDK 21, Node 24), after the shared-rules follow-up (a renamed
trip's re-key, late delivery, the day under another day's row, stay-aboard
through trips, the Android QA fixes) and, before it, the reconcile,
per-pair date status, shared labels, glance and native advisory banner
work. **GitHub Actions has not run on these changes yet** (nothing is
pushed), so every result below is from the dev machine, its simulators or
its emulators.

## Shared spec (golden fixtures)

`service/fixtures/` holds the hand-written cases:

| Family | Cases | Read by |
|---|---|---|
| `scenarios/` leave-time scenarios | 32, each in 12 h and 24 h (64 checks) | web, Apple, Android |
| `direction/` | 11 direction cases (with captions) and 5 commute validations | web, Apple, Android |
| `reminders/` plans | 7, each in 12 h and 24 h | web, Apple, Android |
| `reminders/` `reconcile` (an armed reminder meets new data, including a renamed trip's `rekey`) | 35, each in 12 h and 24 h | web, Apple, Android |
| `reminders/` `deliver` (the OS hands over a due alert, maybe late: show, drop or the removal) | 11, each in 12 h and 24 h | web, Apple, Android |
| `labels/` | 11 timetable date lines, 6 alternatives (`Use the 6:05 PM ferry`) and 7 row days (`rowDays`) | web, Apple, Android |
| `glance/` | 12 answers and 4 live lines (`Leave by 5:00 · 5:20 ferry`) | Apple, Android |
| `boards/` offline boards, including per-pair date status | 12 | web, service, Apple, Android |
| `estimates/` | 8 walking estimates and 5 access cases | web, Apple, Android |
| `advisories/` | 7 hash vectors, 4 dismissal keys, 6 route-id cases, 35 selection cases (each in 12 h and 24 h), 7 `serve` cases | web, Apple, Android; `serve` is service only |
| `stay-aboard/` (the importer's stay-aboard through trips, from the synthetic `feeds/stay-aboard`) | the sfbay junction `config` (exactly route 11114 at Main Street Alameda, 15 min); an `import` (coverage, no warnings, 3 days with their exact trip order and 3 through trips, destinations, 2 positives, 9 negatives); 4 `realtime` cases (cancellations, A's estimate and B's skip, an outage) | service |

| Implementation | Command | Result | Ran on |
|---|---|---|---|
| TypeScript (web) | `cd web && npm test` | 432 passed in 8 files: every family the web reads (`reconcile` with `rekey`, `deliver`, `rowDays`), client modules, and the web's hand-written re-key and delivery corners | macOS dev machine, 2026-12-06 06:18 |
| Swift (WhenBoatKit) | `swift test` in `apple/WhenBoatKit` (also inside `verify.sh apple`) | 100 tests in 24 suites passed (`reconcile` ×70, `deliver` ×22): every family Apple reads (`reconcile` with `rekey`, `deliver`, `rowDays`), plus app logic, sync (offline coverage, staged replacement, realtime after manifest sync), the shipped snapshot, the advisory cache and model, reminder confirmations and renamed trips (`RenamedTripTests`) | macOS dev machine (Xcode 27.2), 2026-12-06 06:19 |
| Kotlin (`:core`) | `make test-android` (via `verify.sh android`) | 394 passed: every family Android reads, in h12 and h24 (`ReconcileFixtureTest` 70 with `rekey`, `DeliverFixtureTest` 22, `LabelFixtureTest` 48 with `rowDays`), the 4 re-key edges (`RekeyEdgesTest`) and 11 engine extras | macOS dev machine, 2026-12-06 06:19 |
| Service | `cd service && npm test` | the 12 boards cases and the `stay-aboard` family inside 274 passed | macOS dev machine, 2026-12-06 06:12 |
| Fixture drift | `.agents/skills/whenboat-verify/scripts/verify.sh fixtures` (`node service/fixtures/build.mjs --check`) | up to date | macOS dev machine, 2026-12-06 06:12 |

The new cases were also checked the other way on 2026-12-06. Before the
per-pair change, web, service, Swift and Kotlin each failed exactly the two
new per-pair cases (`shuttle-monday-pair-has-no-trips`,
`seaplane-saturday-pair-has-no-trips`), and the web and service verifiers'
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
| Stay-aboard (a service-only family, so these only need the service): the layover runs from A's arrival to B's departure, 0 to 15 min, and a negative one never joins; a through trip sorts by its boarding departure; a cancelled through trip takes A's `observedAt` first; a ride needs a timed boarding and alighting stop (an implementation guard, not yet a spec rule) | service (`test/unit/import.test.ts`, `realtime.test.ts`; each was failed by its mutant) | `build.mjs`, if the owner wants them in the spec |

The re-key edges this table used to list are fixture cases now (added
2026-12-06 after the Wave C verifiers' mutants): `reconcile`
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

## Apple

| Check | Where | Result |
|---|---|---|
| `verify.sh apple`: swift-format + SwiftLint (strict), WhenBoatKit vs fixtures, xcodeproj in sync with `project.yml`, iOS Simulator, macOS and watchOS builds (unsigned) | macOS dev machine, 2026-12-06 05:54 (WhenBoatKit run again at 06:11: 100 tests, 24 suites) | ✅ all ok (see the note on the watch scheme below) |
| iPhone 17 simulator (iOS 27.2), demo mode: main light, dark, 24 h, largest text, 15:30 caption wrap, timetable, reminder sheet, settings, setup; the real bundled timetable offline, and with a local stub service cancelling a sailing | dev machine, 2026-12-05 and 06 | ✅ `docs/screenshots/ios/` |
| iPad Pro 13" (M5) simulator (iPadOS 27.2): two-column clock + timetable, light and dark; the large widget, light and dark | dev machine, 2026-12-06 | ✅ `docs/screenshots/ipad/` |
| Apple Watch Series 11 (46 mm) simulator: the watch app; one manifest and one realtime request per activation against a local stub advertising realtime every 15 s, none in the background | dev machine, 2026-12-06 | ✅ `docs/screenshots/watch/app.png` |
| **Reminder acceptance** (`apple/scripts/reminder-acceptance.sh`: the grant flow, then on the same simulator a renamed trip with late delivery and a renamed trip's Lock Screen choice, and the deny flow on a simulator of its own), iPhone 17, iOS 27.2 | dev machine, 2026-12-06 05:51 | ✅ all four; details below |
| Advisory banner (XCUITest `AdvisoryBannerTests`: banner, `+1 more` list, ✕ promotes the next notice, `Leave in 12 min` unchanged) and `CommuteSetupTests`, new iPhone 17 simulator | dev machine, 2026-12-06 | ✅ |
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
alert at 5:00 PM), taps Set leave alert and allows notifications in
context. The grant test fails unless the permission prompt appears. The OS
queue, read back by the debug dump after each step:

| # | Step | Pending |
|---|---|---|
| 1 | arm the 5:20 | **exactly one**: `sfbay\|2026-12-07\|SEA-sf--1720\|sf-ferry-building` at `2026-12-08T01:00:00Z` (17:00 PT), sound **`horn.caf`**, time-sensitive; the screen says "Boat horn set for 5:00 PM" |
| 2 | duplicate tap | the same one |
| 3 | Remove reminder | none; the confirmation and the bell go |
| 4 | arm it again | the 01:00Z request |
| 5 | relaunch with a fresh 5:17 estimate | moved to `2026-12-08T00:57:00Z`; only then "Boat horn set for 4:57 PM" with the summary |
| 6 | Remove reminder | none; that confirmation goes too |
| 7 | arm it again (now 4:57) | the 00:57Z request |
| 8 | relaunch with the 5:20 cancelled | none; "The 5:20 PM ferry was cancelled, so its reminder was removed." with `Use the 6:05 PM ferry` / `Use the 7:00 PM ferry`; the row reads `cancelled` |
| 9–10 | arm the 5:20 again, relaunch with its trip renamed (`-WBDemoRename`) | the same 01:00Z request, `horn.caf`, now under `…\|SEA-sf--1720-renamed\|…`, the old one gone; the row keeps its bell, no notice; the Live Activity moves to the new key with its timer start unchanged |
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
apple/scripts/reminder-acceptance.sh   # grant, rename + late delivery, Lock Screen choice, deny; prints the OS queue after each step
```

## Android

Full detail, with every suite and emulator run:
[platforms/android.md](platforms/android.md#verification).

| Check | Where | Result |
|---|---|---|
| `verify.sh android`: spotless/ktlint + detekt, `:core` vs golden fixtures (380), `:app` unit tests (197) + `:app:verifyRoborazziDebug`, Android Lint, debug APK | macOS dev machine, 2026-12-06 05:58 | ✅ all ok; then two forced reruns of `:app:testDebugUnitTest`, 197/197 each |
| `:app` JVM tests (Robolectric, Roborazzi): 197. New in the shared-rules follow-up: a renamed trip (`ReminderRekeyTest`, 9: the reminder, its alarm and notices move to the new key silently, the notification id stays, a refused new alarm keeps the old key, no alarm set only to be taken back; `GlanceSurfacesTest`: a sounded alert retargeted, not brought back once dismissed); every alert Android hands over goes through `deliver` (`ReminderManagerTest`, 28: nothing after departure, the removal notice, the alert stamped with its delivery instant, a delay never revives it, an alert missed while off checked first); restricted battery use is never confirmed as on time; keyboard focus returns to the control that opened a screen, pane titles, steppers read "1 minute" (`AccessibilityTest`, 16); every Robolectric test runs on `TestWhenBoatApplication`, whose `afterTest` leaves no startup running (`TestHarnessTest`; the CI flake fix). From before: reconcile in the app (moved earlier only after AlarmManager accepted it, fire now once, a cancellation after the alert still notifies, never twice), the `/alerts` cache (200/304/failures, 60 s gap, dismissals ≤ 50, reset) and banner placement (never on widget, tile, countdown or notifications), the countdown read from the cached board and never later than the alert, rows naming another day's boat, the rider's opt-out kept through Reset, and 34 screenshot goldens | macOS dev machine, 2026-12-06 | ✅ |
| The five reconcile edges (fixture cases now) and the re-key edges the fixtures don't pin (above) | macOS dev machine, 2026-12-06 | ✅ `:core` `EngineExtrasTest`, `RekeyEdgesTest` (4); deriving the notification id from the new key, or always arming under it, fails `ReminderRekeyTest`; dropping the focus request fails `AccessibilityTest` |
| Emulator API 36 (emulator-5566), debug APK, the Android QA follow-up: keyboard focus (`input keyevent` TAB / ENTER / BACK, read with `uiautomator dump`) returns to the gear, the commute row and `Full timetable` on the way back, and by touch nothing is left focused; restricted battery use (`cmd appops set com.whenboat.app RUN_ANY_IN_BACKGROUND ignore`): the sheet's `Alert set for 5:00 PM, but battery use for WhenBoat is restricted, …`, the panel's `Reminder set · battery use restricted` and the row, with the struck-through bell, and Settings → Leave alerts; the sheet has no drag-handle node; malformed sailing links (`2026-13-45`, `notadate`, the https form, `9999-12-31`) open without a crash | dev machine emulator, 2026-12-06 | ✅ `android/focus-returns-to-*.png`, `android/*-battery-restricted.png` |
| Emulator AVD `whenboat-qa-3` (API 36, emulator-5566): synthetic cancel of an armed 5:20 → `Reminder removed` + `Use the 6:05 PM ferry` / `Use the 7:00 PM ferry`; per-pair status on the bundled timetable (the shuttle's Monday: `No boats tomorrow`); advisory banner, list, dismissal, dark mode, timetable banner and 304 against an on-device `/alerts` stub; rows naming `Mon` under each time on a Friday night; the countdown `Leave by 5:00 · 5:20 ferry` on the new path | dev machine emulator, 2026-12-06 | ✅ `docs/screenshots/android/` |
| Emulator AVD `whenboat-api36` (API 36.0, emulator-5554): full disk, cold start, two alerts due at once, widget refresh alarms, exact alarms revoked, notifications revoked (struck-through bell), the route picker, the widget at 200 % | dev machine emulator, 2026-12-06 | ✅ |
| Emulator AVD `whenboat-api361` (API 36.1): shortcuts, the promoted live countdown with its chip, the horn replacing it, the tile | dev machine emulator, 2026-12-06 | ✅ |
| Not run on Android: a renamed trip on a device (the demo can't publish a second timetable version; `ReminderRekeyTest` and `GlanceSurfacesTest` cover it); a real late alarm under Doze (the `deliver` fixtures and `ReminderManagerTest` cover the rules); TalkBack itself, including its first focus in the reminder sheet; `/alerts` from the real service (local or staging; the emulator couldn't reach the host); the 5-minute advisory poll and `More` watched on a device; a moved-earlier alert, fire-now and the estimate-driven countdown on a device (the demo can't publish an estimate); exact alarms on the QA AVD (`SCHEDULE_EXACT_ALARM` never granted there, so alerts were inexact and said so); API 29–35 (only API 36 images are installed) | — | gap |

## Service

| Check | Where | Result |
|---|---|---|
| `verify.sh service`: ESLint + Prettier, typecheck, 274 tests in 13 files (unit, contract and inside workerd) | macOS dev machine, 2026-12-06 06:12 | ✅ |
| Stay-aboard through trips (importer 3): the `stay-aboard` family (`config` exact; the `import` with every day's trip order and the through trips compared field for field, with no `stopSequence`; both positives, none of the 9 negatives; the 4 `realtime` cases through `pollRealtime` and a fake 511, `after` chains replayed); hand-written: recovering A, B and the visits from a day file alone, the version hash, a colliding id, the layover measure, sort order, `observedAt`, untimed stops, an update naming a through trip counted as unknown, visit alignment on a revisited terminal, a kept through-trip cancellation surviving a duplicate feed; `/days`, `/terminals` and `/departures` with through trips (SF → Oakland, Pier 41 → Oakland, Main Street → Oakland) against the contract | macOS dev machine, 2026-12-06 | ✅ 14 of 18 first-round mutants failed a test, the other 4 are pinned now, and all 12 second-round mutants failed |
| Stay-aboard on the real feed (scratch runs on a saved copy of the live ZIP, nothing committed): imported with the real sfbay junction and with none, then every pair's sailings diffed on every covered date. Only San Francisco → Oakland gains: 13 boats on each of 17 Saturdays, 17 Sundays and Fri 2026-11-27 (the feed runs the weekend service that day), 455 rows; 0 feed trips changed, the same (no) warnings, 0 rows repeating a pair A or B serves. Sat 2026-12-12 goes from 1 row (10:15 PM) to 14: 9:20, 10:35, 11:30, 12:50, 1:45, 2:10, 2:30, 3:30, 4:30, 5:00, 5:50, 7:10 and 8:30, each 35 min to Oakland, then the 10:15 PM direct trip. The verifier reproduced it with its own script over the raw GTFS tables (no repo code) and end to end through the API and realtime | dev machine, 2026-12-06 (implementer and verifier) | ✅; the 13 times were **not** compared with the operator's published table (sfbayferry.com answered 403) |
| Per-pair date status on `/departures`: the boards cases (9 then, 12 now), 4 more board unit tests (all sailings cancelled keeps `service`, also with realtime unavailable; one-way days; pickup or drop-off doesn't matter; an uncovered date with its day file stays `notCovered`) and 3 `/departures` tests through the real poller and handler (statuses per pair while day files keep the region's; all four SF → Harbor Bay sailings cancelled stays `service` through a 511 outage; a fresh earlier estimate delivered as is and replaced by the next feed). Each was failed by a matching mutant | macOS dev machine, 2026-12-06 | ✅ |
| Local API (`npm run demo:seed`, `npm run dev` on :8787, curl): SF → Harbor Bay Fri–Mon Dec 11–14 `service` (4), `noService`, `noService`, `service` (4); 2027-10-29 … 11-02 `service`, `noService`, `noService`, `notCovered`, `notCovered`; `/days/2026-12-12` stays `service` with 24 trips; `from=to` is 400 | dev machine, 2026-12-06 (verifier) | ✅ |
| The previous bundled snapshot (`sb-2026-12-04-dbd47722`, importer 2) through the service's board builder: the water shuttle is `noService` on Mon Dec 7 while the region runs boats; SF → Seaplane and SF → Harbor Bay are `noService` on weekends; SF → Seaplane from 2027-03-01 is `notCovered` | dev machine, 2026-12-06 (verifier) | ✅ |
| Real-feed smoke (`npm run test:feed`): live SF Bay Ferry GTFS imported, weekday and weekend boards non-empty, 304 on refetch, and now the through trips: none repeats a row A or B serves, every one traced back to its parts, counts per pair recorded (`.data/feed-smoke/provenance.json`) | dev machine, 2026-12-06 06:03 | ✅ version `sb-2026-12-04-e226a46c`, coverage 2026-11-02 → 2027-03-01, 11 terminals, 119 day files, no warnings, `stayAboard` {San Francisco → Oakland: 455} |
| Bundled snapshots rebuilt (`npm run bundle`, 06:01) with importer 3 | dev machine, 2026-12-06 | All four copies (`apple/WhenBoat`, `apple/WhenBoatWatch`, `android`, `web/public/data`) are `sb-2026-12-04-e226a46c`, 86 days 2026-12-05 → 2027-03-01, the same sha256 (checked 06:15); `bundle.test.ts` passes inside the 274. The bundle step's diff against the old snapshot: only San Francisco → Oakland changes (1 → 14 rows on 26 weekend dates), no status or feed-trip changes |
| Local preview: `demo:seed` + `dev`, every endpoint, 400/404/304, telemetry 204 | dev machine | ✅ |
| Import measured: Node 22–44 ms wall, 28–89 ms CPU; workerd 18–37 ms | dev machine | Exceeds the Free plan's 10 ms CPU, so import runs in GitHub Actions |
| Advisory CLI: validation, the CLI helpers and a directory store; the wrangler-backed store's bucket names and exit codes | dev machine (unit tests) | ✅; never run against staging or production R2 |

## Web

| Check | Where | Result |
|---|---|---|
| `verify.sh web`: ESLint + Prettier (including the legal pages), `astro check` (board and site), vitest (418), build (board and site), Playwright e2e (108), and now, as in CI, the whenboat.com site tests (44) | dev machine (Chromium), 2026-12-06 06:13, on the rebuilt importer-3 snapshot | ✅ all ok |
| The 108 e2e tests cover axe (no serious or critical issues), keyboard use, 200 % zoom, RTL, 24 h, offline, ETag, telemetry and GPC, every network call against [privacy/inventory.md](privacy/inventory.md), an alert at exactly 17:00, per-pair status and the timetable's date lines, and reconcile: a 5:17 estimate moves the 5:00 alert to 4:57 and it sounds at 16:57:00, once; a deadline pulled into the past sounds it now, once; the same data again adds nothing; a cancellation after it sounded shows the removal message with `Use the … ferry` offers; a sounded or late notice and the "Leave now" tab title end when the boat goes (17:20:00, or a fresh 5:17 estimate), on the alert's own timer; a sheet open on a sailing a new timetable drops offers what the notice offers; a late alert (17:03 after a hidden tab) shows its own words with no horn and one notification; a new timetable that renames the 5:20's trip re-keys the alert silently (the open sheet follows it and keeps its confirmation), and a sheet open on the unarmed 5:20 follows the rename and arms the renamed boat. The reconcile and notice-ending tests each fail with the old code. | dev machine (Chromium), 2026-12-06 | ✅ |
| Re-key and delivery corners the fixtures don't pin (above), 7 engine tests, plus the client's engine-words-over-saved-words delivery check | dev machine, 2026-12-06 05:25 | ✅ each matching wrong implementation fails them (a re-key without the date check or the service date, `rekey` null on `departed` or at delivery, a null body whenever the board doesn't list the sailing, the saved body always) |
| whenboat.com site: `npm run test:site` (the hero clock, CSP, pages, `/licenses` against the shipped scripts, a11y), with `/licenses` now naming the apps' components | dev machine (Chromium), 2026-12-06 06:13 (inside `verify.sh web`) | ✅ 44 passed. Also in CI (`.github/workflows/web.yml`, after the board e2e) |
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

`android/settings-gear-before-after.png` is a deliberate before/after of
the gear fix, not a current screen. Some Android and watch status bars show
the real time (they can't be pinned). The Roborazzi goldens in
`android/app/src/test/screenshots/` are separate and are verified by
`:app:verifyRoborazziDebug`.

## Needs a runner or a human (not verified yet)

- **Audible horn on real hardware.** On an iPhone and an Android phone,
  locked, with the app in the background, silent mode off and on, and
  under Focus / Do Not Disturb; and the watch haptic. No physical device
  was used; the Android emulators ran with `-no-audio`.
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
- **Mac window, menu bar and Mac widgets.** They build locally, but no
  screenshot exists: capturing the screen on the owner's Mac needs Screen
  Recording permission.
- **Production R2**: S3 conditional writes and publish/rollback against
  real R2, and any staging or production deploy. Both need the owner's
  account and approval.
- **511 realtime against the live feed.** Needs MTC's written authorization
  and a token.
- **The advisory CLI against staging or production**
  (`--env staging|production`, remote R2 under the owner's login), and
  `/alerts` from a real service on any app.
- **Release builds against `https://api.whenboat.com`** and App Links on
  `whenboat.com` (need the deployed API and `assetlinks.json`).
- **GitHub Actions** on the 2026-12-06 changes, for every product. The
  Android test-isolation fix (`TestWhenBoatApplication`) answers a flake
  seen only on Linux CI, so it needs a few green runs there before it
  counts as fixed.
- **The 13 weekend San Francisco → Oakland through boats against the
  operator's published weekend table.** The importer's output was checked
  three ways against the raw feed, but sfbayferry.com answered 403 to the
  automated fetch, so the owner compares the times by hand.
- **A renamed trip and a late alert on hardware.** Apple ran both on a
  simulator only (`-WBDemoRename`, `-WBDemoDeliverAt`); Android only in JVM
  tests (the demo can't publish a second timetable version), and a real
  late alarm under Doze was not re-run. The web ran both in Chromium e2e.
- **Cold-start time and app bundle size** on hardware. Android cold start
  was measured on the emulator only.
