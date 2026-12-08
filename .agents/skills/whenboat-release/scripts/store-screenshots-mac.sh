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
# board link (-WBOpenURL whenboat://board?…), as a widget tap would.
#
#   store-screenshots-mac.sh [--languages en,es,...] [--skip-build] <out-dir>
#
# Output: <out-dir>/whenboat/APP_DESKTOP/<language>/01-menu-bar.png,
# 02-window.png, 03-window-dark.png (RGB, 2880x1800). Environment: STORE_NOW
# (default 2026-12-08T09:41:00-08:00), APPLE_LOCK (as the iOS script).
# UNVERIFIED: written 2026-12-08 and not yet run (iPhone and Android were proven first).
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
    -h | --help) sed -n '2,19p' "$0"; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ $# -eq 1 ] || die "usage: store-screenshots-mac.sh [--languages …] [--skip-build] <out-dir>"
OUT=$(out_dir "$1")
mkdir -p "$OUT/raw/mac" "$OUT/logs"
NOW=${STORE_NOW:-2026-12-08T09:41:00-08:00}
DERIVED="$OUT/DerivedDataMac"

with_lock() {
  if [ -z "${APPLE_LOCK:-}" ]; then "$@"; return; fi
  until mkdir "$APPLE_LOCK" 2>/dev/null; do sleep 20; done
  local rc=0
  "$@" || rc=$?
  rmdir "$APPLE_LOCK"
  return $rc
}

IMG="$OUT/store-image"
if [ ! -x "$IMG" ] || [ "$HERE/store-image.swift" -nt "$IMG" ]; then
  xcrun swiftc -O -o "$IMG" "$HERE/store-image.swift" 2>"$OUT/logs/store-image.log" || die "store-image.swift didn't compile"
fi

if [ $BUILD = 1 ]; then
  say "build WhenBoat (macOS, Debug, dev.storeshots.app)"
  with_lock xcodebuild build -project "$REPO/apple/WhenBoat.xcodeproj" -scheme WhenBoat -configuration Debug \
    -destination 'platform=macOS' -derivedDataPath "$DERIVED" -quiet \
    CODE_SIGNING_ALLOWED=NO WB_BUNDLE_PREFIX=dev.storeshots >"$OUT/logs/build-mac.log" 2>&1 \
    || die "build failed: logs/build-mac.log"
fi
BIN="$DERIVED/Build/Products/Debug/WhenBoat.app/Contents/MacOS/WhenBoat"
[ -x "$BIN" ] || die "no Mac build in $DERIVED"

apple_locale() {
  case $1 in en) echo en_US ;; es) echo es_US ;; zh-Hant) echo zh_TW ;; zh-Hans) echo zh_CN ;; vi) echo vi_VN ;; tl) echo fil_PH ;; *) die "unknown language $1" ;; esac
}

FAILED=()
IFS=, read -ra langs <<<"$LANGUAGES"
for lang in "${langs[@]}"; do
  locale=$(apple_locale "$lang")
  dest="$OUT/whenboat/APP_DESKTOP/$lang"
  mkdir -p "$dest"
  for look in light dark; do
    shots="$OUT/raw/mac/$lang-$look"
    home="$OUT/raw/mac/home-$lang"
    rm -rf "$shots"
    mkdir -p "$shots" "$home"
    say "mac $lang $look"
    appearance=()
    [ $look = dark ] && appearance=(-AppleInterfaceStyle Dark)
    # A scratch home: the app's files (trip memory, cache) land there, not in the owner's.
    CFFIXED_USER_HOME="$home" "$BIN" -AppleLanguages "($lang)" -AppleLocale "$locale" "${appearance[@]}" \
      -WBFixedNow "$NOW" -WBClock h12 -WBSetup done -WBStoreShot "$shots" \
      -WBOpenURL "whenboat://board?from=alameda-seaplane&to=sf-ferry-building" \
      >"$OUT/logs/mac-$lang-$look.log" 2>&1 &
    pid=$!
    for _ in $(seq 1 60); do [ -f "$shots/done" ] && break; sleep 2; done
    kill "$pid" 2>/dev/null || true
    [ -f "$shots/window.png" ] || { FAILED+=("mac $lang $look: no window (logs/mac-$lang-$look.log)"); continue; }
    if [ $look = light ]; then
      if [ -f "$shots/popover.png" ] && [ -f "$shots/label.png" ]; then
        "$IMG" mac-menubar "$shots" "$dest/01-menu-bar.png" "${STORE_MAC_CLOCK:-Tue Dec 8  9:41 AM}"
      else
        FAILED+=("mac $lang: no menu-bar window")
      fi
      "$IMG" mac-window "$shots/window.png" "$dest/02-window.png" light
    else
      "$IMG" mac-window "$shots/window.png" "$dest/03-window-dark.png" dark
    fi
  done
done

if [ ${#FAILED[@]} -gt 0 ]; then
  printf '  %s\n' "${FAILED[@]}" >&2
  exit 1
fi
say "done: $OUT/whenboat/APP_DESKTOP"
