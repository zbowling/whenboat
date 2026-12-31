#!/usr/bin/env bash
# Build the Developer ID Mac app (WhenBoatDirect) as a notarized DMG with a
# Sparkle appcast entry, from a clean worktree at a pushed, CI-green commit.
# With --publish, send its crash symbols to Firebase (crash-symbols.sh), attach
# the DMG to the GitHub Release v<version>-<build> and upload it and the
# appcast to the downloads bucket.
# Runbook: docs/release/mac-direct.md.
#
#   mac-direct.sh [--publish] <worktree> <build-number> [out-dir]
#
# Without --publish it archives, exports, notarizes, staples, makes the DMG
# and writes appcast.xml in out-dir, and uploads nothing. Publishing puts the
# build in front of every rider of the DMG: only with the owner's OK.
# SKIP_BUILD=1 publishes what is already in out-dir (checked again).
# Env (from .private/release.env, see release.env.example): ASC_KEY_ID,
# ASC_ISSUER_ID, optional ASC_KEY_PATH and DEVELOPER_DIR; SPARKLE_ACCOUNT
# (keychain account of the EdDSA key, default whenboat) or SPARKLE_KEY_FILE
# (the private key in a file, for CI); MAC_NOTES (plain-text release notes);
# DOWNLOADS_BUCKET (default whenboat-downloads); WRANGLER (default
# npx --yes wrangler@4); DEVELOPER_ID (the SHA-1 of the identity that signs
# the app and the DMG; default: the first Developer ID Application identity in the login
# keychain). ALLOW_UNPUSHED=1 builds a branch commit without waiting for CI,
# for a trial; such a build can't be published. out-dir must be outside the
# repo.
# RELEASE_TAG=v<version>-<build> is the release workflow's mode
# (.github/workflows/release.yml, docs/release/ci-release.md): the build number
# comes from the tag and is set on the archive, so project.yml's number isn't
# checked; the workflow has already run CI on the commit, so it isn't waited
# for; and it never publishes (the workflow's promote job runs mac-publish.sh).
# Either way out-dir ends up with the DMG and <dmg>.json, its Sparkle signature
# and length, which mac-publish.sh reads.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

PUBLISH=0
if [ "${1:-}" = --publish ]; then PUBLISH=1; shift; fi
[ $# -ge 2 ] || { sed -n '2,20p' "$0"; exit 2; }
WT=$(cd "$1" && pwd); BUILD=$2
OUT=$(out_dir "${3:-$(mktemp -d "${TMPDIR:-/tmp}/whenboat-mac-direct-XXXXXX")}")
[[ $BUILD =~ ^[0-9]+$ ]] || die "build number must be a whole number"

# The env file first, so nothing in it can get around the checks below.
load_release_env "$WT"
[ "$PUBLISH" = 1 ] && [ "${ALLOW_UNPUSHED:-0}" = 1 ] && die "a trial build (ALLOW_UNPUSHED=1) is never published"
TAG_MODE=0
if [ -n "${RELEASE_TAG:-}" ]; then
  TAG_MODE=1
  [ "$PUBLISH" = 0 ] || die "RELEASE_TAG builds are published by the release workflow's promote job, not --publish"
  [[ $RELEASE_TAG =~ ^v[0-9]+\.[0-9]+\.[0-9]+-([0-9]+)$ ]] && [ "${BASH_REMATCH[1]}" = "$BUILD" ] \
    || die "RELEASE_TAG $RELEASE_TAG is not v<version>-$BUILD"
fi

FEED_BASE=https://downloads.whenboat.com/mac
DMGBUILD_VERSION=2.0.0

export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
: "${ASC_KEY_ID:?set ASC_KEY_ID (release.env.example)}" "${ASC_ISSUER_ID:?set ASC_ISSUER_ID (release.env.example)}"
KEY=${ASC_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8}
KEY=${KEY/#\~/$HOME}
[ -f "$KEY" ] || die "App Store Connect key not found (ASC_KEY_PATH)"
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
NOTARY=(--key "$KEY" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID")

require_clean_pushed "$WT"
SHA=$(git -C "$WT" rev-parse HEAD)
say "commit $SHA, build $BUILD, output $OUT"

if [ "$TAG_MODE" = 0 ]; then
  grep -Eq "^[[:space:]]+CURRENT_PROJECT_VERSION: \"?$BUILD\"?[[:space:]]*$" "$WT/apple/project.yml" \
    || die "apple/project.yml CURRENT_PROJECT_VERSION is not $BUILD"
  PBX="$WT/apple/WhenBoat.xcodeproj/project.pbxproj"
  if [ "$(grep -Eo 'CURRENT_PROJECT_VERSION = [0-9]+;' "$PBX" | sort -u)" != "CURRENT_PROJECT_VERSION = $BUILD;" ]; then
    die "WhenBoat.xcodeproj is out of date: run (cd apple && mise exec -- xcodegen -q) and commit the project"
  fi
fi

APP="$OUT/export/WhenBoat.app"
# The Developer ID identity that signs the export and the DMG, by SHA-1: two
# certificates can share one name.
IDENTITY=${DEVELOPER_ID:-$(security find-identity -v -p codesigning "$HOME/Library/Keychains/login.keychain-db" \
  | awk '/"Developer ID Application:/ { print $2; exit }')}

# notarize <file>: submit, wait, and fail with Apple's log unless accepted.
notarize() {
  local f=$1 name result id status
  name=$(basename "$f")
  say "notarizing $name"
  result=$(xcrun notarytool submit "$f" "${NOTARY[@]}" --wait --output-format json) \
    || { echo "$result" >&2; die "notarytool failed for $name"; }
  id=$(python3 -c 'import json, sys; print(json.load(sys.stdin)["id"])' <<< "$result")
  status=$(python3 -c 'import json, sys; print(json.load(sys.stdin)["status"])' <<< "$result")
  if [ "$status" != Accepted ]; then
    xcrun notarytool log "$id" "${NOTARY[@]}" "$OUT/notary-$name.json" >/dev/null 2>&1 || true
    die "notarization of $name: $status (log: $OUT/notary-$name.json)"
  fi
}

# signature_fits <file> <signature> <public key>: whether the EdDSA key (both
# in base64) accepts the signature over the file, the check Sparkle makes on a
# rider's Mac.
signature_fits() {
  xcrun --sdk macosx swift - "$@" <<'SWIFT'
import CryptoKit
import Foundation

let given = Array(CommandLine.arguments.suffix(3))
let file = try Data(contentsOf: URL(fileURLWithPath: given[0]))
guard let signature = Data(base64Encoded: given[1]), let bytes = Data(base64Encoded: given[2]),
      let key = try? Curve25519.Signing.PublicKey(rawRepresentation: bytes)
else { exit(1) }
exit(key.isValidSignature(signature, for: file) ? 0 : 1)
SWIFT
}

# Every run checks CI, a publish of an earlier build included.
if [ "${ALLOW_UNPUSHED:-0}" = 1 ]; then
  echo "note: trial build: CI is not checked" >&2
elif [ "$TAG_MODE" = 1 ]; then
  echo "note: RELEASE_TAG: the release workflow ran CI on this commit" >&2
else
  say "CI on $SHA"
  wait_ci_green "$WT" "$SHA" apple
fi

# built-from records the commit and whether it was a trial, so SKIP_BUILD=1
# publishes only what this commit built for real.
if [ "${SKIP_BUILD:-0}" = 1 ]; then
  [ "$(cat "$OUT/built-from" 2>/dev/null)" = "$SHA release" ] \
    || die "$OUT holds no release build of $SHA (built-from: $(cat "$OUT/built-from" 2>/dev/null || echo none))"
else
  rm -rf "$OUT/export" "$OUT/dmg" "$OUT"/*.dmg "$OUT"/*.dmg.json "$OUT/appcast.xml" "$OUT/built-from"
  say "archiving WhenBoatDirect"
  (cd "$WT/apple" && scripts/filament.sh && xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoatDirect -destination generic/platform=macOS \
    -configuration Release -derivedDataPath "$OUT/DerivedData" -archivePath "$OUT/WhenBoatDirect.xcarchive" \
    "${AUTH[@]}" CURRENT_PROJECT_VERSION="$BUILD" archive) > "$OUT/archive.log" 2>&1 \
    || { tail -20 "$OUT/archive.log"; die "archive failed (log: $OUT/archive.log)"; }

  say "exporting with Developer ID"
  [ -n "$IDENTITY" ] || die "no Developer ID Application identity in the login keychain (mac-direct.md, one-time setup)"
  cp "$HERE/ExportOptions-DeveloperID.plist" "$OUT/ExportOptions.plist"
  /usr/libexec/PlistBuddy -c "Set :signingCertificate $IDENTITY" "$OUT/ExportOptions.plist"
  xcodebuild -exportArchive -archivePath "$OUT/WhenBoatDirect.xcarchive" \
    -exportOptionsPlist "$OUT/ExportOptions.plist" -exportPath "$OUT/export" \
    > "$OUT/export.log" 2>&1 || { tail -20 "$OUT/export.log"; die "export failed (log: $OUT/export.log)"; }
fi

[ -d "$APP" ] || die "no exported app at $APP"
PLIST="$APP/Contents/Info.plist"
v=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$PLIST")
[ "$v" = "$BUILD" ] || die "exported app has build $v, expected $BUILD"
SHORT=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$PLIST")
[ "$TAG_MODE" = 0 ] || [ "$RELEASE_TAG" = "v$SHORT-$BUILD" ] || die "the app is $SHORT ($BUILD), the tag is $RELEASE_TAG"
MINSYS=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$PLIST")
FEED=$(/usr/libexec/PlistBuddy -c 'Print :SUFeedURL' "$PLIST")
[ "$FEED" = "$FEED_BASE/appcast.xml" ] || die "SUFeedURL is $FEED, expected $FEED_BASE/appcast.xml"
PUBLIC_KEY=$(/usr/libexec/PlistBuddy -c 'Print :SUPublicEDKey' "$PLIST" 2>/dev/null) && [ -n "$PUBLIC_KEY" ] \
  || die "SUPublicEDKey is empty: set WB_UPDATES_PUBLIC_KEY in apple/Config/Base.xcconfig (mac-direct.md)"
[ -d "$APP/Contents/Frameworks/Sparkle.framework" ] || die "Sparkle.framework is missing from the app"

# Signed with Developer ID, hardened runtime, no debugging entitlement.
codesign --verify --deep --strict "$APP" || die "the exported app's signature does not verify"
SIGINFO=$(codesign -dvv "$APP" 2>&1)
grep -q "^Authority=Developer ID Application:" <<< "$SIGINFO" || die "the app is not signed with Developer ID"
grep -q "flags=.*runtime" <<< "$SIGINFO" || die "the app is not signed with the hardened runtime"
if codesign -d --entitlements - --xml "$APP" 2>/dev/null | grep -q get-task-allow; then
  die "the app carries get-task-allow"
fi
NAME="WhenBoat-$SHORT-$BUILD.dmg"
DMG="$OUT/$NAME"

if [ "${SKIP_BUILD:-0}" != 1 ]; then
  (cd "$OUT/export" && ditto -c -k --keepParent WhenBoat.app "$OUT/WhenBoat-notarize.zip")
  notarize "$OUT/WhenBoat-notarize.zip"
  rm -f "$OUT/WhenBoat-notarize.zip"
  xcrun stapler staple -q "$APP" || die "stapling the app failed"

  # The drag-to-install window: the app and an Applications link on the
  # background from web/brand (apple/WhenBoatDirect/dmg). dmgbuild writes the
  # window layout itself, without driving Finder, so it also runs headless.
  say "making $NAME"
  LAYOUT="$WT/apple/WhenBoatDirect/dmg"
  tiffutil -cathidpicheck "$LAYOUT/background.png" "$LAYOUT/background@2x.png" -out "$OUT/background.tiff" >/dev/null
  [ -x "$OUT/venv/bin/dmgbuild" ] || { python3 -m venv "$OUT/venv" && "$OUT/venv/bin/pip" install -q --disable-pip-version-check "dmgbuild==$DMGBUILD_VERSION"; } \
    || die "installing dmgbuild failed"
  "$OUT/venv/bin/dmgbuild" -s "$LAYOUT/settings.py" -D app="$APP" -D background="$OUT/background.tiff" WhenBoat "$DMG" \
    > "$OUT/dmgbuild.log" 2>&1 || { tail -20 "$OUT/dmgbuild.log"; die "dmgbuild failed (log: $OUT/dmgbuild.log)"; }
  # The DMG is signed with the app's own certificate.
  codesign --sign "$IDENTITY" --timestamp "$DMG" || die "signing the DMG failed"
  notarize "$DMG"
  xcrun stapler staple -q "$DMG" || die "stapling the DMG failed"
  if [ "${ALLOW_UNPUSHED:-0}" = 1 ]; then echo "$SHA trial" > "$OUT/built-from"; else echo "$SHA release" > "$OUT/built-from"; fi
fi

[ -f "$DMG" ] || die "no DMG at $DMG"
xcrun stapler validate -q "$DMG" || die "the DMG has no notarization ticket"
spctl --assess --type open --context context:primary-signature -v "$DMG" 2>&1 | grep -q accepted \
  || die "Gatekeeper refuses the DMG"
spctl --assess --type exec -v "$APP" 2>&1 | grep -q accepted || die "Gatekeeper refuses the app"

# Sparkle's EdDSA signature over the DMG, from the keychain or a key file.
SIGN_UPDATE=$(find "$OUT/DerivedData/SourcePackages/artifacts" -path '*/bin/sign_update' -type f 2>/dev/null | head -1)
[ -x "$SIGN_UPDATE" ] || die "Sparkle's sign_update not found under $OUT/DerivedData/SourcePackages/artifacts"
if [ -n "${SPARKLE_KEY_FILE:-}" ]; then
  ATTRS=$("$SIGN_UPDATE" --ed-key-file - "$DMG" < "${SPARKLE_KEY_FILE/#\~/$HOME}")
else
  ATTRS=$("$SIGN_UPDATE" --account "${SPARKLE_ACCOUNT:-whenboat}" "$DMG")
fi
SIG=$(sed -nE 's/.*sparkle:edSignature="([^"]+)".*/\1/p' <<< "$ATTRS")
LEN=$(sed -nE 's/.*length="([0-9]+)".*/\1/p' <<< "$ATTRS")
[ -n "$SIG" ] && [ "$LEN" = "$(stat -f %z "$DMG")" ] || die "sign_update gave no signature for $NAME"
# Installed copies refuse an update signed with any key but the app's own.
signature_fits "$DMG" "$SIG" "$PUBLIC_KEY" \
  || die "the app's SUPublicEDKey doesn't accept the signature of $NAME: SPARKLE_KEY_FILE or SPARKLE_ACCOUNT holds a different key"
SUM=$(shasum -a 256 "$DMG" | awk '{ print $1 }')
# What mac-publish.sh needs to put this DMG in the appcast, next to the DMG.
# Nothing in it is secret: the signature and length go in the public feed.
python3 -c 'import json, sys; json.dump(dict(zip(["name", "short", "build", "minSystem", "edSignature", "length", "sha256", "commit"], sys.argv[1:])), sys.stdout, indent=1)' \
  "$NAME" "$SHORT" "$BUILD" "$MINSYS" "$SIG" "$LEN" "$SUM" "$SHA" > "$DMG.json"

# The appcast check (never older than the live feed) runs before anything
# public changes, publishing or not.
MAC_NOTES="${MAC_NOTES:-}" "$HERE/mac-publish.sh" --dry "$DMG" "$OUT"
"$HERE/crash-symbols.sh" --dry apple "$OUT/WhenBoatDirect.xcarchive"
if [ "$PUBLISH" != 1 ]; then
  say "ready in $OUT: $NAME, $NAME.json and appcast.xml. Not published: rerun with --publish and SKIP_BUILD=1 after the owner's OK"
  exit 0
fi

# The GitHub Release v<version>-<build> on the commit, with the DMG attached.
# A published release that already has that tag gets the DMG added, never
# replaced; one that has this same DMG (a publish run again) is left alone.
# It comes first: if it fails, nothing is in the bucket or the feed yet.
TAG="v$SHORT-$BUILD"
# Once the release workflow ships this build number, publishing a release is
# its job: a release made here would start it (docs/release/ci-release.md).
if ! FROM=$(cd "$WT" && gh variable get CI_RELEASE_FROM_BUILD 2>&1); then
  case $FROM in *"not found"*) FROM="" ;; *) die "could not read CI_RELEASE_FROM_BUILD: $FROM" ;; esac
fi
if [ -n "$FROM" ] && [ "$BUILD" -ge "$FROM" ]; then
  die "build $BUILD is at or above CI_RELEASE_FROM_BUILD ($FROM): publish a GitHub Release and let the release workflow ship it"
fi
# An existing tag stays where it is, whatever --target says, so it must be on
# this commit. An annotated tag's own commit comes last (refs/tags/<tag>^{}).
TAGGED=$(git -C "$WT" ls-remote origin "refs/tags/$TAG" "refs/tags/$TAG^{}") || die "could not read the tag $TAG on origin"
TAGGED=$(awk 'END { print $1 }' <<< "$TAGGED")
[ -z "$TAGGED" ] || [ "$TAGGED" = "$SHA" ] || die "the tag $TAG is on $TAGGED, not on $SHA, which this DMG was built from"
# The first line says whether the release is a draft; the next, the digest of
# the DMG it already has.
if HAVE=$(cd "$WT" && gh release view "$TAG" --json isDraft,assets \
    --jq ".isDraft, (.assets[] | select(.name == \"$NAME\") | \"has \" + (.digest // \"\"))" 2>&1); then
  [ "$(sed -n 1p <<< "$HAVE")" = false ] || die "the GitHub Release $TAG is a draft: publish or delete it first"
  case $(sed 1d <<< "$HAVE") in
    "") RELEASE=attach ;;
    "has sha256:$SUM") RELEASE=done ;;
    *) die "the GitHub Release $TAG has a $NAME whose digest isn't this DMG's" ;;
  esac
else
  case $HAVE in *"release not found"*) RELEASE=create ;; *) die "could not read the GitHub Release $TAG: $HAVE" ;; esac
fi
say "crash symbols"
"$HERE/crash-symbols.sh" apple "$OUT/WhenBoatDirect.xcarchive"
say "GitHub Release $TAG"
if [ "$RELEASE" = done ]; then
  echo "it already has this $NAME"
elif [ "$RELEASE" = attach ]; then
  (cd "$WT" && gh release upload "$TAG" "$DMG") || die "attaching $NAME to the release $TAG failed"
else
  {
    if [ -n "${MAC_NOTES:-}" ]; then cat "$MAC_NOTES"; echo; fi
    echo "WhenBoat for Mac $SHORT ($BUILD), outside the App Store: open the DMG and drag WhenBoat to Applications. It updates itself from then on."
    echo
    echo "\`$NAME\` SHA-256: \`$SUM\`"
  } > "$OUT/release-notes.md"
  (cd "$WT" && gh release create "$TAG" "$DMG" --target "$SHA" --title "WhenBoat $SHORT ($BUILD)" --notes-file "$OUT/release-notes.md") \
    || die "creating the GitHub Release $TAG failed"
fi

MAC_NOTES="${MAC_NOTES:-}" DOWNLOADS_BUCKET="${DOWNLOADS_BUCKET:-}" WRANGLER="${WRANGLER:-}" \
  "$HERE/mac-publish.sh" "$DMG" "$OUT"
