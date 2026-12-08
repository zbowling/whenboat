#!/usr/bin/env bash
# The accessibility audit, both apps (AccessibilityAuditTests,
# WoodstockAccessibilityAuditTests): Xcode's performAccessibilityAudit with
# every audit type plus WhenBoat's label checks, on every screen, light then
# dark, at the default text size and at AX5, on a fresh iPhone 17 Pro that is
# deleted afterwards. Known findings are expected failures under their ids
# (A11yFindings.known in WhenBoatUITests/AccessibilityAudit.swift); anything
# else fails the run.
#
#   apple/scripts/accessibility-audit.sh            # both apps
#   ONLY=WhenBoat apple/scripts/accessibility-audit.sh
#   KEEP=1 apple/scripts/accessibility-audit.sh     # keeps the simulator
#
# Every issue lands in build/accessibility-audit/issues.jsonl (one JSON object
# per line, deduplicated per screen); the screenshots are in the .xcresult bundles.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DERIVED="${DERIVED:-build/DerivedDataAccessibilityAudit}"
RESULTS="${RESULTS:-build/accessibility-audit}"
DEVICE_TYPE="${DEVICE_TYPE:-iPhone 17 Pro}"
ONLY="${ONLY:-}"
mkdir -p "$RESULTS"
rm -f "$RESULTS"/*.log "$RESULTS/issues.jsonl"

suites=()
[ -z "$ONLY" ] || [ "$ONLY" = WhenBoat ] && suites+=("WhenBoatUITests:AccessibilityAuditTests")
[ -z "$ONLY" ] || [ "$ONLY" = Woodstock ] && suites+=("WoodstockUITests:WoodstockAccessibilityAuditTests")

for suite in "${suites[@]}"; do
  scheme=${suite%%:*}
  xcodebuild build-for-testing -project WhenBoat.xcodeproj -scheme "$scheme" \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" -quiet
done

udid=$(xcrun simctl create "WhenBoat accessibility audit $$" "$DEVICE_TYPE")
cleanup() { [ "${KEEP:-0}" = 1 ] || xcrun simctl delete "$udid" 2>/dev/null || true; }
trap cleanup EXIT
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl status_bar "$udid" override --time "2026-12-07T16:48:00.000-08:00" \
  --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi

status=0
for appearance in light dark; do
  xcrun simctl ui "$udid" appearance "$appearance"
  for suite in "${suites[@]}"; do
    scheme=${suite%%:*}
    class=${suite##*:}
    xctestrun=$(find "$DERIVED/Build/Products" -maxdepth 1 -name "${scheme}_*.xctestrun" | head -1)
    name="$scheme-$appearance"
    rm -rf "$RESULTS/$name.xcresult"
    TEST_RUNNER_WB_A11Y_APPEARANCE="$appearance" xcodebuild test-without-building -xctestrun "$xctestrun" \
      -destination "id=$udid" -only-testing:"$scheme/$class" -resultBundlePath "$RESULTS/$name.xcresult" \
      >"$RESULTS/$name.log" 2>&1 || status=$?
    grep '^WBA11Y {' "$RESULTS/$name.log" | sed 's/^WBA11Y //' >>"$RESULTS/issues.jsonl" || true
    grep -E "^Test Case .*(passed|failed)|^WBA11Y-TIMEOUT" "$RESULTS/$name.log" || true
  done
done
xcrun simctl ui "$udid" appearance light
echo "issues: $(wc -l <"$RESULTS/issues.jsonl" | tr -d ' ') in $RESULTS/issues.jsonl"
exit "$status"
