#!/usr/bin/env bash
# From where you are (docs/domain/travel-time.md) on a fresh iPhone
# simulator, for WhenBoat and Woodstock:
#
#   1. demo mode (an injected `Demo location` on the synthetic table, never an
#      OS location API): location on, can't make it, off then on, and iOS
#      denied (`LocationTests`, `WoodstockLocationTests`), each at its own
#      status-bar time, with screenshots in build/location-acceptance/;
#   2. CoreLocation for real (WhenBoat, not demo): the Settings switch's When
#      In Use prompt, then a one-shot fix from `xcrun simctl location … set`
#      at distinctive digits, on the travel table in $WB_TRAVEL_TABLE (default:
#      the bundled one, or the pipeline's git-ignored service/.data/travel);
#   3. the in-memory checks: after the app is stopped, the digits (decimal
#      and E6) appear in neither app's data or App Group container nor in
#      the unified log.
#
#   apple/scripts/location-acceptance.sh          # creates, runs, deletes a simulator
#   KEEP=1 apple/scripts/location-acceptance.sh   # keeps it for inspection
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataLocation}"
RESULTS=build/location-acceptance
DEVICE_TYPE="${DEVICE_TYPE:-iPhone 17}"
# Distinctive digits, about 1.9 km north of the Oakland terminal.
LAT=37.812345 LON=-122.276543
if [ -z "${WB_TRAVEL_TABLE+x}" ]; then
  WB_TRAVEL_TABLE=""
  [ -f ../service/.data/travel/sfbay-travel.deflate ] && WB_TRAVEL_TABLE="$(cd ../service/.data/travel && pwd)"
fi
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

for scheme in WhenBoatUITests WoodstockUITests; do
  xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme "$scheme" \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
done
WB_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)
WS_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WoodstockUITests_*.xctestrun' | head -1)

udid=$(xcrun simctl create "Location acceptance $$" "$DEVICE_TYPE")
cleanup() { [ "${KEEP:-0}" = 1 ] || xcrun simctl delete "$udid" 2>/dev/null || true; }
trap cleanup EXIT
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl location "$udid" set "$LAT,$LON"

# run <name> <xctestrun> <test> <status-bar time> [env…]
run() {
  local name=$1 xctestrun=$2 test=$3 time=$4
  shift 4
  xcrun simctl status_bar "$udid" override --time "$time" \
    --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi
  env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$udid" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet
  mkdir -p "$RESULTS/$name"
  xcrun xcresulttool export attachments --path "$RESULTS/$name.xcresult" --output-path "$RESULTS/$name" >/dev/null
}

run wb-on "$WB_RUN" WhenBoatUITests/LocationTests/testLocationOnLeavesFromHere 2026-12-07T16:48:00.000-08:00
run wb-cant "$WB_RUN" WhenBoatUITests/LocationTests/testCantMakeIt 2026-12-07T17:12:00.000-08:00
run wb-invite "$WB_RUN" WhenBoatUITests/LocationTests/testLocationOffInvitesAndKeepsCustomTime 2026-12-07T16:48:00.000-08:00
run wb-off "$WB_RUN" WhenBoatUITests/LocationTests/testOffByDefaultThenOn 2026-12-07T16:48:00.000-08:00
run wb-denied "$WB_RUN" WhenBoatUITests/LocationTests/testDeniedShowsTheStatusRowOnly 2026-12-07T16:48:00.000-08:00
run ws-on "$WS_RUN" WoodstockUITests/WoodstockLocationTests/testLocationOnLeavesFromHere 2026-12-08T17:04:00.000-08:00
run ws-cant "$WS_RUN" WoodstockUITests/WoodstockLocationTests/testCantMakeTheLastBoat 2026-12-08T19:12:00.000-08:00
run ws-off "$WS_RUN" WoodstockUITests/WoodstockLocationTests/testOffByDefaultThenOn 2026-12-08T17:04:00.000-08:00
run ws-denied "$WS_RUN" WoodstockUITests/WoodstockLocationTests/testDeniedShowsTheStatusRowOnly 2026-12-08T17:04:00.000-08:00
run wb-real "$WB_RUN" WhenBoatUITests/LocationTests/testRealLocation 2026-12-07T16:30:00.000-08:00 \
  TEST_RUNNER_WB_REAL_LOCATION=1 TEST_RUNNER_WB_TRAVEL_TABLE="$WB_TRAVEL_TABLE"

# In memory only: stop both apps, then look for the digits everywhere they could have gone.
xcrun simctl terminate "$udid" com.whenboat.app 2>/dev/null || true
xcrun simctl terminate "$udid" com.whenboat.woodstock 2>/dev/null || true
digits='37\.?812345|122\.?276543|37812345|122276543'
places=()
for bundle in com.whenboat.app com.whenboat.woodstock; do
  places+=("$(xcrun simctl get_app_container "$udid" "$bundle" data)")
  for group in $(xcrun simctl get_app_container "$udid" "$bundle" groups 2>/dev/null | awk '{print $2}'); do places+=("$group"); done
done
found=0
for p in "${places[@]}"; do
  if grep -rlaE "$digits" "$p" 2>/dev/null; then found=1; fi
  # Binary plists (UserDefaults) too.
  while IFS= read -r -d '' f; do
    plutil -convert xml1 -o - "$f" 2>/dev/null | grep -qE "$digits" && { echo "$f"; found=1; }
  done < <(find "$p" -name '*.plist' -print0 2>/dev/null)
done
xcrun simctl spawn "$udid" log show --last 30m --style compact \
  --predicate 'process == "WhenBoat" OR process == "Woodstock"' > "$RESULTS/unified-log.txt" 2>/dev/null || true
if grep -qE "$digits" "$RESULTS/unified-log.txt"; then echo "the unified log has the digits"; found=1; fi
echo "Searched ${#places[@]} containers and $(wc -l < "$RESULTS/unified-log.txt") log lines for $LAT,$LON (decimal and E6)."
[ "$found" = 0 ] || { echo "FAILED: a position left memory" >&2; exit 1; }
echo "OK: no position in any container or the unified log."
echo "Screenshots: $RESULTS/<run>/ (manifest.json names each)."
