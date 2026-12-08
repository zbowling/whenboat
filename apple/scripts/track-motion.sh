#!/usr/bin/env bash
# Boat progress in motion (DRAFT spec, docs/design/studies/motion/spec-draft.md
# §6 and §8): the cold launch, the switch, the boarding label and the sail-off,
# recorded on simulators with the demo timetable on a RUNNING clock
# (`-WBStartNow <instant>`, debug builds only: the app's clock starts there and
# time passes, so the model ticks). `-WBFixedNow` can't show any of this: its
# clock never moves. Each moment is launched a few seconds early, recorded with
# `simctl io recordVideo`, and cut into stills for a look.
#
#   apple/scripts/track-motion.sh            # iPhone 17 and iPad Pro 13", then deletes them
#   KEEP=1 apple/scripts/track-motion.sh     # keeps the simulators
#   DERIVED=… RESULTS=… apple/scripts/track-motion.sh
#
# Output: $RESULTS/<device>-<moment>.mov and <device>-<moment>-<seconds>.png.
# The stills are for people: compare them with web/brand/studies/motion/.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataTrack}"
RESULTS="${RESULTS:-build/track-motion}"
PHONE_TYPE="${PHONE_TYPE:-iPhone 17}"
PAD_TYPE="${PAD_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-16GB}"
rm -rf "$RESULTS" && mkdir -p "$RESULTS"

for scheme in WhenBoat Woodstock; do
  xcodebuild build -project WhenBoat.xcodeproj -scheme "$scheme" -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$DERIVED" -quiet
done
PRODUCTS="$DERIVED/Build/Products/Debug-iphonesimulator"

phone=$(xcrun simctl create "Track motion iPhone $$" "$PHONE_TYPE")
pad=$(xcrun simctl create "Track motion iPad $$" "$PAD_TYPE")
cleanup() {
  [ "${KEEP:-0}" = 1 ] && return
  xcrun simctl delete "$phone" 2>/dev/null || true
  xcrun simctl delete "$pad" 2>/dev/null || true
}
trap cleanup EXIT
for udid in "$phone" "$pad"; do
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl install "$udid" "$PRODUCTS/WhenBoat.app"
  xcrun simctl install "$udid" "$PRODUCTS/Woodstock.app"
done

# record <udid> <name> <bundle id> <start instant> <seconds> <still times…>
record() {
  local udid=$1 name=$2 bundle=$3 start=$4 seconds=$5
  shift 5
  xcrun simctl terminate "$udid" "$bundle" 2>/dev/null || true
  # The status bar wants milliseconds in its instant; it stays at the start while the app's clock runs.
  xcrun simctl status_bar "$udid" override --time "${start:0:19}.000${start:19}" --batteryState charged --batteryLevel 100 \
    --cellularBars 4 --wifiBars 3
  xcrun simctl io "$udid" recordVideo --codec h264 --force "$RESULTS/$name.mov" &
  local recorder=$!
  sleep 1
  xcrun simctl launch "$udid" "$bundle" -WBDemo YES -WBDemoFresh YES -WBStartNow "$start" -WBClock h12 >/dev/null
  sleep "$seconds"
  kill -INT "$recorder"
  wait "$recorder" 2>/dev/null || true
  xcrun simctl terminate "$udid" "$bundle" 2>/dev/null || true
  swift scripts/track-frames.swift "$RESULTS/$name.mov" "$RESULTS/$name" "$@"
}

WB=com.whenboat.app
WS=com.whenboat.woodstock
for device in phone pad; do
  udid=$([ "$device" = phone ] && echo "$phone" || echo "$pad")
  # A cold launch at 5:12: the wave draws on, the boats, markers and the warning glyph and `Likely boarding` fade in together.
  record "$udid" "$device-cold-launch" $WB 2026-12-07T17:12:00-08:00 5 1.2 1.4 1.6 1.8 2.2 3
  # 4:59:50 → 5:00:10: `Leave now`, then the switch (the 5:20 turns into an outline, the 6:05 fades in where it is).
  record "$udid" "$device-switch" $WB 2026-12-07T16:59:50-08:00 22 10 11 11.2 11.4 11.6 12 13 20
  # 5:09:52 → 5:10:08: the outlined 5:20 reaches the pier and the warning glyph and `Likely boarding` fade in.
  record "$udid" "$device-boarding" $WB 2026-12-07T17:09:52-08:00 18 8 9 9.2 9.4 9.6 10 12
  # 5:19:52 → 5:20:08: the sail-off (it pulls away and fades before the pier) and the note going.
  record "$udid" "$device-sail-off" $WB 2026-12-07T17:19:52-08:00 18 8 9 9.2 9.4 9.6 9.8 10 12
  # 4:47:52 → 4:48:08: one minute step, landing with the number.
  record "$udid" "$device-step" $WB 2026-12-07T16:47:52-08:00 18 8 9 9.4 9.8 10.2 11
done
# Woodstock (Tuesday's shuttle, 8 + 2): the switch at 4:54 and the 5:04's departure.
record "$phone" phone-ws-switch $WS 2026-12-08T16:53:50-08:00 22 10 11 11.2 11.4 11.6 12 13
record "$phone" phone-ws-sail-off $WS 2026-12-08T17:03:52-08:00 18 8 9 9.2 9.4 9.6 10 12
echo "Recordings and stills: $RESULTS/"
