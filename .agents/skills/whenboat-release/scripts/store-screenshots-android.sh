#!/usr/bin/env bash
# Google Play phone screenshots for WhenBoat and Woodstock, per language, on
# the real bundled timetable (docs/release/ship-a-build.md section 7). It
# makes its own emulator (1080x2160, a size Google Play accepts) on a
# free port, pins the emulator's clock and time zone to the store instant,
# puts the status bar in demo mode (the store minute, 4:18; full battery), sets each app's
# language with the per-app locale (`cmd locale set-app-locales`), places the
# rider with `emu geo fix`, and drives the debug build through uiautomator.
# Every tap names a string resource, read from the app's own strings.xml for
# that language (store-android-ui.py), so every language runs the same steps,
# and each scene checks its words from the engine catalog (store-expect.py):
# the place's on the main screen before the scene acts, and the surface's
# (the sheet, the shade, the widget, a timetable row, the headline) just
# before its shot, and nothing cut at an edge (store-android-ui.py edges: a
# row or link half under the top or the bottom of the screen or sheet). A
# scene that fails a check, a step or its edges never goes in the set: its
# shot goes to rejected/ with the reason in its name, and the run exits 1.
# Every scene's result is recorded in <out>/manifest.jsonl with the run id,
# and the sets are rebuilt from it (store-manifest.py): only a scene that
# passed in the run that shot it is in a set, and a set is for upload only
# when it is whole (every story scene passed), from one run and one clean
# commit, read before and right after each scene's shot, with no file in the
# checkout written in between. The status bar is in demo mode
# (the store minute, full battery, no notification icons), set again just
# before every shot. The home screen gets a calm wallpaper and no other
# apps' icons. The emulator and its AVD are deleted at the end.
#
#   store-screenshots-android.sh [options] <out-dir>
#
#   --apps whenboat,woodstock   (default both)
#   --languages en,es,...       (default en,es,zh-Hant,zh-Hans,vi,tl)
#   --scenes a,b,...            (override the default story, every app)
#   --port 5610                 (an even console port no other emulator uses)
#   --skip-build                (use the debug APKs already built in android/app/build)
#
# Environment: STORE_NOW (WhenBoat, default 4:18 PM on the first Tuesday the bundled timetable
# covers, `store-expect.py <repo> instant`: the status bar's 4:18;
# each shot is taken half a minute before, `Leave here in 7 min` on foot for the 5:00 ferry. The 3:50 has
# arrived by then, so the main screen's table starts with the next ferry, not a departed one. Another
# instant needs its figures in store-expect.py),
# STORE_NOW_WOODSTOCK (default 4:57 PM the same day), SYSTEM_IMAGE
# (default system-images;android-36;google_apis;arm64-v8a: a google_apis
# image, so adb can run as root to set the clock), KEEP=1 (keep the emulator),
# STORE_ALLOW_MIXED=1 (a test run: starts from a tree with local changes, and
# a set that isn't whole, one run and one clean commit is a note,
# NOT-FOR-UPLOAD.txt), STORE_SIM_PREFIX (the AVD's name prefix, default wb-store).
#
# Output: <out-dir>/<app>/phone/<language>/NN-<scene>.png (RGB, 1080x2160),
# the set, assembled from manifest.jsonl and runs/<run id>/ (set.tsv: each
# file's run and commit); rejected/<app>/phone/<language>-NN-<scene>-<reason>.png
# (a scene that failed: never upload these), raw/ (UI dumps when a step
# fails) and logs/. NN is the scene's place in the default story. Outside the
# repo. Nothing here uploads anything.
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
MANIFEST="python3 -I $HERE/store-manifest.py"
RUN_ID=$(store_run_id)
COMMIT=$(store_commit "$REPO")
store_require_clean "$REPO" "$COMMIT"
SIM_PREFIX=${STORE_SIM_PREFIX:-wb-store}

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
# The edge rules on recorded cases first (a row half under a sticky header is cut).
$UI selftest >/dev/null || die "store-android-ui.py selftest failed: the edge check is broken"
OUT=$(out_dir "$1")
mkdir -p "$OUT/raw" "$OUT/logs"
story_at() { python3 -I "$HERE/store-expect.py" "$REPO" instant "$1"; }
NOW_WB=${STORE_NOW:-$(story_at 16:18)}
NOW_WS=${STORE_NOW_WOODSTOCK:-$(story_at 16:57)}
IMAGE=${SYSTEM_IMAGE:-system-images;android-36;google_apis;arm64-v8a}
SERIAL=emulator-$PORT
AVD=$SIM_PREFIX-$PORT-$$

# The story, in order (see `scene` below). WhenBoat's: the answer on foot
# from Alameda Point (Walk in the mode row), Bike tapped in the mode row
# there, the reminder sheet, the live countdown in the shade, the widget on a
# calm home screen, and the full timetable; the widget and the timetable
# show the main screen's leave time (the rider's own minutes to Seaplane
# Lagoon set to the walk's 30, as `Custom time` asks them). `bike` (a
# ride from the West End, set in Settings) is still a scene, out of the
# default story.
scenes_for() {
  [ -n "$SCENES" ] && { echo "$SCENES"; return; }
  story_for "$1"
}
# Every scene `scene` knows, in a fixed order: one outside the story numbers
# after it by its place here (story_nn).
ALL_SCENES=answer,mode-picker,reminder,live-update,widget,timetable,dark,bike,towards-oakland,later-boats,towards-alameda
story_for() { # <app>: the default story (its order numbers the files)
  case $1 in
    whenboat) echo answer,mode-picker,reminder,live-update,widget,timetable ;;
    woodstock) echo towards-oakland,later-boats,towards-alameda,reminder,widget,timetable,dark ;;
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
ALAMEDA_NEAR="-122.2830 37.7902"    # a 19 min walk to the same dock: two rows with a leave time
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
  case $name in "$SIM_PREFIX"-*) AVD=$name; say "reusing $SERIAL ($AVD)" ;; *) die "$SERIAL is already running: pick another --port" ;; esac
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
# The status bar's bottom (its inset) and the line a sheet's last button must
# end above (the gesture bar).
# status_bottom: the status bar's bottom now, the smallest real one of the
# statusBars frames (63 or 74 here, and it changes with the device language).
# Read once at boot, it came out larger than the bar on one emulator: the
# timetable's Back icon (117-180) counted as under the status bar and that
# scene had no clean place. Read again before every scene.
status_bottom() {
  local v
  v=$(A shell dumpsys window | grep -o 'type=statusBars frame=\[0,0\]\[[0-9]*,[0-9]*\]' | grep -o '[0-9]*\]$' | tr -d ']' | awk '$1 >= 40' | sort -n | head -1)
  echo "${v:-74}"
}
STATUS_BOTTOM=$(status_bottom)
# The sheet's last button's own box (not just its text) ends above it: 6 px
# above the gesture bar's inset (2097). It was 2040 for the button's text, which
# left Woodstock's zh-Hans sheet no place: `From` 4 px under the sheet's top at
# its end, or the text at 2046 with its button whole at 2077.
REQUIRED_BOTTOM=2091

# epoch <ISO instant>: seconds since 1970.
epoch() { date -j -f "%Y-%m-%dT%H:%M:%S%z" "${1:0:19}$(echo "${1:19}" | tr -d :)" +%s; }
# shift_instant <ISO instant> <seconds>: the instant moved, written in its own offset.
shift_instant() {
  local off=${1:19}
  TZ="UTC$([ "${off:0:1}" = - ] && echo + || echo -)${off:1}" date -j -r $(($(epoch "$1") + $2)) +"%Y-%m-%dT%H:%M:%S$off"
}
# set_clock <ISO instant>: the emulator's wall clock (Pacific) and the status bar's.
set_clock() {
  local t=$1 # 2026-12-08T16:18:00-08:00
  A shell date "${t:5:2}${t:8:2}${t:11:2}${t:14:2}${t:0:4}.${t:17:2}" >/dev/null
  status_demo
}
# status_demo: the status bar's demo mode, whole: the store minute (NOW) while
# the clock runs up to it, full battery, Wi-Fi, and no notification icons.
# Sent again, from a clean exit, just before every shot: SystemUI drops part
# of the state after a framework restart or a shade expand (the app's live
# countdown icon showed in some languages' widget shots and not others), and
# entering again without an exit left a second, mobile signal icon.
status_demo() {
  demo exit
  demo enter
  demo clock -e hhmm "${NOW:11:2}${NOW:14:2}"
  demo battery -e level 100 -e plugged false
  demo network -e wifi show -e level 4 -e fully true
  demo network -e mobile hide
  demo notifications -e visible false
  # The Wi-Fi icon once more, after a pause: sent once, it was dropped from a
  # Woodstock shot's status bar, the battery alone at the right.
  sleep 0.5
  demo network -e wifi show -e level 4 -e fully true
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
# Android's own notifications (`Serial console enabled`, `Set a screen lock`) would
# show in the shade.
snooze_system() {
  local key
  for key in $(A shell dumpsys notification --noredact | grep -oE 'key=-?[0-9]+\|android\|[0-9]+\|[^| ]*\|1000' | sed 's/^key=//' | sort -u); do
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
# dump: the screen's nodes now. uiautomator writes nothing while the screen never
# goes idle, so the last file goes first: a failed dump leaves an empty one (no
# check passes on it), never the screen before.
dump() {
  local try
  for try in 1 2 3 4; do
    A shell "rm -f /sdcard/wb-ui.xml; uiautomator dump /sdcard/wb-ui.xml" >/dev/null 2>&1 || true
    A exec-out "cat /sdcard/wb-ui.xml 2>/dev/null" >"$XML" || true
    [ -s "$XML" ] && return 0
    sleep 1
  done
  echo "   no UI dump in $try tries" >&2
}
# dump_shade: the app's own notifications as nodes, from the system's record of
# them. The countdown ticks every second, so the open shade is rarely idle.
dump_shade() {
  rm -f "$OUT/raw/notifications.txt"
  A shell dumpsys notification --noredact >"$OUT/raw/notifications.txt" 2>/dev/null || true
  $UI shade "$OUT/raw/notifications.txt" "$PKG" >"$XML"
}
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
  local try
  for try in 1 2 3; do
    status_demo
    sleep 1
    A exec-out screencap -p >"$1.raw.png"
    # The status bar's Wi-Fi icon (x 925-975, y 10-60): SystemUI sometimes drops
    # it from demo mode, the battery alone at the right. The shade
    # (live-update) draws its own status bar.
    [ "$2" = live-update ] && break
    "$IMG" blank "$1.raw.png" 925 10 50 50 || break
    echo "   status bar: no Wi-Fi icon (try $try)" >&2
    [ "$try" -lt 3 ] || fail status-bar-without-wifi
  done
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
# tab-separated alternatives in some node's text or description; the open
# shade's from the app's notifications); 1, a dump
# and (unless quiet) the reason for rejected/ if one never shows.
expect_words() {
  local line i ok alt hit
  for ((i = 0; i < 60; i += 3)); do
    if [ "$1 $2" = "live-update shot" ]; then dump_shade; else dump; fi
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
# reveal_str <name>: scrolls a sheet until the string's node shows, clear of
# the gesture bar (a node below the sheet's fold isn't in the dump at all).
reveal_str() {
  local name=$1 text box i
  text=$(str "$name")
  for i in 1 2 3 4 5; do
    dump
    if box=$($UI bounds "$XML" "$text"); then
      # shellcheck disable=SC2086
      set -- $box
      [ "$4" -le "$REQUIRED_BOTTOM" ] && return 0
      nudge_up $(($4 - REQUIRED_BOTTOM + 40))
    else
      nudge_up 500
    fi
    [ "$i" -lt 5 ] || { fail "step-not-revealed-$name"; return 1; }
  done
}
# nudge_up <px> / nudge_down <px>: moves the scrolling content up (or down)
# by px, with no fling: a finger down, past the touch slop (Compose scrolls by
# what the finger moves beyond it), on until the content has moved px, held
# still, then up. The slop is measured after every move (SLOP, from 21 px:
# 8 dp here) by how far the content really went (store-android-ui.py shift).
# A plain `input swipe` that short is read as a tap.
SLOP=21
nudge_up() { nudge 1500 -1 "$1"; }
nudge_down() { nudge 700 1 "$1"; }
nudge() { # <start y> <-1 up | 1 down> <px>
  local y0=$1 d=$2 px=$3 moved
  [ "$px" -gt 1200 ] && px=1200
  [ "$px" -lt 1 ] && px=1
  cp "$XML" "$XML.before" 2>/dev/null || true
  A shell input motionevent DOWN 540 "$y0"
  A shell input motionevent MOVE 540 $((y0 + d * (SLOP + 40)))
  A shell input motionevent MOVE 540 $((y0 + d * (SLOP + px)))
  sleep 0.6
  A shell input motionevent UP 540 $((y0 + d * (SLOP + px)))
  sleep 1
  dump
  moved=$($UI shift "$XML.before" "$XML" 2>/dev/null || echo 0)
  moved=$((moved * -d))
  # Learn the slop from a short move that went somewhere (a stuck end moves
  # nothing; a long one may stop at the end of the content: a 500 px move that
  # went 293 taught a slop of 80, and the next 45 px move went 104).
  if [ "$moved" -gt 0 ] && [ "$px" -le 200 ]; then
    SLOP=$((SLOP + px - moved))
    [ "$SLOP" -lt 0 ] && SLOP=0
    [ "$SLOP" -gt 80 ] && SLOP=80
  fi
  echo "   nudge $([ "$d" = -1 ] && echo up || echo down) $px: moved $moved, slop now $SLOP" >&2
}
# settle_edges [required string name] [keep-top [try]]: finds a place where nothing
# of the app's is cut at an edge (store-android-ui.py edges: a row half under
# a sheet's top or the status bar, a row or link half off the bottom), with
# the required string's node whole above the gesture bar. It moves the
# content by what each cut needs (hiding a row cut at the top; with
# keep-top, a main screen, showing it whole instead, so the header stays),
# and where that isn't known, scans in small steps: up, then from the end of
# the content back down. A scene with no such place (or none in 40 moves) is
# rejected: `cut-at-edge-<text>`; with `try`, it only returns 1 (after 12).
settle_edges() {
  local need="" keep=${2:-} try=${3:-} i out="" kind y up down dir=up before limit=40
  [ -n "${1:-}" ] && need=$(str "$1")
  [ -n "$try" ] && limit=12
  for i in $(seq 1 $limit); do
    dump
    if out=$($UI edges "$XML" "$PKG" "$STATUS_BOTTOM" 2160 "$need" "$REQUIRED_BOTTOM"); then
      echo "   edges: clean after $((i - 1)) moves" >&2
      return 0
    fi
    echo "   edges: $out ($dir)" >&2
    read -r kind y up down _ <<<"$out"
    # A list (SETTLE_SOLVE=1): straight to the nearest clean place this dump
    # shows, if there is one (store-android-ui.py solve), else a step as below.
    local d=""
    if [ -n "${SETTLE_SOLVE:-}" ] && [ "$kind" != required ] && d=$($UI solve "$XML" "$PKG" "$STATUS_BOTTOM" 2160) && [ "$d" != 0 ]; then
      echo "   solve: $d" >&2
      if [ "$d" -gt 0 ]; then nudge_up "$d"; else nudge_down $((-d)); fi
      continue
    fi
    before=$(grep -o 'bounds="[^"]*"' "$XML" | md5)
    if [ "$kind" = required ] && [ "$y" -lt 0 ]; then
      [ "$dir" = up ] || break
      nudge_up 500
    elif [ "$kind" = required ]; then
      # Scanning down moved it past the gesture bar: no place left.
      [ "$dir" = up ] || break
      nudge_up "$up"
    elif [ "$kind" = top ] && [ -n "$keep" ]; then
      # A main screen keeps its header: show the row whole, never scroll it away.
      # Where its whole height is unknown, in steps fine enough for a narrow
      # place (Woodstock's: 4 px between the header and a row at the bottom).
      [ "$down" -gt 0 ] && nudge_down "$down" || nudge_down "${STORE_EDGE_STEP_KEEP:-8}"
    elif [ "$dir" = up ] && [ "$up" -gt 0 ]; then
      nudge_up "$up"
    elif [ "$dir" = up ]; then
      nudge_up "${STORE_EDGE_STEP:-30}"
    elif [ "$down" -gt 0 ]; then
      nudge_down "$down"
    else
      # Back down in steps finer than the gaps between rows.
      nudge_down "${STORE_EDGE_STEP_BACK:-12}"
    fi
    if [ "$(grep -o 'bounds="[^"]*"' "$XML" | md5)" = "$before" ]; then
      # The end of the content: scan back the other way, once.
      [ "$dir" = up ] || break
      dir=down
    fi
  done
  [ -n "$try" ] && return 1
  cp "$XML" "$OUT/raw/$TAG-edges.xml"
  fail "cut-at-edge-$(echo "$out" | cut -d' ' -f5- | tr ' /:' '___' | cut -c1-30)"
  return 1
}
# prescan [screens]: each row's whole height first, for a list whose rows
# differ (Woodstock's timetable: one, two or three lines): the list moved up a
# screen at a time and back, every dump read by the edge check (which keeps
# what it saw whole in STORE_HEIGHTS), so a row clipped at an edge is known.
prescan() {
  local i n=${1:-2}
  dump
  $UI edges "$XML" "$PKG" "$STATUS_BOTTOM" 2160 >/dev/null 2>&1 || true
  for ((i = 0; i < n; i++)); do
    nudge_up 900
    $UI edges "$XML" "$PKG" "$STATUS_BOTTOM" 2160 >/dev/null 2>&1 || true
  done
  for ((i = 0; i < n; i++)); do
    nudge_down 900
    $UI edges "$XML" "$PKG" "$STATUS_BOTTOM" 2160 >/dev/null 2>&1 || true
  done
}
# to_top: the list moved down until it moves no more (its top).
to_top() {
  local i before
  for i in 1 2 3 4 5 6; do
    dump
    before=$(grep -o 'bounds="[^"]*"' "$XML" | md5)
    nudge_down 1200
    [ "$(grep -o 'bounds="[^"]*"' "$XML" | md5)" = "$before" ] && return 0
  done
  return 0
}
# settle_main: a main screen's edges with its header kept if any place
# allows it, else scrolled up past the header (the row at the bottom shown
# whole, the header wholly gone: never half of either).
settle_main() {
  settle_edges "" keep-top try && return 0
  echo "   edges: no clean place with the header: it scrolls away" >&2
  settle_edges
}
# segment <gettingThere.walk.label|…>: taps the mode row's segment (named by the engine's label).
segment() { tap_text "$($UI engine "$REPO" "$LANG_ID" "$1")" 20 "$1"; }
# travel_row_shown: the shot shows the travel buttons (WhenBoat's mode row); a
# main screen scrolled past them is rejected.
travel_row_shown() {
  dump
  $UI has "$XML" "$($UI engine "$REPO" "$LANG_ID" gettingThere.walk.label)" || fail travel-buttons-off-screen
}
# The main screen shows the gear (its content description is the Settings string).
on_main() { dump; $UI has "$XML" "$(str settings)"; }
wait_main() { # [timeout s]
  local i xy
  for ((i = 0; i < ${1:-60}; i += 2)); do
    on_main && return 0
    # "Help improve WhenBoat?" comes once, after the first run.
    dump
    # shellcheck disable=SC2086
    xy=$($UI find "$XML" "$(str sharing_nothing)" 2>/dev/null) && A shell input tap $xy
    sleep 2
  done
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
  # "Want more exact times?" comes once, with the first place: No thanks.
  local xy
  dump
  # shellcheck disable=SC2086
  xy=$($UI find "$XML" "$($UI engine "$REPO" "$LANG_ID" exact.no)" 2>/dev/null) && [ -n "$xy" ] && { A shell input tap $xy; sleep 2; }
  return 0
}
settings_open() { tap_text "$(str settings)" 20 settings; sleep 2; }
# no_exact: "Want more exact times?" answered once, with No thanks, wherever it is on the page.
no_exact() {
  local xy i
  sleep 25
  for ((i = 0; i < 5; i++)); do
    dump
    # shellcheck disable=SC2086
    xy=$($UI find "$XML" "$($UI engine "$REPO" "$LANG_ID" exact.no)" 2>/dev/null) && [ -n "$xy" ] && { A shell input tap $xy; sleep 2; break; }
    A shell input swipe 540 1500 540 1000 600
    sleep 2
  done
  return 0
}
# first_run_rest: the screens after the location question, as a rider who picks nothing.
first_run_rest() {
  local k xy i
  for ((i = 0; i < 12; i++)); do
    on_main && return 0
    for k in location.notNow welcome.done.show; do
      xy=$($UI find "$XML" "$($UI engine "$REPO" "$LANG_ID" "$k" 2>/dev/null)" 2>/dev/null) && [ -n "$xy" ] && { A shell input tap $xy; break; }
    done
    sleep 2
  done
  return 0
}
# getting_there <mode_walk|mode_bike|…>: Settings → Getting there, as a rider answers it.
getting_there() {
  to_main
  settings_open
  scroll_to_str "$1"
  sleep 1
  to_main
}

# tap_id <resource id name> [index] [timeout s] [text]: waits for the launcher's
# node (with that text, if given), then taps it.
tap_id() {
  local i xy=""
  for ((i = 0; i < ${3:-10}; i += 2)); do
    dump
    xy=$($UI id "$XML" "$1" "${2:-0}" ${4:+"$4"}) && break
    sleep 2
  done
  [ -n "$xy" ] || { cp "$XML" "$OUT/raw/$TAG-missing-$1.xml"; A exec-out screencap -p >"$OUT/raw/$TAG-missing-$1.png"; echo "   missing: $1" >&2; return 1; }
  # shellcheck disable=SC2086
  A shell input tap $xy
}
# pick_widget <app label>: the app's first widget on the home screen from the
# launcher's picker: a long press on the empty home screen, its second item
# (Widgets: Wallpaper & style, Widgets, Apps list, Home settings), the app's
# entry by its title, scrolled to (the picker's search goes through the
# keyboard, and in Chinese Pinyin took the typed name as a composition, so
# the first entry, Battery, was added instead), the widget's
# preview, then Add.
pick_widget() {
  local i xy=""
  A shell input keyevent HOME
  sleep 2
  A shell input swipe 540 1300 540 1300 1500
  sleep 2
  tap_id system_shortcut 1 || return 1
  sleep 3
  for i in $(seq 1 15); do
    dump
    xy=$($UI id "$XML" app_title 0 "$1") && break
    A shell input swipe 540 1800 540 1000 600
    sleep 1
  done
  [ -n "$xy" ] || { cp "$XML" "$OUT/raw/$TAG-missing-widget-entry.xml"; echo "   missing: $1 in the widget picker" >&2; return 1; }
  # shellcheck disable=SC2086
  A shell input tap $xy
  sleep 2
  # The entry opens below the fold when it's last in the list: scrolled up to it.
  tap_id_whole widget_preview_container || return 1
  sleep 1
  tap_id_whole widget_add_button || return 1
  sleep 3
}
# tap_id_whole <resource id name>: scrolls the picker up until the node shows
# whole above the gesture bar, then taps it.
tap_id_whole() {
  local i box
  for i in 1 2 3 4 5 6; do
    dump
    if box=$($UI idbox "$XML" "$1"); then
      # shellcheck disable=SC2086
      set -- "$1" $box
      if [ "$5" -le "$REQUIRED_BOTTOM" ] && [ $(($5 - $3)) -gt 20 ]; then
        A shell input tap $((($2 + $4) / 2)) $((($3 + $5) / 2))
        return 0
      fi
    fi
    A shell input swipe 540 1700 540 1100 600
    sleep 1
  done
  cp "$XML" "$OUT/raw/$TAG-missing-$1.xml"
  echo "   missing: $1 (whole)" >&2
  return 1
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
      settle_main
      travel_row_shown
      shot "$file" answer ;;
    mode-picker)
      # Bike, tapped in the row at the answer's place; Walk again after the
      # shot (the way is remembered per departure terminal: the next scenes
      # leave Seaplane Lagoon on foot).
      relaunch
      segment gettingThere.bike.label
      sleep 2
      settle_main
      travel_row_shown
      shot "$file" mode-picker
      to_top
      segment gettingThere.walk.label
      sleep 2 ;;
    towards-oakland)
      place "$ALAMEDA_LANDING"
      relaunch
      place_ok "$name"
      settle_main
      shot "$file" "$name" ;;
    later-boats)
      # The same screen scrolled to its table, whose Leave column has times
      # away from the dock (at the dock, towards-alameda, it has none).
      place "$ALAMEDA_NEAR"
      relaunch
      place_ok "$name"
      dump
      nudge_up "${STORE_TABLE_SCROLL:-770}"
      settle_edges
      shot "$file" "$name" ;;
    towards-alameda)
      place "$JACK_LONDON"
      relaunch
      place_ok "$name"
      settle_main
      shot "$file" "$name" ;;
    bike)
      getting_there mode_bike
      place "$WEST_END"
      relaunch
      place_ok bike
      settle_main
      shot "$file" bike ;;
    reminder)
      relaunch
      place_ok reminder
      tap_str action_remind 20
      sleep 2
      # Set leave alert whole above the gesture bar, and no row cut at the
      # sheet's top or bottom (the row above Ferry wholly hidden or shown).
      settle_edges set_reminder
      shot "$file" reminder ;;
    live-update)
      # Set the alert from the sheet, then the live countdown in the shade.
      relaunch
      place_ok live-update
      tap_str action_remind 20 && sleep 2
      # Slow drags, then a tap on a settled sheet. With flings (the button starts
      # below the fold in Spanish and Chinese) the shade showed a `Time to leave`
      # alert instead of the countdown (the cause isn't pinned down).
      reveal_str set_reminder
      sleep 1
      tap_str set_reminder 10
      sleep 3
      A shell input keyevent HOME
      sleep 1
      snooze_system
      A shell cmd statusbar expand-notifications
      sleep 2
      shot "$file" live-update
      A shell cmd statusbar collapse ;;
    widget)
      # The widget follows the rider's own minutes (by design): set them to the
      # walk's 30 as `Custom time` asks them, then Walk again, so the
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
      # then the widget from the launcher's own picker, by its resource ids
      # (any language), for both apps: the launcher places it on its first
      # free row, under the date (At a Glance). WhenBoat's `Add the widget`
      # row in Settings pinned it on the top row instead, right under the
      # status bar and with no date; Woodstock has no such row.
      A shell pm clear com.google.android.apps.nexuslauncher >/dev/null 2>&1 || true
      A shell input keyevent HOME
      sleep 4
      pick_widget "$(str app_name)" || fail step-widget-picker
      A shell input keyevent HOME
      sleep 6
      # The widget's own box clear of the status bar, by 40 px or more (found
      # by its ferry's words, the last of the scene's shot checks: any of its
      # alternatives, case ignored, as Spanish writes `Inicio de viaje a las
      # 5:00` at the line's start where the check's first is lower-case).
      local words=() wtop=-1 i
      IFS=$'\t' read -ra words <<<"$(python3 -I "$HERE/store-expect.py" "$REPO" "$LANG_ID" "$FLAVOR" android widget shot | tail -1)"
      for i in 1 2 3 4 5 6 7 8 9 10; do
        dump
        wtop=$($UI widgettop "$XML" ${words[@]+"${words[@]}"}) && break
        wtop=-1
        sleep 2
      done
      echo "   widget top $wtop (status bar $STATUS_BOTTOM)" >&2
      if [ "$wtop" -lt $((STATUS_BOTTOM + 40)) ]; then
        cp "$XML" "$OUT/raw/$TAG-widget-top.xml"
        fail widget-under-status-bar
      fi
      shot "$file" widget ;;
    timetable)
      relaunch
      place_ok timetable
      scroll_to_str full_timetable
      sleep 2
      prescan
      # Then back to the top (the title, the connections caveat and today's
      # header), so the solver's nearest clean place is the one nearest the
      # top in every language: en, es, vi and tl had scrolled the caveat and
      # header away while zh-Hant and zh-Hans showed them.
      to_top
      SETTLE_SOLVE=1 settle_edges
      shot "$file" timetable
      A shell input keyevent BACK ;;
    dark)
      A shell cmd uimode night yes
      relaunch 10
      place_ok dark
      settle_main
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
    # Each language's own clock, as on Apple, set explicitly (store-expect.py's
    # `clock`): 12-hour in en, es, zh-Hant and tl, 24-hour in zh-Hans and vi
    # (`16:18`, `16:25`), for the status bar and the app (`Clock: System`).
    # (Forced to 12 hours in every language, it disagreed with the
    # iPhone's 24-hour status bar in those two.)
    A shell settings put system time_12_24 "$([ "$(python3 -I "$HERE/store-expect.py" "$REPO" "$LANG_ID" clock)" = h24 ] && echo 24 || echo 12)"
    # A fresh install, in this language, location and notifications allowed. A
    # reinstall, not `pm clear`: the last language's leave alert (live-update)
    # survives a clear as a pending alarm and posted `Time to leave` into this
    # language's shade.
    A uninstall "$PKG" >/dev/null 2>&1 || true
    A install -g "$apk" >/dev/null
    for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
      A shell pm grant "$PKG" "android.permission.$p" 2>/dev/null || true
    done
    # Alarms & reminders, as a rider who allowed it (the sheet links to it). A
    # fresh install on Android 14+ doesn't have it, so the leave alert was
    # inexact: its window opens 10 minutes before the leave time (4:15 for
    # 4:25), and the system could deliver `Time to leave` right after the alert
    # was set, in place of the live countdown (live-update, es and zh-Hant).
    A shell appops set "$PKG" SCHEDULE_EXACT_ALARM allow
    A shell appops get "$PKG" SCHEDULE_EXACT_ALARM | grep -q allow \
      || FAILED+=("$TAG: exact alarms not allowed (live-update would get an inexact alert)")
    A shell cmd locale set-app-locales "$PKG" --locales "$(android_locale "$LANG_ID")"
    A shell cmd uimode night no
    # The first run ten minutes early: nothing the app keeps is ever "later"
    # than a scene's clock (a fix or visit from later held the first scene's
    # answer at the setup's minute).
    set_clock "$(shift_instant "$NOW" -600)"
    HOME_PLACE=$([ "$FLAVOR" = woodstock ] && echo "$ALAMEDA_LANDING" || echo "$ALAMEDA_POINT")
    place "$HOME_PLACE"
    launch
    # The welcome, location allowed, and every other question skipped. Walking is
    # the default, so the leg shows without an answer in Settings.
    {
      tap_text "$($UI engine "$REPO" "$LANG_ID" welcome.continue)" 40 welcome-continue && first_run_rest && wait_main 90 && no_exact
    } >>"$OUT/logs/$TAG.log" 2>&1 || FAILED+=("$TAG: first run (logs/$TAG.log)")
    runs="runs/$RUN_ID/$app/phone/$LANG_ID"
    mkdir -p "$OUT/$runs"
    story=$(story_for "$app")
    for s in "${scenes[@]}"; do
      # Each scene's clock starts 3 min before the status bar's minute and the
      # shot waits for half a minute before it (SHOT_AT, 4:17:30) once the
      # place has settled: the answer rounds down, so 4:17:30 to 4:17:59 shows
      # what a clock stopped at 4:18:00 shows (`Leave here in 7 min` for a
      # 4:25 leave), under the status bar's 4:18.
      # Every scene starts with a cold launch: after the clock goes back, the
      # app must not hold a fix from "later".
      # The reminder's starts 6 min before: its sheet can take 20 or more small moves
      # to settle (Traditional Chinese), past the shot's minute with 3. Woodstock's
      # starts 3.5 min before: until 4:53 the answer is the 5:26, and a sheet opened
      # then keeps it past its leave time.
      run_up=180
      [ "$s" = reminder ] && run_up=$([ "$FLAVOR" = woodstock ] && echo 210 || echo 360)
      set_clock "$(shift_instant "$NOW" "-$run_up")"
      SHOT_AT=$(shift_instant "$NOW" -30)
      # The app's own place for every scene that doesn't set one: Woodstock's
      # reminder, widget, timetable and dark walk from Alameda Landing, never
      # from the dock towards-alameda left the rider at (their place check
      # failed).
      place "$HOME_PLACE"
      rm -f "$OUT/raw/.failed"
      STATUS_BOTTOM=$(status_bottom)
      echo "   $s: status bar bottom $STATUS_BOTTOM" >>"$OUT/logs/$TAG.log"
      # Each row's whole height as the edge check sees it, from this scene's dumps only.
      export STORE_HEIGHTS="$OUT/raw/.heights"
      STORE_DAY_HEADS=$(printf '%s\t%s' "$($UI engine "$REPO" "$LANG_ID" table.today)" "$($UI engine "$REPO" "$LANG_ID" table.tomorrow)")
      export STORE_DAY_HEADS
      rm -f "$STORE_HEIGHTS"
      nn=$(story_nn "$s" "$story" "$ALL_SCENES")
      file="$OUT/$runs/$nn-$s.png"
      rm -f "$file"
      # The commit before the scene and again at its record, right after its shot,
      # and no file in the checkout written in between (shot_commit).
      pre=$(store_commit "$REPO")
      store_mark "$OUT/raw/.mark"
      (scene "$s" "$file") >>"$OUT/logs/$TAG.log" 2>&1 || fail "step-failed"
      shot_commit "$REPO" "$COMMIT" "$pre" "$OUT/raw/.mark"
      [ -z "$SHOT_REFUSED" ] || fail "$SHOT_REFUSED"
      rec=(run="$RUN_ID" commit="$SHOT_COMMIT" app="$app" display=phone lang="$LANG_ID" story="$story" nn="$nn" scene="$s")
      if [ -f "$OUT/raw/.failed" ] || [ ! -f "$file" ]; then
        # Never in the set: rejected/, named for the first reason.
        [ -f "$OUT/raw/.failed" ] || fail no-shot
        reason=$(head -1 "$OUT/raw/.failed" | tr ' /:\t' '__--' | cut -c1-80)
        mkdir -p "$OUT/rejected/$app/phone"
        [ -f "$file" ] && mv "$file" "$OUT/rejected/$app/phone/$LANG_ID-$nn-$s-$reason.png"
        $MANIFEST record "$OUT" "${rec[@]}" result=fail reason="$reason"
        FAILED+=("$TAG: $s rejected: $(head -1 "$OUT/raw/.failed") (logs/$TAG.log, raw/$TAG-*)")
      else
        $MANIFEST record "$OUT" "${rec[@]}" result=pass file="$runs/$nn-$s.png"
      fi
    done
    echo "   $TAG: done"
  done
done

# The sets, from the manifest alone: each scene's latest result, a picture only for a pass.
say "sets (run $RUN_ID, $COMMIT)"
assemble_sets "$MANIFEST" "$OUT" || FAILED+=("sets: not for upload (NOT-FOR-UPLOAD.txt: a story scene missing, more than one run or commit, or a dirty tree)")

if [ ${#FAILED[@]} -gt 0 ]; then
  echo "Not everything ran:" >&2
  printf '  %s\n' "${FAILED[@]}" >&2
  exit 1
fi
say "done: $OUT"
