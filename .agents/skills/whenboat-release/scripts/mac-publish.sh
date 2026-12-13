#!/usr/bin/env bash
# Put a built Developer ID DMG in front of every rider of the Mac direct
# build: add it to the live Sparkle appcast and upload the DMG, the stable
# WhenBoat.dmg link and the appcast to the downloads bucket. Runs on macOS
# (mac-direct.sh --publish) and Linux (the release workflow's promote job).
# Runbook: docs/release/mac-direct.md.
#
#   mac-publish.sh [--dry] <dmg> <out-dir>
#
# <dmg>.json next to the DMG (written by mac-direct.sh) gives its version,
# build, minimum macOS, Sparkle EdDSA signature, length and SHA-256; the DMG
# must match it. --dry writes out-dir/appcast.xml and uploads nothing.
# Env: MAC_NOTES (plain-text release notes file); DOWNLOADS_BUCKET (default
# whenboat-downloads); WRANGLER (default npx --yes wrangler@4), which signs in
# with `wrangler login` or CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

DRY=0
if [ "${1:-}" = --dry ]; then DRY=1; shift; fi
[ $# -eq 2 ] || { sed -n '2,15p' "$0"; exit 2; }
DMG=$1; OUT=$(cd "$2" && pwd)
[ -f "$DMG" ] || die "no DMG at $DMG"
[ -f "$DMG.json" ] || die "no $DMG.json (mac-direct.sh writes it)"

FEED_BASE=https://downloads.whenboat.com/mac
BUCKET=${DOWNLOADS_BUCKET:-whenboat-downloads}
read -r -a WRANGLER <<< "${WRANGLER:-npx --yes wrangler@4}"

field() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$DMG.json" "$1"; }
NAME=$(field name); SHORT=$(field short); BUILD=$(field build); MINSYS=$(field minSystem)
SIG=$(field edSignature); LEN=$(field length); SUM=$(field sha256)

[ "$(basename "$DMG")" = "$NAME" ] || die "$DMG is not $NAME"
[ "$NAME" = "WhenBoat-$SHORT-$BUILD.dmg" ] || die "$NAME doesn't match version $SHORT build $BUILD"
[ "$(wc -c < "$DMG" | tr -d ' ')" = "$LEN" ] || die "$NAME is not $LEN bytes"
[ "$(python3 -c 'import hashlib, sys; print(hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest())' "$DMG")" = "$SUM" ] \
  || die "$NAME's SHA-256 is not the one recorded at build time"
[ -n "$SIG" ] || die "$DMG.json has no Sparkle signature"

# The DMG, the stable link and the feed all answer.
served() {
  local u
  for u in "$FEED_BASE/$NAME" "$FEED_BASE/WhenBoat.dmg" "$FEED_BASE/appcast.xml"; do
    [ "$(curl -sS -o /dev/null -w '%{http_code}' -I "$u")" = 200 ] || die "$u is not served yet"
  done
}

say "appcast"
CURRENT="$OUT/appcast-live.xml"
code=$(curl -sS -o "$CURRENT" -w '%{http_code}' "$FEED_BASE/appcast.xml?build=$BUILD") || die "could not read the live appcast"
case $code in
  200)
    FROM=(--appcast "$CURRENT")
    # Never put an older build in front of a newer one, or WhenBoat.dmg back a
    # version. This same DMG already at the top (a publish run again) is done.
    top=$(python3 -c 'import re, sys; v = [int(x) for x in re.findall(r"<sparkle:version>(\d+)</sparkle:version>", open(sys.argv[1]).read())]; print(max(v) if v else 0)' "$CURRENT")
    if [ "$top" = "$BUILD" ] && grep -qF "sparkle:edSignature=\"$SIG\"" "$CURRENT"; then
      served
      say "build $BUILD is already the latest in the appcast and served; nothing to publish"
      exit 0
    fi
    [ "$top" -lt "$BUILD" ] || die "the live appcast already has build $top, not older than $BUILD"
    ;;
  404) FROM=(); echo "note: no live appcast yet; starting a new one" >&2 ;;
  *) die "the live appcast answered HTTP $code" ;;
esac
NOTES=()
if [ -n "${MAC_NOTES:-}" ]; then NOTES=(--notes "$MAC_NOTES"); fi
python3 "$HERE/appcast.py" ${FROM[@]+"${FROM[@]}"} --out "$OUT/appcast.xml" --url "$FEED_BASE/$NAME" \
  --version "$BUILD" --short "$SHORT" --min-system "$MINSYS" --signature "$SIG" --length "$LEN" ${NOTES[@]+"${NOTES[@]}"}

if [ "$DRY" = 1 ]; then
  say "appcast.xml written in $OUT; nothing uploaded"
  exit 0
fi

# The DMG under its own name first, then the stable download link, then the
# feed, so the feed never names a file that isn't there yet.
put() {
  "${WRANGLER[@]}" r2 object put "$BUCKET/mac/$1" --remote --file "$2" --content-type "$3" --cache-control "$4" >/dev/null \
    || die "upload of mac/$1 failed"
}
say "publishing build $BUILD to $BUCKET"
put "$NAME" "$DMG" application/x-apple-diskimage "public, max-age=31536000, immutable"
put WhenBoat.dmg "$DMG" application/x-apple-diskimage "public, max-age=300"
put appcast.xml "$OUT/appcast.xml" application/xml "public, max-age=300"

served
say "published: $FEED_BASE/$NAME, $FEED_BASE/WhenBoat.dmg and the appcast"
