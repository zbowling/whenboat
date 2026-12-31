# WhenBoat task runner. Each target needs only the toolchain of the product it
# touches (see each product's mise.toml). `make help` lists everything.

SHELL := /bin/bash
XCODE ?= /Applications/Xcode.app/Contents/Developer
APPLE_ENV := DEVELOPER_DIR=$(XCODE)
IOS_SIM ?= iPhone 17

.PHONY: help
help: ## List targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[1m%-20s\033[0m %s\n", $$1, $$2}'

# ---- One command each: fixtures/demo, contract tests, web+service dev loop ----

.PHONY: demo
demo: ## Install service deps and seed the local API with the synthetic demo timetable
	cd service && npm ci && npm run demo:seed

.PHONY: test-contracts
test-contracts: ## Fixtures in sync + every JS implementation against the shared fixtures and OpenAPI contract
	node service/fixtures/build.mjs --check
	cd service && npm ci && npm test
	cd web && npm ci && npm test

.PHONY: dev
dev: ## Run the API (http://localhost:8787) and the web board (http://localhost:4321) together
	@trap 'kill 0' EXIT; \
	 (cd service && npm run dev) & \
	 (cd web && PUBLIC_API_BASE=http://localhost:8787 npm run dev) & \
	 wait

# ---- Per-product ----

.PHONY: fixtures
fixtures: ## Regenerate the golden fixture JSON from service/fixtures/build.mjs
	node service/fixtures/build.mjs

.PHONY: flows
flows: ## Rewrite the code links in docs/flows from the markers in the code, then check them
	node docs/flows/flows.mjs

.PHONY: flows-check
flows-check: ## Check that docs/flows and the code link to each other (what CI runs)
	node --test docs/flows/flows.test.mjs
	node docs/flows/flows.mjs --check

.PHONY: flows-drift
flows-drift: ## List flow steps whose code changed on some platforms only (vs origin/main)
	node docs/flows/flows.mjs drift

.PHONY: code-map
code-map: ## Rewrite the file lists in each code folder's guide and at the end of the docs pages, then check them
	node docs/code-map/code-map.mjs

.PHONY: code-map-check
code-map-check: ## Check the guides, the links between docs and code, and engine code only tests call (what CI runs)
	node --test docs/code-map/code-map.test.mjs
	node docs/code-map/code-map.mjs --check
	node docs/code-map/engine-use.mjs

.PHONY: assets
assets: ## Re-render icons, marks and copy the horn into every platform (from web/brand)
	cd web && node brand/sync-assets.mjs

.PHONY: bundle-timetable
bundle-timetable: ## Rebuild the timetable snapshot every app bundles, from every source production has on (network)
	cd service && npm run bundle

.PHONY: travel-table
travel-table: ## Build the travel-time table from a LOCAL GraphHopper into service/.data/travel (by hand, never CI): make travel-table ARGS='--terminal oakland'
	cd service && npm run --silent travel -- build $(ARGS)

.PHONY: advisory
advisory: ## Post/edit/end/list a WhenBoat advisory banner: make advisory ARGS='list' (local unless ARGS has --env; docs/operations.md)
	cd service && npm run --silent advisory -- $(ARGS)

.PHONY: test-service
test-service: ## Service unit + contract tests
	cd service && npm test

.PHONY: test-web
test-web: ## Web engine tests + Playwright e2e
	cd web && npm test && npm run test:e2e

.PHONY: test-apple
test-apple: ## WhenBoatKit against the shared fixtures (needs Xcode)
	cd apple/WhenBoatKit && $(APPLE_ENV) swift test

SWIFT_SOURCES := WhenBoat WhenBoatDirect WhenBoatWatch Shared Woodstock WoodstockWidgets WhenBoatUITests WoodstockUITests WhenBoatWatchUITests WhenBoatKit/Sources WhenBoatKit/Tests WhenBoatKit/Package.swift

.PHONY: lint-apple
lint-apple: ## swift-format (bundled with Xcode) + SwiftLint (mise)
	cd apple && $(APPLE_ENV) xcrun swift-format lint --strict --recursive --configuration .swift-format $(SWIFT_SOURCES)
	cd apple && $(APPLE_ENV) mise exec -- swiftlint lint --strict --quiet

.PHONY: format-apple
format-apple: ## Apply swift-format and SwiftLint autocorrect
	cd apple && $(APPLE_ENV) xcrun swift-format format --in-place --recursive --configuration .swift-format $(SWIFT_SOURCES)
	cd apple && $(APPLE_ENV) mise exec -- swiftlint --fix --quiet

.PHONY: filament
filament: ## Get Filament, the engine of the 3D Live boats map on Apple (once after a clone)
	$(APPLE_ENV) apple/scripts/filament.sh

.PHONY: materials
materials: ## Compile the 3D map's materials for both apps: MATC=<Filament's matc>
	web/brand/bay/materials/build.sh "$(MATC)"

.PHONY: apple-project
apple-project: ## Regenerate apple/WhenBoat.xcodeproj from apple/project.yml
	cd apple && mise exec -- xcodegen

.PHONY: build-apple
build-apple: filament ## Build WhenBoat for iOS (simulator), macOS and watchOS, and Woodstock for iOS, without signing
	cd apple && $(APPLE_ENV) xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoat -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
	cd apple && $(APPLE_ENV) xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoat -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO build
	cd apple && $(APPLE_ENV) xcodebuild -project WhenBoat.xcodeproj -scheme WhenBoatWatch -destination 'generic/platform=watchOS Simulator' CODE_SIGNING_ALLOWED=NO build
	cd apple && $(APPLE_ENV) xcodebuild -project WhenBoat.xcodeproj -scheme Woodstock -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build

.PHONY: run-ios
run-ios: ## Build and launch the iOS app in the simulator in demo mode at the screenshot instant
	apple/scripts/run-ios.sh "$(IOS_SIM)"

.PHONY: test-android
test-android: ## Android core fixtures + app unit tests, both flavors (WhenBoat and Woodstock)
	cd android && ./gradlew :core:test :app:testDebugUnitTest

.PHONY: build-android
build-android: ## Assemble the Android debug APKs (WhenBoat and Woodstock)
	cd android && ./gradlew :app:assembleDebug

.PHONY: verify
verify: ## Lint + tests + builds for every product changed vs origin/main (VERIFY_ARGS=all for everything)
	.agents/skills/whenboat-verify/scripts/verify.sh $(VERIFY_ARGS)

.PHONY: test
test: test-contracts test-apple test-android ## Everything that runs without a device
