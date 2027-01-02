#!/bin/sh
# Compiles the 3D Bay's materials for the apps with Filament's own compiler, `matc`,
# the version in apple/scripts/filament.sh. `make materials MATC=<path to matc>` runs it.
set -eu
matc=${1:?the path to matc}
# A path is from where this was run, not from the folder it moves to.
case $matc in */*) matc=$(cd "$(dirname "$matc")" && pwd)/$(basename "$matc") ;; esac
cd "$(dirname "$0")"
root=../../../..
apple=$root/apple/BayEngine/Sources/BayEngine/Materials
android=$root/android/app/src/phone/assets/materials
mkdir -p "$apple" "$android"
# The land twice: as it is, and as `town` for the models whose walls are known (front.glsl).
build() {
  name=$1 from=$2
  shift 2
  # iPhones and iPads take the mobile shaders, Macs the desktop ones.
  "$matc" "$@" -p all -a metal -Os -o "$apple/$name.filamat" "$from"
  "$matc" "$@" -p mobile -a opengl -Os -o "$android/$name.filamat" "$from"
}
for m in *.mat; do
  [ "$m" = land.mat ] || build "${m%.mat}" "$m"
done
build land land.mat -TNEEDS=color
build town land.mat -DFRONTS "-TNEEDS=color, custom0, custom1 ], variables : [ onWall, ofWall"
cp ../signs.bin "$apple/"
cp ../signs.bin "$android/"
