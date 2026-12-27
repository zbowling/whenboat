#!/usr/bin/env bash
# Every app string has a translation in every language (docs/localization.md).
# Exports the project's localizations with Xcode, which compiles every target
# to extract its strings, then fails on any string a language lacks
# (check-localizations.py).
#
#   apple/scripts/check-localizations.sh
#   OUT=… apple/scripts/check-localizations.sh   # keep the export elsewhere
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${OUT:-build/localizations}"
rm -rf "$OUT" && mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

scripts/filament.sh

# The export rewrites the catalogs of the project it reads, so it gets a copy.
# The path stays the same so that runs share one DerivedData folder.
src="$PWD/build/localizations-src"
mkdir -p "$src"
rsync -a --delete --exclude /build --exclude .build --exclude xcuserdata ./ "$src/"

# It builds every target at once, and WhenBoat and WhenBoatDirect both produce
# WhenBoat.app for the Mac. In the copy, WhenBoatDirect gets its own name.
python3 - "$src/WhenBoat.xcodeproj/project.pbxproj" <<'PY'
import re, sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
blocks = re.compile(r"buildSettings = \{.*?\n\t\t\t\};", re.S)
renamed = 0
def rename(m):
    global renamed
    if "WhenBoatDirect/WhenBoatDirect.entitlements" not in m[0]:
        return m[0]
    block, n = re.subn(r"PRODUCT_NAME = WhenBoat;", "PRODUCT_NAME = WhenBoatDirect;", m[0])
    renamed += n
    return block
text = blocks.sub(rename, text)
if renamed != 2:
    sys.exit(f"expected WhenBoatDirect's PRODUCT_NAME in 2 configurations, found {renamed}")
open(path, "w", encoding="utf-8").write(text)
PY

langs=()
for l in es zh-Hant zh-Hans tl fil vi; do langs+=(-exportLanguage "$l"); done
# SWIFT_EMIT_LOC_STRINGS: the compiler writes the keys, so `\(count)` is
# %lld and String(localized:) counts. Without it Xcode guesses from the source.
log="$OUT/export.log"
if ! xcodebuild -exportLocalizations -project "$src/WhenBoat.xcodeproj" -localizationPath "$OUT" \
  "${langs[@]}" CODE_SIGNING_ALLOWED=NO SWIFT_EMIT_LOC_STRINGS=YES \
  >"$log" 2>&1; then
  grep -E '(^|[^a-zA-Z])error:' "$log" | sort -u | head -40 >&2 || tail -40 "$log" >&2
  exit 1
fi
python3 scripts/check-localizations.py "$OUT"
