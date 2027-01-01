# Screens

Every screen of the app, and the plain models that work out what each one shows.
Which boat to catch and every word about it come from [the engine](../../../../../../../../core/src/main/kotlin/dev/whenboat/core/engine/AGENTS.md); getting data is [data/](../data/AGENTS.md)'s; the widget is drawn in [widget/](../widget/AGENTS.md); the 3D map is in [bay/](bay/AGENTS.md); Woodstock's own screens are in `src/woodstock`.
Start with [MainModel.kt](MainModel.kt), what the main screen shows, then [MainScreen.kt](MainScreen.kt), which draws it, and [AppViewModel.kt](AppViewModel.kt), which feeds them.

## Models and screens

- Screens are stateless composables. A pure model (`*Model.kt`, `WidgetUiState.kt`) works out what they show from one `UiInputs`, so a JVM test can check it.
- Show the engine's words as they are. A model gets the app's own words through `UiInputs.words` ([ChromeWords.kt](ChromeWords.kt)), never as an English literal.
- Colours, type and shapes come only from [WhenBoatTheme.kt](theme/WhenBoatTheme.kt). Shared parts read the role tokens (`lead`, `dot`, `num`, `sea`, `boat`, `boatEdge`), which Woodstock sets its own way. The bundled font is Arimo.
- The screen redraws at the next instant its words change (`nextChange`), not every second. Only two things here tick, while the Live boats tab shows: its status line ([LiveBoatsStatus.kt](LiveBoatsStatus.kt)) and what a shared link says of its trip (`sharedTripLine`).

## Rows

- Rows are a table ([SailingTable.kt](SailingTable.kt)), the same on the main screen and in the full timetable. The columns, states and taps are in [components.md](../../../../../../../../../docs/design/components.md#rows).
- A time never stands for another day's boat without its day. Main rows sit under the engine's day heading (`tableDay`), and a timetable row after midnight has `dayLabel`.
- The likely boats, the parking copy and the passenger counts reach both screens as one `RowFacts` (`AppViewModel.rowFacts`, `UiInputs.with`).
- Arrivals show on rows and on the boat you're on, never on the widget, the tile, a leave alert or the reminder sheet. The panel says when the rider gets there only with an arrive-by time set ([arrive-by.md](../../../../../../../../../docs/design/arrive-by.md#the-panel-and-the-table-with-a-time-set)). The live countdown has an arrival line of its own, from `liveContent` ([android.md](../../../../../../../../../docs/platforms/android.md#arrivals-main-rows-full-timetable)).
- Connection lines show only in the full timetable, in `ink2` with no glyph, never in Woodstock's yellow ([android.md](../../../../../../../../../docs/platforms/android.md#connections-full-timetable)).

## The track under the answer

How it draws, moves and is read out: [android.md](../../../../../../../../../docs/platforms/android.md#the-track-boat-progress) and [track-continuum.md](../../../../../../../../../docs/design/track-continuum.md).

- It never suggests that a boat is tracked. Each boat is a sailing in the timetable and moves only in the engine's one-minute steps, apart from the departed boat's glide past the berth.
- A change of how the rider gets there moves only the buoy. No boat appears, goes or moves because of it, at any instant (`noBoatMovesOnAModeSwitchAtAnyInstant`, `TrackTapTest`).
- Every word on it is the engine's. The view only joins title and status with ` · `. Never give it progress semantics.
- The drift and bob run at 15 frames a second or less, and only while `ambientRuns` holds: the rail counts down, animations aren't removed, `Wave motion` is on, Battery Saver is off, the app is in front with no sheet or dialog, and the foot is on screen ([motion-accessibility.md](../../../../../../../../../docs/design/motion-accessibility.md)). The answer has to be current too, on the clock provider: the update at `validUntil` may be 2 seconds late, no more. They are never part of a decision.
- The splash goes only through `SplashGate`. Its sound is `web/brand/splash/splash.wav`, copied by `make assets` (`TrackPlayfulTest` compares the bytes). Listen to it before it ships ([testing.md](../../../../../../../../../docs/testing.md)).

## The route, the mode row and directions

- While `On my way` runs, FROM and TO are plain text with no chevron, and there is no flip button (`StopsRow`'s `held`).
- The route shows short names. TalkBack and the picker have the full ones.
- The line above FROM (`You · 0.6 mi away · 15 min walk`) uses the footnote's own minutes and the reading the leave time used, and never ticks. No dot, leg or line is a TalkBack stop of its own: FROM's button says it ([android.md](../../../../../../../../../docs/platforms/android.md#the-journey-line)).
- The `Getting there` row shows while `MainUiState.gettingThere` is set (location on and precise, the rule Settings uses too), and writes what Settings writes (`choosingGettingThere`) for the trip's FROM. Beside a saved place it shows without location (`PlaceModeRow`) ([mode-picker.md](../../../../../../../../../docs/design/mode-picker.md)).
- The directions button is a separate 48 dp target, and a tap stores nothing. Tests fake `MainActions.onDirections` and never open a real app ([android.md](../../../../../../../../../docs/platforms/android.md#directions-to-the-terminal)).

## Around the answer

- **Footnote:** the engine's. The app hands it only the operator's part, also in the engine's words (`operatorFootnote`), and the attribution in it is a link ([FootnoteText.kt](FootnoteText.kt)).
- **Advisory banners:** one on each view, above the panel or the list, with the header and description word for word, and never part of the answer ([android.md](../../../../../../../../../docs/platforms/android.md#advisory-banners)).
- **Parking and lot bars:** only where the manifest lists `parking`, and only for a rider who drives (`drivesTo`), from a saved place by that place's way alone. They never change an answer, a row or an alert ([flow](../../../../../../../../../docs/flows/parking.md)).
- **How full a boat usually is:** only where the manifest lists `busy`, on the main screen and the full timetable alone ([flow](../../../../../../../../../docs/flows/how-full.md)).
- **Live boats:** a report is never shown as live once `keepsReport` says it is too old (`LiveReturnTest`). The rows, groups and status pass `service/fixtures/live-map/rows.json` (`LiveRowsTest`).

## Accessibility

- A row that can't be tapped is plain text, never a disabled button.
- Don't mark a row `selected` when it must stay a button: Compose drops its click. Say it with `stateDescription`.
- Every screen sets a `paneTitle`. A control that opens another screen takes a `FocusRequester`, which `ReturnFocus` focuses on the way back, for a keyboard or a D-pad only.
- Spoken counts use plurals (`1 minute`).

More: [android.md](../../../../../../../../../docs/platforms/android.md#accessibility).

## Sharing a boat

- The picture is `BoatPicture`'s, over the 3D scene that `BayStage.picture` draws, or the boat's portrait without one ([flow](../../../../../../../../../docs/flows/share-a-boat.md)).
- It is handed over from `cacheDir/shared` through the `FileProvider`, which gives out nothing else.

## Licenses

A new library's license needs its text in `assets/licenses/`, a row in `LICENSES` ([LicenseEntry.kt](LicenseEntry.kt)), and a row in `THIRD_PARTY_NOTICES.md` and on the licenses page. Don't exclude license files from the package (`LicensesTest`).

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Folders with their own guide

- [bay](bay/AGENTS.md): The 3D map in Live boats, from the camera and the boats to reading the models

## Files, by the doc they follow

### [WhenBoat design](../../../../../../../../../docs/design/README.md)

- [MainScreen.kt](MainScreen.kt): Calm v3 main screen: masthead, route with the dashed ferry line, the sky answer panel with its track (the wave, the boats, the buoy and the pier:…

### [Setting both ends of the trip](../../../../../../../../../docs/design/arrive-by.md)

- [AddressField.kt](AddressField.kt): The address field over the pin's map: suggestions while the rider types, and a pick puts the pin there
- [Ends.kt](Ends.kt): The main screen's answer with both ends of the trip set: the plan from a saved place, or none, and the boat for a time to be there by
- [EndsController.kt](EndsController.kt): What the rider sets at both ends of the trip: kept in the device file, read by the main screen only, and the questions about its pins
- [EndsRoute.kt](EndsRoute.kt): WhenBoat's route block: the two stops, with where the rider leaves from above them, and where they go and by when below
- [EndsSheets.kt](EndsSheets.kt): The two sheets of docs/design/arrive-by.md "The sheets": `Leaving from`, where each tap counts at once, and `Arrive by`, a draft until `Done` with the answer…
- [PinMap.kt](PinMap.kt): The pin screen's map: the Live boats 2D map (BayMap.kt) with the terminal's marker and one pin
- [PinScreen.kt](PinScreen.kt): A pin on the Live boats 2D map: a tap, a drag or the arrow keys move it, and the card says how far it is from the ferry
- [RouteModel.kt](RouteModel.kt): Pure presentation model: (snapshot, settings, reminders, now) → what each screen shows
- [ScreenActions.kt](ScreenActions.kt): Inputs and callbacks for the stateless screen composables, kept apart so the screens can be rendered in tests and previews with fakes

### [The shared boat card](../../../../../../../../../docs/design/boat-card.md)

- [share/BoatPicture.kt](share/BoatPicture.kt): The picture a rider shares: the 3D scene, then the engine's words on the water

### [Components](../../../../../../../../../docs/design/components.md)

- [BoatOnWater.kt](BoatOnWater.kt): The boat, large, afloat on a still wave that runs edge to edge, over what is known of it
- [BusyPeople.kt](BusyPeople.kt): How full a boat usually is, drawn: people, the bike warning and the past trips
- [Components.kt](Components.kt): Calm v3 building blocks: icons, the mark, the wave with the boat, links, the flip button, the filled button, steppers and the fitted headline
- [JourneyRail.kt](JourneyRail.kt): The route's rail as a journey: a hollow FROM dot and a filled TO dot joined by the dashed ferry line in `sea`; with the engine's journey line, a dimmed You dot…
- [MainModel.kt](MainModel.kt): What the main screen shows, from the engine's answer down to the rows under it
- [MakerCard.kt](MakerCard.kt): Settings' card on who makes WhenBoat, with the author's photo
- [OpeningRow.kt](OpeningRow.kt): The row under the answer that opens on a tap: how full the boat is, parking
- [ParkingFill.kt](ParkingFill.kt): How full a lot is, drawn: the bar and the hour chart
- [ReminderSheet.kt](ReminderSheet.kt): The "Remind me to leave" sheet, with its boarding terminal, destination, sailing, access, margin and the resulting alert time
- [RowParts.kt](RowParts.kt): What a sailing row says and does for TalkBack, the bell beside a set reminder, and the row's words with its arrival
- [SailingTable.kt](SailingTable.kt): The timetable as a table, on the main screen and in the full timetable: Leave, Departs, Arrives and, when a listed row has one, Likely boat
- [SettingsScreen.kt](SettingsScreen.kt): Settings as plain Material 3 list rows: ink titles with an ink2 line under them, blue only as the tint of radios, switches and the odd icon
- [StopName.kt](StopName.kt): A stop's name on the main screen's route, with the drop-down arrow that says the stop opens a picker
- [TimetableModel.kt](TimetableModel.kt): What the full timetable shows for a route, one section for each date and one row for each boat
- [TimetableScreen.kt](TimetableScreen.kt): The full timetable: title, the short route, then one section per service date with every sailing as a row of the table (SailingTable.kt)

### [Directions to the terminal](../../../../../../../../../docs/design/directions.md)

- [DirectionsButton.kt](DirectionsButton.kt): The directions button on the main screen
- [DirectionsUi.kt](DirectionsUi.kt): Directions to the terminal: the main screen's one quiet button, for the FROM terminal of the trip on screen
- [OpenDirections.kt](OpenDirections.kt): A directions tap on Android: one tap, no chooser, nothing stored

### [WhenBoat miniatures](../../../../../../../../../docs/design/miniatures.md)

- [Fleet.kt](Fleet.kt): Which model and portrait a boat gets by its name

### [Getting there on the main screen (the mode row)](../../../../../../../../../docs/design/mode-picker.md)

- [LocationSheet.kt](LocationSheet.kt): `Turn on location`: why a greyed control needs it, how to allow it in Android's settings, and a custom time without it
- [TravelModeRow.kt](TravelModeRow.kt): The `Getting there` row on the main screen: four icon segments between the journey line and FROM (JourneyLead in JourneyRail.kt places them), one per choice in…

### [Motion and accessibility](../../../../../../../../../docs/design/motion-accessibility.md)

- [Moves.kt](Moves.kt): The small moves: what appears pops in, what goes away pops out, and what is left glides to its new place
- [Sideways.kt](Sideways.kt): How one page takes another's place, sideways
- [Splash.kt](Splash.kt): The splash a tapped boat or buoy makes (motion spec §17.1): very quiet, very short, at most once a second, and silent whenever the phone or the rider asked for…
- [TrackMotion.kt](TrackMotion.kt): The platform's motion signals for the answer panel's track (motion spec §7): Remove animations (animator duration scale 0) and Battery Saver, both watched…

### [Tokens](../../../../../../../../../docs/design/tokens.md)

- [Headlines.kt](Headlines.kt): The answer's large type: the huge number with its unit, and the one-line headline for every other state
- [theme/WhenBoatTheme.kt](theme/WhenBoatTheme.kt): THE single source of WhenBoat's look: the calm v3 "Sky panel" tokens from docs/design/tokens.md (colour, type, space, shape), applied to Material 3 so stock…

### [The track continuum (the stable rail)](../../../../../../../../../docs/design/track-continuum.md)

- [TrackAnimator.kt](TrackAnimator.kt): How the track moves: one GlyphAnim per boat and the buoy, taken from the engine's targets by the rules in TrackModel.kt
- [TrackDrawing.kt](TrackDrawing.kt): How the track is drawn (TrackFoot.kt lays it out, TrackAnimator.kt moves it): the wave, the boats from the mark's own paths, the lamp buoy, the pier and the…
- [TrackFoot.kt](TrackFoot.kt): The answer panel's foot: the stable rail
- [TrackModel.kt](TrackModel.kt): The answer panel's track as the main screen draws it: the stable rail
- [TrackPlayful.kt](TrackPlayful.kt): The tap on the rail: what a tap lands on, what it does to the caption and where the caption sits, where the accessibility elements go, and the tapped glyph's…
- [TrackRules.kt](TrackRules.kt): The view rules the three panels share for the answer panel's rail

### [Woodstock by WhenBoat](../../../../../../../../../docs/design/woodstock.md)

- [SettingsSections.kt](SettingsSections.kt): Settings building blocks that WhenBoat's screen and Woodstock's share

### [Advisories (owner-written banners)](../../../../../../../../../docs/domain/advisories.md)

- [AdvisoryBanner.kt](AdvisoryBanner.kt): The advisory banner and "Notices for this route": the existing Notice style, one banner per view directly above the answer panel (and above the timetable's…
- [AdvisoryController.kt](AdvisoryController.kt): The advisory banner for the screens: the current profile's cached list and dismissals, the ✕, and the fetch while a view is visible
- [AdvisoryModel.kt](AdvisoryModel.kt): Which advisory banner a view shows, from the cached GET /alerts list alone: :core selectAdvisories does the choosing

### [The commute model: where you are, where you're going and your time to the terminal](../../../../../../../../../docs/domain/commute-model.md)

- [CarryOverNote.kt](CarryOverNote.kt): The one-time note after the move from commutes: what was kept and what wasn't
- [JourneyModel.kt](JourneyModel.kt): The journey line in the main screen's model: `You · 0.6 mi away · 15 min walk` above FROM
- [TripController.kt](TripController.kt): The commute model on the main screen: which trip shows (the engine's chooseTrip, from the held terminal, the pick and the trip memory), the first-run ask and…
- [TripMemoryScreen.kt](TripMemoryScreen.kt): `Trips WhenBoat remembers`: the page Settings' row opens, in both products, as on iPhone
- [TripSettings.kt](TripSettings.kt): `Your timing` with the commute model: the pace, the buffer, how the rider gets there, their own time where there is no estimate, the location switch, and the…
- [TripSetup.kt](TripSetup.kt): The commute model's setup: the first-run ask, `Finding your terminal…`, and the terminal list that stands in when location can't choose
- [TripsInputs.kt](TripsInputs.kt): The commute model's route and plan: which pair a surface shows (the engine's trip on the main screen, the decision's leg on a widget) and the usual-time plan…

### [Route alerts: a notification when a route has a problem](../../../../../../../../../docs/domain/route-alerts.md)

- [RouteAlertsSection.kt](RouteAlertsSection.kt): Settings → Route alerts: the switch, off until the rider turns it on, and the routes it is about
- [RouteBell.kt](RouteBell.kt): The bell after TO's name: route alerts for the route on screen, filled while they are on

### [Travel time from where you are](../../../../../../../../../docs/domain/travel-time.md)

- [ExactAsk.kt](ExactAsk.kt): `Want more exact times?`: asked once, under the answer, so the answer doesn't move
- [FootnoteText.kt](FootnoteText.kt): The footnote with its links: the engine's segments joined by ` · `, where a segment with a URL (the `© OpenStreetMap contributors` attribution, shown with any…
- [HereController.kt](HereController.kt): Location for the visible app: the switch, the grant, one-shot fixes while the screen is visible, the hold following the route, the reminder sheet's default and…
- [HereModel.kt](HereModel.kt): Location in the main screen's model: which way the rider gets there, and the usual answer's `near`

### [The answer: when do I leave, and for which boat](../../../../../../../../../docs/flows/answer.md)

- [PickedBoat.kt](PickedBoat.kt): The boats the main screen's panel shows in place of the next one

### [The glance: widgets and other surfaces that can't tick](../../../../../../../../../docs/flows/glance.md)

- [WidgetUiState.kt](WidgetUiState.kt): What the home-screen widget says, in the engine's words for a surface that can't tick

### [How full the boat usually is](../../../../../../../../../docs/flows/how-full.md)

- [BusySection.kt](BusySection.kt): How full the panel's boat usually is, under the answer: the day first, so it reads as history, then the level, ten people and the numbers, with the past trips…

### [Live boats: where the boats are](../../../../../../../../../docs/flows/live-boats.md)

- [LiveBoatsScreen.kt](LiveBoatsScreen.kt): The Live boats tab: where the operator's boats are now (data/Vessels.kt), on the miniature Bay or the 2D map, with the list over it
- [LiveBoatsStatus.kt](LiveBoatsStatus.kt): The line under the Live boats title: how old the newest report is and when the next one is asked for, counted every second while live

### [Parking at the terminal](../../../../../../../../../docs/flows/parking.md)

- [ParkingLine.kt](ParkingLine.kt): The parking line under the answer: one line for a rider who drives to the terminal, its details on a tap

### [The reminder: a horn before it's time to go](../../../../../../../../../docs/flows/reminder.md)

- [ReminderSheetController.kt](ReminderSheetController.kt): The reminder sheet's state and what its buttons do, from setting the alert to the live countdown
- [ReminderSheetHost.kt](ReminderSheetHost.kt): The open reminder sheet, worked out again whenever the board, the plan, the alerts or a trip change under it (ReminderSheetController holds its state)

### [Share a boat: show someone where it is](../../../../../../../../../docs/flows/share-a-boat.md)

- [share/ShareBoat.kt](share/ShareBoat.kt): Shares a boat from Live boats as a picture, a caption and a link
- [share/ShareBoatSheet.kt](share/ShareBoatSheet.kt): `Share`, at the end of the boat's row

### [Helping improve WhenBoat: what a rider can share](../../../../../../../../../docs/flows/sharing.md)

- [SharingScreen.kt](SharingScreen.kt): `Help improve WhenBoat?`: the full screen with the three choices, its page of switches, and the same choices in Settings

### [The terminal picker](../../../../../../../../../docs/flows/terminal-picker.md)

- [QuietStyle.kt](QuietStyle.kt): The basemap's style in quiet colors for the terminal picker's map: land and water, with no names of its own until the streets show
- [RoutePicker.kt](RoutePicker.kt): The terminal picker: a sheet with a map of the ferry terminals and the list of their names
- [TerminalDots.kt](TerminalDots.kt): The dots, names and ferry lines over the terminal picker's map, and the rider's own dot, which is only ever drawn here
- [TerminalMap.kt](TerminalMap.kt): The terminal picker's map: the Live boats 2D basemap in quiet colors, under the dots of TerminalDots.kt
- [TerminalMapLayout.kt](TerminalMapLayout.kt): Where each dot and name goes on the terminal picker's map: which terminals share a dot, and what it is called

### [Timetable data: an answer with no signal](../../../../../../../../../docs/flows/timetable-data.md)

- [Online.kt](Online.kt): Whether the phone has a connection: as it is, then at each change

### [The first launch: what new riders see, and what an update shows](../../../../../../../../../docs/flows/welcome.md)

- [WelcomeClips.kt](WelcomeClips.kt): `You're all set`: what else the app can do, one drawn clip each
- [WelcomeHost.kt](WelcomeHost.kt): Puts the first launch and the sheet after an update in front of the main screen when it is their turn
- [WelcomeNews.kt](WelcomeNews.kt): The sheet after an update: one new thing, at the bottom of the main screen with the answer still in view above it
- [WelcomeScreens.kt](WelcomeScreens.kt): The first launch's screens after `Where are you leaving from?`: the ferries to pin, Woodstock's alerts, sharing and the clips, one at a time from the end side
- [YourFerries.kt](YourFerries.kt): `Your ferries`: the routes the rider pinned, at the top of the FROM picker

### [Localization](../../../../../../../../../docs/localization.md)

- [ChromeWords.kt](ChromeWords.kt): The app's own words that pure models (`*Model.kt`, `WidgetUiState.kt`) need, where there is no Context: never the engine's, which stay verbatim
- [DotSeparatedText.kt](DotSeparatedText.kt): Text whose parts are joined by ` · ` (Apple's WhenBoatUI DotSeparatedText; docs/localization.md, "Line breaks: only at a dot"): on one line when it fits…
- [TextLayout.kt](TextLayout.kt): Line-breaking help for the engine's text
- [TimeArticle.kt](TimeArticle.kt): The app's own words with a time in them, once their `%1$s` is filled

### [Android](../../../../../../../../../docs/platforms/android.md)

- [AppViewModel.kt](AppViewModel.kt): What the app's screens show and do, worked out from the timetable, the settings, the trip and the clock
- [LicenseEntry.kt](LicenseEntry.kt): Lists the open-source components in the app and shows each license in full
- [Navigation.kt](Navigation.kt): The app's screens, the stack Back walks, and what the open reminder sheet holds
- [ReturnFocus.kt](ReturnFocus.kt): Puts keyboard focus back on the control that opened a screen, when the rider returns from it
- [SettingsEditor.kt](SettingsEditor.kt): Saves each change the rider makes in Settings

### [Surface map: every place WhenBoat shows or speaks an answer](../../../../../../../../../docs/surfaces.md)

- [BayMap.kt](BayMap.kt): The 2D Live boats map, drawn by MapLibre (no Google Play services) over the API's own basemap, `/v1/basemap/` (a PMTiles extract of the Bay from OpenStreetMap…
- [SheetStop.kt](SheetStop.kt): Where the Live boats sheet rests over the map on a phone, and where a tap on its handle takes it

<!-- /files -->
