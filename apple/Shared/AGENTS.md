# Code shared with the widgets

The config, reminders, Live Activity and intents that the app and its widget extension both compile, and the widgets themselves.

`App/` is compiled into the app and the widget extension. `Widgets/` is the widgets,
the Lock Screen and watch accessories, the control and the Live Activity's views.
Keep `App/` free of types only the app has: app-only intents go in
[WhenBoat/Intents](../WhenBoat/AGENTS.md#intents-intents). A rule or a word goes in
[WhenBoatKit](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md).

Start with [AppConfig.swift](App/AppConfig.swift), then
[ReminderScheduler.swift](App/ReminderScheduler.swift) for the leave alert and
[LeaveTimeline.swift](Widgets/LeaveTimeline.swift) for what a widget shows. Each
surface: [surfaces.md](../../docs/surfaces.md#apple-iphone-ipad-mac-watch).

## Widgets and complications

- They show the absolute leave-by time, never a countdown. The one exception is a
  countdown started on the watch, which the complications count with the system
  timer ([surfaces.md](../../docs/surfaces.md#watch-countdown)).
- Their state is `TripSurface.state`: the trip decision, never the trip memory or
  location.
- A row from another day carries `Labels.rowDay` under its time.
- They never show an advisory, a connection, an arrival, parking or passenger counts.
- When the store is empty, the extension installs 10 days itself, from the containing
  app's bundle.
- `-WBWidgetDemo YES` (Debug) puts them on the demo instant.

## The leave alert

- `ReminderPlanner.reconcile` in WhenBoatKit decides. `ReminderScheduler` only carries
  out the action (end, keep, remove, fire now, move earlier) and shows its words.
- **A renamed trip** (`rekey`): the OS request moves to the new key silently, the new
  one added before the old one is withdrawn. A confirmation on screen follows only its
  ids (`ReminderPlanner.followRekey`), and the Live Activity's shown mark follows it
  (`LiveActivityPlanner.shown`).
- Every leave alert's request carries its reminder (`ReminderScheduler.userInfo`).
- How the saved list and the OS queue stay in step:
  [the engine's guide](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md#reminders).

## The Live Activity

Spec: [live-activity.md](../../docs/domain/live-activity.md). Detail:
[platforms/apple.md](../../docs/platforms/apple.md#live-activity-and-dynamic-island-ios).

- It is local only: `pushType: nil`, and no push token.
- Its strings come from `LiveContent.make`, never from the views.
- Every engine result goes through `LiveActivityRun.action` and
  `LiveActivities.apply`.
- Every presentation draws `fallback` when `context.isStale`
  (`HereChecksTests.everyPresentationHasAStaleBranch`).
- Every color comes from one `LivePalette`, never a `WB.*` token, and the Lock Screen
  paints its own ground
  ([why](../WhenBoatKit/Sources/WhenBoatUI/AGENTS.md#the-live-activitys-colors)).
- `LiveActivities` never sees location. On my way is the app's `LiveTripController`
  ([the app model's guide](../WhenBoat/App/AGENTS.md#on-my-way)).
- Woodstock's countdown (`Show on Lock Screen` under the answer) is built but switched
  off (`LiveFeatures.woodstockCountdown`).
- Debug: `-WBDemoLive show|trip`, `-WBDemoTrip onTrack|close|cannot|arrived` and
  `-WBDemoLiveAt <instant>`.

Screenshots: `apple/scripts/live-activity-screenshots.sh` (`LiveActivityScreens`), and
`WhenBoatUITests/SurfaceScreenshots` with `TEST_RUNNER_WB_SCREENSHOTS=1` for the
widgets and the control.
