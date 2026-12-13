#!/usr/bin/env bash
# Build the signed release bundles (AAB) for both Android flavors, WhenBoat
# and Woodstock, from a clean worktree at a pushed, CI-green commit, and
# check the versionCode and the signature. Uploading is done in the Play
# Console, only after the owner's yes. Runbook: docs/release/ship-a-build.md.
#
#   android-bundles.sh <worktree> <versionCode> [out-dir]
#
# Signing reads the gitignored android/keystore.properties. If the worktree
# has none, the file at WB_KEYSTORE_PROPERTIES (from .private/release.env)
# is copied in for the build and deleted afterwards. Its storeFile must be
# an absolute path. CI_IGNORE, CI_WAIT_MIN and CI_MISSING_MIN tune the CI
# wait (lib.sh). out-dir must be outside the repo.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

[ $# -ge 2 ] || { sed -n '2,13p' "$0"; exit 2; }
WT=$(cd "$1" && pwd); VC=$2
OUT=$(out_dir "${3:-$(mktemp -d "${TMPDIR:-/tmp}/whenboat-android-XXXXXX")}")
[[ $VC =~ ^[0-9]+$ ]] || die "versionCode must be a whole number"

load_release_env "$WT"
require_clean_pushed "$WT"
SHA=$(git -C "$WT" rev-parse HEAD)
say "commit $SHA, versionCode $VC, output $OUT"

grep -Eq "^[[:space:]]+versionCode = $VC[[:space:]]*$" "$WT/android/app/build.gradle.kts" \
  || die "android/app/build.gradle.kts versionCode is not $VC (Play refuses a versionCode it has seen)"

say "CI on $SHA"
wait_ci_green "$WT" "$SHA" Android

PROPS="$WT/android/keystore.properties"
if [ ! -f "$PROPS" ]; then
  SRC=${WB_KEYSTORE_PROPERTIES:-}
  SRC=${SRC/#\~/$HOME}
  [ -n "$SRC" ] && [ -f "$SRC" ] || die "no android/keystore.properties in the worktree and WB_KEYSTORE_PROPERTIES is not a file"
  cp "$SRC" "$PROPS"; chmod 600 "$PROPS"
  trap 'rm -f "$PROPS"' EXIT
fi
git -C "$WT" check-ignore -q android/keystore.properties || die "android/keystore.properties is not gitignored"
STORE=$(sed -n 's/^storeFile=//p' "$PROPS" | head -1)
case "$STORE" in /*) ;; *) die "storeFile in keystore.properties must be an absolute path" ;; esac
[ -f "$STORE" ] || die "the upload keystore named by storeFile is missing"

if [ ! -f "$WT/android/local.properties" ]; then
  export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
  [ -d "$ANDROID_HOME" ] || die "no Android SDK: set ANDROID_HOME"
fi

RUN=()
command -v mise >/dev/null && RUN=(mise exec --)
say "building bundleWhenboatRelease bundleWoodstockRelease"
(cd "$WT/android" && ${RUN[@]+"${RUN[@]}"} ./gradlew -q bundleWhenboatRelease bundleWoodstockRelease) > "$OUT/gradle.log" 2>&1 \
  || { tail -30 "$OUT/gradle.log"; die "gradle failed (log: $OUT/gradle.log)"; }

for flavor in whenboat woodstock; do
  src="$WT/android/app/build/outputs/bundle/${flavor}Release/app-$flavor-release.aab"
  [ -f "$src" ] || die "missing $src"
  dst="$OUT/$flavor-$VC.aab"
  cp "$src" "$dst"
  map="$WT/android/app/build/outputs/mapping/${flavor}Release/mapping.txt"
  [ -f "$map" ] && cp "$map" "$OUT/$flavor-$VC-mapping.txt"
  # Signed with the upload key? Prints the certificate's SHA-256 so it can be
  # compared with Play Console > App integrity > Upload key certificate.
  # (jarsigner exits 0 on an unsigned file too, so read what it says.)
  verified=$(cd "$WT/android" && ${RUN[@]+"${RUN[@]}"} jarsigner -verify "$dst" 2>&1 || true)
  case "$verified" in *"jar verified"*) ;; *) die "$flavor bundle is not signed" ;; esac
  fp=$(cd "$WT/android" && ${RUN[@]+"${RUN[@]}"} keytool -printcert -jarfile "$dst" 2>/dev/null | sed -n 's/^[[:space:]]*SHA256: //p' | head -1)
  echo "$flavor: $dst ($(wc -c < "$dst" | tr -d ' ') bytes), upload cert SHA-256 $fp"
done
say "bundles ready. Uploading them in the Play Console and Send for review each need the owner's yes (ship-a-build.md section 6)"
