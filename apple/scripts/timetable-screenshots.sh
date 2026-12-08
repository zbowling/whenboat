#!/usr/bin/env bash
# The full timetable beside the answer (iPad's two columns, which the Mac
# window shares): TimetableScrollTests on a fresh iPad Pro 13", light then
# dark, in demo mode at fixed instants. Screenshots land in
# build/timetable-screenshots/<run>/, named as the tests name them.
#
#   apple/scripts/timetable-screenshots.sh          # creates, runs, deletes the simulator
#   KEEP=1 apple/scripts/timetable-screenshots.sh   # keeps it for inspection
#   DERIVED=… RESULTS=… apple/scripts/timetable-screenshots.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataTimetable}"
RESULTS="${RESULTS:-build/timetable-screenshots}"
PAD_TYPE="${PAD_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-16GB}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)

pad=$(xcrun simctl create "Timetable iPad $$" "$PAD_TYPE")
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  xcrun simctl delete "$pad" 2>/dev/null || true
}
trap cleanup EXIT
xcrun simctl bootstatus "$pad" -b >/dev/null
xcrun simctl status_bar "$pad" override --batteryState charged --batteryLevel 100 --wifiBars 3 --dataNetwork wifi
# The iPad draws a 2026 date's weekday wrong: a 2020 Monday (docs/platforms/apple.md, Screenshots).
xcrun simctl status_bar "$pad" override --time 2020-12-07T17:12:00.000-08:00

for appearance in light dark; do
  xcrun simctl ui "$pad" appearance "$appearance"
  suffix=$([ "$appearance" = dark ] && echo "-dark" || true)
  name="pad-$appearance"
  TEST_RUNNER_WB_SHOT_SUFFIX="$suffix" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$pad" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:WhenBoatUITests/TimetableScrollTests -quiet
  mkdir -p "$RESULTS/$name"
  xcrun xcresulttool export attachments --path "$RESULTS/$name.xcresult" --output-path "$RESULTS/$name" >/dev/null
  # Each screenshot under the name its test gave it.
  python3 -I - "$RESULTS/$name" <<'PY'
import json, os, sys
d = sys.argv[1]
for test in json.load(open(os.path.join(d, "manifest.json"))):
    for a in test.get("attachments", []):
        src = os.path.join(d, a["exportedFileName"])
        name = a.get("suggestedHumanReadableName", a["exportedFileName"]).split("_0_")[0]
        if os.path.exists(src) and name:
            os.replace(src, os.path.join(d, name + os.path.splitext(src)[1]))
PY
done
xcrun simctl ui "$pad" appearance light
echo "Screenshots: $RESULTS/<run>/"
