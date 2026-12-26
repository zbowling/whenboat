#!/usr/bin/env bash
# Build WhenBoat for the iOS simulator and launch it in demo mode at the fixed
# screenshot instant. Usage: apple/scripts/run-ios.sh ["iPhone 17"] [extra launch args…]
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DEVICE="${1:-iPhone 17}"; shift || true
DERIVED="build/DerivedData"
xcrun simctl boot "$DEVICE" 2>/dev/null || true
scripts/filament.sh
xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoat -destination "platform=iOS Simulator,name=$DEVICE" \
  -derivedDataPath "$DERIVED" CODE_SIGN_IDENTITY=- build -quiet
APP=$(find "$DERIVED/Build/Products/Debug-iphonesimulator" -maxdepth 1 -name "WhenBoat.app" | head -1)
BUNDLE=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Info.plist")
xcrun simctl install "$DEVICE" "$APP"
xcrun simctl terminate "$DEVICE" "$BUNDLE" 2>/dev/null || true
xcrun simctl launch "$DEVICE" "$BUNDLE" -WBDemo YES -WBFixedNow 2026-12-07T16:48:00-08:00 "$@"
echo "Launched $BUNDLE on $DEVICE"
