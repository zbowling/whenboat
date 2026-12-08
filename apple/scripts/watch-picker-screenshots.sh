#!/usr/bin/env bash
# The watch's swap and trip picker (docs/platforms/apple.md "The watch's own
# choice") on a new watch simulator: WhenBoatWatchUITests in demo mode at the
# screenshot instant, at the default text size and the largest accessibility
# size, on a 46 mm and a 42 mm watch. Screenshots land in
# build/watch-picker-screenshots/<size>/, named as the tests name them.
#
#   apple/scripts/watch-picker-screenshots.sh          # creates, runs, deletes the simulators
#   KEEP=1 apple/scripts/watch-picker-screenshots.sh   # keeps them for inspection
#   RESULTS=… WATCH_TYPES="…" apple/scripts/watch-picker-screenshots.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataWatchPicker}"
RESULTS="${RESULTS:-build/watch-picker-screenshots}"
WATCH_TYPES="${WATCH_TYPES:-Apple Watch Series 12 (46mm);Apple Watch Series 12 (42mm)}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"
RESULTS=$(cd "$RESULTS" && pwd)

xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme WhenBoatWatchUITests \
  -destination 'generic/platform=watchOS Simulator' -derivedDataPath "$DERIVED" CODE_SIGNING_ALLOWED=NO -quiet
RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatWatchUITests_*.xctestrun' | head -1)

created=()
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  for udid in "${created[@]}"; do xcrun simctl delete "$udid" 2>/dev/null || true; done
}
trap cleanup EXIT

IFS=';' read -r -a types <<<"$WATCH_TYPES"
for type in "${types[@]}"; do
  size=$(echo "$type" | sed -E 's/.*\(([0-9]+mm)\).*/\1/')
  udid=$(xcrun simctl create "WB watch picker $size $$" "$type")
  created+=("$udid")
  xcrun simctl bootstatus "$udid" -b >/dev/null
  mkdir -p "$RESULTS/$size"
  TEST_RUNNER_WB_SHOT_DIR="$RESULTS/$size" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$udid" \
    -resultBundlePath "$RESULTS/$size.xcresult" -quiet
done
echo "Screenshots: $RESULTS"
