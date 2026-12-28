#!/usr/bin/env bash
# Both ends of the trip (docs/design/arrive-by.md): EndsTests on a fresh
# iPhone 17 and iPad Pro 13", light then dark. Screenshots land in
# build/ends-screenshots/<device>-<appearance>/, named as the tests name them.
#
#   apple/scripts/ends-screenshots.sh          # creates, runs, deletes the simulators
#   KEEP=1 apple/scripts/ends-screenshots.sh   # keeps them for inspection
#   DERIVED=… RESULTS=… ONLY=EndsTests/testOffline apple/scripts/ends-screenshots.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataEnds}"
RESULTS="${RESULTS:-build/ends-screenshots}"
ONLY="${ONLY:-EndsTests}"
PAD_TYPE="${PAD_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-16GB}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"
xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)

made=()
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  for udid in "${made[@]}"; do xcrun simctl delete "$udid" 2>/dev/null || true; done
}
trap cleanup EXIT

# one <device> <appearance> <udid>
one() {
  local out="$RESULTS/$1-$2" suffix="" status=0
  [ "$2" = dark ] && suffix="-dark"
  xcrun simctl bootstatus "$3" -b >/dev/null
  xcrun simctl ui "$3" appearance "$2"
  xcrun simctl status_bar "$3" override --time 2026-12-07T16:48:00.000-08:00 --batteryState charged --batteryLevel 100 --wifiBars 3
  TEST_RUNNER_WB_SHOT_SUFFIX="$suffix" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$3" \
    -resultBundlePath "$out.xcresult" -only-testing:"WhenBoatUITests/$ONLY" >"$out.log" 2>&1 || status=$?
  mkdir -p "$out"
  xcrun xcresulttool export attachments --path "$out.xcresult" --output-path "$out" >/dev/null
  python3 -I - "$out" <<'PY'
import json, os, sys
d = sys.argv[1]
for test in json.load(open(os.path.join(d, "manifest.json"))):
    for a in test.get("attachments", []):
        src = os.path.join(d, a["exportedFileName"])
        name = a.get("suggestedHumanReadableName", a["exportedFileName"]).split("_0_")[0]
        if os.path.exists(src) and name:
            os.replace(src, os.path.join(d, name + os.path.splitext(src)[1]))
PY
  grep -E "Test Case.*(passed|failed)|error:" "$out.log" | sed "s/^/$1-$2: /" || true
  return "$status"
}

pids=()
for appearance in light dark; do
  for device in phone pad; do
    type="iPhone 17"
    [ "$device" = pad ] && type="$PAD_TYPE"
    udid=$(xcrun simctl create "Ends $device $appearance $$" "$type" 2>/dev/null)
    made+=("$udid")
    one "$device" "$appearance" "$udid" &
    pids+=($!)
  done
done
failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
exit "$failed"
