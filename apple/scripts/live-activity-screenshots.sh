#!/usr/bin/env bash
# The Live Activity (docs/domain/live-activity.md) on a fresh iPhone 17
# simulator, demo mode: each state on the Lock Screen and in the Dynamic
# Island (compact, then expanded), after the button flows (`On my way` →
# `Stop`, then `Stop` on the Lock Screen) and Woodstock's check that it offers none (decision 13a). Every
# state in light and again in dark; with Increase Contrast on, the countdown
# and the busiest trip in light and every trip in dark; the appearance
# switched while it runs (`light-to-dark`, `dark-to-light`); then 24-hour
# time, and the countdown and every trip at the largest text the activity
# allows (xxLarge). `ONLY=light|dark|switch|more` runs one of those sets after
# the button flows. Each state must show its words on the Lock Screen
# (`TEST_RUNNER_WB_LIVE_EXPECT`): one that doesn't is tried again, and the
# script exits 1 naming any that never did. The system timers run on the real
# clock from each state's instant; the status bar (and the Lock Screen's
# clock) is pinned to it. Screenshots land in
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

# States that never came out as asked: the script fails, listing them, after the rest.
FAILED=""
# run <name> <xctestrun> <status-bar time> <test> [env…]: up to three tries, `$BEFORE` before each.
run() {
  local name=$1 xctestrun=$2 time=$3 test=$4 try ok=0
  shift 4
  # The status bar wants milliseconds: 2026-12-07T16:48:00.000-08:00.
  xcrun simctl status_bar "$phone" override --time "${time/:00-08:00/:00.000-08:00}"
  # A try fails when the app didn't launch ("No such process", seen on a just-installed app) or, for a
  # state, when the Lock Screen didn't show the words asked for (`TEST_RUNNER_WB_LIVE_EXPECT`).
  for try in 1 2 3; do
    ${BEFORE:-true}
    rm -rf "$RESULTS/$name.xcresult"
    if env "$@" xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$phone" \
      -resultBundlePath "$RESULTS/$name.xcresult" -only-testing:"$test" -quiet; then
      ok=1
      break
    fi
    echo "Try $try of $name failed"
  done
  [ "$ok" = 1 ] || { echo "FAILED: $name"; FAILED="$FAILED $name"; }
  rm -rf "${RESULTS:?}/$name"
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
# ready: a fresh install the notification daemon has answered (its dump exists). Until it does, a just-installed
# app can't ask for permission, so no alert is set (as in reminder-acceptance.sh; 2 minutes seen on a busy Mac).
ready() {
  local dump
  xcrun simctl uninstall "$phone" com.whenboat.app 2>/dev/null || true
  xcrun simctl install "$phone" "$DERIVED/Build/Products/Debug-iphonesimulator/WhenBoat.app"
  xcrun simctl launch "$phone" com.whenboat.app -WBDemo YES -WBFixedNow "${D}T16:48:00-08:00" -WBDumpNotifications YES >/dev/null
  dump="$(xcrun simctl get_app_container "$phone" com.whenboat.app data)/Documents/pending-notifications.json"
  for _ in $(seq 1 180); do [ -f "$dump" ] && break; sleep 1; done
  xcrun simctl terminate "$phone" com.whenboat.app 2>/dev/null || true
}
BEFORE=ready run stop-flow "$WB_RUN" "${D}T16:48:00-08:00" "$T/testStopOnTheLockScreenKeepsTheAlertAndStaysStopped"
run woodstock-flow "$WS_RUN" 2026-12-08T17:10:00-08:00 "$W/testShowOnLockScreenIsOffInWoodstock"
# The appearance each state starts in (a retry sets it again, after a switch).
LOOK=light
# fresh: a fresh install before every try of a state: no activity, alert or answer left from the last one.
# Reusing the install, about every other launch started no activity, or came up without its launch
# arguments (the onboarding screen), and photographed the bare Lock Screen.
fresh() {
  xcrun simctl uninstall "$phone" com.whenboat.app 2>/dev/null || true
  xcrun simctl ui "$phone" appearance "$LOOK"
}
# state <name> <status-bar time> <launch arguments> <words on the Lock Screen> <words never there> [env…]
# Words are separated by `|`; a state whose Lock Screen doesn't match is tried again, then fails the script.
state() {
  local name=$1 time=$2 args=$3 expect=$4 refuse=$5
  shift 5
  BEFORE=fresh run "$name" "$WB_RUN" "$time" "$T/testLiveActivityState" TEST_RUNNER_WB_LIVE="$name" \
    TEST_RUNNER_WB_LIVE_ARGS="$args" TEST_RUNNER_WB_LIVE_EXPECT="$expect" TEST_RUNNER_WB_LIVE_REFUSE="$refuse" "$@"
}
AT48="-WBFixedNow ${D}T16:48:00-08:00 -WBDemoLive show"
TRIP="-WBFixedNow ${D}T16:58:00-08:00 -WBDemoLive trip"
# What each state says (docs/platforms/apple.md "Live Activity states"). A trip that didn't start shows
# the countdown's `On my way`; one evaluated too early, `Leave here in`.
COUNTDOWN="Leave here in|Leave by 5:00|On my way|Stop"
CANNOT="walk to the 5:20 ferry in time|Next: 6:05 ferry|Stop"
NOT_TRIP="You have"
NOT_COUNTDOWN="On my way|Leave here in"
# every <suffix>: each state, named <state><suffix>, in the current appearance.
every() {
  countdowns "$1"
  trips "$1"
}
countdowns() {
  state "countdown$1" "${D}T16:48:00-08:00" "$AT48" "$COUNTDOWN" "$NOT_TRIP"
  state "countdown-drive$1" "${D}T16:48:00-08:00" "$AT48 -WBGettingThere drive" "$COUNTDOWN" "$NOT_TRIP"
  state "leave-now$1" "${D}T17:01:00-08:00" "$AT48 -WBDemoLiveAt ${D}T17:01:00-08:00" "Leave now|Leave by 5:00|On my way|Stop" "$NOT_TRIP|Leave here in"
  state "next-boat-switch$1" "${D}T17:04:00-08:00" "$AT48 -WBDemoLiveAt ${D}T17:04:00-08:00" \
    "Leave by 5:45|5:20 ferry departs in|On my way|Stop" "$NOT_TRIP"
}
# trips <suffix>: On my way without location, the scripted trips, and the end.
trips() {
  state "on-my-way$1" "${D}T16:58:00-08:00" "$TRIP" "You have|Be there by 5:15|If you miss it|Stop" "$NOT_COUNTDOWN"
  state "on-track$1" "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip onTrack" "You have|On track for the 5:20 ferry|Stop" "$NOT_COUNTDOWN"
  state "might-make$1" "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip close" "You have|Might make the 5:20 ferry|Stop" "$NOT_COUNTDOWN"
  state "cannot-next-boat$1" "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip cannot" "$CANNOT" "$NOT_COUNTDOWN"
  state "arrived$1" "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip arrived" "at the terminal|If you miss it|Stop" "$NOT_COUNTDOWN"
  # Its final content stays on the Lock Screen until the boat's arrival (the next launch ends it).
  state "ended$1" "${D}T17:20:00-08:00" "$TRIP -WBDemoTrip arrived -WBDemoLiveAt ${D}T17:20:00-08:00" \
    "Arrives 5:45" "$NOT_COUNTDOWN|$NOT_TRIP|Stop"
}
# hc <suffix>: with Increase Contrast on, the countdown and the busiest trip (in dark, every trip).
hc() {
  xcrun simctl ui "$phone" increase_contrast enabled
  state "countdown$1-hc" "${D}T16:48:00-08:00" "$AT48" "$COUNTDOWN" "$NOT_TRIP"
  if [ "$1" = -dark ]; then
    trips "$1-hc"
  else
    state "cannot-next-boat$1-hc" "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip cannot" "$CANNOT" "$NOT_COUNTDOWN"
  fi
  xcrun simctl ui "$phone" increase_contrast disabled
}
# On a new simulator the first few launches start no activity (seen on iOS 27.2): two throwaway
# states first (nothing asked of them), so the photographed ones find the system ready.
state warmup-1 "${D}T16:48:00-08:00" "$AT48" "" ""
state warmup-2 "${D}T16:48:00-08:00" "$AT48" "" ""
# want <set>: true when ONLY is unset or names that set (light, dark, switch, more).
want() { [ -z "${ONLY:-}" ] || [ "$ONLY" = "$1" ]; }
# Every state in light and in dark; with Increase Contrast on, the countdown and the busiest trip in
# light and every trip in dark.
if want light; then
  LOOK=light
  every ""
  hc ""
fi
if want dark; then
  LOOK=dark
  every -dark
  hc -dark
  LOOK=light
fi
# The appearance changes while the activity runs, as Automatic does at sunset and sunrise: the
# Lock Screen redraws the content the app posted in the other appearance (ONLY=switch runs just these).
if want switch; then
  LOOK=light
  state countdown-light-to-dark "${D}T16:48:00-08:00" "$AT48" "$COUNTDOWN" "$NOT_TRIP" TEST_RUNNER_WB_LIVE_SWITCH=dark
  state cannot-next-boat-light-to-dark "${D}T16:58:00-08:00" "$TRIP -WBDemoTrip cannot" "$CANNOT" "$NOT_COUNTDOWN" \
    TEST_RUNNER_WB_LIVE_SWITCH=dark
  LOOK=dark
  state countdown-dark-to-light "${D}T16:48:00-08:00" "$AT48" "$COUNTDOWN" "$NOT_TRIP" TEST_RUNNER_WB_LIVE_SWITCH=light
  LOOK=light
fi
# 24-hour time, and the countdown and every trip at the largest text size the activity allows (ONLY=more).
if want more; then
  LOOK=light
  state countdown-24h "${D}T16:48:00-08:00" "$AT48 -WBClock h24" "Leave here in|Leave by 17:00|On my way|Stop" "$NOT_TRIP"
  xcrun simctl ui "$phone" content_size extra-extra-large
  state countdown-xxlarge "${D}T16:48:00-08:00" "$AT48" "$COUNTDOWN" "$NOT_TRIP"
  trips -xxlarge
  xcrun simctl ui "$phone" content_size large
fi
echo "Screenshots: $RESULTS"
if [ -n "$FAILED" ]; then
  echo "Not captured as asked (see each <state>-lock-screen-tree.txt):$FAILED" >&2
  exit 1
fi
