#!/usr/bin/env bash
# Boat progress, the answer panel's track continuum (the stable rail,
# docs/design/track-continuum.md), on fresh simulators: WhenBoat's
# TrackTests and Woodstock's WoodstockTrackTests on an iPhone 17, light then
# dark, and the key frames on an iPad Pro 13" (the two-column layout the Mac
# window shares). Demo mode at fixed instants, the ambient frozen at phase 0
# (`-WBTrackStill YES`), the status bar pinned to each instant. Screenshots
# land in build/track-screenshots/<run>/, named as the tests name them.
#
#   apple/scripts/track-screenshots.sh          # creates, runs, deletes the simulators
#   KEEP=1 apple/scripts/track-screenshots.sh   # keeps them for inspection
#   DERIVED=… RESULTS=… apple/scripts/track-screenshots.sh
#   SIM_PREFIX=… names the simulators it creates (default `Track`).
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataTrack}"
RESULTS="${RESULTS:-build/track-screenshots}"
PHONE_TYPE="${PHONE_TYPE:-iPhone 17}"
PAD_TYPE="${PAD_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-16GB}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

for scheme in WhenBoatUITests WoodstockUITests; do
  xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme "$scheme" \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
done
WB_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)
WS_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WoodstockUITests_*.xctestrun' | head -1)

SIM_PREFIX="${SIM_PREFIX:-Track}"
phone=$(xcrun simctl create "$SIM_PREFIX iPhone $$" "$PHONE_TYPE")
pad=$(xcrun simctl create "$SIM_PREFIX iPad $$" "$PAD_TYPE")
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  xcrun simctl delete "$phone" 2>/dev/null || true
  xcrun simctl delete "$pad" 2>/dev/null || true
}
trap cleanup EXIT
for udid in "$phone" "$pad"; do xcrun simctl bootstatus "$udid" -b >/dev/null; done

# run <udid> <name> <xctestrun> <status-bar time> <test> [env…]
run() {
  local udid=$1 name=$2 xctestrun=$3 time=$4 test=$5
  shift 5
  xcrun simctl status_bar "$udid" override --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi
  xcrun simctl status_bar "$udid" override --time "$time"
  env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$udid" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet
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
}

T="WhenBoatUITests/TrackTests"
W="WoodstockUITests/WoodstockTrackTests"
for appearance in light dark; do
  for udid in "$phone" "$pad"; do xcrun simctl ui "$udid" appearance "$appearance"; done
  suffix=$([ "$appearance" = dark ] && echo "-dark" || true)
  run "$phone" "phone-leave-soon-$appearance" "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testLeaveSoon" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "phone-switch-$appearance" "$WB_RUN" 2026-12-07T17:00:01.000-08:00 "$T/testTheSwitch" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "phone-boarding-$appearance" "$WB_RUN" 2026-12-07T17:12:00.000-08:00 "$T/testLikelyBoarding" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "phone-departed-$appearance" "$WB_RUN" 2026-12-07T17:21:00.000-08:00 "$T/testDepartedBoatUnderThePier" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "phone-tap-$appearance" "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testTappingABoatShowsItsCaption" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "phone-mode-switch-$appearance" "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testAModeSwitchMovesOnlyTheBuoy" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "ws-departed-$appearance" "$WS_RUN" 2026-12-08T17:27:00.000-08:00 "$W/testDepartedShuttleUnderThePier" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "ws-tap-$appearance" "$WS_RUN" 2026-12-08T17:04:00.000-08:00 "$W/testTappingTheShuttleShowsItsCaption" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "ws-leave-soon-$appearance" "$WS_RUN" 2026-12-08T17:04:00.000-08:00 "$W/testLeaveSoon" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$phone" "ws-past-leave-$appearance" "$WS_RUN" 2026-12-08T17:20:00.000-08:00 "$W/testPastLeaveTime" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  # The iPad draws a 2026 date's weekday wrong: a 2020 Monday and Tuesday (docs/platforms/apple.md, Screenshots).
  run "$pad" "pad-boarding-$appearance" "$WB_RUN" 2020-12-07T17:12:00.000-08:00 "$T/testLikelyBoarding" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
  run "$pad" "pad-ws-leave-soon-$appearance" "$WS_RUN" 2020-12-08T17:04:00.000-08:00 "$W/testLeaveSoon" TEST_RUNNER_WB_SHOT_SUFFIX="$suffix"
done
for udid in "$phone" "$pad"; do xcrun simctl ui "$udid" appearance light; done
run "$phone" phone-leave-now "$WB_RUN" 2026-12-07T16:59:30.000-08:00 "$T/testLeaveNow"
run "$phone" phone-boarding-24h "$WB_RUN" 2026-12-07T17:12:00.000-08:00 "$T/testLikelyBoarding24Hour"
run "$phone" phone-last-boat "$WB_RUN" 2026-12-07T20:05:00.000-08:00 "$T/testLastBoatInPort"
run "$phone" phone-no-more "$WB_RUN" 2026-12-07T20:30:00.000-08:00 "$T/testNoMoreBoatsToday"
run "$phone" phone-caption-lifetime "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testACaptionShowsForFourSeconds"
run "$phone" phone-languages "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testTheCaptionSpeaksTheAppsLanguage"
run "$phone" phone-largest-text "$WB_RUN" 2026-12-07T17:12:00.000-08:00 "$T/testLargestText"
run "$phone" phone-wave-motion "$WB_RUN" 2026-12-07T16:48:00.000-08:00 "$T/testWaveMotionSetting"
run "$phone" ws-wave-motion "$WS_RUN" 2026-12-08T17:04:00.000-08:00 "$W/testWaveMotionSetting"
echo "Screenshots: $RESULTS/<run>/"
