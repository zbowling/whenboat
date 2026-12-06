# Testing and verification matrix

**Where each check ran.** Anything not listed as run is listed under "needs
a runner or a human". All screenshots are taken at Mon 2026-12-07 16:48 PT
on synthetic demo data, unless a case pins another instant.

## Shared spec (golden fixtures)

`service/fixtures/` holds the hand-written cases:

- 27 leave-time scenarios, each checked in 12 h and 24 h (54 checks)
- 10 direction cases
- 7 reminder cases, each checked in 12 h and 24 h (14 checks)
- 8 walking estimates and 5 access cases
- 5 offline-board cases

| Implementation | Command | Result | Ran on |
|---|---|---|---|
| TypeScript (web) | `cd web && npm test` | 124 passed (96 fixture + 28 board modules) | macOS dev machine; GitHub Actions `web` (ubuntu) ✅ |
| Swift (WhenBoatKit) | `make test-apple` | 17 tests / 7 suites passed (101 parameterized cases + 9 app-logic tests) | macOS dev machine (Xcode 27.2); GitHub Actions `apple` (macos-latest) ✅ |
| Kotlin (`:core`) | `make test-android` | see the Android section below | — |
| Service board builder | `cd service && npm test` | part of 116 passed | macOS dev machine; GitHub Actions `service` (ubuntu) ✅ |
| Fixture drift | `node service/fixtures/build.mjs --check` | up to date | dev machine + CI |

## Apple

| Check | Where | Result |
|---|---|---|
| Lint: swift-format + SwiftLint, strict | dev machine, CI | ✅ |
| macOS app build (unsigned) | dev machine, CI | ✅ |
| iOS app + widget extension build | dev machine, CI | ✅ |
| watchOS app + complications build | dev machine, CI | ✅ |
| iPhone 17 simulator (iOS 27.2), demo mode | dev machine | ✅ screenshots in `docs/screenshots/ios/`: light, dark, 24 h, largest text, timetable, settings |
| iPad Pro 13" simulator: two-column clock + timetable | dev machine | ✅ `docs/screenshots/ipad/` |
| Apple Watch Series 12 (46 mm) simulator: watch app | dev machine | ✅ `docs/screenshots/watch/app.png` |
| **Reminder acceptance (XCUITest `WhenBoatUITests`)**, iPhone 17 simulator | dev machine | ✅ details below |

The reminder acceptance test drives the real UI on a fresh install, with the
clock pinned to 15:30, while the 4:35 boat is still catchable:

- The rider opens the timetable and picks the **5:20**. The sheet shows
  15 min travel, a 5 min margin and an alert at 5:00 PM.
- They tap Set leave alert and allow notifications in context. The app
  shows "Boat horn set for 5:00 PM".
- The OS queue, read back by the debug dump, holds **exactly one** request:
  - id `sfbay|2026-12-07|SEA-sf--1720|sf-ferry-building`
  - fires `2026-12-08T01:00:00Z` (17:00 PT)
  - sound **`horn.caf`**
  - time-sensitive
- A duplicate tap leaves one request. Switching direction and back keeps the
  bell.
- A relaunch with a synthetic cancellation of the 5:20 removes the request
  (0 pending) and shows "The 5:20 PM ferry was cancelled, so its reminder
  was removed." The row reads "cancelled" and the bell is gone.
- On a separate fresh install, denying permission shows "Notifications are
  off for WhenBoat, so no alert was set." Nothing is pending and no armed
  state appears.

Screenshots: `docs/screenshots/ios/reminder-*.png`.

To rerun:

```bash
xcrun simctl uninstall "iPhone 17" com.whenboat.app
cd apple && xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -only-testing:WhenBoatUITests/ReminderAcceptanceTests/testArmThe520WithHornAtExactly500
# OS-level check (debug builds only):
cat "$(xcrun simctl get_app_container 'iPhone 17' com.whenboat.app data)/Documents/pending-notifications.log.jsonl"
```

## Service

| Check | Where | Result |
|---|---|---|
| Lint, typecheck, 116 tests (108 Node + 8 inside workerd) | dev machine, CI | ✅ |
| Real-feed smoke (`npm run test:feed`): live SF Bay Ferry GTFS imported, weekday and weekend boards non-empty, 304 on refetch | dev machine | ✅ version `sb-2026-12-04-31757574`, coverage 2026-11-02 → 2027-03-01, 11 terminals |
| Local preview: `demo:seed` + `dev`, every endpoint, 400/404/304, telemetry 204 | dev machine | ✅ |
| Import measured: Node 22–44 ms wall, 28–89 ms CPU; workerd 18–37 ms | dev machine | Exceeds the Free plan's 10 ms CPU, so import runs in GitHub Actions |

## Web

| Check | Where | Result |
|---|---|---|
| ESLint + Prettier, `astro check`, build | dev machine, CI | ✅ |
| 46 Playwright e2e tests. They cover axe (no serious or critical issues), keyboard use, 200 % zoom, RTL, 24 h, offline, ETag, telemetry and GPC, and an alert at exactly 17:00 | dev machine (Chromium), CI | ✅ |
| Client JS size | dev machine | 16.7 KB gzip |
| Screenshots | dev machine | `docs/screenshots/web/` |

## Needs a runner or a human (not verified yet)

- **Audible horn on real hardware.** Test on an iPhone and an Android phone,
  locked, with the app in the background and silent mode off and on. Test
  the watch haptic too. No physical device was used.
- **Mac window and menu bar visual check.** It builds in CI and locally, but
  no screenshot exists yet: capturing the screen on the owner's Mac needs
  Screen Recording permission.
- **Widgets placed on a simulator home screen and Lock Screen.** The views
  build, and `#Preview` timelines exist.
- **Real-device notification delivery under Focus / Do Not Disturb**, and
  delivery after a reboot.
- **VoiceOver, TalkBack and screen readers by a human.** Automated checks
  cover the labels.
- **R2 S3 conditional writes against real R2**, and a staging deploy. Both
  need the owner's account and approval.
- **511 realtime against the live feed.** Needs a token and MTC
  authorization.
- **Cold-start time and app bundle size.** Not measured yet.
