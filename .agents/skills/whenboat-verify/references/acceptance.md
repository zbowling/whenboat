# Acceptance recipes

All recipes use **demo mode** (synthetic data, visibly marked) at the fixed
instant **Mon 2026-12-07 16:48 PT** unless a case needs another time. Demo
mode never touches real settings or cache.

## Contents
1. Apple simulators (iPhone, iPad, Watch)
2. Reminder acceptance test (iOS)
3. Mac
4. Android emulator
5. Web
6. Service

## 1. Apple simulators

Xcode 27.2 is required. If `xcode-select -p` points at CommandLineTools,
prefix commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

```bash
apple/scripts/run-ios.sh "iPhone 17"                       # build, install, launch demo at 16:48
xcrun simctl status_bar "iPhone 17" override --time "4:48" --batteryState charged --batteryLevel 100
xcrun simctl ui "iPhone 17" appearance dark                # or light
xcrun simctl ui "iPhone 17" content_size accessibility-extra-extra-extra-large   # largest text
xcrun simctl launch "iPhone 17" com.whenboat.app -WBDemo YES -WBFixedNow 2026-12-07T16:48:00-08:00 -WBClock h24 -WBOpen timetable
xcrun simctl io "iPhone 17" screenshot docs/screenshots/ios/<name>.png
```

Launch arguments: `-WBDemo YES`, `-WBFixedNow <RFC3339>`, `-WBClock h12|h24`,
`-WBOpen timetable|reminder|settings|route|route-to|notices`, `-WBSetup ask|fallback|done`
(the first run), `-WBDumpNotifications YES`
(debug builds), `-WBDemoCancel <tripId>` (debug: synthetic cancellation).
A pinned day already past still arms leave alerts: the OS request moves
onto the real clock by whole days (`AppConfig.alertShift`), and the dump
reports `fireAt` on the app's clock.

iPad: same with `"iPad Pro 13-inch (M5)"` (two-column layout).
Watch: build the `WhenBoatWatch` scheme for `platform=watchOS Simulator`,
install `build/DerivedData/Build/Products/Debug-watchsimulator/WhenBoat.app`,
launch `com.whenboat.app.watchkitapp` with the same arguments.

## 2. Reminder acceptance test (iOS)

The brief's acceptance test: pick the 5:20 although an earlier boat is
catchable, 15 min travel + 5 min margin → exactly one 5:00 PM alert with the
bundled horn.

```bash
xcrun simctl uninstall "iPhone 17" com.whenboat.app
cd apple && xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'platform=iOS Simulator,name=iPhone 17' -resultBundlePath build/UITests.xcresult \
  -only-testing:WhenBoatUITests/ReminderAcceptanceTests/testArmThe520WithHornAtExactly500
cat "$(xcrun simctl get_app_container 'iPhone 17' com.whenboat.app data)/Documents/pending-notifications.log.jsonl"
```

Each log line is a snapshot of the OS queue. Expect, after arming: one entry,
id `sfbay|2026-12-07|SEA-sf--1720|sf-ferry-building`, `fireAt`
`2026-12-08T01:00:00Z`, `sound` `horn.caf`, `interruptionLevel` `2`; after the
duplicate tap still one; after the cancellation zero. Screenshots are XCTest
attachments: `xcrun xcresulttool export attachments --path build/UITests.xcresult --output-path <dir>`.

Denied permission (fresh install, separate run):
`TEST_RUNNER_WB_DENY_TEST=1 xcodebuild test … -only-testing:WhenBoatUITests/ReminderAcceptanceTests/testDeniedPermissionNeverClaimsArmed`.

## 3. Mac

Build/run the `WhenBoat` scheme for `platform=macOS` with the demo arguments
in the scheme's Run arguments. Check the menu-bar label (`12 min` within the
hour, else `Leave 5:00`), the popover, ⌘R / ⌘D / ⌘T, and Settings → Show in
menu bar. Screenshots need Screen Recording permission for the capturing app.

## 4. Android emulator

```bash
cd android && export JAVA_HOME=$(mise where java) ANDROID_HOME=$HOME/Library/Android/sdk
./gradlew :app:installDebug
adb shell am start -n <applicationId>/.MainActivity --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00
adb exec-out screencap -p > docs/screenshots/android/<name>.png
adb shell dumpsys alarm | grep -A3 <applicationId>          # exact alarm for a reminder
adb shell dumpsys notification --noredact | grep -A5 <applicationId>
adb shell settings put system font_scale 2.0                 # large text (reset to 1.0)
adb shell cmd uimode night yes                               # dark (no to reset)
```

See `android/README.md` for the AVD name, the application id and the
reminder acceptance steps on Android.

## 5. Web

```bash
cd web && npm run test:e2e        # Playwright with a mocked API and a paused clock at 16:48 PT
cd web && npm run screenshots     # writes docs/screenshots/web/
cd web && npm run test:site       # whenboat.com: builds it at the pinned clock, wrangler dev on :8792 (SITE_PORT=… moves it)
cd web && npm run screenshots:site # writes docs/screenshots/site/
make dev                          # live: API on :8787 (after `make demo`) + board on :4321
```

## 6. Service

```bash
cd service && npm run demo:seed && npm run dev
curl -s localhost:8787/v1/regions/sfbay/manifest | jq .schedule
curl -s "localhost:8787/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane" | jq '.sailings[0]'
cd service && npm run test:feed   # real-feed smoke test (network; not part of npm test)
```
Stop the dev server when done.
