#!/usr/bin/env bash
# The iOS reminder acceptance test ("Catch this boat") on fresh simulators:
# the grant flow (exactly one 4:55 PM request with horn.caf), then on the same
# simulator the panel's `Reminder set · 4:55 PM`, a renamed trip and late
# deliveries, renamed trips keeping the rider's Lock Screen choice, a cancelled
# boat's notice and notification the next day and an alert on a date with no
# timetable, and the deny flow on its own new iPhone simulator; then the OS
# notification queue and the running Live Activities.
#
#   apple/scripts/reminder-acceptance.sh            # creates, runs, deletes two simulators
#   KEEP=1 apple/scripts/reminder-acceptance.sh     # keeps them for inspection
#
# Why fresh simulators and a readiness probe (docs/platforms/apple.md):
# iOS asks for notification permission once per install, and `xcodebuild test`
# installs over an existing app, so a reused simulator shows no prompt. And on
# a just-booted simulator the notification daemon can take a while to answer a
# just-installed app; until it does, the app can't ask, so no prompt appears.
# The probe launches the app once and waits until its debug dump of the OS
# queue exists, which proves the daemon answers it.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED=build/DerivedDataUITests
RESULTS=build/reminder-acceptance
DEVICE_TYPE="${DEVICE_TYPE:-iPhone 17}"
mkdir -p "$RESULTS"

xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
XCTESTRUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)
APP="$DERIVED/Build/Products/Debug-iphonesimulator/WhenBoat.app"

created=()
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  for d in "${created[@]}"; do xcrun simctl delete "$d" 2>/dev/null || true; done
}
trap cleanup EXIT

# A new simulator (its id in $FRESH), booted, its status bar at the test's
# 3:30 PM, the app installed and answered by the notification daemon.
fresh() {
  local udid dump
  udid=$(xcrun simctl create "WhenBoat reminder $1 $$" "$DEVICE_TYPE")
  created+=("$udid")
  FRESH=$udid
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl status_bar "$udid" override --time "2026-12-07T15:30:00.000-08:00" \
    --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi
  xcrun simctl install "$udid" "$APP"
  xcrun simctl launch "$udid" com.whenboat.app -WBDemo YES -WBFixedNow 2026-12-07T15:30:00-08:00 \
    -WBDumpNotifications YES >/dev/null
  dump="$(xcrun simctl get_app_container "$udid" com.whenboat.app data)/Documents/pending-notifications.json"
  for _ in $(seq 1 180); do [ -f "$dump" ] && break; sleep 1; done
  [ -f "$dump" ] || { echo "the notification daemon never answered WhenBoat on $udid" >&2; exit 1; }
  xcrun simctl terminate "$udid" com.whenboat.app 2>/dev/null || true
  rm -f "${dump%.json}.log.jsonl"
}

run() { # device, test, result name, extra env
  local device=$1 test=$2 name=$3
  rm -rf "$RESULTS/$name.xcresult"
  env "${@:4}" xcodebuild test-without-building -xctestrun "$XCTESTRUN" -destination "id=$device" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"WhenBoatUITests/ReminderAcceptanceTests/$test" -quiet
}

fresh grant
grant=$FRESH
run "$grant" testArmThe520WithHornAtExactly455 grant
# The panel's own action follows arming and removal (`Reminder set · 4:55 PM`).
run "$grant" testThePanelSaysReminderSetForItsOwnSailing panel
# Same simulator (notifications allowed): a renamed trip, then late deliveries.
run "$grant" testRenamedTripThenLateDelivery delivery
run "$grant" testRenamedTripKeepsTheLockScreenChoice lockscreen
run "$grant" testACancelledBoatsNoticeEndsWithItsDay notice
run "$grant" testACancelledBoatsNotificationGoesWithItsMessage withdrawn
run "$grant" testAnAlertOnADateWithNoTimetableKeepsItsBoat unverified
fresh deny
deny=$FRESH
run "$deny" testDeniedPermissionNeverClaimsArmed deny TEST_RUNNER_WB_DENY_TEST=1

echo "OS notification queue after each change (grant run):"
python3 -I - "$(xcrun simctl get_app_container "$grant" com.whenboat.app data)/Documents/pending-notifications.log.jsonl" <<'PY'
import json, sys
for i, line in enumerate(open(sys.argv[1])):
    d = json.loads(line)
    alerts = [(p["identifier"], p["fireAt"], p["sound"], p["interruptionLevel"]) for p in d["pending"]
              if not p["identifier"].startswith("routine")]
    activities = [(a["key"], a["timerStart"], a["leaveBy"]) for a in d.get("liveActivities", [])]
    print(i, "authorization", d["authorization"], alerts, "activities", activities)
PY
echo "Screenshots: xcrun xcresulttool export attachments --path $RESULTS/<grant|panel|delivery|lockscreen|notice|withdrawn|unverified|deny>.xcresult --output-path <dir>"
