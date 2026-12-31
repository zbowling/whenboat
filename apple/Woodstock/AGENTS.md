# Woodstock by WhenBoat

The Oakland–Alameda water shuttle's own app for iPhone and iPad, built from WhenBoat's code with a fixed pair of docks.

It is a variant, never a fork. This folder and `WoodstockWidgets/` hold only what
differs: the app, its main screen and Settings, two App Shortcuts, the dock names and
the widgets' layouts. `project.yml` lists the WhenBoat files it compiles, one by one.
A change both apps need goes in the shared file.

Start with [WoodstockScreen.swift](Views/WoodstockScreen.swift), then
[Woodstock.swift](Shared/Woodstock.swift) for the docks' names. The product:
[woodstock.md](../../docs/design/woodstock.md). How it is built:
[platforms/apple.md](../../docs/platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant).

## Two switches

- **`WBVariant: woodstock`** in Info.plist picks the Harbor-night colors
  (`WBVariant.current`) and the fixed pair (`AppConfig.fixedPair`), which
  `FixedPair.shape` applies on every settings change.
- **`WOODSTOCK`**, a build condition, leaves WhenBoat-only surfaces out of shared
  files: On my way trips and their location, WhenBoat's intents, and the watch bridge.
  The two App Shortcuts are Woodstock's own (`Intents/`).

## Sharing code

- A file added to WhenBoat that Woodstock needs must be added to its `sources` in
  `project.yml`.
- A shared view takes its colors from the `WB` roles (`accent`, `lead`, `dot`,
  `number`, `sea`, `wave`, `routeLine`, `boat`, `boatEdge`), never `WB.blue`, unless
  the view is WhenBoat's alone. In WhenBoat each role is the token it replaced.

## Only the shuttle

- The app and its widgets compute with `TripScene.make(…, only:)` and
  `TripSurface.state(…, only: fixedPair)`. A timetable without the shuttle's docks
  gives their empty state, never the catalog's first route that `make` falls back to.
  WhenBoat passes nil and keeps that fallback.
- A direction shown for a moment, from a tapped alert, uses its own FROM dock's usual
  time (`AppModel.tripState`).
- `Full timetable` lists the boat you're on, with no arrival and with its connection
  line. The main screen doesn't.
- No arrivals, parking or passenger counts anywhere.

## Built but off

The next shuttle's Live Activity is compiled into `WoodstockWidgets` and switched off
(`LiveFeatures.woodstockCountdown`,
[live-activity.md](../../docs/domain/live-activity.md#woodstock-the-next-shuttle)).

Use the `Woodstock` scheme, and `WoodstockUITests` or
`apple/scripts/woodstock-acceptance.sh` for its flows.

<!-- files -->

Up: [apple](../AGENTS.md)

## Files, by the doc they follow

### [Woodstock by WhenBoat](../../docs/design/woodstock.md)

- [App/WoodstockApp.swift](App/WoodstockApp.swift): Woodstock by WhenBoat: the WhenBoat app for the Oakland–Alameda Water Shuttle alone
- [Intents/WoodstockIntents.swift](Intents/WoodstockIntents.swift): Woodstock's two App Shortcuts
- [Shared/Woodstock.swift](Shared/Woodstock.swift): Woodstock by WhenBoat's fixed configuration: its one route, the two directions' labels and the dock labels
- [Views/WoodstockScreen.swift](Views/WoodstockScreen.swift): The compact screen (iPhone), study D "Harbor night": masthead, direction switch, route, advisory, answer panel, three rows (none on a day with no boats), `Full…
- [Views/WoodstockSettingsView.swift](Views/WoodstockSettingsView.swift): Woodstock's settings: your timing per dock, from where you are, leave alerts, display (Wave motion alone), privacy, about, reset

### [Live Activity: the leave countdown and "On my way"](../../docs/domain/live-activity.md)

- [Views/WoodstockLockScreenLink.swift](Views/WoodstockLockScreenLink.swift): `Show on Lock Screen` under Woodstock's answer, for the next shuttle with the answer's own minutes

<!-- /files -->
