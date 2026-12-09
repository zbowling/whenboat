#!/usr/bin/env bash
# Google Play phone screenshots for WhenBoat and Woodstock, per language, on
# the real bundled timetable (docs/release/ship-a-build.md section 7). It
# makes its own emulator (1080x2160, the size Play took for build 4) on a
# free port, pins the emulator's clock and time zone to the store instant,
# puts the status bar in demo mode (9:41, full battery), sets each app's
# language with the per-app locale (`cmd locale set-app-locales`), places the
# rider with `emu geo fix`, and drives the debug build through uiautomator.
# Every tap names a string resource, read from the app's own strings.xml for
# that language (store-android-ui.py), so every language runs the same steps,
# and each scene checks its words from the engine catalog (store-expect.py):
# the place's on the main screen before the scene acts, and the surface's
# (the sheet, the shade, the widget, a timetable row, the headline) just
# before its shot. A scene that fails a check or a step never goes in the
# set: its shot goes to rejected/ with the reason in its name, and the run
# exits 1. The home screen gets a calm wallpaper and no other apps' icons.
# The emulator and its AVD are deleted at the end.
#
#   store-screenshots-android.sh [options] <out-dir>
#
#   --apps whenboat,woodstock   (default both)
#   --languages en,es,...       (default en,es,zh-Hant,zh-Hans,vi,tl)
#   --scenes a,b,...            (override the default story, every app)
#   --port 5610                 (an even console port no other emulator uses)
#   --skip-build                (use the debug APKs already built in android/app/build)
#
# Environment: STORE_NOW (WhenBoat, default 2026-12-08T09:28:00-08:00: the status bar's 9:28;
# each shot is taken half a minute before, `Leave in 7 min` on foot for the 10:10 ferry, as Apple
# shows at 9:28:00),
# STORE_NOW_WOODSTOCK (default 2026-12-08T17:04:00-08:00), SYSTEM_IMAGE
# (default system-images;android-36;google_apis;arm64-v8a: a google_apis
# image, so adb can run as root to set the clock), KEEP=1 (keep the emulator).
#
# Output: <out-dir>/<app>/phone/<language>/NN-<scene>.png (RGB, 1080x2160),
# rejected/<app>/phone/<language>-NN-<scene>-<reason>.png (a scene that failed
# a check: never upload these), raw/ (UI dumps when a step fails) and logs/.
# Outside the repo. Nothing here uploads anything.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
# JDK 21 from android/mise.toml, for Gradle and avdmanager.
JAVA_HOME="${JAVA_HOME:-$(cd "$REPO/android" && mise where java)}" || die "no JDK: run mise install in android/"
export JAVA_HOME
ADB="$ANDROID_HOME/platform-tools/adb"
UI="python3 -I $HERE/store-android-ui.py"

APPS=whenboat,woodstock
LANGUAGES=en,es,zh-Hant,zh-Hans,vi,tl
SCENES=""
PORT=5610
BUILD=1
while [ $# -gt 0 ]; do
  case $1 in
    --apps) APPS=$2; shift 2 ;;
    --languages) LANGUAGES=$2; shift 2 ;;
    --scenes) SCENES=$2; shift 2 ;;
    --port) PORT=$2; shift 2 ;;
    --skip-build) BUILD=0; shift ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d'; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ $# -eq 1 ] || die "usage: store-screenshots-android.sh [options] <out-dir> (--help)"
OUT=$(out_dir "$1")
mkdir -p "$OUT/raw" "$OUT/logs"
NOW_WB=${STORE_NOW:-2026-12-08T09:28:00-08:00}
NOW_WS=${STORE_NOW_WOODSTOCK:-2026-12-08T17:04:00-08:00}
IMAGE=${SYSTEM_IMAGE:-system-images;android-36;google_apis;arm64-v8a}
SERIAL=emulator-$PORT
AVD=wb-store-$PORT-$$

# The story, in order (see `scene` below). WhenBoat's: the answer on foot
# from Alameda Point (Walk in the mode row), Bike tapped in the mode row
# there, the reminder sheet, the live countdown in the shade, the widget on a
# calm home screen, and the full timetable; the widget and the timetable
# show the main screen's leave time (the rider's own minutes to Seaplane
# Lagoon set to the walk's 20, as `Bus or another way` asks them). `bike` (a
# ride from the West End, set in Settings) is still a scene, out of the
# default story.
scenes_for() {
  [ -n "$SCENES" ] && { echo "$SCENES"; return; }
  case $1 in
    whenboat) echo answer,mode-picker,reminder,live-update,widget,timetable ;;
    woodstock) echo towards-oakland,towards-alameda,reminder,widget,timetable,dark ;;
  esac
}

# The per-app locale for a store language.
android_locale() {
  case $1 in
    en) echo en-US ;;
    es) echo es-US ;;
    zh-Hant) echo zh-Hant-TW ;;
    zh-Hans) echo zh-Hans-CN ;;
    vi) echo vi-VN ;;
    tl) echo fil-PH ;;
    *) die "unknown language $1" ;;
  esac
}

# Places (lon lat for `geo fix`). Shots show only the engine's distance and time.
ALAMEDA_POINT="-122.2863 37.7788"   # 0.7 mi from Seaplane Lagoon: 30 min on foot, 14 by bike (as on Apple)
WEST_END="-122.2775 37.7716"        # a ride from Seaplane Lagoon
ALAMEDA_LANDING="-122.2885 37.7880" # near the water shuttle's Alameda dock
JACK_LONDON="-122.2775 37.7950"     # near the shuttle's Oakland dock

# The image helper (shared with the Apple script).
IMG="$OUT/store-image"
if [ ! -x "$IMG" ] || [ "$HERE/store-image.swift" -nt "$IMG" ]; then
  xcrun swiftc -O -o "$IMG" "$HERE/store-image.swift" 2>"$OUT/logs/store-image.log" || die "store-image.swift didn't compile"
fi

wants() { case ",$1," in *",$2,"*) return 0 ;; *) return 1 ;; esac; }

if [ $BUILD = 1 ]; then
  tasks=()
  wants "$APPS" whenboat && tasks+=(:app:assembleWhenboatDebug)
  wants "$APPS" woodstock && tasks+=(:app:assembleWoodstockDebug)
  say "build ${tasks[*]}"
  (cd "$REPO/android" && ./gradlew "${tasks[@]}" --console=plain) \
    >"$OUT/logs/gradle.log" 2>&1 || die "gradle failed: logs/gradle.log"
fi

# --- The emulator -----------------------------------------------------------
EMU=""
if "$ADB" devices | grep -q "^$SERIAL\b"; then
  # Only an emulator this script made (KEEP=1 on an earlier run) is reused.
  name=$("$ADB" -s "$SERIAL" emu avd name 2>/dev/null | head -1 | tr -d '\r')
  case $name in wb-store-*) AVD=$name; say "reusing $SERIAL ($AVD)" ;; *) die "$SERIAL is already running: pick another --port" ;; esac
else
  say "emulator $AVD on port $PORT"
  echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" -s create avd -n "$AVD" -k "$IMAGE" -d pixel_7 --force \
    >"$OUT/logs/avd.log" 2>&1 || die "avdmanager failed: logs/avd.log"
  CFG="$HOME/.android/avd/$AVD.avd/config.ini"
  # 1080x2160 (2:1, Play's largest allowed ratio), no skin.
  sed -i '' -e 's/^hw.lcd.height=.*/hw.lcd.height=2160/' -e 's/^hw.lcd.width=.*/hw.lcd.width=1080/' \
    -e 's/^hw.lcd.density=.*/hw.lcd.density=420/' -e 's/^skin.name=.*/skin.name=1080x2160/' -e 's/^showDeviceFrame=.*/showDeviceFrame=no/' "$CFG"
  "$ANDROID_HOME/emulator/emulator" -avd "$AVD" -port "$PORT" -no-window -no-audio -no-boot-anim -no-snapshot \
    -timezone America/Los_Angeles >"$OUT/logs/emulator.log" 2>&1 &
  EMU=$!
fi
cleanup() {
  [ "${KEEP:-0}" = 1 ] && { echo "kept $SERIAL ($AVD)"; return; }
  "$ADB" -s "$SERIAL" emu kill >/dev/null 2>&1 || { [ -n "$EMU" ] && kill "$EMU" 2>/dev/null; } || true
  sleep 3
  "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" -s delete avd -n "$AVD" >/dev/null 2>&1 || true
}
trap cleanup EXIT
A() { "$ADB" -s "$SERIAL" "$@"; }
A wait-for-device
for _ in $(seq 1 180); do [ "$(A shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 5; done
# adbd restarts as root; on a busy machine the first asks can be refused.
for i in $(seq 1 12); do
  A root >/dev/null 2>&1 && sleep 3 && A wait-for-device && [ "$(A shell id -u 2>/dev/null | tr -d '\r')" = 0 ] && break
  [ "$i" -lt 12 ] || die "adb root failed on $SERIAL"
  sleep 5
done
A shell settings put global auto_time 0
A shell settings put global auto_time_zone 0
A shell settings put secure show_ime_with_hard_keyboard 0
A shell settings put global window_animation_scale 0.5
# Demo mode: a clean status bar.
A shell settings put global sysui_demo_allowed 1
demo() { A shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }

# epoch <ISO instant>: seconds since 1970.
epoch() { date -j -f "%Y-%m-%dT%H:%M:%S%z" "${1:0:19}$(echo "${1:19}" | tr -d :)" +%s; }
# shift_instant <ISO instant> <seconds>: the instant moved, written in its own offset.
shift_instant() {
  local off=${1:19}
  TZ="UTC$([ "${off:0:1}" = - ] && echo + || echo -)${off:1}" date -j -r $(($(epoch "$1") + $2)) +"%Y-%m-%dT%H:%M:%S$off"
}
# set_clock <ISO instant>: the emulator's wall clock (Pacific) and the status bar's.
set_clock() {
  local t=$1 # 2026-12-08T09:41:00-08:00
  A shell date "${t:5:2}${t:8:2}${t:11:2}${t:14:2}${t:0:4}.${t:17:2}" >/dev/null
  demo enter
  # The status bar keeps the store minute (NOW) while the clock runs up to it.
  demo clock -e hhmm "${NOW:11:2}${NOW:14:2}"
  demo battery -e level 100 -e plugged false
  demo network -e wifi show -e level 4 -e fully true
  demo network -e mobile hide
  demo notifications -e visible false
}
# place "<lon> <lat>": the rider's position. The app takes only a fix newer than
# its ask, so a feeder sends the place again every 2 s for the whole run.
PLACE="$OUT/raw/.place"
place() { echo "$1" >"$PLACE"; A emu geo fix $1 >/dev/null; }
echo "$ALAMEDA_POINT" >"$PLACE"
(while [ -f "$PLACE" ]; do "$ADB" -s "$SERIAL" emu geo fix $(cat "$PLACE" 2>/dev/null) >/dev/null 2>&1; sleep 2; done) &
FEEDER=$!
disown "$FEEDER" 2>/dev/null || true
trap 'rm -f "$PLACE"; kill $FEEDER 2>/dev/null; cleanup' EXIT
# A calm home screen for the widget: a plain night-sky wallpaper (home and
# lock), written where the wallpaper service reads it at its next start (the
# framework restart below), and no other apps' icons in the dock (disabled on
# this throwaway emulator only; the launcher's search bar stays).
calm_home() {
  local png="$OUT/raw/calm-wallpaper.png"
  "$IMG" wallpaper "$png" 1080 2160 || return 1
  A push "$png" /data/local/tmp/wb-wallpaper.png >/dev/null
  A shell 'for f in wallpaper wallpaper_orig wallpaper_lock wallpaper_lock_orig; do
      cp /data/local/tmp/wb-wallpaper.png /data/system/users/0/$f; chown system:system /data/system/users/0/$f; chmod 600 /data/system/users/0/$f
    done; rm -f /data/system/users/0/wallpaper_info.xml.bak'
  local p
  for p in com.google.android.dialer com.android.dialer com.google.android.apps.messaging com.android.messaging \
    com.google.android.gm com.android.chrome com.android.camera2 com.google.android.GoogleCamera \
    com.google.android.googlequicksearchbox com.google.android.as; do
    A shell pm disable-user --user 0 "$p" >/dev/null 2>&1 || true
  done
  # (com.google.android.as fills an empty dock with suggested apps.) The
  # package states reach the disk a few seconds later: wait before the restart.
  sleep 15
  A shell "setprop ctl.restart zygote"
  wait_system
  # A fresh launcher: its default dock, whose apps are gone, and no cached suggestions.
  A shell pm clear com.google.android.apps.nexuslauncher >/dev/null 2>&1 || true
  A shell input keyevent HOME
  sleep 5
}
# wait_system: after a framework restart, until SystemUI is back.
wait_system() {
  sleep 15
  local i
  for i in $(seq 1 60); do
    case "$(A shell getprop init.svc.bootanim 2>/dev/null | tr -d '\r')" in running) ;; *) A shell pidof com.android.systemui >/dev/null 2>&1 && break ;; esac
    sleep 3
  done
  sleep 10
  A shell settings put global sysui_demo_allowed 1
}
# The emulator's own `Serial console enabled` notification would show in the shade.
snooze_system() {
  local key
  for key in $(A shell dumpsys notification --noredact | grep -o 'key=-1|android|[0-9]*|null|1000' | sed 's/^key=//' | sort -u); do
    A shell "cmd notification snooze --for 604800000 '$key'" >/dev/null 2>&1 || true
  done
}
snooze_system

# system_locale <tag>: the device language too (the shade, the launcher and
# its dialogs), by a framework restart (root): about a minute.
system_locale() {
  [ "$(A shell getprop persist.sys.locale | tr -d '\r')" = "$1" ] && return 0
  A shell "setprop persist.sys.locale $1; setprop ctl.restart zygote"
  wait_system
  snooze_system
}
calm_home || say "calm home screen not set (logs)"
snooze_system

# --- UI steps -----------------------------------------------------------------
XML="$OUT/raw/ui.xml"
dump() { A shell uiautomator dump /sdcard/wb-ui.xml >/dev/null 2>&1; A exec-out cat /sdcard/wb-ui.xml >"$XML"; }
str() { $UI text "$REPO" "$FLAVOR" "$LANG_ID" "$1"; }
# tap_str <resource name> [timeout s]: waits for the string on screen, then taps it.
tap_str() { tap_text "$(str "$1")" "${2:-20}" "$1"; }
tap_text() { # <text> <timeout> [what]
  local text=$1 limit=${2:-20} xy="" i
  for ((i = 0; i < limit; i += 2)); do
    dump
    xy=$($UI find "$XML" "$text" 2>/dev/null) && break
    sleep 2
  done
  if [ -z "$xy" ]; then
    cp "$XML" "$OUT/raw/$TAG-missing-${3:-text}.xml"
    $UI dump "$XML" >"$OUT/raw/$TAG-missing-${3:-text}.txt" || true
    A exec-out screencap -p >"$OUT/raw/$TAG-missing-${3:-text}.png"
    echo "   missing: ${3:-$text}" >&2
    fail "step-missing-${3:-$text}"
    return 1
  fi
  # shellcheck disable=SC2086
  A shell input tap $xy
}
wait_str() { # <resource name> [timeout]
  local text i limit=${2:-30}
  text=$(str "$1")
  for ((i = 0; i < limit; i += 2)); do dump; $UI has "$XML" "$text" && return 0; sleep 2; done
  return 1
}
# scroll_to_str <name>: swipes up until the string shows, then taps it.
scroll_to_str() {
  local text i
  text=$(str "$1")
  for i in 1 2 3 4 5 6 7 8; do
    dump
    if xy=$($UI find "$XML" "$text"); then
      # shellcheck disable=SC2086
      A shell input tap $xy
      return 0
    fi
    A shell input swipe 540 1700 540 900 400
    sleep 1
  done
  tap_text "$text" 2 "$1"
}
# fail <reason>: the scene's shot goes to rejected/, named for its first reason.
fail() { echo "$1" >>"$OUT/raw/.failed"; }
shot() { # <file> <scene>: its surface's words, then the screenshot
  # Every shot in the same minute: wait for the running clock to reach SHOT_AT
  # (setting it forward would age the fixes past bike's 90 s, and back would
  # put them in the future).
  wait_clock "$SHOT_AT" || fail clock-past-the-shot
  sleep "${STORE_SETTLE:-3}"
  expect_words "$2" shot || true
  A exec-out screencap -p >"$1.raw.png"
  "$IMG" flatten "$1.raw.png" "$1" && rm "$1.raw.png"
}
launch() { A shell am start -W -n "$ACTIVITY" >/dev/null; sleep 3; }
# wait_clock <ISO instant>: waits until the emulator's clock reaches it; 1
# if it was already 25 s or more past (the shot, with its headline check,
# would run into the next minute).
wait_clock() {
  local want have
  want=$(epoch "$1")
  have=$(A shell date +%s | tr -d '\r')
  if [ $((have - want)) -ge 25 ]; then
    echo "   the clock is $((have - want)) s past $1 already" >&2
    return 1
  fi
  [ "$have" -lt "$want" ] && sleep $((want - have + 1))
  return 0
}
# expect_words <scene> <place|shot> [quiet]: waits (up to 60 s) until every
# check store-expect.py names for the scene's phase is on screen (one of its
# tab-separated alternatives in some node's text or description); 1, a dump
# and (unless quiet) the reason for rejected/ if one never shows.
expect_words() {
  local line i ok alt hit
  for ((i = 0; i < 60; i += 3)); do
    dump
    ok=1
    while IFS= read -r line; do
      [ -n "$line" ] || continue
      hit=0
      while IFS= read -r alt; do
        [ -n "$alt" ] && $UI contains "$XML" "$alt" && { hit=1; break; }
      done < <(printf '%s\n' "$line" | tr '\t' '\n')
      [ $hit = 1 ] || { ok=0; break; }
    done < <(python3 -I "$HERE/store-expect.py" "$REPO" "$LANG_ID" "$FLAVOR" android "$1" "$2")
    [ $ok = 1 ] && return 0
    sleep 3
  done
  local word=${line%%$'\t'*}
  echo "   $1 $2: missing \"$word\"" >&2
  cp "$XML" "$OUT/raw/$TAG-$1-$2-words.xml"
  $UI dump "$XML" >"$OUT/raw/$TAG-$1-$2-words.txt" || true
  [ "${3:-}" = quiet ] || fail "$2-missing-$word"
  return 1
}
# reveal_str <name> [top]: scrolls a sheet until the string's node shows, clear
# of the gesture bar (a node below the sheet's fold isn't in the dump at all);
# then, with `top` (a string resource), on until that node's row starts at the
# sheet's top edge, so no row is cut in half there.
reveal_str() {
  local name=$1 top=${2:-} text box i
  text=$(str "$name")
  for i in 1 2 3 4 5; do
    dump
    if box=$($UI bounds "$XML" "$text"); then
      # shellcheck disable=SC2086
      set -- $box
      [ "$4" -le 1960 ] && break
      A shell input swipe 540 1500 540 $((1500 - ($4 - 1900))) 800
    else
      A shell input swipe 540 1500 540 1000 800
    fi
    sleep 1
    [ "$i" -lt 5 ] || { fail "step-not-revealed-$name"; return 1; }
  done
  [ -n "$top" ] || return 0
  # The row's label just below the drag handle's band (the sheet's top 150 px);
  # a slow drag loses some of its way, so measure and drag again, twice at most.
  for i in 1 2 3; do
    dump
    box=$($UI bounds "$XML" "$(str "$top")") || return 0
    # shellcheck disable=SC2086
    set -- $box
    [ "$2" -le 200 ] && return 0
    A shell input swipe 540 1300 540 $((1300 - ($2 - 170))) 1500
    sleep 1
  done
}
# segment <gettingThere.walk.label|…>: taps the mode row's segment (named by the engine's label).
segment() { tap_text "$($UI engine "$REPO" "$LANG_ID" "$1")" 20 "$1"; }
# The main screen shows the gear (its content description is the Settings string).
on_main() { dump; $UI has "$XML" "$(str settings)"; }
wait_main() { # [timeout s]
  local i
  for ((i = 0; i < ${1:-60}; i += 2)); do on_main && return 0; sleep 2; done
  tap_text "$(str settings)" 1 main-screen
}
# to_main: back out of a sheet or Settings (never past the main screen).
to_main() {
  local i
  for i in 1 2 3 4; do
    on_main && return 0
    A shell input keyevent BACK
    sleep 1
  done
  launch
  wait_main 30
}
# relaunch [settle s]: a cold start, so the app looks at the place again
# (a first fix, the confirming one 20 s later, then the journey line).
relaunch() {
  A shell am force-stop "$PKG"
  launch
  wait_main 90
  sleep $((${1:-30} * ${STORE_SLOW:-1}))
}
settings_open() { tap_text "$(str settings)" 20 settings; sleep 2; }
# getting_there <mode_walk|mode_bike|…>: Settings → Getting there, as a rider answers it.
getting_there() {
  to_main
  settings_open
  scroll_to_str "$1"
  sleep 1
  to_main
}

# scene <name> <file>: drives one scene and saves its screenshot. `place`
# checks the main screen before the scene acts (a relaunch once if the place
# hasn't settled), `shot` the surface just before the screenshot.
place_ok() { # <scene>
  expect_words "$1" place quiet || { relaunch; expect_words "$1" place; } || true
}
scene() {
  local name=$1 file=$2
  case $name in
    answer)
      place "$ALAMEDA_POINT"
      relaunch
      place_ok answer
      shot "$file" answer ;;
    mode-picker)
      # Bike, tapped in the row at the answer's place; Walk again after the shot.
      relaunch
      segment gettingThere.bike.label
      shot "$file" mode-picker
      segment gettingThere.walk.label
      sleep 2 ;;
    towards-oakland)
      place "$ALAMEDA_LANDING"
      relaunch
      place_ok "$name"
      shot "$file" "$name" ;;
    towards-alameda)
      place "$JACK_LONDON"
      relaunch
      place_ok "$name"
      shot "$file" "$name" ;;
    bike)
      getting_there mode_bike
      place "$WEST_END"
      relaunch
      place_ok bike
      shot "$file" bike ;;
    reminder)
      relaunch
      place_ok reminder
      tap_str action_remind 20
      sleep 2
      # Nothing cut at the gesture bar: the sheet's button above it.
      reveal_str set_reminder ferry
      shot "$file" reminder ;;
    live-update)
      # Set the alert from the sheet, then the live countdown in the shade.
      relaunch
      place_ok live-update
      tap_str action_remind 20 && sleep 2
      # Slow drags, then a tap on a settled sheet. With flings (the button starts
      # below the fold in Spanish and Chinese) the shade showed a `Time to leave`
      # alert instead of the countdown (2026-12-08; the cause isn't pinned down).
      reveal_str set_reminder
      sleep 1
      tap_str set_reminder 10
      sleep 3
      A shell input keyevent HOME
      sleep 1
      A shell cmd statusbar expand-notifications
      sleep 2
      shot "$file" live-update
      A shell cmd statusbar collapse ;;
    widget)
      # The widget follows the rider's own minutes (by design): set them to the
      # walk's 30 as `Bus or another way` asks them, then Walk again, so the
      # widget, the main screen and the timetable say the same leave time.
      relaunch
      segment gettingThere.other.label
      sleep 2
      tap_text "$(str minutes_short | sed 's/%1\$d/30/')" 20 minutes-30
      sleep 1
      segment gettingThere.walk.label
      place_ok widget
      # Exactly one widget in every language: a fresh launcher (no widget kept
      # from the last language, none lost to its framework restart; the
      # launcher's widgets don't show in a UI dump, so they can't be counted),
      # then the app pins its own.
      A shell pm clear com.google.android.apps.nexuslauncher >/dev/null 2>&1 || true
      A shell input keyevent HOME
      sleep 4
      launch
      to_main
      settings_open
      scroll_to_str add_widget
      sleep 3
      # The launcher's confirmation, in the system language: its last labelled button.
      dump
      if xy=$($UI confirm "$XML" "$PKG"); then
        # shellcheck disable=SC2086
        A shell input tap $xy
      else
        tap_text "Add to home screen" 2 pin-confirm || true
      fi
      sleep 2
      A shell input keyevent HOME
      sleep 6
      shot "$file" widget ;;
    timetable)
      relaunch
      place_ok timetable
      scroll_to_str full_timetable
      sleep 2
      shot "$file" timetable
      A shell input keyevent BACK ;;
    dark)
      A shell cmd uimode night yes
      relaunch 10
      place_ok dark
      shot "$file" dark
      A shell cmd uimode night no ;;
    *) die "unknown scene $name" ;;
  esac
}

FAILED=()
for app in ${APPS//,/ }; do
  case $app in
    whenboat) FLAVOR=whenboat PKG=com.whenboat.app NOW=$NOW_WB ;;
    woodstock) FLAVOR=woodstock PKG=com.whenboat.woodstock NOW=$NOW_WS ;;
    *) die "unknown app $app" ;;
  esac
  apk=$(find "$REPO/android/app/build/outputs/apk/${FLAVOR}/debug" -name '*.apk' | head -1)
  [ -n "$apk" ] || die "no $FLAVOR debug APK (run without --skip-build)"
  A install -r -g "$apk" >/dev/null
  ACTIVITY=$(A shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER "$PKG" | tr -d '\r' | tail -1)
  IFS=, read -ra scenes <<<"$(scenes_for "$app")"
  IFS=, read -ra langs <<<"$LANGUAGES"
  for LANG_ID in "${langs[@]}"; do
    TAG="$app-$LANG_ID"
    say "$TAG: ${scenes[*]}"
    # The device language first: the framework restart would lose permission
    # grants made just before it (they are written to disk a little later).
    system_locale "$(android_locale "$LANG_ID")"
    # A fresh install, in this language, location and notifications allowed. A
    # reinstall, not `pm clear`: the last language's leave alert (live-update)
    # survives a clear as a pending alarm and posted `Time to leave` into this
    # language's shade.
    A uninstall "$PKG" >/dev/null 2>&1 || true
    A install -g "$apk" >/dev/null
    for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
      A shell pm grant "$PKG" "android.permission.$p" 2>/dev/null || true
    done
    A shell cmd locale set-app-locales "$PKG" --locales "$(android_locale "$LANG_ID")"
    A shell cmd uimode night no
    # The first run ten minutes early: nothing the app keeps is ever "later"
    # than a scene's clock (a fix or visit from later held the first scene's
    # answer at the setup's minute).
    set_clock "$(shift_instant "$NOW" -600)"
    place "$([ "$FLAVOR" = woodstock ] && echo "$ALAMEDA_LANDING" || echo "$ALAMEDA_POINT")"
    launch
    # The first run's ask (Use my location), then `Getting there` answered (Walk):
    # until it is, the app plans with the typed minutes and shows no leg.
    {
      tap_str trip_ask_use 25 && wait_main 90 && getting_there mode_walk
    } >>"$OUT/logs/$TAG.log" 2>&1 || FAILED+=("$TAG: first run (logs/$TAG.log)")
    dest="$OUT/$app/phone/$LANG_ID"
    mkdir -p "$dest"
    n=0
    for s in "${scenes[@]}"; do
      n=$((n + 1))
      # Each scene's clock starts 3 min before the status bar's minute and the
      # shot waits for half a minute before it (SHOT_AT, 9:27:30) once the
      # place has settled: the answer rounds down, so 9:27:30 to 9:27:59 shows
      # what Apple's clock stopped at 9:28:00 shows (`Leave in 17 min` for a
      # 9:45 leave), under the status bar's 9:28.
      # Every scene starts with a cold launch: after the clock goes back, the
      # app must not hold a fix from "later".
      set_clock "$(shift_instant "$NOW" -180)"
      SHOT_AT=$(shift_instant "$NOW" -30)
      rm -f "$OUT/raw/.failed"
      file="$dest/$(printf %02d "$n")-$s.png"
      rm -f "$file"
      (scene "$s" "$file") >>"$OUT/logs/$TAG.log" 2>&1 || fail "step-failed"
      if [ -f "$OUT/raw/.failed" ]; then
        # Never in the set: rejected/, named for the first reason.
        reason=$(head -1 "$OUT/raw/.failed" | tr ' /:\t' '__--' | cut -c1-80)
        mkdir -p "$OUT/rejected/$app/phone"
        [ -f "$file" ] && mv "$file" "$OUT/rejected/$app/phone/$LANG_ID-$(printf %02d "$n")-$s-$reason.png"
        FAILED+=("$TAG: $s rejected: $(head -1 "$OUT/raw/.failed") (logs/$TAG.log, raw/$TAG-*)")
      fi
    done
    echo "   $(find "$dest" -name '*.png' | wc -l | tr -d ' ') shots in $dest"
  done
done

if [ ${#FAILED[@]} -gt 0 ]; then
  echo "Not everything ran:" >&2
  printf '  %s\n' "${FAILED[@]}" >&2
  exit 1
fi
say "done: $OUT"
