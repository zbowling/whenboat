#!/usr/bin/env bash
# Directions to the terminal (docs/design/directions.md), WhenBoat and
# Woodstock, on a new iPhone and a new iPad simulator:
#
#   1. the flows (`DirectionsTests`, `WoodstockDirectionsTests`): after FROM
#      and on the You line, one app opens at once, more ask `Open directions
#      in` (a popover on iPad), a pick is remembered, Cancel isn't, Waze only
#      for a drive, the Settings row. `-WBMapApps` stands in for the installed
#      map apps and a tap only notes its link: no real map app opens;
#   2. screenshots (`testScreenshots`) on the iPhone: English light, dark and
#      at the largest text size (the route caps at AX2), Spanish and
#      Traditional Chinese; the iPad in English.
#
# Results and PNGs in build/directions-acceptance/ (OUT=<dir> copies the PNGs
# there too).
#
#   apple/scripts/directions-acceptance.sh          # creates, runs, deletes two simulators
#   KEEP=1 apple/scripts/directions-acceptance.sh   # keeps them for inspection
#   SIM_NAME=<name> …                               # names them <name>-iphone and <name>-ipad
#   FLOWS=0 …                                       # screenshots only
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataDirections}"
RESULTS=build/directions-acceptance
NAME="${SIM_NAME:-Directions acceptance $$}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

for scheme in WhenBoatUITests WoodstockUITests; do
  xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme "$scheme" \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
done
WB_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)
WS_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WoodstockUITests_*.xctestrun' | head -1)

iphone=$(xcrun simctl create "$NAME-iphone" "${IPHONE:-iPhone 17 Pro}")
ipad=$(xcrun simctl create "$NAME-ipad" "${IPAD:-iPad Pro 11-inch (M5)}")
cleanup() { [ "${KEEP:-0}" = 1 ] || { xcrun simctl delete "$iphone" 2>/dev/null || true; xcrun simctl delete "$ipad" 2>/dev/null || true; }; }
trap cleanup EXIT
for d in "$iphone" "$ipad"; do
  xcrun simctl bootstatus "$d" -b >/dev/null
  xcrun simctl status_bar "$d" override --time 2026-12-07T16:48:00.000-08:00 \
    --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi
done

# run <name> <udid> <xctestrun> <only-testing> [env…]
run() {
  local name=$1 udid=$2 xctestrun=$3 test=$4
  shift 4
  env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$udid" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet
  mkdir -p "$RESULTS/$name"
  xcrun xcresulttool export attachments --path "$RESULTS/$name.xcresult" --output-path "$RESULTS/$name" >/dev/null
}

# 1. The flows, iPhone then iPad (FLOWS=0 skips them: screenshots only).
[ "${FLOWS:-1}" = 0 ] || for d in iphone ipad; do
  udid=$([ $d = iphone ] && echo "$iphone" || echo "$ipad")
  run "wb-flows-$d" "$udid" "$WB_RUN" WhenBoatUITests/DirectionsTests
  run "ws-flows-$d" "$udid" "$WS_RUN" WoodstockUITests/WoodstockDirectionsTests
done

# 2. Screenshots: <name> <udid> <appearance> <content size> <lang>
shots() {
  local name=$1 udid=$2 look=$3 size=$4 lang=$5
  xcrun simctl ui "$udid" appearance "$look"
  xcrun simctl ui "$udid" content_size "$size"
  run "wb-$name" "$udid" "$WB_RUN" WhenBoatUITests/DirectionsTests/testScreenshots TEST_RUNNER_WB_SHOT_LANG="$lang"
  run "ws-$name" "$udid" "$WS_RUN" WoodstockUITests/WoodstockDirectionsTests/testScreenshots TEST_RUNNER_WB_SHOT_LANG="$lang"
}
shots iphone-light "$iphone" light large en
shots iphone-dark "$iphone" dark large en
shots iphone-ax5 "$iphone" light accessibility-extra-extra-extra-large en
shots iphone-es "$iphone" light large es
shots iphone-zh-Hant "$iphone" dark large zh-Hant
shots ipad-light "$ipad" light large en

if [ -n "${OUT:-}" ]; then
  mkdir -p "$OUT"
  for dir in "$RESULTS"/*/; do
    base=$(basename "$dir")
    # The attachments' manifest names each PNG after its XCTAttachment.
    python3 -I - "$dir" "$OUT" "$base" <<'PY'
import json, os, shutil, sys
src, out, base = sys.argv[1:4]
manifest = os.path.join(src, "manifest.json")
if os.path.exists(manifest):
    for test in json.load(open(manifest)):
        for a in test.get("attachments", []):
            name = a.get("suggestedHumanReadableName", a["exportedFileName"]).split("_")[0]
            shutil.copy(os.path.join(src, a["exportedFileName"]), os.path.join(out, f"{base}-{name}.png"))
PY
  done
fi
echo "Directions acceptance: passed. Results in apple/$RESULTS"
