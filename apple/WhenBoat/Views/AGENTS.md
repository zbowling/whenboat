# Screens

The app's screens, from the main clock to Live boats and Settings, which draw the engine's answer and never work one out.

A view reads `ClockState`, `Answer` and `AppModel`. A rule or a word goes in
[WhenBoatKit](../../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md), state that
outlives a screen in [App](../App/AGENTS.md), and a component that a widget, the
watch or Woodstock's own screen also draws in
[WhenBoatUI](../../WhenBoatKit/Sources/WhenBoatUI/AGENTS.md).

Start with [ClockScreen.swift](ClockScreen.swift), the main screen from the route
to the footnote, then [TimetableView.swift](TimetableView.swift) and
[SettingsView.swift](SettingsView.swift).

Woodstock compiles many of these files. They take their colors from the `WB`
roles, never `WB.blue`, unless the view is WhenBoat's alone
([Woodstock's guide](../../Woodstock/AGENTS.md)).

## Around the answer

These show around the main screen's answer (iPhone, iPad and the Mac window), and
some on the full timetable too. They never show around the menu-bar popover's
answer, or on a widget, the watch, the Live Activity or an intent
(`ClockBody.showsJourney`, `showsAdvisory`, `showsDetails`).

- **Advisory banner** ([advisories.md](../../../docs/domain/advisories.md)): above
  the answer panel, and above the list in the timetable sheet. Never on the Lock
  Screen or a complication either.
- **Journey line**
  ([commute-model.md](../../../docs/domain/commute-model.md#the-journey-line)):
  the words are `ClockState.youLine(from:)`, the engine's `Journey.youLine`.
  WhenBoat shows them under `Current location` (`EndsRoute`). Woodstock draws
  them with `YouRow`, and has `FadingDots` after TO
  ([platforms/apple.md](../../../docs/platforms/apple.md#the-journey-line)).
  In WhenBoat the line is a button that speaks its own words, and FROM speaks
  `spokenFrom` too. Woodstock's line and dots are `accessibilityHidden`, and its
  route element speaks `spokenFrom`. XCUITest still lists hidden SwiftUI text, so
  the UI tests check the spoken label alone (`LocationTests` and
  `WoodstockLocationTests`). `JourneyWiringTests` checks the engine's side.
- **Directions** ([directions.md](../../../docs/design/directions.md)): one `ink2`
  glyph button at the right end of the You line, else after FROM's name, in both
  apps. Its words are the engine's `directions.*`. `DirectionsSourceChecks` keeps it off
  every other surface.
- **Mode row** ([mode-picker.md](../../../docs/design/mode-picker.md)):
  `GettingThereRow` draws `TravelModeRow`. It shows with
  `AppModel.choosesGettingThere`, the rule Settings' `Getting there` shares, and
  also greyed with location off (`AppModel.locationOff`). Both write through the
  same model calls, for the trip's FROM only. The way is remembered per terminal
  (`TerminalTime.gettingThere`) and read only through
  `UserSettings.gettingThere(from:)`.
- **Parking** ([parking.md](../../../docs/flows/parking.md)): `ParkingLine` never
  changes an answer, a row or a reminder. The full timetable's rows say how full
  the lot is, and no other surface reads it.
- **How full a boat usually is** ([how-full.md](../../../docs/flows/how-full.md)):
  under the answer and on the rows of the main screen and the full timetable.

## Choosing a trip

- The picker (`TripPickerSheet`) is a map and a list
  ([terminal-picker.md](../../../docs/flows/terminal-picker.md)). A row says where
  the ferries go: never minutes, a distance or a way of getting there. The list
  does everything the map does, because VoiceOver skips the map.
- Its `Near you` group is the engine's rows (`HereController.nearYou(listed:)`),
  never a list the view builds
  ([commute-model.md](../../../docs/domain/commute-model.md#near-you-the-pickers-closest-terminals)).
- The route's stops are buttons with a `blue` chevron and a press or hover wash
  (`StopChevron`, `StopButtonStyle`;
  [components.md](../../../docs/design/components.md#route)).
- A view that opens or closes a sheet uses `ShowSheet` and `CloseSheet`, so the
  Mac's popover keeps it ([the Mac's guide](../Mac/AGENTS.md#the-popover)).

## Rows and the timetable

- The main screen and the timetable draw their rows as a table (`SailingTable`).
  The main screen puts each day under `Labels.tableDay`. The timetable has a
  section for each service date, under its own date header.
- **Arrivals**
  ([commute-model.md](../../../docs/domain/commute-model.md#4-the-office-glance-leave-and-arrive-for-each-boat)):
  WhenBoat's rows show the engine's `arrives 5:45` (`SailingRowData.arrival`), and
  the boat you're on until its timetable arrival (`ClockState.departedRow`, not a
  button). Never on widgets, the watch, the Live Activity, intents,
  notifications, the menu-bar title or Woodstock (`SailingRowData.showsArrivals`,
  `#if WOODSTOCK`). `ArrivalRowTests` checks the sources.
- **The timetable's scroll:** `TimetableView` is its own scroll area. It opens on
  the answer's boat, a tapped alert's sailing first, and follows it until the
  rider scrolls. After that only a new trip moves it, and a tick never does
  (`TimetableCentering`, the web board's rule;
  [platforms/apple.md](../../../docs/platforms/apple.md#the-timetables-own-scroll-area)).
- **Connections** ([connections.md](../../../docs/domain/connections.md)) show in
  the full timetable only. The row draws the engine's line and speaks it inside
  its one element (`SailingRowModel.spokenLabel`).
- **The Likely boat column** ([likely-boat.md](../../../docs/flows/likely-boat.md))
  never changes an answer or a row's words.

## The answer panel's track

`ClockPanel` passes `AppModel.rail(_:)` with the `boarding` and `panelSpoken` of
`Engine.track`. A tap on a boat washes its row (`AppModel.trackEcho`). How the foot
draws them is in
[WhenBoatUI's guide](../../WhenBoatKit/Sources/WhenBoatUI/AGENTS.md#the-track).

## Live boats

- `BayView` and `BayRenderer` draw `BayScene` from WhenBoatKit in 3D, through the
  [BayEngine package](../../BayEngine/AGENTS.md). `BayMap` is the 2D map, which
  takes over when the 3D one can't be drawn.
- The rules match Android's `ui/bay/` and the web's `live-model.ts`: change all
  three ([live-boats.md](../../../docs/flows/live-boats.md),
  [the miniature Bay](../../../docs/design/studies/bay/README.md#on-iphone-ipad-mac-and-android)).

## Settings

- `Language` opens the system's per-app language. The app keeps no language
  setting.
- About lists each operator's last date with `Labels.operatorRanges`.
- `Wave motion` is under `Display`. It turns off the track's drift
  ([motion-accessibility.md](../../../docs/design/motion-accessibility.md)).

<!-- files -->

Up: [apple/WhenBoat](../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../docs/design/arrive-by.md)

- [AddressField.swift](AddressField.swift): The address field over the pin's map: suggestions while the rider types, and a pick puts the pin there
- [EndsRoute.swift](EndsRoute.swift): WhenBoat's route block: the two stops, with where the rider leaves from above them, and where they go and by when below
- [EndsSheets.swift](EndsSheets.swift): The `Leaving from` and `Arrive by` sheets, which set where the trip starts, where it ends and by when
- [PinScreen.swift](PinScreen.swift): A pin on the Live boats 2D map: a tap, a drag or the arrow keys move it, and the card says how far it is from the ferry

### [The shared boat card](../../../docs/design/boat-card.md)

- [BoatCard.swift](BoatCard.swift): The picture a rider shares: the 3D scene, then the engine's words on the water

### [Components](../../../docs/design/components.md)

- [AuthorSection.swift](AuthorSection.swift): Who makes WhenBoat, in a Settings section of its own above About, in both apps
- [BoatOnWater.swift](BoatOnWater.swift): The boat, large, afloat on a still wave that runs edge to edge, over what is known of it
- [ClockRows.swift](ClockRows.swift): The main screen's table: the day over the rows that depart on it, the column heads, and up to `limit` sailings
- [ClockScreen.swift](ClockScreen.swift): The main screen's layouts, compact here and the wide screen's centered column below
- [LeaveAlertsSection.swift](LeaveAlertsSection.swift): `Leave alerts` in Settings, with the sound, what keeps an alert from sounding, and the alerts still to come
- [PanelDetails.swift](PanelDetails.swift): What parking costs at the terminal, for a rider who drives, then how full the ferry usually is, under the answer panel
- [SettingsView.swift](SettingsView.swift): Settings, and the page that says what stays on this device
- [TimetableVersionRows.swift](TimetableVersionRows.swift): The timetable's last date, its version, the days saved on this device and `Update now`, in Settings → About of WhenBoat and Woodstock

### [Getting there on the main screen (the mode row)](../../../docs/design/mode-picker.md)

- [GettingThereRow.swift](GettingThereRow.swift): The mode row between the journey line and FROM: Settings' `Getting there`, one tap away, shown under Settings' own rule (`AppModel.showsModeRow`; the caller…
- [LocationSheet.swift](LocationSheet.swift): Says why a greyed control needs location, how to allow it in the Settings app, and offers a custom time without it

### [Motion and accessibility](../../../docs/design/motion-accessibility.md)

- [WaveMotionToggle.swift](WaveMotionToggle.swift): `Wave motion` (Settings → Display, WhenBoat and Woodstock): the answer panel's wave drifts and its boat bobs while the times are current

### [The 3D Bay](../../../docs/design/studies/bay/README.md)

- [BayCanvas.swift](BayCanvas.swift): The map's Metal layer and its gestures
- [BayRenderer.swift](BayRenderer.swift): Draws the 3D Live boats map with Filament: its light, shadows, water, clouds and lamps
- [BayView.swift](BayView.swift): The 3D Live boats map, with its state, the names over it and the switch to the 2D map

### [Advisories (owner-written banners)](../../../docs/domain/advisories.md)

- [NoticesView.swift](NoticesView.swift): `Notices for this route`: every visible advisory for the pair on screen, in order, each with its header, description, `Details` link, attribution and ✕. Opened…

### [The commute model: where you are, where you're going and your time to the terminal](../../../docs/domain/commute-model.md)

- [TimingSettingsSection.swift](TimingSettingsSection.swift): `Your timing` in Settings, with the time to the terminal, the pace, the buffer, location and the trips WhenBoat remembers
- [TripSetupView.swift](TripSetupView.swift): The first run's one screen

### [Leave-time rules](../../../docs/domain/leave-time.md)

- [Footnote.swift](Footnote.swift): The engine's footnote (`Walk 15 min + 5 min margin`, …) with this platform's own segments where the engine leaves its `operator` placeholder: the engine's…

### [Live Activity: the leave countdown and "On my way"](../../../docs/domain/live-activity.md)

- [ClockActions.swift](ClockActions.swift): The answer panel's buttons for the reminder, `On my way` and the countdown on the Lock Screen
- [ReminderSheet.swift](ReminderSheet.swift): "Remind me to leave" for one dated sailing

### [Route alerts: a notification when a route has a problem](../../../docs/domain/route-alerts.md)

- [RouteAlertsSection.swift](RouteAlertsSection.swift): Settings → Route alerts: the switch, off until the rider turns it on, and the routes it is about

### [Travel time from where you are](../../../docs/domain/travel-time.md)

- [ExactAsk.swift](ExactAsk.swift): `Want more exact times?`: asked once, under the answer, so the answer doesn't move

### [How full the boat usually is](../../../docs/flows/how-full.md)

- [BusySection.swift](BusySection.swift): How full the panel's ferry usually is, under the answer: the day first, so it reads as history, then the level, ten people and the numbers, with the past trips…

### [Live boats: where the boats are](../../../docs/flows/live-boats.md)

- [LiveBoatsMap.swift](LiveBoatsMap.swift): The bay on Apple Maps (muted, no points of interest): terminals as small labelled dots, boats as WhenBoat's boat with wake tails while moving; a tap shows the…
- [LiveBoatsRows.swift](LiveBoatsRows.swift): The Live boats list's rows, and what stands under them
- [LiveBoatsStatus.swift](LiveBoatsStatus.swift): The line under the Live boats title: how old the newest report is and when the next one is asked for, counted every second while live
- [LiveBoatsView.swift](LiveBoatsView.swift): The Live boats tab: where the operator's boats are now (`VesselsDoc`), on a map of the bay that fills the tab, with the list over it (a sidebar where there is…
- [MapLightPicker.swift](MapLightPicker.swift): `Light on the 3D map` (Settings → Display, WhenBoat and Woodstock): daylight unless the rider picks another, or the hour's

### [Parking at the terminal](../../../docs/flows/parking.md)

- [ParkingLine.swift](ParkingLine.swift): The parking line under the answer: one line for a rider who drives to the terminal, its details on a tap

### [Share a boat: show someone where it is](../../../docs/flows/share-a-boat.md)

- [ShareBoatView.swift](ShareBoatView.swift): The button that shares a boat, and the sheet with its picture, caption and link
- [ShareCaption.swift](ShareCaption.swift): The words that go with the picture, for the rider to edit, over the link that follows them

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [SharingView.swift](SharingView.swift): `Help improve WhenBoat?`: the full screen with the three choices, and its page of switches, every one off

### [The terminal picker](../../../docs/flows/terminal-picker.md)

- [TerminalMap.swift](TerminalMap.swift): Draws the terminal picker's map with MapKit: the dots, the names and the ferries' lines
- [TerminalMapLayout.swift](TerminalMapLayout.swift): Where each dot and name goes on the terminal picker's map: which terminals share a dot, and what it is called
- [TerminalPickerView.swift](TerminalPickerView.swift): The terminal picker: a map of the ferry terminals and the list of their names, behind each stop of the route

### [The first launch: what new riders see, and what an update shows](../../../docs/flows/welcome.md)

- [WelcomeClips.swift](WelcomeClips.swift): `You're all set`: what else the app can do, one drawn clip each
- [WelcomeNews.swift](WelcomeNews.swift): The sheet after an update: one new thing, at the bottom of the main screen with the answer still in view above it
- [WelcomeView.swift](WelcomeView.swift): The first launch's screens after `Where are you leaving from?`: the ferries to pin, Woodstock's alerts, sharing and the clips, one at a time from the trailing…
- [YourFerriesSection.swift](YourFerriesSection.swift): `Your ferries`: the routes the rider pinned, at the top of the `Leaving from` picker

### [Localization](../../../docs/localization.md)

- [LanguageSection.swift](LanguageSection.swift): Shows the app's language in Settings, and opens the system's page that changes it

### [Apple: iPhone, iPad, Mac, widgets and watch](../../../docs/platforms/apple.md)

- [EmptyClock.swift](EmptyClock.swift): Nothing cached and the bundled timetable couldn't be installed: say so in the panel (no wave), with the honest error and a way to try again
- [TimetableView.swift](TimetableView.swift): The full timetable for the current pair, one section per service date, with `Demo timetable` under the subtitle for synthetic data

<!-- /files -->
