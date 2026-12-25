#!/usr/bin/env bash
# Send a release build's crash symbols to Firebase Crashlytics, so its
# reports show the names and lines in the source. Runs before the build goes
# to a store: apple-upload.sh, play-upload.mjs, mac-direct.sh and
# .github/workflows/release.yml call it.
# Runbook: docs/release/ship-a-build.md, "Symbols for crash reports".
#
#   crash-symbols.sh [--dry] apple <archive.xcarchive>
#   crash-symbols.sh [--dry] android <worktree> <whenboat|woodstock> <aab>
#
# --dry checks what would be sent and sends nothing. Sending needs no
# account and no key: Google files the symbols under the Firebase app id,
# which every copy of the app carries. Sending the same build again is safe.
#
# apple: the app id is the one built into the archived app (WBFirebaseApp).
# upload-symbols comes from the Firebase package the build used, in the
# DerivedData folder beside the archive.
# android: the R8 mapping and the id Crashlytics files it under both come from
# the bundle; the app id from the worktree's android/gradle.properties. Google's
# buildtools jar is downloaded once and checked against its SHA-256. Needs Java.
#
# SKIP_CRASH_SYMBOLS=1 sends nothing and succeeds: for shipping while Google's
# service is down. Send that build's symbols by hand afterwards.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

# The version firebase-tools 16.0.1 runs for crashlytics:mappingfile:upload.
JAR_VERSION=3.0.3
JAR_SHA256=953b6f3942283f8332cc17a59bca2649ea49d14e0072f2c1f01762ebaebdf357
JAR_URL=https://dl.google.com/android/maven2/com/google/firebase/firebase-crashlytics-buildtools/$JAR_VERSION/firebase-crashlytics-buildtools-$JAR_VERSION.jar

usage() { sed -n '8,9p' "$0" >&2; exit 2; }

DRY=0
if [ "${1:-}" = --dry ]; then DRY=1; shift; fi
MODE=${1:-}
case "$MODE:$#" in apple:2 | android:4) ;; *) usage ;; esac

if [ "${SKIP_CRASH_SYMBOLS:-0}" = 1 ]; then
  echo "warning: SKIP_CRASH_SYMBOLS=1: crash symbols not sent. Without them this build's crash reports can't be read" >&2
  exit 0
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/whenboat-symbols-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# try <command>...: up to three times, its output in $TMP/log.
try() {
  local n
  for n in 1 2 3; do
    if "$@" > "$TMP/log" 2>&1; then return 0; fi
    [ "$n" = 3 ] || { echo "attempt $n failed; trying again" >&2; sleep $((n * 10)); }
  done
  tail -20 "$TMP/log" >&2
  return 1
}

check_app_id() { # <id> <android|ios> <where it was read>
  [[ $1 =~ ^1:[0-9]+:$2:[0-9a-f]+$ ]] || die "no Firebase app id in $3: this build can't send crash reports"
}

apple() {
  local archive=$1 app info platform id tool dsyms d want got total
  archive=$(cd "$archive" 2>/dev/null && pwd) || die "no archive at $1"
  app="$archive/Products/$(/usr/libexec/PlistBuddy -c 'Print :ApplicationProperties:ApplicationPath' "$archive/Info.plist")"
  if [ -f "$app/Contents/Info.plist" ]; then info="$app/Contents/Info.plist"; platform=mac
  elif [ -f "$app/Info.plist" ]; then info="$app/Info.plist"; platform=ios
  else die "no app in $archive"; fi
  id=$(/usr/libexec/PlistBuddy -c 'Print :WBFirebaseApp' "$info" 2>/dev/null) || id=""
  check_app_id "$id" ios "$info (WBFirebaseApp)"
  tool="$(dirname "$archive")/DerivedData/SourcePackages/checkouts/firebase-ios-sdk/Crashlytics/upload-symbols"
  [ -x "$tool" ] || die "no upload-symbols at $tool"
  # The app, its widgets and the watch app each have a dSYM, with one symbol
  # file per architecture.
  dsyms=()
  while IFS= read -r d; do dsyms+=("$d"); done < <(find "$archive/dSYMs" -name '*.dSYM' -prune)
  [ ${#dsyms[@]} -gt 0 ] || die "no dSYMs in $archive"
  total=0
  for d in "${dsyms[@]}"; do
    want=$(dwarfdump --uuid "$d" | grep -c '^UUID: ') || true
    [ "$want" -gt 0 ] || die "$(basename "$d") has no symbols"
    total=$((total + want))
    [ "$DRY" = 0 ] || continue
    try "$tool" -ai "$id" -p "$platform" "$d" || die "sending $(basename "$d") failed"
    # The tool can pass over a file and still exit 0, so count what it says. A
    # dSYM it sent before from this machine, it reports as already uploaded.
    got=$(grep -c 'Successfully submitted symbols for architecture' "$TMP/log") || true
    if [ "$got" -lt "$want" ] && ! grep -q 'Already uploaded this dSYM' "$TMP/log"; then
      tail -20 "$TMP/log" >&2
      die "$(basename "$d"): Google took $got of $want symbol files"
    fi
  done
  if [ "$DRY" = 1 ]; then echo "$(basename "$archive"): $total symbol files for $id ($platform), not sent (--dry)"
  else echo "$(basename "$archive"): $total symbol files at Firebase for $id"; fi
}

android() {
  local wt flavor=$2 aab=$3 id mapping_id dir jar run
  wt=$(cd "$1" 2>/dev/null && pwd) || die "no worktree at $1"
  case "$flavor" in whenboat | woodstock) ;; *) usage ;; esac
  [ -f "$aab" ] || die "no bundle at $aab"
  id=$(sed -n "s/^$flavor\.firebase\.app=//p" "$wt/android/gradle.properties")
  check_app_id "$id" android "android/gradle.properties ($flavor.firebase.app)"
  # The compiled resource holds its name, a few bytes of framing, then the id.
  unzip -p "$aab" base/resources.pb > "$TMP/resources.pb" || die "$aab is not an app bundle"
  mapping_id=$(perl -0777 -ne 'print $1 if /crashlytics\.mapping_file_id.{1,60}?(?<![0-9a-f])([0-9a-f]{32})(?![0-9a-f])/s' "$TMP/resources.pb")
  [[ $mapping_id =~ ^[0-9a-f]{32}$ ]] || die "$(basename "$aab") has no Crashlytics mapping id"
  unzip -p "$aab" BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map > "$TMP/mapping.txt" 2>/dev/null || true
  [ -s "$TMP/mapping.txt" ] || die "$(basename "$aab") has no R8 mapping"
  if [ "$DRY" = 1 ]; then echo "$(basename "$aab"): mapping $mapping_id for $id, not sent (--dry)"; return; fi

  dir="${XDG_CACHE_HOME:-$HOME/.cache}/whenboat"
  jar="$dir/firebase-crashlytics-buildtools-$JAR_VERSION.jar"
  if ! echo "$JAR_SHA256  $jar" | shasum -a 256 -c - >/dev/null 2>&1; then
    mkdir -p "$dir"
    curl -fsSL --retry 3 -o "$TMP/buildtools.jar" "$JAR_URL" || die "downloading $JAR_URL failed"
    echo "$JAR_SHA256  $TMP/buildtools.jar" | shasum -a 256 -c - >/dev/null || die "the buildtools jar isn't the one expected"
    mv "$TMP/buildtools.jar" "$jar"
  fi
  run=()
  command -v mise >/dev/null && run=(mise exec --)
  cd "$wt/android" # mise's Java
  try ${run[@]+"${run[@]}"} java -jar "$jar" -uploadMappingFile "$TMP/mapping.txt" -mappingFileId "$mapping_id" -googleAppId "$id" -verbose \
    || die "sending the mapping of $(basename "$aab") failed"
  echo "$(basename "$aab"): mapping $mapping_id at Firebase for $id"
}

"$@"
