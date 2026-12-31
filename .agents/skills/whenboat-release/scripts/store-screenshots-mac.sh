#!/usr/bin/env bash
# Mac App Store screenshots (APP_DESKTOP, 2880x1800) for WhenBoat, per
# language, on the real bundled timetable at a pinned instant. It builds a
# Debug copy of the Mac app under another bundle id (dev.storeshots.app, its
# own App Group, unsigned, a scratch home), so the owner's installed WhenBoat
# and its data are never touched. Each launch passes -AppleLanguages "(xx)",
# -WBFixedNow and -WBStoreShot <folder>: the app draws its main window, the
# menu-bar label and the menu-bar window in-process at 2x
# (apple/WhenBoat/Mac/StoreShot.swift) and quits; store-image composes them.
# The Mac has no location: the first run counts as answered (-WBSetup done)
# and the trip is Alameda Seaplane Lagoon to San Francisco, opened as a
# board link (-WBOpenURL whenboat://board?…), as a widget tap would, with the
# rider's own 30 minutes to Seaplane Lagoon (-WBStoreShotTravel 30: the
# story's walk), so the answer is the iPhone's `Leave here in 5 min`.
#
#   store-screenshots-mac.sh [--languages en,es,...] [--skip-build] <out-dir>
#
# Output: <out-dir>/whenboat/APP_DESKTOP/<language>/01-menu-bar.png,
# 02-window.png, 03-window-dark.png (RGB, 2880x1800), the set, assembled
# from <out-dir>/manifest.jsonl as the iPhone's and Android's are
# (store-manifest.py): each shot is recorded with the run id and commit, a
# pass under runs/<run id>/ when the app drew it, a fail when it didn't, and
# only a pass is in the set (and a set of more than one commit, or from a
# dirty tree, fails unless STORE_ALLOW_MIXED=1). The menu bar's clock is
# drawn at STORE_NOW in the language's own format (store-image mac-clock:
# `Tue Dec 8  4:20 PM`, `mar 8 dic  4:20 p. m.`), and the app's clock is the
# language's own too, set explicitly (-WBClock from store-expect.py's clock:
# 24-hour in zh-Hans and vi), so the Mac's own 12/24-hour setting doesn't leak in. Environment: STORE_NOW
# (default 4:20 PM on the story's day, `store-expect.py <repo> instant`, as the iPhone's), STORE_ALLOW_MIXED.
# The build has no App Group (WB_APP_GROUP empty): unsigned, it may not write
# the group's container (the bundled timetable failed to install and every
# window read "Couldn't download the timetable"), so its files go
# to the scratch home's Application Support. Its settings don't: the scratch
# home (CFFIXED_USER_HOME) doesn't move UserDefaults, which cfprefsd keeps in
# the Mac's own ~/Library/Preferences under the build's bundle id
# (dev.storeshots.app, and group.dev.storeshots.shared from a build with the
# group). So both domains are deleted before every launch and at the end:
# each language starts from no settings, and a run whose -WBStoreShotTravel
# isn't applied can't show an earlier run's minutes (they're the store
# build's own domains, never the installed WhenBoat's). Each look is named to the app
# (-WBStoreShotLook), so a Mac in dark mode doesn't draw the light shots dark.
# The window shots need the Mac unlocked and the app in front (it activates
# itself): a window that stays inactive (grey buttons, dimmed tabs) gives no
# shot and the scene fails (no-window), so leave the Mac alone during a run.
# The menu-bar window: the label's click opens no window in the headless
# launch on macOS 27, so StoreShot draws the same view
# (MenuBarPopover, on the same model) in a window of its own; the run's log
# says which (popover: menu-bar-window or stand-in), and so do the manifest
# and set.tsv (source=stand-in on the shot's entry). 01-menu-bar is a failure
# (no-menu-bar-window) only when neither drew. The popover's screen is a
# 640 pt scroller (MenuBarPopover), so its last row shows where the
# scroller ends, as a rider sees it on opening. The Mac's shots
# check no words or edges.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"

LANGUAGES=en,es,zh-Hant,zh-Hans,vi,tl
BUILD=1
while [ $# -gt 0 ]; do
  case $1 in
    --languages) LANGUAGES=$2; shift 2 ;;
    --skip-build) BUILD=0; shift ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d'; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ $# -eq 1 ] || die "usage: store-screenshots-mac.sh [--languages …] [--skip-build] <out-dir>"
OUT=$(out_dir "$1")
mkdir -p "$OUT/raw/mac" "$OUT/logs"
NOW=${STORE_NOW:-$(python3 -I "$HERE/store-expect.py" "$REPO" instant 16:20)}
DERIVED="$OUT/DerivedDataMac"
RUN_ID=$(store_run_id)
COMMIT=$(store_commit "$REPO")
store_require_clean "$REPO" "$COMMIT"
MANIFEST="python3 -I $HERE/store-manifest.py"
# The store build's settings domains (see above): deleted before every launch and at exit.
DOMAINS=(dev.storeshots.app group.dev.storeshots.shared)
forget_settings() {
  local d
  for d in "${DOMAINS[@]}"; do defaults delete "$d" >/dev/null 2>&1 || true; done
  return 0
}
trap forget_settings EXIT


IMG="$OUT/store-image"
if [ ! -x "$IMG" ] || [ "$HERE/store-image.swift" -nt "$IMG" ]; then
  xcrun swiftc -O -o "$IMG" "$HERE/store-image.swift" 2>"$OUT/logs/store-image.log" || die "store-image.swift didn't compile"
fi

if [ $BUILD = 1 ]; then
  say "build WhenBoat (macOS, Debug, dev.storeshots.app)"
  "$REPO/apple/scripts/filament.sh"
  xcodebuild build -project "$REPO/apple/WhenBoat.xcodeproj" -scheme WhenBoat -configuration Debug \
    -destination 'platform=macOS' -derivedDataPath "$DERIVED" -quiet \
    CODE_SIGNING_ALLOWED=NO WB_BUNDLE_PREFIX=dev.storeshots WB_APP_GROUP= >"$OUT/logs/build-mac.log" 2>&1 \
    || die "build failed: logs/build-mac.log"
fi
BIN="$DERIVED/Build/Products/Debug/WhenBoat.app/Contents/MacOS/WhenBoat"
[ -x "$BIN" ] || die "no Mac build in $DERIVED"

apple_locale() {
  case $1 in en) echo en_US ;; es) echo es_US ;; zh-Hant) echo zh_TW ;; zh-Hans) echo zh_CN ;; vi) echo vi_VN ;; tl) echo fil_PH ;; *) die "unknown language $1" ;; esac
}

FAILED=()
STORY=menu-bar,window,window-dark
# record <lang> <nn> <scene> <shot or ""> [reason] [source]: the scene's result in
# the manifest, at the commit read now (PRE: the commit before the launch that
# drew it; MARK: a marker made then, for files written since). <source>: how the
# shot was drawn when it isn't the app's own window (stand-in), kept in the
# entry and set.tsv.
record() {
  shot_commit "$REPO" "$COMMIT" "$PRE" "$MARK"
  local rec=(run="$RUN_ID" commit="$SHOT_COMMIT" app=whenboat display=APP_DESKTOP lang="$1" story="$STORY" nn="$2" scene="$3")
  [ -z "${6:-}" ] || rec+=(source="$6")
  if [ -n "$SHOT_REFUSED" ] && [ -n "$4" ] && [ -f "$OUT/$4" ]; then
    $MANIFEST record "$OUT" "${rec[@]}" result=fail reason="$SHOT_REFUSED"
    FAILED+=("mac $1: $3 refused: $SHOT_REFUSED ($SHOT_COMMIT; the run started at $COMMIT)")
  elif [ -n "$4" ] && [ -f "$OUT/$4" ] && [ -n "$TRAVEL_MISSING" ]; then
    # The rider's minutes weren't set (no trip yet): the answer isn't the story's.
    $MANIFEST record "$OUT" "${rec[@]}" result=fail reason=travel-not-applied
    FAILED+=("mac $1: $3 travel-not-applied (logs/mac-$1-*.log)")
  elif [ -n "$4" ] && [ -f "$OUT/$4" ]; then
    $MANIFEST record "$OUT" "${rec[@]}" result=pass file="$4"
  else
    $MANIFEST record "$OUT" "${rec[@]}" result=fail reason="${5:-no-shot}"
    FAILED+=("mac $1: $3 ${5:-no-shot}")
  fi
}
IFS=, read -ra langs <<<"$LANGUAGES"
for lang in "${langs[@]}"; do
  locale=$(apple_locale "$lang")
  runs="runs/$RUN_ID/whenboat/APP_DESKTOP/$lang"
  mkdir -p "$OUT/$runs"
  clock=$("$IMG" mac-clock "$NOW" "$locale" America/Los_Angeles)
  for look in light dark; do
    shots="$OUT/raw/mac/$lang-$look"
    home="$OUT/raw/mac/home-$lang"
    rm -rf "$shots"
    mkdir -p "$shots" "$home"
    say "mac $lang $look"
    PRE=$(store_commit "$REPO")
    MARK="$OUT/raw/mac/.mark"
    store_mark "$MARK"
    forget_settings
    # Both looks named (StoreShot sets the app's appearance): the light one must not follow a Mac in dark mode.
    appearance=(-WBStoreShotLook "$look")
    # A scratch home: the app's files (trip memory, cache) land there, not in the owner's.
    # (The light run's empty array expands to nothing: bash 3.2 under set -u needs the + form.)
    CFFIXED_USER_HOME="$home" "$BIN" -AppleLanguages "($lang)" -AppleLocale "$locale" ${appearance[@]+"${appearance[@]}"} \
      -WBFixedNow "$NOW" -WBClock "$(python3 -I "$HERE/store-expect.py" "$REPO" "$lang" clock)" -WBSetup done -WBStoreShot "$shots" -WBStoreShotTravel "${STORE_MAC_TRAVEL:-30}" \
      -WBOpenURL "whenboat://board?from=alameda-seaplane&to=sf-ferry-building" \
      >"$OUT/logs/mac-$lang-$look.log" 2>&1 &
    pid=$!
    for _ in $(seq 1 60); do [ -f "$shots/done" ] && break; sleep 2; done
    kill "$pid" 2>/dev/null || true
    TRAVEL_MISSING=""
    [ ! -f "$shots/travel-not-applied" ] || TRAVEL_MISSING=1
    if [ $look = light ]; then
      if [ -f "$shots/window.png" ] && [ -f "$shots/popover.png" ] && [ -f "$shots/label.png" ]; then
        drawn=$(cat "$shots/popover-source.txt" 2>/dev/null || echo unknown)
        echo "   popover: $drawn"
        "$IMG" mac-menubar "$shots" "$OUT/$runs/01-menu-bar.png" "$clock" || true
        record "$lang" 01 menu-bar "$runs/01-menu-bar.png" "" "$([ "$drawn" = menu-bar-window ] || echo "$drawn")"
      else
        record "$lang" 01 menu-bar "" no-menu-bar-window
      fi
      [ -f "$shots/window.png" ] && { "$IMG" mac-window "$shots/window.png" "$OUT/$runs/02-window.png" light || true; }
      record "$lang" 02 window "$([ -f "$shots/window.png" ] && echo "$runs/02-window.png")" no-window
    else
      [ -f "$shots/window.png" ] && { "$IMG" mac-window "$shots/window.png" "$OUT/$runs/03-window-dark.png" dark || true; }
      record "$lang" 03 window-dark "$([ -f "$shots/window.png" ] && echo "$runs/03-window-dark.png")" no-window
    fi
  done
done

# The sets, from the manifest alone (the iPhone's and Android's too, when they share <out-dir>).
say "sets (run $RUN_ID, $COMMIT)"
assemble_sets "$MANIFEST" "$OUT" || FAILED+=("sets: not for upload (NOT-FOR-UPLOAD.txt: a story scene missing, more than one run or commit, or a dirty tree)")

if [ ${#FAILED[@]} -gt 0 ]; then
  printf '  %s\n' "${FAILED[@]}" >&2
  exit 1
fi
say "done: $OUT/whenboat/APP_DESKTOP"
