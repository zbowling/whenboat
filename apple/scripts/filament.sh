#!/bin/sh
# Gets Filament, the 3D engine of Live boats, as apple/BayEngine/Filament.xcframework:
# the libraries BayEngine links, from Filament's own release, checked and joined
# into one for each platform. Run it once after a clone, and again when VERSION changes.
#
#   apple/scripts/filament.sh [--force]
set -eu
VERSION=1.82.0
IOS_SHA=77ab0de0273976594bd43fecfd66b97fb93186e26748705eec89cce48f3df3c0
MAC_SHA=7e2b8e2994321b5d3b0bccdda72aec64851de95566cdb64409fc6288d79eaf61
LIBS="filament backend filaflat filabridge utils geometry ibl-lite smol-v zstd abseil perfetto shaders"
# The Mac's backend also refers to these.
MAC_LIBS="bluegl bluevk"

cd "$(dirname "$0")/../BayEngine"
out=Filament.xcframework
[ "${1:-}" != --force ] && [ "$(cat "$out/version" 2>/dev/null)" = "$VERSION" ] && exit 0
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

get() { # get <platform> <sha256>
  file="$work/$1.tgz"
  curl -fsSL --retry 3 -o "$file" "https://github.com/google/filament/releases/download/v$VERSION/filament-v$VERSION-$1.tgz"
  echo "$2  $file" | shasum -a 256 -c - >/dev/null || { echo "filament-v$VERSION-$1.tgz isn't the file expected" >&2; exit 1; }
  mkdir "$work/$1" && tar -xzf "$file" -C "$work/$1"
}
get ios "$IOS_SHA" & ios=$!
get mac "$MAC_SHA" & mac=$!
wait $ios; wait $mac

join() { # join <name> <path of a library, with % for its name>
  mkdir "$work/$1"
  set -- "$1" $(for lib in $LIBS; do echo "$2" | sed "s/%/lib$lib/g"; done)
  name=$1; shift
  xcrun libtool -static -no_warning_for_no_symbols -o "$work/$name/libFilament.a" "$@" 2>/dev/null
  xcrun strip -S "$work/$name/libFilament.a" 2>/dev/null
}
join device "$work/ios/filament/lib/%.xcframework/ios-arm64/%.a"
join simulator "$work/ios/filament/lib/%.xcframework/ios-arm64_x86_64-simulator/%.a"
LIBS="$LIBS $MAC_LIBS"
join desktop "$work/mac/filament/lib/arm64/%.a"

# Filament has no library for Intel Macs, where BayEngine is empty: an empty one lets it link.
echo 'static int none __attribute__((unused));' | xcrun clang -x c -arch x86_64 -mmacosx-version-min=15.0 -c -o "$work/none.o" -
xcrun libtool -static -no_warning_for_no_symbols -o "$work/none.a" "$work/none.o"
xcrun lipo -create "$work/none.a" "$work/desktop/libFilament.a" -output "$work/desktop/both.a"
mv "$work/desktop/both.a" "$work/desktop/libFilament.a"

rm -rf "$out"
headers="$work/ios/filament/include"
xcrun xcodebuild -create-xcframework -output "$out" \
  -library "$work/device/libFilament.a" -headers "$headers" \
  -library "$work/simulator/libFilament.a" -headers "$headers" \
  -library "$work/desktop/libFilament.a" -headers "$headers" >/dev/null
echo "$VERSION" > "$out/version"
