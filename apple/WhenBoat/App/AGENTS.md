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
- While a trip runs, `AppModel.heldTrip` holds the main screen on its terminals
  ([commute-model.md](../../../docs/domain/commute-model.md#while-a-trip-runs)):
  nothing there flips or picks, and what opens from outside shows for a moment.

## Shuttle-to-ferry connections

`AppModel.recompute` keeps `Connections.timetable` in `AppModel.connections`: the
ferry boards come from the same cached day files, with the region pack's rules
([connections.md](../../../docs/domain/connections.md)). Only the full timetable
shows them. Never on the answer, the main screen's rows, widgets, the watch, the
menu bar, the Live Activity, intents, notifications or reminders:
`TimetableConnectionTests/onlyTheTimetableShowsConnections` fails if another
source mentions them.

<!-- files -->

Up: [apple/WhenBoat](../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../docs/design/arrive-by.md)

- [AppModel+Ends.swift](AppModel+Ends.swift): Both ends of the trip on WhenBoat's main screen: where the rider leaves from, where they go after the ferry and the time they need to be there

### [Directions to the terminal](../../../docs/design/directions.md)

- [AppModel+Directions.swift](AppModel+Directions.swift): Directions to the terminal: the main screen's button for the FROM terminal of the trip on screen (iPhone, iPad, the Mac window; Woodstock's iPhone and iPad)…

### [Getting there on the main screen (the mode row)](../../../docs/design/mode-picker.md)

- [AppModel+LocationOff.swift](AppModel+LocationOff.swift): With location off, the mode row and On my way stay in view, greyed, and open the location sheet

### [Woodstock by WhenBoat](../../../docs/design/woodstock.md)

- [SceneSupport.swift](SceneSupport.swift): What a scene showing the answer needs, shared by the WhenBoat app and the Woodstock app: visibility for realtime and advisory polling, and how a control asks…

### [The commute model: where you are, where you're going and your time to the terminal](../../../docs/domain/commute-model.md)

- [AppModel+Trip.swift](AppModel+Trip.swift): The trip on screen, the first-run ask, the trip memory, and the decision that the widgets and the watch follow

### [Content packs](../../../docs/domain/content-packs.md)

- [AppModel+Content.swift](AppModel+Content.swift): The region pack: the travel table and the shuttle connection rules, from the app or a newer download

### [Leave-time rules](../../../docs/domain/leave-time.md)

- [AppModel+Pick.swift](AppModel+Pick.swift): The boat the rider picked from the rows, which the answer panel shows in place of the next one

### [Live Activity: the leave countdown and "On my way"](../../../docs/domain/live-activity.md)

- [AppModel+Live.swift](AppModel+Live.swift): The Live Activity, iOS only: the app model's side of `LiveActivities` (Shared/App)
- [LiveTripController.swift](LiveTripController.swift): On my way, WhenBoat on iPhone and iPad

### [Route alerts: a notification when a route has a problem](../../../docs/domain/route-alerts.md)

- [AppModel+RouteAlerts.swift](AppModel+RouteAlerts.swift): Route alerts: opt-in, from Settings or a route's bell

### [Travel time from where you are](../../../docs/domain/travel-time.md)

- [AppModel+Location.swift](AppModel+Location.swift): From where you are, iPhone and iPad only: the app model's side of `HereController`
- [AppModel+TooFar.swift](AppModel+TooFar.swift): The too-far flag: when the main screen gives no leave time because it's too far, the app saves one short value (terminal, way, time) where the widgets, the…

### [The age range: what the app may offer](../../../docs/flows/age.md)

- [AgeCheck.swift](AgeCheck.swift): Asks the App Store for the rider's age group, which decides what the app may offer them

### [How full the boat usually is](../../../docs/flows/how-full.md)

- [AppModel+Busy.swift](AppModel+Busy.swift): How full each boat usually is: under the answer and on every row, WhenBoat's main screen and timetable only

### [The likely boat: which one is coming](../../../docs/flows/likely-boat.md)

- [AppModel+Boats.swift](AppModel+Boats.swift): The timetable's Likely boat column, and the answer panel's boat

### [Parking at the terminal](../../../docs/flows/parking.md)

- [AppModel+Parking.swift](AppModel+Parking.swift): The parking line under the answer: WhenBoat's main screen only

### [The reminder: a horn before it's time to go](../../../docs/flows/reminder.md)

- [AppModel+Notices.swift](AppModel+Notices.swift): Arms, removes and follows the leave alerts, shows what became of them, and picks the moment to ask for a rating

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [AppModel+Sharing.swift](AppModel+Sharing.swift): Asks the rider to help improve WhenBoat, keeps the choice, and sends only what they chose to share

### [Timetable data: an answer with no signal](../../../docs/flows/timetable-data.md)

- [AppModel+Sync.swift](AppModel+Sync.swift): Timetable syncs and the realtime overlay while the app is open

### [After an On my way trip](../../../docs/flows/trip-check.md)

- [TripCheckAlert.swift](TripCheckAlert.swift): The notification after an On my way trip: it asks whether the rider made the boat, and reminds one who drove to pay for parking on a day it costs

### [The first launch: what new riders see, and what an update shows](../../../docs/flows/welcome.md)

- [AppModel+Welcome.swift](AppModel+Welcome.swift): The first launch after the trip is set up, the sheet after an update, and Your ferries

### [Apple: iPhone, iPad, Mac, widgets and watch](../../../docs/platforms/apple.md)

- [AppModel+Background.swift](AppModel+Background.swift): What the app does when it leaves the screen, and in the few background refreshes iOS grants a day
- [AppModel+Support.swift](AppModel+Support.swift): The app's sheets and tabs, its first timetable, demo mode, and what a launch argument or a tapped alert opens
- [AppModel.swift](AppModel.swift): The app's single source of UI state, from the answer on screen to the open sheet

### [Surface map: every place WhenBoat shows or speaks an answer](../../../docs/surfaces.md)

- [WhenBoatApp.swift](WhenBoatApp.swift): The app's tabs, sheets and keyboard commands, and on the Mac its menu bar and its Settings window

<!-- /files -->
