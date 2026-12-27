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
for m in *.mat; do
  # iPhones and iPads take the mobile shaders, Macs the desktop ones.
  "$matc" -p all -a metal -Os -o "$apple/${m%.mat}.filamat" "$m"
  "$matc" -p mobile -a opengl -Os -o "$android/${m%.mat}.filamat" "$m"
done
