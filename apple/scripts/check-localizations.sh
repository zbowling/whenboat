#!/usr/bin/env bash
# Every app string has a translation in every language (docs/localization.md).
# Exports the project's localizations with Xcode, whose extraction covers every
# target's sources, then fails on any string a language lacks
# (check-localizations.py).
#
#   apple/scripts/check-localizations.sh
#   OUT=… apple/scripts/check-localizations.sh   # keep the export elsewhere
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${OUT:-build/localizations}"
rm -rf "$OUT" && mkdir -p "$OUT"

langs=()
for l in es zh-Hant zh-Hans tl fil vi; do langs+=(-exportLanguage "$l"); done
xcodebuild -exportLocalizations -project WhenBoat.xcodeproj -localizationPath "$OUT" "${langs[@]}" \
  CODE_SIGNING_ALLOWED=NO -quiet
python3 scripts/check-localizations.py "$OUT"
