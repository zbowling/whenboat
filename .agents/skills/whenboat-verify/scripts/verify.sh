#!/usr/bin/env bash
# WhenBoat verification runner. Runs the checks CI runs, per product, and
# prints one summary table at the end. Safe to run repeatedly; it never deploys.
# Three Apple checks run only in CI (.github/workflows/apple.yml): every string
# translated (run apple/scripts/check-localizations.sh by hand after changing
# the apps' strings), the WhenBoatDirect build, and no Sparkle in the App Store
# Mac build.
#
#   .agents/skills/whenboat-verify/scripts/verify.sh            # products touched vs origin/main (+ uncommitted)
#   .agents/skills/whenboat-verify/scripts/verify.sh all        # everything this machine can run
#   .agents/skills/whenboat-verify/scripts/verify.sh web apple  # just these
#   FAST=1 …                                                    # skip slow steps (builds, e2e)
#
# Products: flows fixtures web service apple android. A product whose toolchain is
# missing is reported as SKIPPED with the reason, never silently passed.

set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
FAST="${FAST:-0}"
RESULTS=()
FAILED=0

note() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
record() { RESULTS+=("$(printf '%-9s %-34s %s' "$1" "$2" "$3")"); [ "$3" = "FAIL" ] && FAILED=1; return 0; }
step() { # product, label, command…
  local product=$1 label=$2; shift 2
  note "$product: $label"
  if "$@"; then record "$product" "$label" "ok"; else record "$product" "$label" "FAIL"; fi
}

# The products a changed path needs verified. The first list follows each
# product's own workflow `paths` filter: web/e2e/privacy.spec.ts reads
# docs/privacy/inventory.md, so a change to it alone runs the web checks, as
# .github/workflows/web.yml does. The service unit tests also read a few files
# that belong to other products (hosts, notices, fonts, the bundled snapshot);
# that second list matches the `paths` filter in .github/workflows/service.yml,
# and service/test/unit/ci.test.ts checks that both cover every such file. The
# third list does the same for the other products' files that web reads and its
# workflow lists; web/site/test/ci.test.ts checks it. A `case` stops at its
# first match, so a file that two products read needs a list of its own.
products_for() {
  case "$1" in
    service/fixtures/*|service/contracts/*) echo fixtures; echo web; echo service; echo apple; echo android ;;
    service/*) echo service ;;
    web/*|docs/privacy/inventory.md|.github/workflows/web.yml) echo web ;;
    # whenboat.com's home page imports these app screenshots (site/views/Home.astro,
    # site/scripts/crops.mjs); site/e2e/screens.spec.ts pins them by hash.
    docs/screenshots/ios/widget-small-render.png|docs/screenshots/ios/widget-small-dark-render.png|\
    docs/screenshots/ios/live-activity-lock-screen.png|docs/screenshots/ios/reminder-3-armed.png|\
    docs/screenshots/android/main-dark.png|docs/screenshots/ipad/main-light.png|\
    docs/screenshots/ipad/main-dark.png|docs/screenshots/watch/app.png|\
    docs/screenshots/woodstock/ios/main-dark.png|docs/screenshots/mac/menu-bar-popover.png|\
    docs/screenshots/woodstock/android/main-dark.png|docs/screenshots/web/desktop-light.png|\
    docs/screenshots/web/desktop-dark.png) echo web ;;
    apple/*|.github/workflows/apple.yml) echo apple ;;
    android/*|.github/workflows/android.yml) echo android ;;
  esac
  case "$1" in
    .github/workflows/service.yml|.github/workflows/ingest.yml|.github/workflows/preview.yml|.github/workflows/preview-cleanup.yml|THIRD_PARTY_NOTICES.md|\
    apple/Config/Base.xcconfig|android/gradle.properties|android/app/build.gradle.kts|\
    android/app/src/main/AndroidManifest.xml|web/src/data/domains.json|web/src/data/sfbay-driver-defaults.json|web/wrangler.jsonc|\
    web/public/.well-known/assetlinks.json|web/site/public/.well-known/assetlinks.json|\
    web/wrangler.site.jsonc|web/astro.site.config.mjs|apple/WhenBoat/Resources/Timetable/*|\
    apple/WhenBoatWatch/Timetable/*|android/app/src/main/assets/timetable/*|web/public/data/*|\
    apple/WhenBoat/Resources/Travel/*|android/app/src/main/assets/travel/*|web/src/pages/licenses.md|\
    web/brand/bay/*|apple/WhenBoat/Resources/Bay/*|android/app/src/phone/assets/bay/*|\
    apple/WhenBoat/Resources/Content/*|android/app/src/main/assets/content/*|\
    *.ttf|*.otf|*.woff|*.woff2) echo service ;;
  esac
  case "$1" in
    # The answer cards are pictures on whenboat.com (site/pages/assistants.astro).
    service/content/rules.js|docs/localization.md|docs/design/studies/bay/land.json.gz|\
    docs/design/studies/bay/tiles/*|docs/screenshots/agents/answer-card-light.png|\
    docs/screenshots/agents/answer-card-dark.png|apple/Config/Base.xcconfig|\
    apple/WhenBoat/Resources/WhenBoat-iOS.entitlements|apple/BayEngine/Sources/BayEngine/Materials/signs.bin|apple/WhenBoat/Resources/Bay/waves.bin|\
    android/gradle.properties|android/app/src/phone/assets/materials/signs.bin|android/app/src/phone/assets/bay/waves.bin) echo web ;;
  esac
  # The flow pages link to code, rules and fixtures (.github/workflows/flows.yml).
  case "$1" in
    docs/*|web/*|apple/*|android/*|service/*|.github/workflows/flows.yml) echo flows ;;
  esac
}

changed_products() {
  local base
  base=$(git merge-base HEAD origin/main 2>/dev/null || git rev-list --max-parents=0 HEAD | tail -1)
  { git diff --name-only "$base"...HEAD; git diff --name-only; git diff --name-only --cached; git ls-files --others --exclude-standard; } 2>/dev/null |
    sort -u | while read -r f; do products_for "$f"; done | sort -u
}

# `verify.sh --products-for PATH…` prints the products those paths map to and
# exits without running anything (used by service/test/unit/ci.test.ts).
if [ "${1:-}" = "--products-for" ]; then
  shift
  for f in "$@"; do products_for "$f"; done | sort -u
  exit 0
fi

if [ $# -eq 0 ]; then
  set -- $(changed_products)
  [ $# -eq 0 ] && { echo "Nothing changed relative to origin/main. Pass 'all' or product names."; exit 0; }
elif [ "$1" = "all" ]; then
  set -- flows fixtures web service apple android
fi
echo "Verifying: $*"

for product in "$@"; do
  case "$product" in
    flows)
      if ! command -v node >/dev/null; then record flows "node toolchain" "SKIPPED (no node)"; continue; fi
      step flows "docs/flows and code linked both ways" make -s flows-check
      step flows "guides, docs and code linked both ways" make -s code-map-check
      # Information only: a change on one platform can be right.
      note "flows: steps to compare across platforms"; make -s flows-drift || true
      ;;
    fixtures)
      step fixtures "fixtures in sync with build.mjs" node service/fixtures/build.mjs --check
      ;;
    web)
      if ! command -v node >/dev/null; then record web "node toolchain" "SKIPPED (no node; cd web && mise install)"; continue; fi
      [ -d web/node_modules ] || (cd web && npm ci --no-audit --no-fund >/dev/null)
      step web "lint (eslint + prettier)" bash -c "cd web && npm run lint --silent"
      step web "astro check" bash -c "cd web && npm run check --silent"
      step web "unit + golden fixtures" bash -c "cd web && npm test --silent"
      if [ "$FAST" != 1 ]; then
        step web "build" bash -c "cd web && npm run build --silent"
        step web "playwright e2e" bash -c "cd web && npm run test:e2e --silent"
        # The screenshots project, as CI runs it after the e2e: its specs assert
        # what they shoot, so a board change can fail here and nowhere else. The
        # PNGs go to a temp folder; `npm run screenshots` alone rewrites
        # docs/screenshots/web/.
        step web "playwright screenshots project" bash -c \
          'cd web && d="$(mktemp -d)" && SCREENSHOT_DIR="$d" npm run screenshots --silent; s=$?; rm -rf "$d"; exit $s'
        # whenboat.com (web/site), as CI runs it after the board e2e: builds the
        # site with its pinned clock and serves it with wrangler dev on 8792
        # (SITE_PORT=… moves it; a server already on that port is reused).
        step web "whenboat.com site (test:site)" bash -c "cd web && npm run test:site --silent"
        step web "dashboard (test:admin)" bash -c "cd web && npm run test:admin --silent"
      fi
      ;;
    service)
      if ! command -v node >/dev/null; then record service "node toolchain" "SKIPPED (no node)"; continue; fi
      [ -d service/node_modules ] || (cd service && npm ci --no-audit --no-fund >/dev/null)
      step service "lint (eslint + prettier)" bash -c "cd service && npm run lint --silent"
      step service "typecheck" bash -c "cd service && npm run typecheck --silent"
      step service "unit + contract + workerd" bash -c "cd service && npm test --silent"
      ;;
    apple)
      if ! xcrun --find xcodebuild >/dev/null 2>&1 || ! xcodebuild -version >/dev/null 2>&1; then
        record apple "Xcode toolchain" "SKIPPED (needs Xcode 27.2 with license accepted)"; continue
      fi
      step apple "lint (swift-format + SwiftLint)" make -s lint-apple
      # pipefail: without it the pipeline reports tail's status and a compiler or
      # test failure would pass.
      step apple "WhenBoatKit vs golden fixtures" bash -o pipefail -c "cd apple/WhenBoatKit && swift test 2>&1 | tail -3"
      step apple "xcodeproj in sync with project.yml" bash -c "cd apple && mise exec -- xcodegen -q && git diff --quiet -- WhenBoat.xcodeproj"
      if [ "$FAST" != 1 ]; then
        step apple "Filament" apple/scripts/filament.sh
        for dest in 'generic/platform=iOS Simulator' 'platform=macOS'; do
          step apple "build ${dest#*=}" bash -c "cd apple && xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoat -destination '$dest' -derivedDataPath build/DerivedData CODE_SIGNING_ALLOWED=NO build -quiet"
        done
        step apple "build watchOS" bash -c "cd apple && xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoatWatch -destination 'generic/platform=watchOS Simulator' -derivedDataPath build/DerivedData CODE_SIGNING_ALLOWED=NO build -quiet"
        # Woodstock by WhenBoat: the iPhone and iPad variant and its widgets, from the shared code.
        step apple "build Woodstock (iOS)" bash -c "cd apple && xcodebuild -project WhenBoat.xcodeproj -scheme Woodstock -destination 'generic/platform=iOS Simulator' -derivedDataPath build/DerivedData CODE_SIGNING_ALLOWED=NO build -quiet"
        # The UI tests compile (they run in apple/scripts/*-acceptance.sh on fresh simulators).
        for scheme in WhenBoatUITests WoodstockUITests; do
          step apple "build $scheme" bash -c "cd apple && xcodebuild -project WhenBoat.xcodeproj -scheme $scheme -destination 'generic/platform=iOS Simulator' -derivedDataPath build/DerivedData CODE_SIGNING_ALLOWED=NO build-for-testing -quiet"
        done
        step apple "build WhenBoatWatchUITests" bash -c "cd apple && xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoatWatchUITests -destination 'generic/platform=watchOS Simulator' -derivedDataPath build/DerivedData CODE_SIGNING_ALLOWED=NO build-for-testing -quiet"
      fi
      ;;
    android)
      JAVA_HOME_CANDIDATE=$(cd android && mise where java 2>/dev/null || true)
      [ -n "$JAVA_HOME_CANDIDATE" ] && export JAVA_HOME="$JAVA_HOME_CANDIDATE"
      export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
      if [ -z "${JAVA_HOME:-}" ] || [ ! -d "$ANDROID_HOME" ]; then
        record android "JDK + Android SDK" "SKIPPED (cd android && mise install; install SDK 37)"; continue
      fi
      step android "lint (spotless/ktlint + detekt)" bash -c "cd android && ./gradlew -q spotlessCheck detekt"
      step android "core vs golden fixtures" bash -c "cd android && ./gradlew -q :core:test"
      # Same as CI, per product flavor: unit tests plus the Roborazzi golden comparison.
      # whenboat = WhenBoat (src/test, goldens in src/test/screenshots); woodstock = Woodstock
      # by WhenBoat (its own tests in src/testWoodstock, goldens in src/testWoodstock/screenshots).
      step android "WhenBoat: unit + screenshots" bash -c "cd android && ./gradlew -q :app:testWhenboatDebugUnitTest :app:verifyRoborazziWhenboatDebug"
      step android "Woodstock: unit + screenshots" bash -c "cd android && ./gradlew -q :app:testWoodstockDebugUnitTest :app:verifyRoborazziWoodstockDebug"
      step android "Horizon OS: unit" bash -c "cd android && ./gradlew -q :app:testQuestDebugUnitTest"
      if [ "$FAST" != 1 ]; then
        step android "Android Lint (every flavor)" bash -c "cd android && ./gradlew -q :app:lintWhenboatDebug :app:lintWoodstockDebug :app:lintQuestDebug"
        step android "assemble debug APKs (every flavor)" bash -c "cd android && ./gradlew -q :app:assembleWhenboatDebug :app:assembleWoodstockDebug :app:assembleQuestDebug"
      fi
      ;;
    *) echo "unknown product: $product (use flows fixtures web service apple android all)"; exit 2 ;;
  esac
done

printf '\n\033[1m%-9s %-34s %s\033[0m\n' PRODUCT CHECK RESULT
printf '%s\n' "${RESULTS[@]}"
exit $FAILED
