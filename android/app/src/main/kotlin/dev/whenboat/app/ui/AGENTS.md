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
