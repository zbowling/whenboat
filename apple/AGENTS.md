# Apple apps

WhenBoat and Woodstock on iPhone, iPad, Mac and the watch, with their widgets, Live Activity and Siri, in one Xcode project.

Read this before you edit anywhere in `apple/`, then the guide of the folder you are
in. The rules that hold in one folder are in that folder's guide.

- Every surface with its engine inputs, code and tests:
  [surfaces.md](../docs/surfaces.md).
- How each part is built: [platforms/apple.md](../docs/platforms/apple.md).
- Changing behavior on every platform:
  [add a feature](../docs/guides/add-a-feature.md).

## Targets

XcodeGen makes `WhenBoat.xcodeproj` from `project.yml`, and both are committed.

| Target | What it is | Sources |
|---|---|---|
| `WhenBoat` | iOS 18+, iPadOS 18+ and macOS 15+: one app for all three, with the Mac's menu-bar extra and the App Intents | [`WhenBoat/`](WhenBoat/AGENTS.md) + `Shared/App/` |
| `WhenBoatDirect` | macOS 15+: the same Mac app, signed with Developer ID for the DMG, with Sparkle updates and `DIRECT_DISTRIBUTION` ([mac-direct.md](../docs/release/mac-direct.md)). The App Store targets never link Sparkle | `WhenBoat/` + `Shared/App/` + `WhenBoatDirect/` |
| `WhenBoatWidgets` | The widget extension for iOS **and** macOS: Home Screen, Lock Screen, iPad and Mac large, Mac desktop and Notification Center, Live Activity and Dynamic Island, the Control Center control | [`Shared/Widgets/`](Shared/AGENTS.md) + `Shared/App/` + `WhenBoatWidgets/` |
| `WhenBoatWatch` | The watchOS 11+ app | [`WhenBoatWatch/`](WhenBoatWatch/AGENTS.md) |
| `WhenBoatWatchWidgets` | The watch's complications | `Shared/Widgets/` + `WhenBoatWatchWidgets/` |
| `Woodstock` | iOS 18+ and iPadOS 18+: Woodstock by WhenBoat, the water-shuttle variant ([woodstock.md](../docs/design/woodstock.md)) | [`Woodstock/`](Woodstock/AGENTS.md) + WhenBoat's model, views and services, listed file by file in `project.yml` |
| `WoodstockWidgets` | Woodstock's Home Screen and Lock Screen widgets, and the next shuttle's Live Activity, which is switched off | `WoodstockWidgets/` + `Woodstock/Shared/Woodstock.swift`, and `LeaveTimeline.swift`, `WidgetParts.swift`, `CatchLiveActivity.swift`, `LiveButton.swift` and `LiveActivityAttributes.swift` from `Shared/` |
| `WhenBoatKit` (package) | The engine, the data and the bundled timetable's installer | [`WhenBoatKit/Sources/WhenBoatKit`](WhenBoatKit/Sources/WhenBoatKit/AGENTS.md) |
| `WhenBoatUI` (same package) | The tokens and components, WhenBoat's and Woodstock's | [`WhenBoatKit/Sources/WhenBoatUI`](WhenBoatKit/Sources/WhenBoatUI/AGENTS.md) |
| `BayEngine` (package) | Filament, which draws the 3D Live boats map | [`BayEngine/`](BayEngine/AGENTS.md) |

## Commands

```bash
make filament        # get Filament, once after a clone
make lint-apple      # swift-format + SwiftLint (strict)
make format-apple    # fix what they can
make test-apple      # swift test: every service/fixtures case (needs Xcode, not just the command line tools)
make build-apple     # iOS simulator, macOS and watchOS builds, unsigned
make apple-project   # regenerate the .xcodeproj after editing project.yml or adding a file or resource
make run-ios         # demo mode at the screenshot instant in the simulator
```

The acceptance runs, screenshots, translation check and accessibility audit are in
[scripts/](scripts/AGENTS.md).

- **Simulators:** the acceptance scripts create their own and delete them afterwards
  (`KEEP=1` keeps them). Never reuse or change a simulator you didn't create.
- **Schemes:** open `apple/WhenBoat.xcodeproj`. Use `WhenBoat` for iPhone, iPad and
  Mac, `WhenBoatWatch` for the watch, and `Woodstock` for Woodstock
  (`WoodstockUITests` for its flows).
- **The committed project:** commit `WhenBoat.xcodeproj` exactly as XcodeGen writes
  it, which CI compares. Xcode, while it has the project open, saves the active
  `WhenBoatWatch.xcscheme` again in its own format a few seconds later. So run
  `make apple-project` right before staging the project.

## Words

- **The engine's words** (`Leave here in 12 min`) come from WhenBoatKit and are shown
  as they are. They never go in a String Catalog, and the app's own code never
  compares them.
- They take `lang`: every surface passes `EngineLanguage.current` (the app through
  `AppModel.lang`), never a locale
  ([engine language](../docs/platforms/apple.md#engine-language)).
- **The app's own words** (labels, buttons, Settings) are in String Catalogs: one
  `Localizable.xcstrings` for each target, `InfoPlist` and `AppShortcuts` for WhenBoat
  and Woodstock, and WhenBoatUI's own with `bundle: .module`.
- To add one, write a literal in a SwiftUI text API, or `String(localized:)` where a
  `String` is passed. Use a whole sentence for each variant. Add it, translated, to the
  catalog of every target that compiles the file
  ([localized chrome](../docs/platforms/apple.md#language-and-localized-chrome),
  [glossary](../docs/localization.md)).
- **Operators:** UI code never names one. The engine does
  ([several operators](../docs/domain/leave-time.md#several-operators)), pinned by
  `service/fixtures/operators/cases.json`. Its names (`pairOperators`, `operatorLine`,
  `operatorAlerts`, `locationApplies`) are in the
  [platform map](../.agents/skills/whenboat-feature/references/platform-map.md).
  `TwoOperatorStateTests` checks the screens' state on a board of two operators, with
  their real names and made-up times.

## Where logic goes

- Domain logic lives only in WhenBoatKit. Views draw `ClockState` and `Answer`, and
  never compute.
- Widgets, intents, the watch and the Live Activity ask `TripSurface.state`, which reads
  the trip decision and never the trip memory or location.
- Widgets and complications show the absolute leave-by time. Only the app, the watch
  app, the Live Activity's system timer and the complications' system timer during a
  watch countdown (`WatchCountdown`) count down.

## Time

- `WBClock` is injected everywhere: the app, the watch, the widget provider and the
  App Intents. `ContinuousClock` measures only elapsed time, such as the wait before
  a failed sync is tried again.
- Surfaces wake at `ClockState.nextRefresh` or `Engine.nextTextChange`, which includes
  midnight at the terminal. They never poll for the time.

## Privacy

- **Location:** the apps import CoreLocation in one file, `CoreLocationProvider.swift`.
  Never log, store, restore, send or put in the App Group anything that comes from it,
  except what is listed here
  ([what stays on the device](../docs/domain/travel-time.md#what-stays-on-the-device)).
- None of the exceptions is the rider's exact position:
  - **More exact times**, while the rider has it on: points rounded to about 50 m are
    sent to be timed, and kept with their answers in `exact-times.json`, outside
    backups.
  - **The trip memory and the pick:** terminal ids (also the one the rider was nearest),
    15-minute times, and the estimate's minutes and way. They stay in the app's own
    `trips.json`, outside backups.
  - **The trip decision:** terminals and usual minutes, in the App Group for the widgets
    and on the rider's own watch, outside backups.
  - **The [too-far flag](../docs/domain/travel-time.md#the-too-far-flag):** a terminal, a
    way and a time, kept and sent like the decision.
  - **A leave alert's minutes**, when its default came from an estimate.
  - **An On my way trip's claim**, in the Live Activity.
  - **A rough distance** when On my way starts: a terminal and a range, only while the
    rider shares it ([sharing.md](../docs/flows/sharing.md)).
- **No telemetry:** `Telemetry.available` is `false`, so the apps send no route counts
  and show no switch for them
  ([privacy and backups](../docs/platforms/apple.md#privacy-and-backups)).
- **No App Transport Security exception** in any Info.plist or in `project.yml`
  (`ProjectConfigTests`). A build-setting value arrives as a string, which ATS doesn't
  read as false.

## Demo mode and launch arguments

- Demo mode has its own settings suite and cache directory, on the phone and the watch.
  It never touches real data and never talks to the paired watch.
- The usual start for a check: `-WBDemo YES -WBFixedNow 2026-12-07T16:48:00-08:00`,
  with `-WBClock h24` for 24-hour time.
- `-WBOpen` opens a screen: `timetable`, `reminder`, `settings`, `route`, `route-to`,
  `leaving-from`, `arrive-by`, `notices`, `location` or `live`. On the Mac, `settings`
  opens the Settings window, and `settings/timing-memory` or `settings/settings-privacy`
  opens it at that page.
- Debug: `-WBDemoFresh YES` starts with nothing left armed or remembered.
  `-WBSetup ask|fallback` shows the first run, and `-WBSetup done` skips it for one
  launch. `-WBDemoLegacy YES` migrates a schema 2 commute at launch.
- Debug, for the way to the terminal: `-WBGettingThere walk|bike|drive|other` sets the
  default, on the real timetable too. In demo mode `-WBOwnTime <terminal>` marks a
  terminal as reached your own way, and `-WBNoTypedTime YES` leaves every terminal
  without a time.
- Debug, for invented data: `-WBDemoAdvisory YES|noService|suspended|unconfirmed`,
  `-WBDemoBoats YES` (likely boats), `-WBDemoParking rules|live|usual`,
  `-WBDemoBusy YES`, `-WBDemoRouteAlerts YES`.
- Debug, for a place: `-WBFixedLocation` and `-WBTravelTable`. Without them demo mode has
  a `Demo location` and a synthetic table (`DemoTravel`).
- The rest are in [launch arguments](../docs/platforms/apple.md#launch-arguments-demo-previews-screenshots).

## Both apps

- Woodstock compiles much of `WhenBoat/`. A view it shares takes its colors from the
  `WB` roles, never `WB.blue`. A file it needs must be added to its `sources` in
  `project.yml` ([Woodstock's guide](Woodstock/AGENTS.md#sharing-code)).
- Visual work follows
  [`whenboat-design`](../.agents/skills/whenboat-design/SKILL.md): tokens only from
  `Theme.swift`, one sky panel, one blue accent, one boat on the wave. Lay out strings
  joined with ` · ` in `DotSeparatedText`
  ([WhenBoatUI's guide](WhenBoatKit/Sources/WhenBoatUI/AGENTS.md)).

## Build settings

- The inputs a build needs from its owner (bundle prefix, team, push Worker and the
  like) go in `Config/Base.xcconfig`, or in the untracked `Config/Local.xcconfig`
  ([owner inputs](../docs/platforms/apple.md#owner-inputs)). Never commit certificates
  or secrets.
- Release talks to `https://api.whenboat.com`, Debug to `http://localhost:8787`. The
  site is `https://whenboat.com`.

<!-- files -->

Up: [the whole repository](../AGENTS.md)

## Folders with their own guide

- [BayEngine](BayEngine/AGENTS.md): A Swift package that puts Filament behind a small Objective-C interface, for the 3D Live boats map on iPhone, iPad and the Mac
- [Shared](Shared/AGENTS.md): The config, reminders, Live Activity and intents that the app and its widget extension both compile, and the widgets themselves
- [WhenBoat](WhenBoat/AGENTS.md): One app for iPhone, iPad and the Mac, with its Siri intents and bundled resources; Woodstock compiles most of its model, views and services too
- [WhenBoatKit/Sources/WhenBoatKit](WhenBoatKit/Sources/WhenBoatKit/AGENTS.md): Works out every answer and its words, and keeps the timetable, settings and reminders it needs, for every Apple surface
- [WhenBoatKit/Sources/WhenBoatUI](WhenBoatKit/Sources/WhenBoatUI/AGENTS.md): The colors, type, wave, boat, rows and track that the app, the widgets, the menu bar and the watch all draw with
- [WhenBoatWatch](WhenBoatWatch/AGENTS.md): WhenBoat on Apple Watch, with the answer, a swap button, a trip picker and a countdown of its own
- [Woodstock](Woodstock/AGENTS.md): The Oakland–Alameda water shuttle's own app for iPhone and iPad, built from WhenBoat's code with a fixed pair of docks
- [scripts](scripts/AGENTS.md): Scripts that build, run, check and photograph the Apple apps on simulators, each explained in the comment it opens with

## Files, by the doc they follow

### [Woodstock by WhenBoat](../docs/design/woodstock.md)

- [WoodstockWidgets/WoodstockWidget.swift](WoodstockWidgets/WoodstockWidget.swift): Woodstock by WhenBoat's widgets: WhenBoat's timeline (`LeaveProvider`) and glance strings in the direction remembered in the app, always in the dark…

### [Apple: iPhone, iPad, Mac, widgets and watch](../docs/platforms/apple.md)

- [WhenBoatKit/Package.swift](WhenBoatKit/Package.swift): WhenBoatKit: domain, data and shared SwiftUI for every Apple target

### [WhenBoat for Mac as a direct download](../docs/release/mac-direct.md)

- [WhenBoatDirect/Updates.swift](WhenBoatDirect/Updates.swift): Updates for the Developer ID build (the DMG), through Sparkle: a daily check of the appcast, and `Check for Updates…` in the menus

<!-- /files -->
