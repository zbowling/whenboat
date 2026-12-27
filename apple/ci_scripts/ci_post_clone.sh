#!/bin/sh
# Xcode Cloud runs this after it clones the repository and before it resolves
# packages. BayEngine's Filament.xcframework isn't in git, so it is fetched here.
set -eu
apple="${CI_PRIMARY_REPOSITORY_PATH:-$(cd "$(dirname "$0")/../.." && pwd)}/apple"
"$apple/scripts/filament.sh"
info="$apple/BayEngine/Filament.xcframework/Info.plist"
plutil -lint "$info" || { echo "error: $info is missing or unreadable" >&2; exit 1; }
