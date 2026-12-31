# The app model

The app's one observable model, `AppModel`, and the windows, tabs and sheets that show it.

An extension file (`AppModel+Trip.swift`) holds each subject's part of the
model. A rule or a word goes in
[WhenBoatKit](../../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md), what a screen
looks like in [Views](../Views/AGENTS.md), and a call to the device in
[Services](../Services/AGENTS.md).

Start with [AppModel.swift](AppModel.swift) and its `recompute`, then
[AppModel+Trip.swift](AppModel+Trip.swift) for the trip on screen and
[WhenBoatApp.swift](WhenBoatApp.swift) for the scenes. Detail:
[platforms/apple.md](../../../docs/platforms/apple.md#data-flow).

## The answer

- `AppModel.state` is always the next boat. The menu bar, widgets, Live
  Activities, the watch and Siri never follow a boat the rider picked from the
  rows or an end they set for the trip: only the main screen reads
  `AppModel.panelPick`.
- The model wakes at `ClockState.nextRefresh(now:track:rail:)` and never polls
  for the time.
- The rail takes the slowest way the mode row offers (`AppModel.railSlowest`), so
  a change of way never rescales it.

## The trip on screen

Spec: [commute-model.md](../../../docs/domain/commute-model.md). Detail:
[platforms/apple.md](../../../docs/platforms/apple.md#the-commute-model-which-trip-your-timing-trip-memory).

- There are no saved commutes. `AppModel.tripState` picks the trip with
  `TripChooser.choose`, through `TripVisit`.
- The trip is chosen again only on a show, a newly located terminal, a new fix, a
  pick, the memory, the seed, location turned on or off, or new data. It is never
  chosen again on a clock tick.
- A new fix alone changes the trip only when it heads towards where the rider is
  (`TripChooser.neverTowardsHere`).
- A pick (`AppModel.pickTrip`, also a tapped alert) always wins, and a visit that
  shows a pick renews it.
- The captions and the announcement are the engine's.
- `AppModel.show(from:to:)` and a tapped alert first follow a renamed
  terminal to the id the timetable uses now (`followedPair`).

## What it asks the service for

- **Realtime:** only while the answer is visible (`AppModel.setVisible`,
  `SyncEngine.pollRealtime`), at the manifest's interval, and never in demo mode.
  A poll started again within one interval waits out the rest of it.
- **A failed sync:** tried again only while the answer is visible, after a
  relaunch too (`SyncEngine.retryFailed`).
- **Alerts and advisories:** while the main view is visible, and in a background
  refresh, never in demo mode (`AppModel+Background.swift`).
- **Parking and passenger counts:** only where the manifest lists them, and only
  while the main screen shows the answer or the timetable.
- **Route alerts** ([route-alerts.md](../../../docs/domain/route-alerts.md)):
  opt-in, off by default. Only `RouteAlertsModel` asks for a push token or calls
  the push Worker, and only while the switch is on or being undone.
  `AppModel.routeAlerts` is nil, and Settings has no switch, without
  `WB_PUSH_BASE`. `WhenBoatDirect` never has it. `-WBDemoRouteAlerts YES` (Debug)
  shows the setting in demo mode, with nobody contacted.

## Leave alerts

- Views read the alerts still to come from `AppModel.waitingReminders` and
  `armedKeys`, never `scheduler.armed`. SwiftUI can't observe the scheduler, so a
  view that reads it goes stale.
- Both follow `armedReminders`, the copy that `recompute` refreshes. It also
  keeps an alert that has sounded until its boat leaves.
- Anything that changes the armed list ends in a `recompute`.
- A confirmation appears only after `UNUserNotificationCenter.add` succeeds, in
  `ReminderPlanner`'s words. It stays only while that alert is armed as stated
  and has yet to sound (`ReminderNotice.confirms`,
  `ReminderPlanner.confirmationHolds`, checked at every recompute).
- An alert that arrives while the app is in front goes through
  `ReminderPlanner.deliver` (`NotificationRouter`, then `AppModel.presentation`):
  nothing for a boat that has gone, the removal notice for a cancelled one. It is
  judged by the armed reminder, or else by the one the alert carries
  (`ReminderPlanner.delivered`).

## On my way

- `LiveTripController` runs a trip, in WhenBoat only and in the app's process.
  Only a rider's tap starts one: on the answer panel, in the reminder sheet, or on
  the leave alert's `On my way` action. A URL, intent, widget or background task
  never does (`HereChecksTests.noURLOrIntentStartsATrip`).
- Its location is a `CLBackgroundActivitySession` with `liveUpdates` in
  `CoreLocationProvider` (`#if !WOODSTOCK`). `LiveTripGate.check` runs on every
  fix and at every launch, and there is at most one evaluation in 20 s.
- The bands and `LiveMemory` stay in the controller's memory, never stored or
  logged.
- `UIBackgroundModes` has `location` in WhenBoat only.

## Shuttle-to-ferry connections

`AppModel.recompute` keeps `Connections.timetable` in `AppModel.connections`: the
ferry boards come from the same cached day files, with the region pack's rules
([connections.md](../../../docs/domain/connections.md)). Only the full timetable
shows them. Never on the answer, the main screen's rows, widgets, the watch, the
menu bar, the Live Activity, intents, notifications or reminders:
`TimetableConnectionTests/onlyTheTimetableShowsConnections` fails if another
source mentions them.
