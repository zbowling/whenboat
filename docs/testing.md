# Testing and verification matrix

**Where each check ran, and when.** Anything not listed as run is listed
under [Needs a runner or a human](#needs-a-runner-or-a-human-not-verified-yet).
All screenshots are taken at Mon 2026-12-07 16:48 PT on synthetic demo data,
unless a case pins another instant or says it used the real bundled
timetable.

Last full pass: **2026-12-06** on the owner's macOS arm64 dev machine
(Xcode 27.2, JDK 21, Node 24), after the reconcile, per-pair date status,
shared labels, glance and native advisory banner work. **GitHub Actions has
not run on these changes yet** (nothing is pushed), so every result below
is from the dev machine, its simulators or its emulators.

## Shared spec (golden fixtures)

`service/fixtures/` holds the hand-written cases:

| Family | Cases | Read by |
|---|---|---|
| `scenarios/` leave-time scenarios | 32, each in 12 h and 24 h (64 checks) | web, Apple, Android |
| `direction/` | 11 direction cases (with captions) and 5 commute validations | web, Apple, Android |
| `reminders/` plans | 7, each in 12 h and 24 h | web, Apple, Android |
| `reminders/` `reconcile` (an armed reminder meets new data) | 18, each in 12 h and 24 h | web, Apple, Android |
| `labels/` | 11 timetable date lines and 6 alternatives (`Use the 6:05 PM ferry`) | web, Apple, Android |
| `glance/` | 12 answers and 4 live lines (`Leave by 5:00 · 5:20 ferry`) | Apple, Android |
| `boards/` offline boards, including per-pair date status | 9 | web, service, Apple, Android |
| `estimates/` | 8 walking estimates and 5 access cases | web, Apple, Android |
| `advisories/` | 7 hash vectors, 4 dismissal keys, 6 route-id cases, 35 selection cases (each in 12 h and 24 h), 7 `serve` cases | web, Apple, Android; `serve` is service only |

| Implementation | Command | Result | Ran on |
|---|---|---|---|
| TypeScript (web) | `cd web && npm test` | 355 passed in 8 files: every family the web reads, client modules, and 6 web-only reconcile edges (below) | macOS dev machine, 2026-12-06 04:22 |
| Swift (WhenBoatKit) | `make test-apple` (via `verify.sh apple`) | 87 tests in 22 suites passed: every family Apple reads, plus app logic, sync (offline coverage, staged replacement, realtime after manifest sync), the advisory cache and model, and reminder confirmations | macOS dev machine (Xcode 27.2), 2026-12-06 04:10 |
| Kotlin (`:core`) | `make test-android` (via `verify.sh android`) | 316 passed: every family Android reads, in h12 and h24, plus 10 engine extras | macOS dev machine, 2026-12-06 04:03 |
| Service board builder | `cd service && npm test` | the 9 boards cases inside 251 passed | macOS dev machine, 2026-12-06 04:23 |
| Fixture drift | `.agents/skills/whenboat-verify/scripts/verify.sh fixtures` (`node service/fixtures/build.mjs --check`) | up to date | macOS dev machine, 2026-12-06 04:23 |

The new cases were also checked the other way on 2026-12-06: before the
change, web, service, Swift and Kotlin each failed exactly the two new
per-pair cases (`shuttle-monday-pair-has-no-trips`,
`seaplane-saturday-pair-has-no-trips`), and the web and service verifiers'
mutants (effective vs scheduled departure, `<=` vs `<`, the after-filter on
alternatives, labelling by today instead of the departure date, and
others) each failed at least one case.

**Cases the shared fixtures don't pin yet.** Each was found by a mutant
that passed every fixture. They are checked in some implementations only,
hand-written from [domain/leave-time.md](domain/leave-time.md), and belong
in `service/fixtures/build.mjs`:

| Case | Checked in | Not checked in |
|---|---|---|
| Reconcile rule 1 at exactly the departure; rule 1 from the saved departure when the board doesn't list the sailing; rule 1 before a removal (a cancelled boat that has gone ends silently); rule 5′ with the saved alert exactly at now (keep, not a second alert); alternatives after the sailing, not after its alert | web (`test/engine.test.ts`, "reconcile edges", 6 tests), Kotlin (`EngineExtrasTest.reconcileEdgesTheFixturesDontPinYet`) | Swift |
| A date whose sailings are all cancelled stays `service` (also through a realtime outage); a day when only the reverse direction runs is `noService` for the pair; an uncovered date stays `notCovered` with its day file in hand | service (`test/unit/board.test.ts`, `api.test.ts`) | web, Swift, Kotlin |

## Apple

| Check | Where | Result |
|---|---|---|
| `verify.sh apple`: swift-format + SwiftLint (strict), WhenBoatKit vs fixtures (87 tests, 22 suites), xcodeproj in sync with `project.yml`, iOS Simulator, macOS and watchOS builds (unsigned) | macOS dev machine, 2026-12-06 04:10 | ✅ all ok (see the note on the watch scheme below) |
| iPhone 17 simulator (iOS 27.2), demo mode: main light, dark, 24 h, largest text, 15:30 caption wrap, timetable, reminder sheet, settings, setup; the real bundled timetable offline, and with a local stub service cancelling a sailing | dev machine, 2026-12-05 and 06 | ✅ `docs/screenshots/ios/` |
| iPad Pro 13" (M5) simulator (iPadOS 27.2): two-column clock + timetable, light and dark; the large widget, light and dark | dev machine, 2026-12-06 | ✅ `docs/screenshots/ipad/` |
| Apple Watch Series 11 (46 mm) simulator: the watch app; one manifest and one realtime request per activation against a local stub advertising realtime every 15 s, none in the background | dev machine, 2026-12-06 | ✅ `docs/screenshots/watch/app.png` |
| **Reminder acceptance** (`apple/scripts/reminder-acceptance.sh`: the grant and deny flows, each on a simulator it creates), iPhone 17, iOS 27.2 | dev machine, 2026-12-06 04:02–04:07 | ✅ details below |
| Advisory banner (XCUITest `AdvisoryBannerTests`: banner, `+1 more` list, ✕ promotes the next notice, `Leave in 12 min` unchanged) and `CommuteSetupTests`, new iPhone 17 simulator | dev machine, 2026-12-06 | ✅ |
| Advisory screenshots: iPhone light, dark (no service), 24 h, AX5, list (light, dark), timetable; iPad light and dark (no service) | dev machine, 2026-12-06 | ✅ `docs/screenshots/ios/advisory-*`, `docs/screenshots/ipad/advisory-*` |
| Per-pair date status: San Francisco → Harbor Bay (weekdays only) browsed on Sat Dec 12 at 10:00: `No boats today`, `Next: Mon 4:40 PM ferry · leave by 4:25 PM`; the timetable's `No boats today` and `No boats tomorrow` | dev machine, 2026-12-06 | ✅ `ios/main-no-boats-today-pair.png`, `ios/timetable-no-boats-weekend.png` |
| Surfaces outside the app (`WhenBoatUITests/SurfaceScreenshots`): Live Activity on the Lock Screen and in the Dynamic Island, the medium widget on the Home Screen (demo, and installed by the widget itself), the widget's flip, the control and its first tap | dev machine, 2026-12-06 | ✅ (the flip and installed-by-widget shots are stale, see [Screenshots](#screenshots)) |
| Advisory fetch against the real service; the Mac window's banner | — | Not run: fetch is tested with a stubbed `URLSession`; capturing the Mac needs Screen Recording permission |

**Watch scheme.** `verify.sh apple` regenerates the project with the pinned
XcodeGen and passed at 04:10. With Xcode open on the dev machine, Xcode
rewrote `WhenBoatWatch.xcscheme` in the working tree one second later
(version 1.7 → 1.3, and a few attributes dropped). The staged copy matches
a fresh XcodeGen generation (checked 04:13 by generating into a scratch
folder), so restore the scheme from the index (or quit Xcode and run
`cd apple && mise exec -- xcodegen`) before committing, or CI's project
check will fail.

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

On a separate fresh install, denying permission shows "Notifications are
off for WhenBoat, so no alert was set." Nothing is pending and no armed
state appears. Screenshots: `docs/screenshots/ios/reminder-*.png`. Why
earlier runs timed out waiting for the prompt (a reused or just-booted
simulator, never the app) is in
[platforms/apple.md](platforms/apple.md#reminder-acceptance-ios).

```bash
apple/scripts/reminder-acceptance.sh   # grant + deny on new simulators; prints the OS queue after each step
```

## Android

Full detail, with every suite and emulator run:
[platforms/android.md](platforms/android.md#verification).

| Check | Where | Result |
|---|---|---|
| `verify.sh android`: spotless/ktlint + detekt, `:core` vs golden fixtures (316), `:app` unit tests + `:app:verifyRoborazziDebug`, Android Lint, debug APK | macOS dev machine, 2026-12-06 04:03 | ✅ all ok |
| `:app` JVM tests (Robolectric, Roborazzi): 170, including reconcile in the app (moved earlier only after AlarmManager accepted it, fire now once, a cancellation after the alert still notifies, never twice), the `/alerts` cache (200/304/failures, 60 s gap, dismissals ≤ 50, reset) and banner placement (never on widget, tile, countdown or notifications), the countdown read from the cached board and never later than the alert, rows naming another day's boat, the rider's opt-out kept through Reset, and 34 screenshot goldens | macOS dev machine, 2026-12-06 | ✅ |
| Reconcile edges the fixtures don't pin yet (the five above) | macOS dev machine, 2026-12-06 | ✅ `:core` `EngineExtrasTest` |
| Emulator AVD `whenboat-qa-3` (API 36, emulator-5566): synthetic cancel of an armed 5:20 → `Reminder removed` + `Use the 6:05 PM ferry` / `Use the 7:00 PM ferry`; per-pair status on the bundled timetable (the shuttle's Monday: `No boats tomorrow`); advisory banner, list, dismissal, dark mode, timetable banner and 304 against an on-device `/alerts` stub; rows naming `Mon` under each time on a Friday night; the countdown `Leave by 5:00 · 5:20 ferry` on the new path | dev machine emulator, 2026-12-06 | ✅ `docs/screenshots/android/` |
| Emulator AVD `whenboat-api36` (API 36.0, emulator-5554): full disk, cold start, two alerts due at once, widget refresh alarms, exact alarms revoked, notifications revoked (struck-through bell), the route picker, the widget at 200 % | dev machine emulator, 2026-12-06 | ✅ |
| Emulator AVD `whenboat-api361` (API 36.1): shortcuts, the promoted live countdown with its chip, the horn replacing it, the tile | dev machine emulator, 2026-12-06 | ✅ |
| Not run on Android: `/alerts` from the real service (local or staging; the emulator couldn't reach the host); the 5-minute advisory poll and `More` watched on a device; a moved-earlier alert, fire-now and the estimate-driven countdown on a device (the demo can't publish an estimate); exact alarms on the QA AVD (`SCHEDULE_EXACT_ALARM` never granted there, so alerts were inexact and said so); API 29–35 (only API 36 images are installed) | — | gap |

## Service

| Check | Where | Result |
|---|---|---|
| `verify.sh service`: ESLint + Prettier, typecheck, 251 tests in 13 files (unit, contract and inside workerd) | macOS dev machine, 2026-12-06 04:23 | ✅ |
| Per-pair date status on `/departures`: the 9 boards cases, 4 more board unit tests (all sailings cancelled keeps `service`, also with realtime unavailable; one-way days; pickup or drop-off doesn't matter; an uncovered date with its day file stays `notCovered`) and 3 `/departures` tests through the real poller and handler (statuses per pair while day files keep the region's; all four SF → Harbor Bay sailings cancelled stays `service` through a 511 outage; a fresh earlier estimate delivered as is and replaced by the next feed). Each was failed by a matching mutant | macOS dev machine, 2026-12-06 | ✅ |
| Local API (`npm run demo:seed`, `npm run dev` on :8787, curl): SF → Harbor Bay Fri–Mon Dec 11–14 `service` (4), `noService`, `noService`, `service` (4); 2027-10-29 … 11-02 `service`, `noService`, `noService`, `notCovered`, `notCovered`; `/days/2026-12-12` stays `service` with 24 trips; `from=to` is 400 | dev machine, 2026-12-06 (verifier) | ✅ |
| The real bundled snapshot (`sb-2026-12-04-dbd47722`) through the service's board builder: the water shuttle is `noService` on Mon Dec 7 while the region runs boats; SF → Seaplane and SF → Harbor Bay are `noService` on weekends; SF → Seaplane from 2027-03-01 is `notCovered` | dev machine, 2026-12-06 (verifier) | ✅ |
| Real-feed smoke (`npm run test:feed`): live SF Bay Ferry GTFS imported, weekday and weekend boards non-empty, 304 on refetch | dev machine, before 2026-12-06 | ✅ version `sb-2026-12-04-31757574`, coverage 2026-11-02 → 2027-03-01, 11 terminals |
| Local preview: `demo:seed` + `dev`, every endpoint, 400/404/304, telemetry 204 | dev machine | ✅ |
| Import measured: Node 22–44 ms wall, 28–89 ms CPU; workerd 18–37 ms | dev machine | Exceeds the Free plan's 10 ms CPU, so import runs in GitHub Actions |
| Advisory CLI: validation, the CLI helpers and a directory store; the wrangler-backed store's bucket names and exit codes | dev machine (unit tests) | ✅; never run against staging or production R2 |

## Web

| Check | Where | Result |
|---|---|---|
| `verify.sh web`: ESLint + Prettier (including the legal pages), `astro check` (board and site), vitest (355), build (board and site), Playwright e2e (106) | dev machine (Chromium), 2026-12-06 04:22 | ✅ all ok |
| The 106 e2e tests cover axe (no serious or critical issues), keyboard use, 200 % zoom, RTL, 24 h, offline, ETag, telemetry and GPC, every network call against [privacy/inventory.md](privacy/inventory.md), an alert at exactly 17:00, per-pair status and the timetable's date lines, and reconcile: a 5:17 estimate moves the 5:00 alert to 4:57 and it sounds at 16:57:00, once; a deadline pulled into the past sounds it now, once; the same data again adds nothing; a cancellation after it sounded shows the removal message with `Use the … ferry` offers; a sounded or late notice and the "Leave now" tab title end when the boat goes (17:20:00, or a fresh 5:17 estimate), on the alert's own timer; a sheet open on a sailing a new timetable drops offers what the notice offers. The reconcile and notice-ending tests each fail with the old code. | dev machine (Chromium), 2026-12-06 | ✅ |
| Reconcile edges the fixtures don't pin yet (the five above), 6 engine tests | dev machine, 2026-12-06 | ✅ each of the 5 matching wrong implementations fails them |
| whenboat.com site: `npm run test:site` (the hero clock, CSP, pages, `/licenses` against the shipped scripts, a11y) | dev machine (Chromium), 2026-12-06 04:22 | ✅ 44 passed. Now also in CI (`.github/workflows/web.yml`, after the board e2e) |
| Board client JS size (`node scripts/size.mjs`) | dev machine, 2026-12-06 | 23.7 KB gzip (69.5 KB raw); CSS 5.9 KB gzip |
| Screenshots (`npm run screenshots`) | dev machine, 2026-12-06 | `docs/screenshots/web/` |

## Screenshots

Checked by eye on 2026-12-06 against the calm v3 studies
(`docs/design/studies/v3/calm-3.png`, `calm-4.png`): 39 of the 43 iPhone
shots, all 6 iPad shots, the watch, 28 of the 50 Android shots, 14 of
the 36 web shots and the whenboat.com hero (`site/hero.png`). Every one sampled is the v3 "Sky panel" design (one
panel, Helvetica or Arimo, one wave with the boat); none shows the
previous design. These show behaviour that has since changed:

| File | Shows | Built now |
|---|---|---|
| `ios/widget-medium-flip-0-before.png`, `ios/widget-medium-flip-1-after.png` | Real timetable, Sunday: `No more boats today` for San Francisco ↔ Alameda Seaplane | Per-pair status: `No boats today` for that pair on a weekend |
| `ios/widget-medium-installed-by-widget.png` | The same (Sun 2:34 AM, `No more boats today`) | The same change |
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
- **GitHub Actions** on the 2026-12-06 changes, for every product.
- **Cold-start time and app bundle size** on hardware. Android cold start
  was measured on the emulator only.
