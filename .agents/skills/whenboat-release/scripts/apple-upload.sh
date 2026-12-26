#!/usr/bin/env bash
# Archive the three Apple products from a clean worktree at a pushed,
# CI-green commit, check the build number, and (with --upload) send their
# crash symbols to Firebase (crash-symbols.sh) and upload them to App Store
# Connect. Runbook: docs/release/ship-a-build.md.
#
#   apple-upload.sh [--upload] <worktree> <build-number> [out-dir]
#
# Without --upload it archives and checks only. Uploading is a store action:
# only with the owner's OK. SKIP_ARCHIVE=1 uploads archives already in
# out-dir (their build number is checked again).
# Env (from .private/release.env, see release.env.example): ASC_KEY_ID,
# ASC_ISSUER_ID, optional ASC_KEY_PATH and DEVELOPER_DIR; CI_IGNORE,
# CI_WAIT_MIN and CI_MISSING_MIN tune the CI wait (lib.sh). out-dir must be
# outside the repo: its logs hold the key id and issuer id.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

UPLOAD=0
if [ "${1:-}" = --upload ]; then UPLOAD=1; shift; fi
[ $# -ge 2 ] || { sed -n '2,15p' "$0"; exit 2; }
WT=$(cd "$1" && pwd); BUILD=$2
OUT=$(out_dir "${3:-$(mktemp -d "${TMPDIR:-/tmp}/whenboat-apple-XXXXXX")}")
[[ $BUILD =~ ^[0-9]+$ ]] || die "build number must be a whole number"

load_release_env "$WT"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
: "${ASC_KEY_ID:?set ASC_KEY_ID (release.env.example)}" "${ASC_ISSUER_ID:?set ASC_ISSUER_ID (release.env.example)}"
KEY=${ASC_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8}
KEY=${KEY/#\~/$HOME}
[ -f "$KEY" ] || die "App Store Connect key not found (ASC_KEY_PATH)"
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

require_clean_pushed "$WT"
SHA=$(git -C "$WT" rev-parse HEAD)
say "commit $SHA, build $BUILD, output $OUT"

# The committed build number, in project.yml and in the generated project.
grep -Eq "^[[:space:]]+CURRENT_PROJECT_VERSION: \"?$BUILD\"?[[:space:]]*$" "$WT/apple/project.yml" \
  || die "apple/project.yml CURRENT_PROJECT_VERSION is not $BUILD"
PBX="$WT/apple/WhenBoat.xcodeproj/project.pbxproj"
if [ "$(grep -Eo 'CURRENT_PROJECT_VERSION = [0-9]+;' "$PBX" | sort -u)" != "CURRENT_PROJECT_VERSION = $BUILD;" ]; then
  die "WhenBoat.xcodeproj is out of date: run (cd apple && mise exec -- xcodegen -q) and commit the project"
fi

# name|scheme|destination
PRODUCTS=("WhenBoat-iOS|WhenBoat|generic/platform=iOS" "WhenBoat-macOS|WhenBoat|generic/platform=macOS" "Woodstock-iOS|Woodstock|generic/platform=iOS")

if [ "${SKIP_ARCHIVE:-0}" != 1 ]; then
  for p in "${PRODUCTS[@]}"; do
    IFS='|' read -r name scheme dest <<< "$p"
    say "archiving $name"
    (cd "$WT/apple" && scripts/filament.sh && xcodebuild -project WhenBoat.xcodeproj -scheme "$scheme" -destination "$dest" \
      -configuration Release -derivedDataPath "$OUT/DerivedData" -archivePath "$OUT/$name.xcarchive" \
      "${AUTH[@]}" archive) > "$OUT/archive-$name.log" 2>&1 \
      || { tail -20 "$OUT/archive-$name.log"; die "archive failed: $name (log: $OUT/archive-$name.log)"; }
  done
fi

for p in "${PRODUCTS[@]}"; do
  IFS='|' read -r name _ _ <<< "$p"
  v=$(/usr/libexec/PlistBuddy -c 'Print :ApplicationProperties:CFBundleVersion' "$OUT/$name.xcarchive/Info.plist")
  [ "$v" = "$BUILD" ] || die "$name archive has build $v, expected $BUILD"
  echo "$name: build $v"
  "$HERE/crash-symbols.sh" --dry apple "$OUT/$name.xcarchive"
done

say "CI on $SHA"
wait_ci_green "$WT" "$SHA" apple

if [ "$UPLOAD" != 1 ]; then
  say "archives ready in $OUT. Not uploaded: rerun with --upload and SKIP_ARCHIVE=1 after the owner's OK"
  exit 0
fi

# All the symbols first: if Google's service fails, nothing is at Apple yet and
# this can run again (App Store Connect takes a build number once).
for p in "${PRODUCTS[@]}"; do
  IFS='|' read -r name _ _ <<< "$p"
  say "crash symbols of $name"
  "$HERE/crash-symbols.sh" apple "$OUT/$name.xcarchive"
done

for p in "${PRODUCTS[@]}"; do
  IFS='|' read -r name _ _ <<< "$p"
  say "uploading $name"
  xcodebuild -exportArchive -archivePath "$OUT/$name.xcarchive" -exportOptionsPlist "$HERE/ExportOptions.plist" \
    -exportPath "$OUT/export-$name" "${AUTH[@]}" > "$OUT/upload-$name.log" 2>&1 \
    || { tail -20 "$OUT/upload-$name.log"; die "upload failed: $name (log: $OUT/upload-$name.log)"; }
done
say "uploaded build $BUILD of all three. Next: processing, groups and review (ship-a-build.md, App Store Connect)"
