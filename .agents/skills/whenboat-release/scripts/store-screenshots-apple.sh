#!/usr/bin/env bash
# App Store screenshots for WhenBoat and Woodstock, per language, on the real
# bundled timetable at a pinned instant (docs/release/ship-a-build.md
# section 7). For each app, device and language it makes a new simulator,
# sets the device language, pins the status bar (the store instant's time,
# 4:20, in the language's own clock; full battery), allows location, runs apple/WhenBoatUITests/StoreScreenshots.swift
# (it launches the app with -AppleLanguages "(xx)", a clock that runs from
# -WBStartNow and stops at -WBStopAt (the store instant), and a simulated
# location, scene by scene, checking each scene's words from the engine
# catalog on the main screen and on the surface before its shot:
# store-expect.py) and deletes the simulator. A scene that fails a check, a
# step, or its edges (a row cut at the top or bottom of the screen) goes to
# rejected/ with the reason in its name and the run exits 1. Every scene's
# result is recorded in <out>/manifest.jsonl with the run id, and the sets
# are rebuilt from it (store-manifest.py): only a scene that passed its
# checks in the run that shot it is in a set, and a set is for upload only
# when it is whole (every story scene passed, or is a documented gap), from
# one run and one clean commit, read before and right after the test pass
# that shot each scene, with no file in the checkout written during it
# (the reminder sheet, light, dark and Lock Screen are four passes). Simulators are named
# <STORE_SIM_PREFIX>-<app>-<device>-<language>-<pid> (default wb-store).
#
#   store-screenshots-apple.sh [options] <out-dir>
#
#   --apps whenboat,woodstock       (default both)
#   --devices iphone,ipad,mac       (default all three; Woodstock has no Mac)
#   --languages en,es,...           (default en,es,zh-Hant,zh-Hans,vi,tl)
#   --scenes a,b,...                (override the default story, every app)
#   --skip-build                    (reuse <out-dir>/DerivedData)
#
# Environment:
#   STORE_NOW            the instant WhenBoat's shots show (default 2026-12-08T16:20:00-08:00,
#                        a Tuesday afternoon: `Leave here in 5 min` on foot from Alameda Point, 0.7 mi
#                        and a 30 min walk from Seaplane Lagoon, for the 5:00 ferry; another instant
#                        needs its figures in store-expect.py); the app's
#                        clock runs up to it and stops there, and the status bar shows its time
#   STORE_NOW_REMINDER   the iPhone's reminder sheet (default 2026-12-08T16:18:00-08:00, so its alert,
#                        4:20, is 5 minutes before the leave time; the timetable's Larkspur needs 4:20)
#   STORE_NOW_IPAD       WhenBoat's on iPad (default 2026-12-08T16:42:00-08:00: `Leave here in 8 min`)
#   STORE_NOW_WOODSTOCK  Woodstock's (default 2026-12-08T16:57:00-08:00, a Tuesday afternoon)
#   IPHONE_TYPE          default "iPhone 17 Pro Max" (1320x2868, APP_IPHONE_67, the 6.9"
#                        size the store worksheet plans); "iPhone 16 Plus" gives 1290x2796, also
#                        accepted, but its 932 pt can't hold Woodstock's Spanish reminder sheet
#                        whole (its first card under no bar and its footnote 12 pt clear of the
#                        bottom: 5 pt short); 956 pt can
#   IPAD_TYPE            default "iPad Pro (12.9-inch) (6th generation)" (2048x2732, APP_IPAD_PRO_3GEN_129)
#   STORE_SLOW           multiplies the test's settle waits (default 1; 2 on a busy Mac)
#   STORE_LEAD           seconds the app's clock runs before it stops at the instant (default 60)
#   STORE_LOCK_NOW       gap (default): no lock-screen shot; its number is kept and the set
#                        gets NN-lock-screen.GAP.txt instead, in every language. The Lock
#                        Screen's clock can't be pinned: simctl's status-bar time reaches it
#                        only with the device in English, and even then with the weekday of
#                        the year 2000 (Fri Dec 8 for Tue Dec 8 2026); Spanish and Chinese draw
#                        the real time. live: the scene on the real clock and status bar, on
#                        the afternoon of STORE_NOW (the manual step, docs/release/ship-a-build.md
#                        section 7): the test waits for the Lock Screen to read the minute.
#   STORE_ALLOW_MIXED=1  a test run: starts from a tree with local changes, and a set that
#                        isn't whole, one run and one clean commit is a note (NOT-FOR-UPLOAD.txt)
#   STORE_SIM_PREFIX     the simulators' name prefix (default wb-store)
#   KEEP=1               keep the simulators
#
# Output: <out-dir>/<app>/<DISPLAY_TYPE>/<language>/NN-<scene>.png, the set
# (RGB, no alpha; NN-lock-screen.GAP.txt where the Lock Screen is the manual
# step), assembled from manifest.jsonl and runs/<run id>/ (every passing
# shot, by run); set.tsv says which run and commit each file came from;
# rejected/<app>/<DISPLAY_TYPE>/<language>-NN-<scene>-<reason>.png (scenes that
# failed: never upload these), raw/ (result bundles, every attachment) and
# logs/. NN is the scene's place in the default story, so a later run of one
# scene (the Lock Screen's manual step) into the same <out-dir> fills its
# place. The folder must be outside the repo. Open every PNG before
# uploading; nothing here uploads anything.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"

APPS=whenboat,woodstock
DEVICES=iphone,ipad,mac
LANGUAGES=en,es,zh-Hant,zh-Hans,vi,tl
SCENES=""
BUILD=1
while [ $# -gt 0 ]; do
  case $1 in
    --apps) APPS=$2; shift 2 ;;
    --devices) DEVICES=$2; shift 2 ;;
    --languages) LANGUAGES=$2; shift 2 ;;
    --scenes) SCENES=$2; shift 2 ;;
    --skip-build) BUILD=0; shift ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d'; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ $# -eq 1 ] || die "usage: store-screenshots-apple.sh [options] <out-dir> (--help)"
OUT=$(out_dir "$1")
mkdir -p "$OUT/raw" "$OUT/logs"
DERIVED="$OUT/DerivedData"
NOW_WB=${STORE_NOW:-2026-12-08T16:20:00-08:00}
NOW_REMINDER=${STORE_NOW_REMINDER:-2026-12-08T16:18:00-08:00}
NOW_IPAD=${STORE_NOW_IPAD:-2026-12-08T16:42:00-08:00}
NOW_WS=${STORE_NOW_WOODSTOCK:-2026-12-08T16:57:00-08:00}
IPHONE_TYPE=${IPHONE_TYPE:-iPhone 17 Pro Max}
RUN_ID=$(store_run_id)
COMMIT=$(store_commit "$REPO")
store_require_clean "$REPO" "$COMMIT"
MANIFEST="python3 -I $HERE/store-manifest.py"
SIM_PREFIX=${STORE_SIM_PREFIX:-wb-store}
IPAD_TYPE=${IPAD_TYPE:-iPad Pro (12.9-inch) (6th generation)}

# The story, in order (the files are numbered by it). Each name is a
# `StoreScreenshots.Scene`; `dark` runs on its own with the simulator in dark
# appearance, and `lock-screen` last, also dark (the default wallpaper's
# dark, calm variant). WhenBoat's: the answer on foot from Alameda Point with
# Walk in the mode row, Bike tapped in the mode row there (the answer, the
# journey line and the footnote by bike), the reminder sheet, the Live
# Activity on the Lock Screen, Golden Gate Ferry's Larkspur timetable, and
# Larkspur in dark mode. (`bike`, a ride a mile from Larkspur, is still a
# scene, out of the default story.)
# Every scene the test knows, in a fixed order: one outside the story
# numbers after it by its place here (story_nn).
ALL_SCENES=answer,mode-picker,reminder,lock-screen,timetable,dark,bike,towards-oakland,towards-alameda
scenes_for() { # <app> <device>
  [ -n "$SCENES" ] && { echo "$SCENES"; return; }
  story_for "$1" "$2"
}
story_for() { # <app> <device>: the default story (its order numbers the files)
  case "$1/$2" in
    whenboat/iphone) echo answer,mode-picker,reminder,lock-screen,timetable,dark ;;
    # No timetable scene: it's beside the clock in every iPad shot.
    whenboat/ipad) echo answer,mode-picker,reminder,dark ;;
    # Not towards-alameda (still a scene): at the dock its Leave column is only dashes.
    woodstock/iphone) echo towards-oakland,reminder,timetable,dark ;;
    woodstock/ipad) echo towards-oakland,reminder,dark ;;
  esac
}

# AppleLanguages and AppleLocale for a store language.
apple_locale() {
  case $1 in
    en) echo en_US ;;
    es) echo es_US ;;
    zh-Hant) echo zh_TW ;;
    zh-Hans) echo zh_CN ;;
    vi) echo vi_VN ;;
    tl) echo fil_PH ;;
    *) die "unknown language $1" ;;
  esac
}


# The image helper.
IMG="$OUT/store-image"
if [ ! -x "$IMG" ] || [ "$HERE/store-image.swift" -nt "$IMG" ]; then
  xcrun swiftc -O -o "$IMG" "$HERE/store-image.swift" 2>"$OUT/logs/store-image.log" || die "store-image.swift didn't compile (logs/store-image.log)"
fi

wants() { case ",$1," in *",$2,"*) return 0 ;; *) return 1 ;; esac; }

if [ $BUILD = 1 ]; then
  "$REPO/apple/scripts/filament.sh"
  for scheme in WhenBoatUITests WoodstockUITests; do
    app=$(echo "$scheme" | sed 's/UITests//' | tr '[:upper:]' '[:lower:]')
    wants "$APPS" "$app" || continue
    if wants "$DEVICES" iphone || wants "$DEVICES" ipad; then
      say "build $scheme"
      xcodebuild build-for-testing -project "$REPO/apple/WhenBoat.xcodeproj" -scheme "$scheme" \
        -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet \
        >"$OUT/logs/build-$scheme.log" 2>&1 || die "build failed: logs/build-$scheme.log"
    fi
  done
fi

# Names the result bundle's screenshots after their scenes.
export_shots() { # <xcresult> <dir>
  mkdir -p "$2"
  xcrun xcresulttool export attachments --path "$1" --output-path "$2" >/dev/null 2>&1 || true
  python3 -I - "$2" <<'PY'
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

# status_bar <udid> <ISO instant|real>: full battery and signal, and the
# instant's wall-clock time (two calls: the iPad's status bar draws its date
# only with the time on its own), or the real time. The Lock Screen's big
# clock follows it too, but draws its date as if the year were 2000 (Tue Dec
# 8 2026 reads Fri Dec 8): that date is the one thing in the set that isn't
# the store instant's.
status_bar() {
  xcrun simctl status_bar "$1" clear
  xcrun simctl status_bar "$1" override --batteryState discharging --batteryLevel 100 --cellularBars 4 --wifiBars 3 \
    --dataNetwork wifi --operatorName ""
  [ "$2" = real ] || xcrun simctl status_bar "$1" override --time "${2:0:19}.000${2:19}"
}

# Every simulator this run made goes at exit, even after a failure (KEEP=1 keeps them).
SIMS=()
delete_sims() {
  [ "${KEEP:-0}" = 1 ] && return
  local u
  # simctl fails (148) on a simulator the run already deleted: under set -e that
  # was the script's exit code, even after a clean run.
  for u in "${SIMS[@]:-}"; do [ -n "$u" ] && { xcrun simctl shutdown "$u" 2>/dev/null || true; xcrun simctl delete "$u" 2>/dev/null || true; }; done
  return 0
}
trap delete_sims EXIT

FAILED=()
run_ios() { # <app> <device>
  local app=$1 device=$2 type display scheme bundle now xctestrun
  case $device in
    iphone) type=$IPHONE_TYPE; display=APP_IPHONE_67 ;;
    ipad) type=$IPAD_TYPE; display=APP_IPAD_PRO_3GEN_129 ;;
  esac
  case $app in
    whenboat) scheme=WhenBoatUITests; bundle=com.whenboat.app; now=$NOW_WB; if [ "$device" = ipad ]; then now=$NOW_IPAD; fi ;;
    woodstock) scheme=WoodstockUITests; bundle=com.whenboat.woodstock; now=$NOW_WS ;;
  esac
  xctestrun=$(find "$DERIVED/Build/Products" -maxdepth 1 -name "${scheme}_*.xctestrun" | head -1)
  [ -n "$xctestrun" ] || die "no $scheme build in $DERIVED (run without --skip-build)"
  local scenes langs list
  scenes=$(scenes_for "$app" "$device")
  IFS=, read -ra list <<<"$scenes"
  IFS=, read -ra langs <<<"$LANGUAGES"
  # The status bar's time: the pinned instant's wall clock (4:20, or 16:20 on a 24-hour clock).
  local clock=${now:11:5}
  for lang in "${langs[@]}"; do
    local locale; locale=$(apple_locale "$lang")
    local tag="$app-$device-$lang"
    say "$tag: $scenes"
    local udid
    udid=$(xcrun simctl create "$SIM_PREFIX-$tag-$$" "$type") || die "can't create a $type simulator"
    SIMS+=("$udid")
    # The device language first (SpringBoard, the Lock Screen and the widgets follow it), then a reboot.
    xcrun simctl bootstatus "$udid" -b >/dev/null
    xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array "$lang"
    xcrun simctl spawn "$udid" defaults write -g AppleLocale -string "$locale"
    # A shutdown asked for too early is refused: ask until the device is down.
    local tries=0
    until xcrun simctl list devices | grep "$udid" | grep -q Shutdown; do
      xcrun simctl shutdown "$udid" 2>/dev/null || true
      tries=$((tries + 1))
      [ $tries -lt 90 ] || die "simulator $udid won't shut down"
      sleep 2
    done
    xcrun simctl bootstatus "$udid" -b >/dev/null
    xcrun simctl privacy "$udid" grant location "$bundle" 2>/dev/null || true
    local res="$OUT/raw/$tag" sheet=() light=() lock=() dark=()
    rm -rf "$res" "$res".*.xcresult
    for scene in "${list[@]}"; do
      case $scene in dark) dark+=(dark) ;; lock-screen) lock+=(lock-screen) ;;
        reminder) if [ "$app-$device" = whenboat-iphone ]; then sheet+=(reminder); else light+=(reminder); fi ;; *) light+=("$scene") ;; esac
    done
    # Up to four test runs: WhenBoat's iPhone reminder sheet at its own, earlier
    # instant, then at the store instant the light scenes, dark mode and the Lock
    # Screen (dark too: the default wallpaper's calm, dark variant). The Lock Screen goes last: a dark run after it once came up on
    # the real clock.
    local pass names expect pre mark
    # Each pass's commit, read before it and right after it (shot_commit), with a
    # marker for any file written during it: a scene's shot is in its pass, so
    # it's recorded with its own pass's reading, not the last pass's.
    local commit_sheet="" commit_light="" commit_dark="" commit_lock="" refused_sheet="" refused_light="" refused_dark="" refused_lock=""
    expect=$(python3 -I "$HERE/store-expect.py" "$REPO" "$lang" "$app" "$([ "$device" = ipad ] && echo ipad || echo apple)") || die "store-expect.py failed"
    for pass in sheet light dark lock; do
      local at=$now
      case $pass in
        sheet) names=$(IFS=,; echo "${sheet[*]:-}"); at=$NOW_REMINDER ;;
        light) names=$(IFS=,; echo "${light[*]:-}") ;;
        lock) names=$(IFS=,; echo "${lock[*]:-}") ;;
        dark) names=$(IFS=,; echo "${dark[*]:-}") ;;
      esac
      [ -n "$names" ] || continue
      # The Lock Screen only on the real clock (STORE_LOCK_NOW above).
      [ $pass = lock ] && [ "${STORE_LOCK_NOW:-gap}" != live ] && continue
      status_bar "$udid" "$([ $pass = lock ] && echo real || echo "$at")"
      xcrun simctl ui "$udid" appearance "$([ $pass = light ] || [ $pass = sheet ] && echo light || echo dark)"
      local rc=0
      mark="$OUT/raw/$tag.$pass.mark"
      store_mark "$mark"
      pre=$(store_commit "$REPO")
      env TEST_RUNNER_WB_STORE=1 TEST_RUNNER_WB_STORE_APP="$app" TEST_RUNNER_WB_STORE_LANGUAGE="$lang" \
        TEST_RUNNER_WB_STORE_LOCALE="$locale" TEST_RUNNER_WB_STORE_NOW="$at" TEST_RUNNER_WB_STORE_SCENES="$names" \
        TEST_RUNNER_WB_STORE_SLOW="${STORE_SLOW:-1}" TEST_RUNNER_WB_STORE_LOCK_NOW="${STORE_LOCK_NOW:-gap}" \
        TEST_RUNNER_WB_STORE_LEAD="${STORE_LEAD:-60}" TEST_RUNNER_WB_STORE_EXPECT="$expect" \
        TEST_RUNNER_WB_STORE_CLOCK="$(python3 -I "$HERE/store-expect.py" "$REPO" "$lang" clock)" \
        xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$udid" \
        -resultBundlePath "$res.$pass.xcresult" -only-testing:"$scheme/StoreScreenshots/testStoreScenes" \
        >"$OUT/logs/$tag-$pass.log" 2>&1 || rc=$?
      shot_commit "$REPO" "$COMMIT" "$pre" "$mark"
      printf -v "commit_$pass" %s "$SHOT_COMMIT"
      printf -v "refused_$pass" %s "$SHOT_REFUSED"
      rm -f "$mark"
      [ $rc = 0 ] || FAILED+=("$tag $pass (logs/$tag-$pass.log; raw/$tag/$pass/debug-*)")
      export_shots "$res.$pass.xcresult" "$res/$pass"
      find "$res/$pass" -maxdepth 1 -name '*.png' -exec cp {} "$res/" \;
    done
    local runs="runs/$RUN_ID/$app/$display/$lang" nn rejected reason story
    story=$(story_for "$app" "$device")
    mkdir -p "$OUT/$runs"
    for scene in "${list[@]}"; do
      nn=$(story_nn "$scene" "$story" "$ALL_SCENES")
      rejected=$(find "$res" -maxdepth 1 -name "rejected-$scene *.png" | head -1)
      # The reading of the pass that shot it; a scene no pass ran (the Lock Screen's gap) reads now.
      case $scene in dark) pass=dark ;; lock-screen) pass=lock ;;
        reminder) pass=$([ "$app-$device" = whenboat-iphone ] && echo sheet || echo light) ;; *) pass=light ;; esac
      eval "SHOT_COMMIT=\$commit_$pass SHOT_REFUSED=\$refused_$pass"
      [ -n "$SHOT_COMMIT" ] || shot_commit "$REPO" "$COMMIT"
      local rec=(run="$RUN_ID" commit="$SHOT_COMMIT" app="$app" display="$display" lang="$lang" story="$story" nn="$nn" scene="$scene")
      if [ -n "$SHOT_REFUSED" ] && [ -z "$rejected" ] && [ -f "$res/$scene.png" ]; then
        # Shot from a tree with local changes, or after HEAD moved: never in a set.
        $MANIFEST record "$OUT" "${rec[@]}" result=fail reason="$SHOT_REFUSED"
        FAILED+=("$tag: $scene refused: $SHOT_REFUSED ($SHOT_COMMIT; the run started at $COMMIT)")
      elif [ -n "$rejected" ]; then
        # A scene that failed a check, a step or its edges: never in the set.
        reason=$(basename "$rejected" .png)
        reason=${reason#"rejected-$scene "}
        mkdir -p "$OUT/rejected/$app/$display"
        "$IMG" flatten "$rejected" "$OUT/rejected/$app/$display/$lang-$nn-$scene-$reason.png"
        $MANIFEST record "$OUT" "${rec[@]}" result=fail reason="$reason"
        FAILED+=("$tag: $scene rejected: $reason (rejected/$app/$display)")
      elif [ -f "$res/$scene.png" ]; then
        "$IMG" flatten "$res/$scene.png" "$OUT/$runs/$nn-$scene.png"
        $MANIFEST record "$OUT" "${rec[@]}" result=pass file="$runs/$nn-$scene.png"
      elif [ "$scene" = lock-screen ] && [ "${STORE_LOCK_NOW:-gap}" != live ]; then
        # The gap marker: the number stays, the shot is the manual step.
        $MANIFEST record "$OUT" "${rec[@]}" result=gap
      else
        $MANIFEST record "$OUT" "${rec[@]}" result=fail reason=no-shot
        FAILED+=("$tag: no $scene")
      fi
    done
    # Shut down and deleted now (the exit trap retries a simulator still here); a
    # simulator that is already down must not stop the run under set -e.
    if [ "${KEEP:-0}" != 1 ]; then
      xcrun simctl shutdown "$udid" 2>/dev/null || true
      xcrun simctl delete "$udid" 2>/dev/null || true
    fi
    echo "   $tag: done (status bar $clock)"
  done
}

run_mac() {
  "$HERE/store-screenshots-mac.sh" --languages "$LANGUAGES" "$OUT" || FAILED+=("mac")
}

for app in ${APPS//,/ }; do
  for device in ${DEVICES//,/ }; do
    case $device in
      iphone | ipad) run_ios "$app" "$device" ;;
      mac) [ "$app" = whenboat ] && run_mac ;;
      *) die "unknown device $device" ;;
    esac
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
