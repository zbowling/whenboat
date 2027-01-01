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
  (`LiveActivityPlanner.Shown`).
- Every leave alert's request carries its reminder (`ReminderScheduler.userInfo`).
- How the saved list and the OS queue stay in step:
  [the engine's guide](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md#reminders).

## The Live Activity

Spec: [live-activity.md](../../docs/domain/live-activity.md). Detail:
[platforms/apple.md](../../docs/platforms/apple.md#live-activity-and-dynamic-island-ios).

- It is local only: `pushType: nil`, and no push token.
- Its strings come from `LiveContent.make`, never from the views.
- One leave alert's countdown at a time: `LiveActivityPlanner.turn` decides, and
  `LiveActivities.showDue` runs it. Call it after anything that sets, removes, starts
  or ends one.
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

<!-- files -->

Up: [apple](../AGENTS.md)

## Files, by the doc they follow

### [Surfaces beyond the main screen](../../docs/design/surfaces.md)

- [Widgets/LeaveTimeline.swift](Widgets/LeaveTimeline.swift): What every widget and complication shows, and when it next changes
- [Widgets/WhenBoatWidget.swift](Widgets/WhenBoatWidget.swift): WhenBoat's widget extension (iPhone, iPad and Mac) and the watchOS complication extension: the leave widget's layouts, the flip, the bundle
- [Widgets/WidgetParts.swift](Widgets/WidgetParts.swift): Widget pieces shared by WhenBoat's widgets and complications and Woodstock's widgets

### [Live Activity: the leave countdown and "On my way"](../../docs/domain/live-activity.md)

- [App/LiveActivities.swift](App/LiveActivities.swift): Starts, refreshes and ends the Live Activities on this phone, from local data
- [App/LiveActivityAttributes.swift](App/LiveActivityAttributes.swift): The Live Activity for one dated sailing the rider is catching
- [App/LiveTripIntents.swift](App/LiveTripIntents.swift): `Stop` on the Live Activity (the Lock Screen and the expanded Dynamic Island), before and during a trip: ends the activity and any other countdown showing the…
- [Widgets/CatchLiveActivity.swift](Widgets/CatchLiveActivity.swift): The Live Activity and Dynamic Island
- [Widgets/LiveButton.swift](Widgets/LiveButton.swift): The Live Activity's buttons (UI labels, not engine strings)

### [Siri, Shortcuts and Spotlight (phase 1)](../../docs/domain/siri.md)

- [App/IntentSupport.swift](App/IntentSupport.swift): What every App Intent reads and does, with no intent of its own but the one that opens the app on a reminder sheet, so Woodstock (its two App Shortcuts)…
- [App/SharedIntents.swift](App/SharedIntents.swift): App Intents the widget extension needs too: the interactive widget's flip button, and the control "Remind me for the next boat" (Control Center, the Lock…

### [The reminder: a horn before it's time to go](../../docs/flows/reminder.md)

- [App/ReminderScheduler.swift](App/ReminderScheduler.swift): Local "Catch this boat" alerts

### [Apple: iPhone, iPad, Mac, widgets and watch](../../docs/platforms/apple.md)

- [App/AppConfig.swift](App/AppConfig.swift): Build-time configuration (Config/Base.xcconfig → Info.plist) and the launch arguments for demo mode, previews and screenshots

### [Surface map: every place WhenBoat shows or speaks an answer](../../docs/surfaces.md)

- [Widgets/RemindControl.swift](Widgets/RemindControl.swift): The `Remind me for the next boat` control, for Control Center, the Lock Screen and the Action button (iOS 18), and Control Center on the Mac (macOS 26)
- [Widgets/WatchCountdownFace.swift](Widgets/WatchCountdownFace.swift): The watch's countdown on the face: a system timer to leave-by under the engine's `Leave here in`, then `Leave now` until the boat leaves

<!-- /files -->
