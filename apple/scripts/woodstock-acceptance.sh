#!/usr/bin/env bash
# Woodstock by WhenBoat's flows on a fresh iPhone simulator, on the real
# bundled timetable at Tue 2026-12-08 5:04 PM (WoodstockFlowTests): the
# direction switch and its memory, Monday's quiet panel (no rows, no remind
# action), the largest text size, an alert for the
# other direction (its own dock's minutes, and back with the switch), a
# demo timetable without the shuttle (the empty panel, never another route),
# Settings' `Notifications are off` row following iOS Settings while the
# sheet stays open (denied in context, so it needs this fresh simulator, then
# turned on, off and on), and a horn leave alert armed from the panel
# (`Reminder set · 5:16 PM`) through WhenBoat's shared reminder code; then
# the OS notification queue.
#
#   apple/scripts/woodstock-acceptance.sh            # creates, runs, deletes a simulator
#   KEEP=1 apple/scripts/woodstock-acceptance.sh     # keeps it for inspection
#   SIM_NAME=my-sim apple/scripts/woodstock-acceptance.sh   # names the simulator it creates
#
# The test pins the app's clock to Dec 8; the OS keeps the alert because the
# app moves a pinned clock's requests onto the real clock by whole days
# (`AppConfig.alertShift`), and the dump reports them back on the app's clock.
# The alert's body must name the docks as the screen does (`Alameda Landing`,
# `Jack London Square`), never the data's names: the run fails otherwise.
#
# Why the simulator boots twice: on a just-created simulator SpringBoard's
# notification server can lack a just-installed app's local client
# ("Dropping records because local client does not exist" in its log), so
# `UNUserNotificationCenter.add` fails with "Source is not authorized" even
# after Allow. Booting again with the app installed gives it one. Then, as
# in reminder-acceptance.sh, the app is launched once and the run waits for
# its debug dump of the OS queue, which proves the server answers it.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataWoodstockUITests}"
RESULTS=build/woodstock-acceptance
DEVICE_TYPE="${DEVICE_TYPE:-iPhone 17}"
BUNDLE=com.whenboat.woodstock
mkdir -p "$RESULTS"

xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme WoodstockUITests \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
XCTESTRUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WoodstockUITests_*.xctestrun' | head -1)
APP="$DERIVED/Build/Products/Debug-iphonesimulator/Woodstock.app"

udid=$(xcrun simctl create "${SIM_NAME:-Woodstock acceptance $$}" "$DEVICE_TYPE")
cleanup() { [ "${KEEP:-0}" = 1 ] || xcrun simctl delete "$udid" 2>/dev/null || true; }
trap cleanup EXIT
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl install "$udid" "$APP"
xcrun simctl shutdown "$udid"
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl status_bar "$udid" override --time "2026-12-08T17:04:00.000-08:00" \
  --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi
# SpringBoard can refuse a launch for a few seconds after a boot.
for try in $(seq 1 20); do
  xcrun simctl launch "$udid" "$BUNDLE" -WBFixedNow 2026-12-08T17:04:00-08:00 -WBDumpNotifications YES >/dev/null 2>&1 && break
  [ "$try" = 20 ] && { echo "SpringBoard never launched Woodstock on $udid" >&2; exit 1; }
  sleep 3
done
dump="$(xcrun simctl get_app_container "$udid" "$BUNDLE" data)/Documents/pending-notifications.json"
for _ in $(seq 1 180); do [ -f "$dump" ] && break; sleep 1; done
[ -f "$dump" ] || { echo "the notification server never answered Woodstock on $udid" >&2; exit 1; }
xcrun simctl terminate "$udid" "$BUNDLE" 2>/dev/null || true
rm -f "${dump%.json}.log.jsonl"

rm -rf "$RESULTS/flow.xcresult"
xcodebuild test-without-building -xctestrun "$XCTESTRUN" -destination "id=$udid" \
  -resultBundlePath "$RESULTS/flow.xcresult" -only-testing:WoodstockUITests/WoodstockFlowTests -quiet

echo "OS notification queue after each change (expect one horn.caf alert at 2026-12-09T01:16:00Z while armed):"
# The test run reinstalls the app, so its data container is a new one.
python3 -I - "$(xcrun simctl get_app_container "$udid" "$BUNDLE" data)/Documents/pending-notifications.log.jsonl" <<'PY'
import json, sys
bodies = []
for i, line in enumerate(open(sys.argv[1])):
    d = json.loads(line)
    alerts = [(p["identifier"], p["fireAt"], p["sound"], p["interruptionLevel"]) for p in d["pending"]
              if not p["identifier"].startswith("routine")]
    bodies += [p["body"] for p in d["pending"] if not p["identifier"].startswith("routine")]
    print(i, "authorization", d["authorization"], alerts)
for b in sorted(set(bodies)):
    print("body:", b)
named = [b for b in bodies if "Alameda Landing" in b and "Jack London Square" in b]
assert bodies, "no leave alert was ever pending"
assert named == bodies, "an alert's body uses the data's names, not the dock labels"
PY
echo "Screenshots: xcrun xcresulttool export attachments --path $RESULTS/flow.xcresult --output-path <dir>"
