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
  WhenBoat shows them under `Where you are now` (`EndsRoute`). Woodstock draws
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

- The picker (`TripPickerSheet`) lists terminals by name, with names only: never
  minutes, a distance or a way of getting there.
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
