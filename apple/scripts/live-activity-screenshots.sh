#!/usr/bin/env bash
# The Live Activity (docs/domain/live-activity.md) on a fresh iPhone 17
# simulator, demo mode: each state on the Lock Screen and in the Dynamic
# Island (compact, then expanded), after the button flow (`On my way` →
# `Stop`) and Woodstock's check that it offers none yet (decision 13a is
# still open). Every state in light and again in dark, the two busiest
# with Increase Contrast on in each, then 24-hour time and the largest text
# the activity allows (xxLarge), and the appearance switched while it runs
# (`light-to-dark`, `dark-to-light`). `ONLY=light|dark|switch|more` runs
# one of those sets after the button flows. The system timers run on
# the real clock from each state's instant; the status bar (and the Lock
# Screen's clock) is pinned to it. Screenshots land in
# build/live-activity-screenshots/<state>/.
#
#   apple/scripts/live-activity-screenshots.sh          # creates, runs, deletes the simulator
#   KEEP=1 apple/scripts/live-activity-screenshots.sh   # keeps it for inspection
#   ONLY=dark apple/scripts/live-activity-screenshots.sh # every state in dark only
#   DERIVED=… RESULTS=… apple/scripts/live-activity-screenshots.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataLive}"
RESULTS="${RESULTS:-build/live-activity-screenshots}"
PHONE_TYPE="${PHONE_TYPE:-iPhone 17}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

for scheme in WhenBoatUITests WoodstockUITests; do
  xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme "$scheme" \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
done
WB_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WhenBoatUITests_*.xctestrun' | head -1)
WS_RUN=$(find "$DERIVED/Build/Products" -maxdepth 1 -name 'WoodstockUITests_*.xctestrun' | head -1)

phone=$(xcrun simctl create "Live Activity iPhone $$" "$PHONE_TYPE")
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  xcrun simctl delete "$phone" 2>/dev/null || true
}
trap cleanup EXIT
xcrun simctl bootstatus "$phone" -b >/dev/null
xcrun simctl status_bar "$phone" override --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi

# run <name> <xctestrun> <status-bar time> <test> [env…]
run() {
  local name=$1 xctestrun=$2 time=$3 test=$4
  shift 4
  # The status bar wants milliseconds: 2026-12-07T16:48:00.000-08:00.
  xcrun simctl status_bar "$phone" override --time "${time/:00-08:00/:00.000-08:00}"
  # A just-installed app sometimes fails to launch on the simulator ("No such process"): one retry.
  env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$phone" \
    -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet \
    || { rm -rf "$RESULTS/$name.xcresult"; env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" \
      -destination "id=$phone" -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet; } \
    || echo "FAILED: $name"
  mkdir -p "$RESULTS/$name"
  xcrun xcresulttool export attachments --path "$RESULTS/$name.xcresult" --output-path "$RESULTS/$name" >/dev/null || true
  python3 -I - "$RESULTS/$name" <<'PY'
import json, os, sys
d = sys.argv[1]
m = os.path.join(d, "manifest.json")
if os.path.exists(m):
    for test in json.load(open(m)):
        for a in test.get("attachments", []):
            src = os.path.join(d, a["exportedFileName"])
            name = a.get("suggestedHumanReadableName", a["exportedFileName"]).split("_0_")[0]
            if os.path.exists(src) and name:
                os.replace(src, os.path.join(d, name + os.path.splitext(src)[1]))
PY
}

T="WhenBoatUITests/LiveActivityScreens"
W="WoodstockUITests/LiveActivityScreens"
D=2026-12-07
# The button flows first, before any activity is left from a state.
run on-my-way-flow "$WB_RUN" "${D}T16:58:00-08:00" "$T/testOnMyWayStartsATrip"
run woodstock-flow "$WS_RUN" 2026-12-08T17:10:00-08:00 "$W/testShowOnLockScreenIsOffInWoodstock"
# state <name> <status-bar time> <launch arguments>
# state <name> <status-bar time> <launch arguments> [env…]
state() {
  local name=$1 time=$2 args=$3
  shift 3
  # A fresh install for every state: no activity, alert or answer left from the last one. Reusing the
  # install, about every other launch started no activity and photographed the bare Lock Screen.
  xcrun simctl uninstall "$phone" com.whenboat.app 2>/dev/null || true
  run "$name" "$WB_RUN" "$time" "$T/testLiveActivityState" TEST_RUNNER_WB_LIVE="$name" TEST_RUNNER_WB_LIVE_ARGS="$args" "$@"
}
# every <suffix>: each state, named <state><suffix>, in the current appearance.
every() {
  state "countdown$1" "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
  state "leave-now$1" "${D}T17:01:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show -WBDemoLiveAt ${D}T17:01:00-08:00"
  state "next-boat-switch$1" "${D}T17:04:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show -WBDemoLiveAt ${D}T17:04:00-08:00"
  state "on-my-way$1" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip"
  state "on-track$1" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip onTrack"
  state "might-make$1" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip close"
  state "cannot-next-boat$1" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip cannot"
  state "arrived$1" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip arrived"
  # Its final content stays on the Lock Screen until the boat's arrival (the next launch ends it).
  state "ended$1" "${D}T17:20:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip arrived -WBDemoLiveAt ${D}T17:20:00-08:00"
}
# hc <suffix>: the two busiest states, with Increase Contrast on.
hc() {
  xcrun simctl ui "$phone" increase_contrast enabled
  state "countdown$1-hc" "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
  state "cannot-next-boat$1-hc" "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip cannot"
  xcrun simctl ui "$phone" increase_contrast disabled
}
# On a new simulator the first few launches start no activity (seen 2026-12-08, iOS 27.2): two throwaway
# states first, so the photographed ones find the system ready.
state warmup-1 "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
state warmup-2 "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
# want <set>: true when ONLY is unset or names that set (light, dark, switch, more).
want() { [ -z "${ONLY:-}" ] || [ "$ONLY" = "$1" ]; }
# Every state in light and in dark, each with Increase Contrast on for the busiest two.
if want light; then
  xcrun simctl ui "$phone" appearance light
  every ""
  hc ""
fi
if want dark; then
  xcrun simctl ui "$phone" appearance dark
  every -dark
  hc -dark
  xcrun simctl ui "$phone" appearance light
fi
# The appearance changes while the activity runs, as Automatic does at sunset and sunrise: the
# Lock Screen redraws the content the app posted in the other appearance (ONLY=switch runs just these).
if want switch; then
  xcrun simctl ui "$phone" appearance light
  state countdown-light-to-dark "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show" TEST_RUNNER_WB_LIVE_SWITCH=dark
  xcrun simctl ui "$phone" appearance light
  state cannot-next-boat-light-to-dark "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip cannot" TEST_RUNNER_WB_LIVE_SWITCH=dark
  xcrun simctl ui "$phone" appearance dark
  state countdown-dark-to-light "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show" TEST_RUNNER_WB_LIVE_SWITCH=light
  xcrun simctl ui "$phone" appearance light
fi
# 24-hour time and the largest text size the activity allows (ONLY=more).
if want more; then
  state countdown-24h "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show -WBClock h24"
  xcrun simctl ui "$phone" content_size extra-extra-large
  state countdown-xxlarge "${D}T16:48:00-08:00" "-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
  state cannot-next-boat-xxlarge "${D}T16:58:00-08:00" "-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip -WBDemoTrip cannot"
  xcrun simctl ui "$phone" content_size large
fi
echo "Screenshots: $RESULTS"
