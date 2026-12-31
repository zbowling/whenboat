# Surface map: every place WhenBoat shows or speaks an answer

> Update this page in the same
> change that adds, moves or removes a surface. It covers what each surface
> shows, where its words come from, where its code and tests are, and how
> it differs from the others. Layouts and type sizes are in
> [design/surfaces.md](design/surfaces.md). The step-by-step recipe for a
> change is [guides/add-a-feature.md](guides/add-a-feature.md).

Path shorthand, used on this page only:

| Short | Repo path |
|---|---|
| `Kit/` | `apple/WhenBoatKit/Sources/WhenBoatKit/` (Swift engine, no UI) |
| `UI/` | `apple/WhenBoatKit/Sources/WhenBoatUI/` (tokens, shared SwiftUI views) |
| `KitTests/` | `apple/WhenBoatKit/Tests/WhenBoatKitTests/` |
| `core/` | `android/core/src/main/kotlin/dev/whenboat/core/engine/` (Kotlin engine) |
| `app/` | `android/app/src/main/kotlin/dev/whenboat/app/` |
| `appTest/` | `android/app/src/test/kotlin/dev/whenboat/app/` (WhenBoat flavor only) |
| `wsTest/` | `android/app/src/testWoodstock/kotlin/dev/whenboat/app/woodstock/` |
| `engine/` | `web/src/lib/engine/` (TypeScript engine, the reference) |
| `client/` | `web/src/lib/client/` (the board's runtime) |
| `fx/` | `service/fixtures/` (the golden fixtures, the spec) |

**WS** = Woodstock by WhenBoat, the water-shuttle variant
([design/woodstock.md](design/woodstock.md)).

## Rules every surface follows

These are the cross-surface rules. Each has a test that fails when a
surface breaks it. If you add a surface, put it in every row.

| Concern | Shown on | Never on | Guard |
|---|---|---|---|
| **Language** (engine `lang`, [localization.md](localization.md)) | The web board passes its language (browser match or Settings → Language) to every engine call, so the answer, rows, footnote, labels, reminder and advisory labels come from `service/fixtures/strings/<lang>.json`; its own words from `client/ui-strings.ts`. Advisory text stays verbatim in every language. | whenboat.com's hero clock passes its page's language (`site/lib/clock.ts`). Apple and Android read the same catalog: the Swift engine (`I18n.swift`, `EngineCatalog.swift`) and the Kotlin engine (`engine/I18n.kt`, `EngineCatalog.kt`) take `lang` on every function that words something, and the apps pass the language their chrome resolved to (Apple `EngineLanguage.current`; Android `currentEngineLanguage`, through `UiInputs.lang`, `rememberEngineLanguage()` and `AppGraph.engineLanguage()`). A remembered trip's list (Apple, Android, web) and the advisory list's route heard by TalkBack use the engine's words too. Nothing in a surface hard-codes an English joiner (` to `, ` at `, ` min`) in shown or spoken text, or a time's article (Spanish `la 1:00`, `las 5:20`): a translation says `{time|art}` and the engine's `fill` picks it ([localization.md](localization.md#app-and-page-chrome)). | `fx/l10n/` (`web/test/l10n.test.ts`, Swift `L10nFixtureTests`, Kotlin `L10nFixtureTest`), `web/test/ui-strings.test.ts`, `web/e2e/language.spec.ts`; Android `LocalizationTest`, `TripDayHeadingTest`, `LanguageChangeTest`, `AdvisoryTest.theRouteIsHeardInTheAppsLanguage`; Swift `TripMemoryTextTests`; `node service/fixtures/build.mjs --check` for the generated catalogs |
| **Countdown vs leave-by** | Counts down: the app, the watch app, the Live Activity's system timer, Android's live update chronometer, and the watch complications' system timer while a [watch countdown](#watch-countdown) runs. The Mac menu-bar label shows `12 min` under an hour. | Widgets, the Quick Settings tile and the complications without a watch countdown show the absolute `Leave 5:00`, never a countdown. | [design/surfaces.md](design/surfaces.md) rule; `fx/glance/` (`GlanceFixtureTests`, `GlanceFixtureTest`), Android `GlanceSurfacesTest` |
| **Boat progress (the track)** | The app's answer panel: iPhone, iPad, the Mac window and menu-bar popover, Android, both WhenBoat and WS, and the web board. The boarding caption is `Likely boarding` with the engine's warning glyph before it (`track.boarding.glyph`), no time, on all of them. Every one draws the track continuum ([design/track-continuum.md](design/track-continuum.md); `continuum` and `continuumLayout` in all three engines, `fx/track/continuum.json`): every sailing in its time place, a mode switch moves only the buoy and never a boat at any instant (crowding is by time alone; only your boat, old or new, may change how it is drawn on its own bow; in 1.1, build 6), a tap (and a resting pointer on the Mac and the web) shows the engine's caption under the wave and washes that sailing's row, and screen readers get the engine's group label and one button element per drawn glyph speaking its `marks` sentence. The panels still take `Likely boarding` and `panelSpoken` from `Engine.track`. The haptic and the splash are the apps' only. | Widgets, Live Activity, watch, Siri, the menu-bar label, Android's tile, live countdown and notifications (they keep the static wave). whenboat.com's hero clock has no track yet. Never a value or progress semantics, and never a word that implies tracking. | `TrackSourceChecks` (in `KitTests/TrackDrawingTests.swift`), `fx/track/` (`TrackContinuumTests`, `TrackContinuumViewTests`; Kotlin `TrackContinuumFixtureTest`, `TrackModelTest`, `TrackTapTest`; `web/test/track-continuum.test.ts`, `web/test/track-motion.test.ts`, `web/e2e/track.spec.ts`); the mode-switch rule is `fx/track/continuum.json` `invariance.sweeps`, run by every engine and every panel's tests |
| **Advisory banner** | The main screen (above the answer panel) and the full timetable's list, on both apps and the web board. | Widgets, Lock Screen, Live Activity, the Android countdown and tile, the watch and complications, the Mac menu bar (label and popover), notifications, intents. | [domain/advisories.md](domain/advisories.md#presentation); `AdvisoryModelTests`, Android `AdvisoryTest`, `web/e2e/advisory.spec.ts` |
| **Suspended boats** (`Suspended` for the countdown, rows marked `suspended`, [suspensions.md](domain/suspensions.md)) | Every answer and row on Apple, Android and the web board, WS included: the app screens, the full timetable, widgets, complications, the tile, the Mac menu bar, the watch app, Siri and Shortcuts, the `whenboat` CLI. A leave alert for a marked boat says it may not run. | What follows one chosen boat: the Live Activity, On my way, Android's live countdown, the watch countdown; and the choice of trip. | `fx/suspensions/` (`SuspensionFixtureTests`, `SuspensionFixtureTest`, `web/test/suspensions.test.ts`), Android `SuspendedScreenshotTest` |
| **Location** | The main screen and reminder sheet on iPhone, iPad and Android (both products), and the web board. The Live boats maps there, 3D and 2D, which open on the rider and their closest dock (from the last fix, else one of their own) and center on the rider when they tap `My location`. Background location only during a WhenBoat **On my way** trip the rider started. Walk, bike and drive are estimated (`Getting there`; bike from the travel table's bike layer, B1 to B11 in travel-time.md "Bike"); `Custom time` is the rider's own minutes. `Getting there` is in Settings and, on the main screens of iPhone, iPad, Android and the web board (both products), the mode row between the You line and FROM ([design/mode-picker.md](design/mode-picker.md)). Settings shows it only with location in use; the row also shows greyed with location off, and beside a saved place, there in the Mac window too ([components.md](design/components.md#getting-there-row-the-mode-row)). A fix counts only if it was taken after the ask (Android and Apple; the web's `maximumAge: 0`). The way of getting there is remembered **per terminal**: every surface reads the leg's FROM's way (`gettingThereFor`: its own, else the default), including the widgets', watch's and Live Activity's decision, and the row and Settings set the trip's FROM's only (pace/cases.json `gettingThereFor`). | The Mac, the watch, widgets, intents, the tile, shortcuts, the menu-bar label. Those plan with the typed trip (`TripSurface.state` / the trip decision). | `HereChecksTests`, `TripFileTests`, Android `HerePrivacyTest`, `HereTypedSurfacesTest`, `LiveTripSourceTest` |
| **No time to the terminal** (`Departs in 22 min`, [leave-time.md](domain/leave-time.md#no-time-to-the-terminal)) and the invitation to turn location on ([design/mode-picker.md](design/mode-picker.md#with-location-off)) | The answer: every surface of iPhone, iPad, the watch, Android and the web board, with location off and no time typed or learned; surfaces that can't tick say `Departs at 5:20`. The greyed ways (once FROM has a time; Woodstock always), the greyed `On my way` and the location sheet: the main screens of iPhone, iPad, Android and the web board. | The Mac, which has no location and keeps the default minutes. The sheet never opens by itself. | `fx/scenarios/untimed-*`, `fx/pace/` `untimed`; `LocationOffTests`, Android `LocationOffTest`, `web/e2e/untimed.spec.ts` |
| **Too far from here** (`Departs in 22 min`, footnote `Too far to walk from here`, [travel-time.md](domain/travel-time.md#too-far-from-here)) | The main screen on iPhone, iPad, Android (WhenBoat and WS) and the web board, near departure when FROM is out of the walk's or bike's reach: the location-off answer with no invitation to turn location on. No leave time, rows give the departure and the arrival and a tap shows that boat, the track rests, the directions button and `On my way` go, and the reminder sheet starts at the straight line. With location on and nothing to place the rider, the same answer reads `No estimate from here` and keeps `On my way`. Below it, the straight-line floor keeps every way's basis above what the distance allows. | The Mac and its menu bar (no location, so no flag), the web board's non-main surfaces, notifications and shortcuts: they keep the usual time. Widgets, complications, the watch, Siri, the Live Activity, the live countdown and the Android widget and tile never see the fix; they read the [too-far flag](domain/travel-time.md#the-too-far-flag) (a terminal, a way and a time, fresh for 10 minutes) instead: `Departs at 5:20` on widgets, complications and the tile, the app's answer on the watch and in Siri, and a countdown for that terminal and way ends. With location on, they also give no leave time near departure for a trip the app has never timed (`neverTimed`). | `too-far-*` and `unplaced-*` scenarios, pace `unplaced` and `neverTimed`, and travel `straight` in all three engines; `flag/cases.json` (`TooFarFlagFixtureTests`); pace `refixAt`, directions `hidden`; `web/test/too-far.test.ts`, `web/test/flag.test.ts`, Swift `TripHereTests.beyondTheWalkTableIsTooFarToWalk`, `TooFarFlagTests`, Android `JourneyModelTest.farAwayOnFootThereIsNoLeaveTimeAndNoDirections`, `TooFarFlagFixtureTest`, `TooFarFlagSurfacesTest`, `GlanceSurfacesTest.aFreshTooFarFlagEndsTheCountdownAndItStaysEnded`, goldens `widget_small_too_far`, `widget_medium_too_far` |
| **More exact times** (`Want more exact times?`, [travel-time.md](domain/travel-time.md#more-exact-times)) | The main screen's question and the Settings switch on iPhone, iPad, Android (WhenBoat and WS) and the web board. The narrowed estimate feeds every main-screen answer. | The Mac, the watch, widgets, the tile, Siri and a trip in the background never ask. | `fx/arrive/` (`exact`, `asks`); `ExactFixtureTests`, `HereExactTests`; `ExactTimesTest`, `HereExactTest`; `web/test/exact.test.ts`, `web/e2e/exact.spec.ts` |
| **Both ends of the trip** (`Set where you're leaving from`, `Set arrive by time`, `There about 8:52`, [design/arrive-by.md](design/arrive-by.md), [domain/arrive-by.md](domain/arrive-by.md)) | WhenBoat's main screen on iPhone, iPad, the Mac window, Android and the web board. | Widgets, the watch, Siri, the Live Activity, the tile, the live countdown and the menu bar stay on the next boat. WS. | `fx/arrive/`; `ArriveFixtureTests`, `TripEndsTests`, `PlaceRouterTests`, `PlaceSearchTests`, `EndsTests`; `ArriveFixtureTest`, `TripEndsTest`, `PlaceRouterTest`, `PlaceSearchTest`, `AddressFieldTest`, `EndsScreenTest`; `web/test/arrive.test.ts`, `web/test/ends.test.ts`, `web/test/router.test.ts`, `web/test/place-search.test.ts`, `web/e2e/ends.spec.ts` |
| **`Near you` in the terminal picker** ([commute-model.md](domain/commute-model.md#near-you-the-pickers-closest-terminals)) | The FROM picker on iPhone, iPad, Android and the web board, while location has placed the rider: never minutes or a distance. All three list the engine's `nearYou` rows (the hold's terminal or candidates, then the terminals within 30 minutes of the hold's fix by walk or drive, the quickest way there first, at most 4; no group when that is one terminal or every terminal the picker lists; each terminal is listed once and one row is selected: `Closest to me` while automatic with location on, else the FROM): Apple `TripPickerSheet` (`TerminalPickerView.swift`) through `HereController.nearYou(listed:)`, Android `RoutePicker` through `TripController.near` → `HereState.nearYou`, the web board's `terminal-sheet.ts` through `HereSession.nearYou`. The hold's fix is kept in memory beside the hold, never stored. The other terminals follow by area ([terminal-picker.md](flows/terminal-picker.md)). | The TO picker, WS (no FROM picker on either app: its switch), the Mac (no location), the watch's trip picker, widgets, intents. | `near/cases.json` `nearYou` (`web/test/commute-near.test.ts`, Swift `NearFixtureTests.nearYou`, Kotlin `NearFixtureTest`), `web/test/location.test.ts`, Swift `HereNearYouTests`, Kotlin `NearYouTest` and `TripAppTest` (the rows follow the hold's fix), `web/e2e/commute.spec.ts` (`Near you: …`), `RoutePickerTests.testNearYouListsTheClosestTerminalsFirst`, Android `AccessibilityTest.theRoutePickerSaysSelectedOnce`, `TripScreenshotTest.nearYouListsTheClosestTerminalsAtAlamedaCityHall` |
| **Journey line** (`You · 0.6 mi away · 15 min walk` above FROM, and the dots fading out after TO) | The main screen's route block: iPhone, iPad, Android, both WhenBoat and WS, and the web board; the line only with a fresh precise fix (the Mac window has none, so it draws the dots alone). | Widgets, Lock Screen, Live Activity, the watch and complications, the Mac menu bar (label and popover), the Android countdown and tile, notifications, intents. | `JourneyFixtureTests`, `JourneyWiringTests`, Android `JourneyFixtureTest`, `JourneyModelTest`, `web/test/journey.test.ts`, `web/e2e/journey.spec.ts` |
| **Directions to the terminal** ([design/directions.md](design/directions.md)) | One quiet glyph in the main screen's route block, ending the journey line while it shows (the whole line is the target), else after FROM's name: iPhone and iPad (WhenBoat and WS), the Mac window (Apple Maps only, never asks), Android (WhenBoat and WS) and the web board (a link). It routes to the FROM terminal's travel-table point in FROM's own way of getting there, as the mode row shows it (per terminal: FROM's own, else the default; Custom time, so transit, at a FROM reached the rider's own way; an unknown id walks); no point, no glyph. Ships in 1.1 (build 6). It never passes the rider's position. Every word is the engine's (`directions.*`). | The Mac menu-bar popover and label, widgets, Lock Screen, Live Activity and On my way, the watch and complications, Siri and intents, the Android countdown, tile and shortcuts, notifications, whenboat.com. | `fx/directions/` (`web/test/directions.test.ts`, Swift `DirectionsFixtureTests`, Kotlin `DirectionsFixtureTest`), Swift `DirectionsFlowTests` (with `DirectionsSourceChecks`), UI `DirectionsTests`, `WoodstockDirectionsTests`; Android `DirectionsTest`, `DirectionsScreenshotTest`, `WoodstockDirectionsTest`; `web/test/directions-ui.test.ts`, `web/e2e/directions.spec.ts` |
| **Arrivals** (`arrives 5:45`) | WhenBoat's main rows and full timetable (Apple, Android, web), and the departed row (`departed · arrives 5:00`). | WS, widgets, the watch, the Live Activity, intents, notifications, the menu-bar title. With no time to the terminal, the answer itself names the arrival (`5:20 ferry · arrives 5:45`), also on WS, the watch and in Siri; widgets, complications and the tile leave it out. | `ArrivalRowTests`, Android `ArrivalsModelTest` |
| **How full the boat usually is** (`Usually busier`, [how-full.md](flows/how-full.md)) | A section under the answer and people on each row of the main rows and full timetable, on the web board and WhenBoat for iPhone, iPad, Mac and Android, where the service has past counts. On the web the main rows leave it out while a time to be there is set. | WS, widgets, the watch, the Live Activity, the Mac's menu-bar popover (its answer and rows; the full timetable it opens has it), intents, notifications. | `busy/cases.json` in all three engines; `web/test/busy.test.ts`, `web/e2e/how-full.spec.ts`; `BusyModelTests.swift`, `BusyTests.swift`; `BusySectionTest.kt` |
| **Parking** (`Parking: $3 a day today`, [parking.md](flows/parking.md)) | A line under the answer on the web board and WhenBoat for iPhone, iPad, Mac and Android, with its details on a tap, and a small bar per boat on the full timetable where usual levels exist, for a rider who drives to a terminal with a listed lot. At Oakland the line names the garage that validates (`Park at 101 Washington St`). | WS, the answer, widgets, the watch, the Live Activity, the Mac menu bar and its popover (the full timetable it opens has the bars), intents, notifications. | `parking/cases.json` in all three engines; `web/test/parking-client.test.ts`, `web/e2e/parking.spec.ts`; Android `ParkingStoreTest`, `ParkingLineTest`, goldens `parking_*`; Apple `ParkingModelTests`, `ParkingTests` (UI), `AccessibilityAuditTests.testMainParking` |
| **Likely boat** (`likely the Argo, up to 400 people and 50 bikes`, [likely-boat.md](flows/likely-boat.md)) | A column of WhenBoat's main rows and full timetable (Apple, Android, web), when a listed sailing that runs has one. On the web the main rows leave it out while a time to be there is set. The answer panel (`Likely boat: Argo`), where a tap finds the boat in Live boats. | WS, the Mac's menu-bar window (its answer), widgets, the watch, the Live Activity, intents, notifications. | labels `boats` and `boatFinds` in all three engines; `LikelyBoatsTests`, `PanelBoatTests`, Android `LikelyBoatsTest` and `SoughtBoatTest`, `web/test/boats.test.ts`, `web/e2e/likely-boat.spec.ts`, `web/e2e/panel-boat.spec.ts` |
| **Shuttle-to-ferry connections** | The full timetable only, both products. | Everywhere else, including the answer and the main rows. | `TimetableConnectionTests.onlyTheTimetableShowsConnections`, `ConnectionsTest`, `web/test/timetable-connections.test.ts` |
| **Gate** (`Gate G`, [leave-time.md](domain/leave-time.md#the-gate)) | The answer panel's detail and spoken answer (Siri and the Shortcuts answers read it), WhenBoat's main rows and full timetable, On my way, the Live Activity and Android's live countdown. A Live boats line about reaching the terminal ends with the arrival gate ([live-boats.md](flows/live-boats.md#say-what-a-boat-is-doing)). | Widgets, complications, Android's tile, the menu-bar label, reminders and other notifications, and WS (its docks have no gates). | `fx/gates/` (`GateFixtureTests`, Kotlin `GateFixtureTest`, `web/test/gates.test.ts`), boards; `web/e2e/gate.spec.ts`, Android `GateRowsTest` |
| **Store rating prompt** ([flows/store-review.md](flows/store-review.md)) | The main screen of the iPhone, iPad, Mac App Store and Android apps, WhenBoat and WS: the system's own prompt. | The web board, widgets, the watch, the Mac menu bar and direct download, the Quest app, demo mode. | `review/cases.json` (`ReviewAskTests`, `ReviewAskFixtureTest`), `StoreReviewsTest` |
| **Age range** ([flows/age.md](flows/age.md)) | The iPhone, iPad, Mac App Store and Android apps, WhenBoat and WS: asked of the store at launch, only where it must share one. The system may show its own sheet; the apps show nothing. | The web board, widgets, the watch, the Mac direct download, the Quest app, demo mode. | `age/cases.json` (`AgeRuleTests`, `AgeRuleFixtureTest`), Android `AgeCheckTest` |
| **Demo marker** | Every surface that can show synthetic data: `Demo timetable` (app, watch, widget third line), `· Demo` (inline), `DEMO` (circular), `Demo · Leave by` or `Demo · Departs at` (watch corner; in a watch countdown `Demo · Leave here in`, then `Leave now · Demo`), `Demo` before the tile subtitle. | Production never serves synthetic data. | `ReminderAcceptanceTests` (demo marker), Android `ScreenshotTest` goldens |
| **Answer lines under the headline** (`text.notes`, `text.zoneNote`) | Panel surfaces show up to 3 notes then the zone note: iPhone, iPad, the Mac window and popover, WS iOS, the watch app and the Siri snippet (all through `AnswerText`), Android and WS Android (`AnswerText`, `MAX_NOTES = 3`). The web board shows every note (no cap), plus its own notices, then the zone note (`drawAnswer`). whenboat.com shows notes and zone note (`clockView`). Widgets and complications show the zone note **in place of** the next line (`zoneNote ?? next`). The reminder sheet shows the zone note only (Apple `ReminderSheet.swift`, Android `sheetZoneNote`). The Mac menu-bar label has it as a tooltip only. | The Live Activity and On my way, the Android countdown and tile, notifications. | Scenario runners `web/test/engine.test.ts`, `KitTests/FixtureTests.swift`, `android/core/src/test/kotlin/dev/whenboat/core/ScenarioFixtureTest.kt`; `web/site/test/clock.test.ts`, `web/site/e2e/support.ts`. The widget precedence is **not** pinned by a fixture (see the recipe's pitfalls). |
| **Boarding-line note in the footnote** (`boarding line may be long at this time`, [travel-time.md](domain/travel-time.md#driver-defaults-provisional)) | Wherever the footnote shows, except in the at-the-terminal answer: the app screens on Apple, Android and the web board, when the answer's sailing is in its terminal's line window (Alameda Seaplane, weekday departures 6:00–9:30), for every way of getting there. It never changes the answer, the rows, a reminder or the track. | Every surface without a footnote; Woodstock (no line windows). | labels `lineNote` and the `line-*` scenarios in all three engines; Swift `DriverDefaultsTests`, Android `DriverDefaultsTest`, `web/test/driver-defaults.test.ts` |
| **`Your usual` in the footnote** (and the journey line's leg, which follows it) | A learned usual time whose dates before today give the same number in the same mode (`pastDate`); else the same number as `{n} min to the terminal`. The app screens (Apple, Android, web) and every Android surface work it out from the trip memory with the clock's now on each render. Apple surfaces that read only the decision file (widgets, the watch, intents) take the decision leg's `pastDate`, dated at the leg's start (so tomorrow morning's leg counts today's looks): a leg still showing on a later day than its start keeps the plain words until the app writes the next decision. Words only; the minutes never lag. | Any surface for a number resting on today's looks alone. | `fx/pace/` (`usual`, `footnote`); `TripAnswerTests.yourUsualNeedsADateBeforeToday`, `TripAnswerTests.eachLegDatesTheMemoryAtItsStart`, Android `TripModelTest` (`yourUsualNeedsADateBeforeToday`, `aLegsLongerNumberIsNeverYourUsual`), `web/test/commute-answer.test.ts` |
| **Spoken text** | Every surface speaks the engine's `spoken` sentence (`Answer.spoken`, `spokenAnswer`, `spokenGlance`), never a re-read of the visible text. A panel that draws the track speaks `track.panelSpoken` instead: `Answer.spoken` with the boarding sentence inserted after the notes and before the zone note (`withSentence` in `engine/track.ts`, `Kit/Track.swift`, `core/Track.kt`). The web board puts the same sentence in a visually hidden note. A widget or a complication is one stop, `spokenGlance`'s lines: the title, the detail (then where the boat goes in `leave`, `leaveNow` and `untimed`), the zone note or else the next line, and `Demo timetable` with demo data. The flip button, the route and a large widget's rows stay their own stops. | — | scenario fixtures (`spoken`), `fx/track/` (`panelSpoken`), `fx/glance/` |
| **Refresh** | Every surface wakes at the engine's next text change (`nextTextChange`, `glanceNextChange`, `ClockState.nextRefresh`), which includes terminal-local midnight. | Nothing ticks every second. Countdowns outside the app are system timers. | `RefreshTests`, `fx/scenarios` `nextChange` |

## One place to change the answer's look on each platform

Most panel surfaces share one view, so change it there, not surface by
surface:

| Platform | Shared answer view | Used by |
|---|---|---|
| Apple | `AnswerText` in `UI/Components.swift` (headline, detail, next, `notes.prefix(3)`, zone note; its accessibility label is `spoken`). `ClockPanel` in `apple/WhenBoat/Views/ClockScreen.swift` wraps it with the track and the remind button. | iPhone and iPad (`ClockScreen`, `WideClockScreen`, both in `ClockScreen.swift`), the Mac window and popover, WS iOS (`WoodstockScreen` reuses `ClockPanel`), the watch app (`compact: true`, `WatchApp.swift`), the Siri `AnswerSnippet` (`compact: true`, `Intents/Snippets.swift`) |
| Apple (small moves) | `ClockMoves` in `apple/WhenBoat/Views/ClockRows.swift` lists the main screen's pieces | a new piece must be added there too, or it cuts in instead of popping |
| Apple (motion) | `AnswerShape` and `easesPanel` in `apple/WhenBoat/App/AppModel+Support.swift` list the lines the panel holds | a new line must be added there too, or the panel jumps instead of easing |
| Android | private `AnswerText` in `app/ui/MainScreen.kt` (`MAX_NOTES = 3`), inside `AnswerPanel` | WhenBoat main screen and WS (`WoodstockMainScreen.kt` calls `AnswerPanel`) |
| Web board | `drawAnswer` in `client/main.ts` | whenboat.app only |
| whenboat.com | `clockView` in `web/site/lib/clock.ts` copies each field by name | the hero clock |

Widgets, complications, the tile, the Live Activity, notifications and the
reminder sheet each pick fields themselves; see the "Answer lines" rule
above.

## Apple (iPhone, iPad, Mac, Watch)

Targets are in `apple/project.yml`: `WhenBoat` (iOS 18 and macOS 15, one
multiplatform target), `WhenBoatWidgets`, `WhenBoatWatch` (watchOS 11),
`WhenBoatWatchWidgets`, `Woodstock`, `WoodstockWidgets`, and the UI test
targets. The app's state is `AppModel` (`apple/WhenBoat/App/AppModel*.swift`).
Views render `ClockState` and `Answer`; they never compute.

### iPhone app (WhenBoat and WS)

- **Shows:** the route and trip caption, the journey line above FROM
  (`Kit/Journey.swift`, with a fresh precise fix only), the directions
  button ending it or after FROM's name (`UI/DirectionsButton.swift`,
  `Kit/DirectionsFlow.swift`, `Services/DirectionsOpener.swift`,
  `AppModel+Directions.swift`; the `Open directions in` sheet and Settings →
  Your timing → `Directions open in`; docs/design/directions.md), the answer panel (headline,
  detail, next line, up to 3 notes, zone note), the track, the next rows, the departed
  row, the footnote, the advisory banner. A tapped row's boat
  ([leave-time.md](domain/leave-time.md#a-picked-sailing)). While On my way runs,
  the route is the trip's and can't be changed
  ([While a trip runs](domain/commute-model.md#while-a-trip-runs)). Sheets: full timetable, reminder
  sheet, notices, settings, first-run setup and the trip picker. The tabs and
  [Live boats](#live-boats-and-the-tabs-every-app) have a section of their own.
- **Engine:** `ClockState.make` / `ClockState.tripLocated` (`Kit/ClockState.swift`,
  `Kit/TripSurface.swift`), `TripChooser.choose` through `TripVisit`,
  `ClockState.rows` (`Engine.rows`), `departedRow`, `footnote` /
  `footnoteSpoken`, `track(now:)`, `nextRefresh(now:track:)`,
  `Advisories.select`, `Labels.dateLine`, `Connections.timetable`,
  `ReminderPlanner.plan`, `sheetAccessMinutes`, `Labels.alternative`,
  `TripMemoryText`, `Pace` labels.
- **Code:** `apple/WhenBoat/App/WhenBoatApp.swift` (`RootView` picks
  `ClockScreen` on compact width), `apple/WhenBoat/Views/ClockScreen.swift`
  (`ClockScreen`, `WideClockScreen`, `ClockPanel`), `GettingThereRow.swift` (the
  mode row, drawn by `UI/TravelModeRow.swift`), `TimetableView.swift`, `ReminderSheet.swift`, `SettingsView.swift`,
  `TimingSettingsSection.swift`, `TripSetupView.swift`, `NoticesView.swift`, `LanguageSection.swift`
  (Settings → Language: the system's per-app language; chrome strings in each target's
  `Localizable.xcstrings`, [platforms/apple.md](platforms/apple.md#language-and-localized-chrome));
  `AppModel+Trip.swift`, `+Location`, `+Notices`, `+Live`, `+Background`,
  `+Support` (`AnswerShape` / `easesPanel`); `UI/Components.swift`
  (`AnswerText`), `UI/Track*.swift`,
  `UI/Rows.swift`. Location: `apple/WhenBoat/Services/CoreLocationProvider.swift`
  (the only CoreLocation import) behind `Kit/HereController*.swift`.
- **Tests:** `KitTests/FixtureTests.swift` (scenarios), `TripAnswerTests`,
  `TripWiringTests`, `TripParityTests`, `HereChecksTests`, `ArrivalRowTests`,
  `TrackTests`, `TrackedTextTests`, `LayoutTests`; UI tests in
  `apple/WhenBoatUITests/` (`ReminderAcceptanceTests`, `LocationTests`,
  `RoutePickerTests`, `TrackTests`, `DirectionsTests`) and
  `apple/WoodstockUITests/` (`WoodstockDirectionsTests`);
  `DirectionsFlowTests`.
  Documentary screenshots: `docs/screenshots/ios/`, `docs/screenshots/woodstock/ios/`
  (Apple has no pixel goldens).
- **WS differs:** `apple/Woodstock/Views/WoodstockScreen.swift` (two halves
  `Towards Oakland` / `Towards Alameda`, `FixedPair.Way`; the panel is
  WhenBoat's `ClockPanel`), Harbor-night
  palette, dock labels from `apple/Woodstock/Shared/Woodstock.swift`, no
  arrivals (`SailingRowData.showsArrivals`), no On my way, no URL scheme,
  only its two Siri shortcuts (below), no watch. The engine runs through `TripScene.make(…, only:)`
  and `TripSurface.state(…, only: .waterShuttle)`; with no shuttle data it
  shows the empty state.

### iPad app

Same target and model. `RootView` uses `WideClockScreen` (one centered column, in
`apple/WhenBoat/Views/ClockScreen.swift`) on regular width; keyboard commands `WhenBoatCommands` (⌘R refresh, ⌘D or Space switch
direction, ⌘T full timetable). `Full timetable` opens the timetable in a
sheet, on the answer's boat, and it follows the next boat until the rider scrolls (the web's rule;
`UI/TimetableCentering.swift`, `TimetableCenteringTests`, UI
`TimetableScrollTests`, `apple/scripts/timetable-screenshots.sh`); the Mac
window's does the same, a Mac wheel counting as the rider's. Location works
as on iPhone, and so does the mode row. Screenshots:
`docs/screenshots/ipad/`. WS on iPad: same as its iPhone app.

### Mac: window, menu-bar popover, menu-bar label

- **Window:** `WideClockScreen`, hidden from the Dock unless "Show in Dock"
  (`apple/WhenBoat/Mac/MacActivation.swift`). Settings open in their own
  window, and [Live boats](#live-boats-and-the-tabs-every-app) is its second
  tab. The directions button follows FROM's name (no journey line on
  the Mac) and opens Apple Maps, never asking.
- **Popover:** `MenuBarPopover` = `ClockScreen(inPopover: true)`, 340 pt,
  with the track; no splash sound in the popover.
- **Label:** `MenuBarLabel` in `apple/WhenBoat/Mac/MenuBar.swift`: the mark
  plus `ClockState.compactTitle` (`12 min`, `Leave 5:00`, `Leave now`);
  accessibility label `answer.spoken`, tooltip `text.zoneNote`. Static, no
  track.
- **Other:** `Mac/MenuBarContextMenu.swift` (right-click menu),
  `Mac/WindowVisibility.swift` (drives realtime and advisory polling).
- **Parity:** no location on the Mac, ever, so the mode row shows only beside a
  saved place. No advisory banner in the
  popover or label, and no directions button in either. Only `docs/screenshots/mac/menu-bar-popover.png` has
  been captured (agents can't capture the Mac screen).

### Apple Watch app

- **Shows:** the short route, the answer (44 pt number with its unit), the
  detail, next line, up to 3 notes and the zone note (the shared
  `AnswerText`), a `WaveFoot` without the boat, `Demo timetable`. With no trip
  known (`TripSurface.known`, after the watch's own choice), `Pick your
  terminal`, a button that opens the trip picker. `Getting the timetable…` is
  only for a watch with no timetable.
- **Engine:** `TripSurface.state` (or `demoState`), `UI` `AnswerText(compact)`.
- **Too far:** the phone sends the [too-far flag](domain/travel-time.md#the-too-far-flag) with the decision (`WatchBridge`); the watch keeps it in `too-far-flag.json` and passes it to `WatchTrip.state`, so the app shows the app's too-far answer while it is fresh.
- **Code:** `apple/WhenBoatWatch/WatchApp.swift` (`WatchModel`,
  `WatchClockView`); its own `SyncEngine`, realtime and
  `apple/WhenBoatWatch/Timetable/` bundled snapshot. It asks for the alerts list
  itself, while active and in its background refresh, for
  [suspended boats](domain/suspensions.md). Settings and the trip
  decision arrive from the phone over WatchConnectivity
  (`apple/WhenBoat/Services/WatchBridge.swift`).
- **The watch's own choice:** a swap button in the top corner and a trip
  picker behind the route (`Use iPhone's trip`, `Your trips`, `Leaving
  from`, `Going to`; `apple/WhenBoatWatch/WatchTripPicker.swift`). The
  choice (`Kit/WatchTrip.swift`, `WatchChoice`) stays on the watch, shows
  no caption (the engine's for a pick), and ends when the phone sends a new
  trip or the phone's own timeline comes round to it; the complications
  follow it (`WatchTrip.decision`). The text keeps the system's side
  margins.
- **Tests:** `TripFileTests` (reads only the decision file),
  `WatchTripTests`, `TrackSourceChecks`; UI `WhenBoatWatchUITests`
  (`WatchTripPickerTests`, `apple/scripts/watch-picker-screenshots.sh`);
  screenshot `docs/screenshots/watch/app.png`.
- **Parity:** no reminders (the [watch countdown](#watch-countdown) is the watch's own alert), advisory banner, track or rows. WhenBoat only.

### Watch complications and Smart Stack

- **Shows:** widget kind `WhenBoatLeave` in `accessoryRectangular`
  (the boat and `Leave 5:00`, `5:20 ferry · Alameda Seaplane`, next line or
  zone note), `accessoryInline` (`ferry.fill` and `Leave 5:00 · 5:20
  ferry`), `accessoryCircular` (the boat over `LEAVE` over `5:00`),
  `accessoryCorner` (`5:00` with `ferry.fill` and `Leave by`). With no time to
  the terminal: `DEPARTS` over `5:20`, and `5:20` with `Departs at`. In a state
  with neither time: the boat alone, and the symbol with the title as its
  label. The boat is
  the WhenBoat mark in one color (`AccessoryBoat`); inline and corner labels
  draw only symbols and text, so they use the `ferry.fill` symbol.
- **Engine and code:** the same `apple/Shared/Widgets/WhenBoatWidget.swift`,
  `WidgetParts.swift` and `LeaveTimeline.swift` (`LeaveProvider`) as the
  phone widgets, compiled into `WhenBoatWatchWidgets` (the iOS-only parts
  sit under `#if os(iOS)`).
- **Smart Stack (watch and iOS):** no `WidgetRelevance` or configuration
  intent. `LeaveEntry.relevance` in `LeaveTimeline.swift` scores
  `120 − minutes` in the `leave`, `leaveNow` and `untimed` states, and 120
  while a watch countdown runs.
- **Tests:** `GlanceTests`, `GlanceFixtureTests` (`fx/glance/`).

### Watch countdown

- **Shows:** a tap on any WhenBoat complication (`whenboat://countdown`,
  only while the answer is a leave time and no countdown runs) or `Start
  countdown` under the watch app's answer follows the answer's boat. Every
  complication then counts down with the system timer: rectangular is the
  boat and `Leave here in 12:34` over `5:20 ferry · Alameda Seaplane` (a lead
  too long for the line, as in Tagalog, sits over the timer), circular a
  ring draining from the start to leave-by with the boat and `12:34` inside,
  corner `12:34` under `Leave here in`, inline `Leave here in 12:34 · 5:20 ferry`.
  From leave-by until the boat leaves they say `Leave now`, then the usual
  `Leave 5:00` comes back. On a demo timetable each keeps its marker, and
  circular says `DEMO` in place of the boat. The app shows the confirmation (`Boat horn set
  for 4:52 PM`) and `Stop countdown`. A fresh [too-far flag](domain/travel-time.md#the-too-far-flag)
  for the countdown's FROM and the way the settings give for it ends it,
  whatever trip is on screen (`WatchCountdown.tooFar`), and the
  complications show the usual answer while the flag is fresh.
- **Alert:** one local notification with the leave alert's title and body,
  5 minutes before leave-by as every leave alert is. watchOS gives a third-party notification only the system
  sound, so in the background it is the chime and the haptic; with the app
  on screen the horn (`horn.caf`) plays through the speaker with the
  notification haptic.
- **Engine:** `WatchCountdown` (WhenBoatKit): `start` plans it as a leave
  alert without location (`ReminderPlanner.plan` with
  `typedAccessMinutes`), `reconciled` runs `ReminderPlanner.reconcile` on
  every recompute (only earlier; the boat leaving, at its fresh earlier
  estimate if there is one, a cancellation or a
  sailing gone from a verified timetable ends it; missing data keeps it),
  and `words` gives `live.leaveIn`, `answer.leaveNow`, the ferry and the
  confirmation.
- **Code:** `WatchModel.startCountdown`, `stopCountdown` and
  `CountdownControl` (`apple/WhenBoatWatch/WatchApp.swift`),
  `WatchCountdownAlert.swift`; the faces are
  `apple/Shared/Widgets/WatchCountdownFace.swift`, and
  `LeaveProvider.counting` adds the leave-by and departure entries. The
  countdown is kept in the watch's App Group defaults
  (`WatchCountdownStore`) and never sent to the phone.
- **Tests:** `WatchCountdownTests`.

### iOS and macOS widgets (Home Screen, Lock Screen, desktop, Notification Center)

- **Shows:** the absolute leave-by time, the ferry, the destination and,
  as the third line, the zone note or else the next option
  (`zoneNote ?? next`); the large size adds four rows with `Labels.rowDay`. With
  no time to the terminal, `Departs at 5:20` over the destination. In any other
  state, the headline over the engine's detail. See
  [design/surfaces.md](design/surfaces.md#widgets-iphone-ipad-mac-widgetkit-and-android-remoteviews)
  for each size.
- **Families:** iOS `systemSmall`, `systemMedium`, `systemLarge` (iPad
  only), `accessoryRectangular`, `accessoryInline`, `accessoryCircular`;
  macOS `systemSmall`, `systemMedium`, `systemLarge`.
- **Engine:** `TripSurface.state` (decision file only, never trip memory
  or location), the glance lines (`Answer.absoluteTitle`, `.ferry`,
  `glanceDetail`, `glanceThird` and `spokenGlance` in `Kit/Glance.swift`, pinned
  by `fx/glance/`), `glanceNextChange`. `LeaveProvider` precomputes an
  entry at each change (that instant, the decision's next leg, the too-far
  flag's end, a row leaving the list) whenever a line or a row reads
  differently, and installs 10 bundled days if the store is empty. With no
  decision, pending migration or seed it shows `Pick your terminal` / `Tap to
  choose where you catch the boat`. With no timetable at all it shows `No
  timetable yet` / `Open the app to download it`.
- **Too far:** `LeaveProvider` reads the [too-far flag](domain/travel-time.md#the-too-far-flag) (`TripFiles.tooFarFlag`) and passes it to `TripSurface.state`. While it is fresh for the leg's FROM and the way the settings give for it, the answer is the untimed one: the title is `Departs at 5:20`, with no leave time. An entry is added where the flag stops counting.
- **Interactive:** the medium and large widgets have a flip button,
  `SwitchDirectionIntent` (`apple/Shared/App/SharedIntents.swift`) via
  `TripSurface.flipped`.
- **Code:** `apple/Shared/Widgets/WhenBoatWidget.swift` (`WhenBoatLeaveWidget`,
  `WhenBoatWidgetBundle`), `WidgetParts.swift`, `LeaveTimeline.swift`.
- **Tests:** `GlanceTests`, `TripFileTests`; UI `SurfaceScreenshots.swift`
  (`testAddWidget`, `testFlipWidget`, `testHomeScreen`) with
  `TEST_RUNNER_WB_SCREENSHOTS=1`.
- **WS:** `apple/WoodstockWidgets/WoodstockWidget.swift` (kind
  `WoodstockLeave`, same `LeaveProvider` with the fixed pair, same iOS
  families). No flip button (`SharedIntents.swift` isn't compiled into it).
  UI test `apple/WoodstockUITests/LockScreenWidget.swift`.

### Control (Control Center, Lock Screen, Action button)

- **Shows:** a button, "Remind me for the next boat"; the result is the
  planner's confirmation (`Boat horn set for 5:00 PM`). When the answer has no
  leave time (`untimed`), it opens the app on that boat's reminder sheet and sets
  nothing. With no trip known it sets nothing either
  ([domain/siri.md](domain/siri.md#reminders)).
- **Code:** `apple/Shared/Widgets/RemindControl.swift`
  (`RemindNextBoatControl`, kind `com.whenboat.app.remind-next-boat`) →
  `RemindMeToLeaveIntent` (a `LiveActivityIntent` that runs in the app
  process) → `ReminderPlanner.plan`, `ReminderScheduler.arm`,
  `LiveActivities.show`.
- **Tests:** `SurfaceScreenshots.testControl`, `testTapSystemButton`.
- **Parity:** WhenBoat only. Assigning it to the Action button is a system
  feature of controls; it hasn't been tried (not checked).

### Live Activity and Dynamic Island (and On my way)

- **Shows:** the Lock Screen view, the compact, minimal and expanded
  island, and a stale fallback. The countdown is the system timer
  (`Text.leaveTimer`). On my way adds `You have 14 min`, `On track for`,
  `Might make`, `Can't walk to … in time`, then `Departs in`
  ([domain/live-activity.md](domain/live-activity.md)).
- **Engine:** `LiveContent.make` (`Kit/Live.swift`, `LiveMake.swift`,
  `LiveEngine.swift`, `LiveWords.swift`, `LiveCountdown.swift`,
  `LiveTrip.swift`), carried as `LiveActivityState` (under 4 KB) through
  `LiveActivityRun.action` (`Kit/LiveActivityRun.swift`). Pinned by
  `fx/live/cases.json`.
- **Too far:** `LiveActivities.reconcile` ends a countdown (not an On my way trip) while the [too-far flag](domain/travel-time.md#the-too-far-flag) is fresh for its FROM and way (`LiveActivityRun.endsForTooFar`); the alert stays armed and the activity isn't started again.
- **Code:** views `apple/Shared/Widgets/CatchLiveActivity.swift`;
  attributes `apple/Shared/App/LiveActivityAttributes.swift`; control
  `apple/Shared/App/LiveActivities.swift` (local only, `pushType: nil`).
  On my way: `apple/WhenBoat/App/LiveTripController.swift`,
  `AppModel+Live.swift` (`LeaveAlertCategory`), location through
  `CLBackgroundActivitySession` in `CoreLocationProvider` (`#if !WOODSTOCK`),
  checked by `LiveTripGate.check` (`Kit/LiveTripRun.swift`) at most every
  20 s; buttons `apple/Shared/Widgets/LiveButton.swift`, `Stop` on every countdown and trip through
  `StopTripIntent` (`apple/Shared/App/LiveTripIntents.swift`).
- **Starts:** from the reminder sheet (arming, or Show on Lock Screen), the
  control or `RemindMeToLeaveIntent`, for a boat within 8 hours. With several
  alerts, one countdown shows
  ([One countdown at a time](domain/live-activity.md#one-countdown-at-a-time)).
  On my way starts only when the rider taps the answer panel button, the reminder
  sheet button or the leave alert action. Links only navigate.
- **While On my way runs,** the main screen keeps the trip's FROM and TO. Another
  trip opened from outside shows for a moment, with `Back to my trip`.
- **Colors:** one `LivePalette` per presentation (WhenBoatUI), never a
  `WB.*` token; the Lock Screen paints its own ground; the island, Always-On
  and the watch draw the dark set ([domain/live-activity.md "Colors"](domain/live-activity.md#colors)).
- **Tests:** `LiveFixtureTests`, `LiveActivityRunTests`, `LivePaletteTests`,
  `HereChecksTests.everyPresentationHasAStaleBranch`,
  `HereChecksTests.noURLOrIntentStartsATrip`; UI `LiveActivityScreens.swift`;
  `apple/scripts/live-activity-screenshots.sh`.
- **WS:** compiled into `WoodstockWidgets`, with the link
  `apple/Woodstock/Views/WoodstockLockScreenLink.swift`, but **off**:
  `LiveFeatures.woodstockCountdown = false` (`Kit/LiveTripRun.swift`).
  No On my way in WS.

### After an On my way trip (iPhone and iPad, WhenBoat only)

- **Shows:** `Did you make the 7:30 ferry?`, with `Made it` and `Missed it`,
  5 minutes after the boat leaves, and `Remember to pay for parking` for a
  rider who drove on a day it costs ([flows/trip-check.md](flows/trip-check.md)).
- **Engine:** `TripCheck.make` (`Kit/TripCheck.swift`), its lot from
  `Parking.tripLot` (`Kit/ParkingModel.swift`). Pinned by
  `fx/trip-check/cases.json`.
- **Code:** `apple/WhenBoat/App/TripCheckAlert.swift`, followed from
  `AppModel.liveActivitiesChanged`; answers through `NotificationRouter`.
- **Tests:** `TripCheckFixtureTests`, `ParkingModelTests`. Not yet run in a simulator or on a
  device.

### Siri, App Shortcuts, App Intents, Spotlight

- **Shows / speaks (phase 1, [domain/siri.md](domain/siri.md)):** every
  sentence is the engine's `Voice` as `IntentDialog(full:supporting:)`:
  `When to leave` (the route line, then the answer; snippet `AnswerSnippet`,
  the shared `AnswerText` in compact form), `Next ferries` (three rows
  heard; with one terminal, `Voice.terminalChoice` picks the other end and
  adds `Boats from … also go to …`), `Remind me to leave` (`Voice.reminded`,
  only after the OS accepted it), `Cancel my boat alert`
  (`Voice.cancelChoice`, confirmed first), `Switch direction`;
  the sentence of `Voice.needsTimetable` in the same `IntentSnippet` when there
  is nothing to answer from. `Remind me to
  leave` opens the app on the boat's reminder sheet when the answer has no leave
  time. With no trip known, every phrase that names no terminal says
  `Voice.pickTerminal`.
- **Engine:** `Kit/Voice.swift` and `Kit/IntentAnswers.swift` over
  `TripSurface.state`, offline, no location or trip memory; the [too-far flag](domain/travel-time.md#the-too-far-flag), when fresh, makes `When to leave` say when the boat departs, with no leave time (`IntentAnswers.Inputs.tooFarFlag`). Pinned by
  `fx/siri/cases.json`; Kotlin (`core/Voice.kt`) and TypeScript
  (`engine/voice.ts`) pass the same cases, though only Apple speaks them.
- **Code:** `apple/WhenBoat/Intents/WhenToLeaveIntent.swift`
  (`WhenToLeaveIntent`, `NextFerriesIntent`, `CancelReminderIntent`,
  `WhenBoatShortcuts`: 5 App Shortcuts),
  `Intents/Entities.swift` (`TerminalEntity`, an `IndexedEntity`;
  `OpenTerminalIntent`; `TerminalIndex`, the Spotlight terminals),
  `Intents/Snippets.swift`; shared `apple/Shared/App/SharedIntents.swift`
  (`SwitchDirectionIntent`, `RemindMeToLeaveIntent`, `SailingEntity`) and
  `apple/Shared/App/IntentSupport.swift` (`IntentContext`,
  `ReminderActions`, no intent types).
- **Spotlight:** terminals only (`TerminalIndex.update`, names only, never
  in demo mode); `SailingEntity` is never indexed.
- **Tests:** `VoiceFixtureTests`, `IntentAnswersTests`,
  `AppShortcutsTests`, `TripFileTests`; UI `SiriTests`,
  `WoodstockSiriTests`; detail in
  [platforms/apple.md](platforms/apple.md#app-intents-siri-shortcuts-spotlight-controls).
- **WS:** two shortcuts of its own (`Woodstock/Intents/WoodstockIntents.swift`):
  `When's the next shuttle` (`Voice.shuttle`, spoken only) and `Remind me
  for the next shuttle` (asks which way). No controls or Spotlight.
- **Parity:** Android's nearest equivalents are the app shortcuts;
  AppFunctions are not built.

### Notifications and reminders (the horn)

- **Shows:** the leave alert (`.timeSensitive`, sound `horn.caf`), with
  the `On my way` action (`LeaveAlertCategory`); removal notices for a
  cancelled boat, saved until the rider dismisses them or
  [they end](domain/leave-time.md#reconcile-new-data-for-an-armed-reminder),
  and on iPhone and iPad also a silent notification when the app is closed; the
  confirmation line in the app.
- **Engine:** `ReminderPlanner.plan`, `.reconcile` (incl. a renamed trip's
  re-key), `.deliver`, `.confirmationHolds` (`Kit/Reminders.swift`);
  storage `Kit/SavedReminders.swift`, `Kit/ReminderQueue.swift`.
- **Retired:** the commute heads-up. Nothing schedules one;
  `ReminderScheduler.removeRetiredHeadsUps` clears any request an earlier
  build left pending (`RetiredHeadsUp`, `Kit/HeadsUp.swift`).
- **Code:** `apple/Shared/App/ReminderScheduler.swift`; arming, removing and
  reconciling `apple/WhenBoat/App/AppModel+Notices.swift`; foreground delivery
  `NotificationRouter` → `AppModel.presentation`; background refresh
  `AppModel+Background.swift` (BGAppRefresh fetches the alerts,
  reconciles and reloads widgets); horn preview `apple/WhenBoat/Services/HornPreview.swift`.
- **Tests:** `ReminderTests`, `ReconcileTests`, `DeliverTests`,
  `ReminderConfirmationTests`, `RenamedTripTests`, `SavedRemindersTests`,
  `ReminderQueueTests`; UI `ReminderAcceptanceTests`, `LeaveAlertTapTests`
  (a tap and `On my way`, with the app in front, in the background and ended) and
  `apple/scripts/reminder-acceptance.sh`.
- **WS:** the same reminders and horn; no On my way action. The
  reminder's words (the sheet's alert card, the notification body, a moved
  alert's notice) name the docks as the sheet's From and To rows do
  (`Alameda Landing → Jack London Square`): every `ReminderPlanner.plan`,
  `.reconcile` and `.deliver` call plans on `board.named(…)` with
  `AppConfig.terminalLabels` (Woodstock's dock labels, empty in WhenBoat).
  Guarded by `WoodstockTests.theReminderWordsNameTheDocks`,
  `WoodstockTests.everyReminderIsPlannedOnTheNamedBoard` and
  `WoodstockFlowTests.testLeaveAlertWithTheHorn`. The Live Activity is off
  in WS (`LiveFeatures.woodstockCountdown = false`), so it shows no names.

### Links

`whenboat://` (WhenBoat only), handled in `apple/WhenBoat/App/AppModel+Support.swift`:
`board`, `commute` / `trip`, `sailing/<id>`, `remind/<id>`. A `board`,
`sailing` or `remind` link is [a pick](domain/commute-model.md#a-manual-pick).
One that names a terminal, or a pair, the timetable doesn't serve is ignored: the trip on
screen stays and no sheet opens. No link starts On my way.

`https://whenboat.app/boat/{boat}` opens Live boats on
[a shared boat](flows/share-a-boat.md#open-the-link) (WhenBoat on iPhone and
iPad, `openShared` in `AppModel+Boats.swift`). It is the one https link the app
reads.

### The first launch, the sheet after an update and Your ferries (iPhone, iPad, Mac; WhenBoat and WS)

- **Shows:** the screens after `Where are you leaving from?`, one sheet
  under the answer after an update, and the pinned routes at the top of the
  [terminal picker](flows/terminal-picker.md) ([flows/welcome.md](flows/welcome.md)). They never
  change an answer; a tap on a pinned route is a pick.
- **Engine:** `WelcomeState`, `WelcomeOffer`, `YourFerries`
  (`Kit/Welcome.swift`). Every word is a `welcome.*` engine string.
- **Code:** `App/AppModel+Welcome.swift`, `Views/WelcomeView.swift`,
  `WelcomeNews.swift`, `WelcomeClips.swift`, `YourFerriesSection.swift`,
  `TripSetupView.swift` (`SetupCover`).
- **Tests:** `welcome/cases.json` (`WelcomeTests`), `WelcomeUITests`.
- **WS differs:** its one route's alerts in place of the ferries; no pins,
  no clips.

### Route alerts (iPhone, iPad, App Store Mac app; WhenBoat and WS)

- **Shows:** Settings → `Route alerts` (off by default; WS has only the
  switch), the bell after TO's name on the main screen, and the operator's or WhenBoat's alert as a notification
  ([domain/route-alerts.md](domain/route-alerts.md)). It never changes an
  answer.
- **Engine:** `RouteAlerts` (`Kit/RouteAlerts.swift`); registration
  `RouteAlertsModel`. The title is the app's `route_alert.*` string, equal
  to the engine's banner label.
- **Code:** `apple/WhenBoat/Views/RouteAlertsSection.swift`,
  `WhenBoatUI/RouteBell.swift`,
  `App/AppModel+RouteAlerts.swift`, `Services/RemotePush.swift`; taps
  through `NotificationRouter`.
- **Tests:** `RouteAlertFixtureTests`, `RouteAlertsModelTests`.

## Android (phone)

Two flavors of one app: `whenboat` (`com.whenboat.app`) and `woodstock`
(`com.whenboat.woodstock`). Shared code asks `Variant.current`
(`app/Variant.kt`); each flavor's `variant/VariantUi.kt` supplies the
screens. Pure view models (`*Model.kt`, `WidgetUiState.kt`) feed Compose.
Roborazzi goldens: `android/app/src/test/screenshots/` and
`android/app/src/testWoodstock/screenshots/`.

### Main screen

- **Shows:** as the iPhone app: caption, the journey line above FROM
  (`JourneyModel.kt`), the directions button ending it or beside FROM's
  name (`DirectionsButton.kt`, `DirectionsUi.kt`, `OpenDirections.kt`;
  docs/design/directions.md), the `Getting there` row between the journey line and FROM
  (`TravelModeRow.kt`, [when](design/components.md#getting-there-row-the-mode-row)),
  answer panel (headline, detail,
  next, up to 3 notes, zone note; the private `AnswerText` in
  `MainScreen.kt`), track, rows, departed row, footnote, advisory banner.
  While On my way runs, the route is the trip's and can't be changed
  ([While a trip runs](domain/commute-model.md#while-a-trip-runs)).
  The tabs and [Live boats](#live-boats-and-the-tabs-every-app) have a section
  of their own.
- **Engine:** `core/Answer.kt` (`computeAnswer`, `evaluate`,
  `nextTextChange`), `AnswerParts.kt` (`Answer.rows`, `footnote`,
  `departedRow`), `Footnote.kt`, `Labels.kt`, `Trip.kt` / `TripDecision.kt` /
  `TripMemory.kt` (`chooseTrip`, `pickTrip`, `setupState`,
  `tripAnnouncement`), `Here.kt` / `Near.kt` / `Pace*.kt`, `Track.kt`,
  `Advisory.kt` (`selectAdvisories`), `Board.kt` (`operatorAlerts`,
  `locationApplies`), `Speech.kt`.
- **Code:** `app/MainActivity.kt`, `app/ui/MainScreen.kt`, `MainModel.kt`,
  `RouteModel.kt`, `RoutePicker.kt` (the FROM and TO pickers), `TerminalMap.kt` and `TerminalDots.kt` (its map), `RowParts.kt`,
  `Headlines.kt`, `FootnoteText.kt`, `TravelModeRow.kt`, `OpeningRow.kt`,
  `CarryOverNote.kt` (the one-time note after the update from saved
  commutes), `AppViewModel.kt`, `TripController.kt`, `TripSetup.kt`,
  `HereController.kt`, `HereModel.kt`, `Track*.kt`, `AdvisoryBanner.kt`; `app/trips/`,
  `app/here/` (`LocationSource.kt` is the only file that sees
  `android.location.Location`), `app/data/Advisories.kt`.
- **Tests:** `appTest/ModelTest.kt`, `AppViewModelTest`, `ScreenshotTest`
  (`main_*`), `ArrivalsModelTest`, `Trip*Test`, `TravelModeRowTest`, `Here*Test`, `Track*Test`,
  `AdvisoryTest`, `TwoOperator*Test`, `AccessibilityTest`.
- **WS differs:** `android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockMainScreen.kt`
  (direction switch, dock labels, `woodstockUiState`; the panel is
  WhenBoat's `AnswerPanel`; the `Getting there` row in the dock route,
  its `Time to` titled with the dock label), no arrivals, no
  rows or remind on the Monday no-service day. Tests `wsTest/WoodstockModelTest`,
  `WoodstockScreenshotTest`, `WoodstockHere*Test`, `WoodstockTripTest`.

### Full timetable

- **Engine:** `computeAnswer(dayBoard).rows`, `dateLine`, `dayLabel`,
  `connections`, `connectionsNote`.
- **Rows read as the main screen's:** on the main screen's own pair,
  `timetableUiState(…, main)` takes that screen's plan (a pace from here
  included) and its `here`, so a boat location calls `leave now · might
  make it` or `can't walk there in time` says so in the timetable too, and
  is no tap target there either. This matches Apple, whose
  timetable lists the main screen's own `ClockState`, and the web board,
  whose timetable takes the answer's own rows. Any other pair uses the typed
  plan without location.
- **Code:** `app/ui/TimetableScreen.kt`, `TimetableModel.kt`;
  `app/data/RegionPack.kt` (the rules, from the region pack).
- **Tests:** `TimetableReviewTest`, `ConnectionsTest`,
  `ConnectionScreenshotTest`,
  `HereModelTest.theTimetableReadsTheMainScreensRowsWithItsLocation`; WS
  `WoodstockConnectionsTest`, `WoodstockTimetableHereTest`.

### Reminder sheet

- **Shows:** `Remind me to leave`, the access stepper, alternatives, the
  cannot line, `Show on Lock Screen`, `On my way` (WhenBoat only).
- **Engine:** `planReminder`, `sheetAccessMinutes`, `sheetCannotLine`,
  `alternativeLabel`, `liveContent`.
- **Zone note:** the sheet shows the answer's zone note only, through
  `sheetZoneNote` (`app/ui/ScreenActions.kt`, called from
  `app/ui/ReminderSheetHost.kt`); Apple's sheet does the same in `ReminderSheet.swift`.
- **Travel stepper label:** iPhone's words on both platforms, and neither
  names the way: WhenBoat `Travel to the terminal` (`Trayecto a la
  terminal`, `前往碼頭`), Woodstock `Time to {dock}` with the From row's
  dock label (`Time to Alameda Landing`; Android's `time_to_dock`). Apple
  `ReminderSheet.swift` (`labels[s.from.id]`); Android `variantTravelLabel`
  in each flavor's `variant/VariantUi.kt`. Tests: `StepperUnitTest`,
  `AccessibilityTest`, WS `WoodstockSheetLabelTest`; goldens
  `reminder_sheet*`.
- **Code:** `app/ui/ReminderSheet.kt`, `ReminderSheetController.kt` (WS
  countdown gated by `LiveFeatures.WOODSTOCK_COUNTDOWN` in
  `app/live/LiveTripMode.kt`).
- **WS names:** the alert card and the notification it arms name the docks
  as the From and To rows do (`Alameda Landing → Jack London Square`):
  `ReminderSheet.kt` and `ReminderManager` (arm, reconcile, delivery) plan
  on `variantNamedBoard(board)`, the board with the dock labels as its
  terminals' short names (identity in WhenBoat). The countdown is off in WS,
  so the live update shows no names.
- **Tests:** `HereReminderTest`, `LiveOfferNotificationsTest`; goldens
  `reminder_sheet*`; WS `WoodstockReminderNamesTest`,
  `WoodstockModelTest.theReminderWordsNameTheDocks`.

### Settings and setup

- **Shows (commute model):** `Your timing` with `Getting there` (walk,
  bike, drive or a custom time; the same choice as the main screen's
  row, shown only while location is in use; remembered per terminal,
  so it is the trip's FROM's, named in one line `From {terminal}`), the
  pace and Arrive early; the first run's terminals by name; the Leaving
  from picker's `Near you` rows (`TripController.near` →
  `HereState.nearYou` → :core `nearYou`, at most 4, quickest way there first;
  `TripWorld.nearTerminals` maps them to terminals).
- **Code:** `app/ui/SettingsScreen.kt`, `SettingsSections.kt`,
  `SettingsEditor.kt`, `TripSettings.kt`, `TripMemoryScreen.kt` (the
  page `Trips WhenBoat remembers` opens), `TripSetup.kt`; storage
  `app/settings/` (schema 11; `tripModel` is true in every stored file, new
  or migrated).
- **Engine:** `operatorRanges` (About); the pace and trip-memory words
  from `core/PaceText.kt` and `TripMemory.kt`.
- **Tests:** `SettingsMigrationTest`, `LicensesTest`, `RouteCountsOffTest`,
  `TerminalOrderTest` (`Near you`), `BikeTripTest`; WS
  `WoodstockSettingsScreen.kt`, `WoodstockLicensesTest`, `WoodstockTripTest`.

### Home-screen widget (small 2×2 and medium)

- **Shows:** `Leave 5:00`, `5:20 ferry`, the destination, the next option
  or the zone note; never a countdown, advisory, arrival or connection. With
  no time to the terminal, `Departs at 5:20` over the destination. In any other
  state, the headline over the engine's detail.
- **Engine:** `glanceText`, `glanceNextChange`, `spokenGlance`,
  `answer.text.next` / `zoneNote`, through `widgetUiState` in
  `app/ui/WidgetUiState.kt`. Follows the trip decision, never in-memory
  location.
- **Too far:** `widgetUiState` reads the [too-far flag](domain/travel-time.md#the-too-far-flag) (`TripsInputs.tooFarFlag`, kept by `TripStore`) and, while it is fresh for the route's FROM and the way settings give for it, sets `plan.tooFar`: the answer is the untimed one (`Departs at 5:20`, no leave time), and `nextUpdate` includes where the flag stops counting. The app writes the flag (`AppGraph.syncTooFarFlag`). Woodstock's widget does the same for its dock.
- **Code:** `app/widget/Widget.kt` (`WidgetUpdater`, `LeaveWidgetProvider`;
  no polling, redraw at `nextUpdate` with an exact alarm when allowed plus
  a 10-minute backup); `res/layout/widget_{small,medium,preview}.xml`,
  `res/xml/leave_widget_info.xml`, `res/xml-v31/leave_widget_info.xml`.
- **Tests:** `ScreenshotTest` goldens `widget_*`, `WidgetHeadlineColourTest`,
  `WidgetNumberClipTest`, `WidgetRouteGapTest`, `GlanceSurfacesTest`.
- **App-side strings (not engine; keep in sync with Apple by hand):**
  `Pick your terminal`, `Tap to choose where you catch the boat`,
  `No timetable yet`, `Open the app to download it`, the
  ` to {destination}` join, `Demo timetable`.
- **WS:** `woodstockWidgetUiState` in `WoodstockWidget.kt` (`Towards
  Oakland`, dock labels, always dark). Goldens in `testWoodstock`.

### Quick Settings tile (WhenBoat only)

- **Shows:** label = glance title (`Leave 5:00`), subtitle `5:20 ferry`;
  active only while an alert is armed for that sailing; tap opens the
  reminder sheet. While the [too-far flag](domain/travel-time.md#the-too-far-flag) is fresh the label is `Departs at 5:20`, with no leave time. The subtitle stays `5:20 ferry` there, and is the engine's detail in any other state.
- **Code:** `app/tile/LeaveTileService.kt`, `tileUiState` in
  `app/ui/WidgetUiState.kt`; while the main screen leaves by an estimate from
  here, the tap opens the sheet for `remindTarget`'s sailing
  (`HereController.remindChoice`).
- **Tests:** `GlanceSurfacesTest`.

### App shortcuts (WhenBoat only)

- **Shows:** `Your trip`, `Your way back`, `Remind me for the next boat`
  (ids `morning`, `evening`, `remind_next`).
- **Code:** `android/app/src/main/res/xml/shortcuts.xml` (hard-coded
  `targetPackage="com.whenboat.app"`), `app/shortcuts/Shortcuts.kt`
  (`linkForFeature`, Assistant `OPEN_APP_FEATURE`).
- **Tests:** `GlanceSurfacesTest` (package matches `applicationId`),
  `DeepLinkTest`.
- **Not built:** AppFunctions ([platforms/android.md](platforms/android.md)).

### Live countdown / Live Update

- **Shows:** `Leave by 5:00 · 5:20 ferry`, the route, a system chronometer
  to leave-by; on Android 16 a `ProgressStyle` route line and a promoted
  status-bar chip; on 10 to 15 the same notification without the style.
- **Engine:** `liveContent` (`core/Live.kt`), `liveUpdateStartsAt`
  (`core/GlanceText.kt`).
- **Too far:** `LiveUpdate.refresh` ends a countdown (not an On my way trip) while the [too-far flag](domain/travel-time.md#the-too-far-flag) is fresh for its FROM and way, as `LiveUpdate.end` does: the alert stays armed and the countdown isn't started again for that boat.
- **Code:** `app/reminders/LiveUpdate.kt`, `LiveNotification.kt`
  (`LiveNotification.parts`), `LiveSession.kt`.
- **Starts:** when an alert is set, or 3 hours before leave-by; or Show on Lock
  Screen. With several alerts, one countdown shows, picked as on iOS
  ([One countdown at a time](domain/live-activity.md#one-countdown-at-a-time)).
  The lead differs from iOS (8 hours before the boat).
- **Tests:** `LiveNotificationTest`, `LiveNotificationScreenshotTest`
  (`live_*`), `GlanceSurfacesTest`; WS `WoodstockLiveTest`.
- **WS:** built but off (`WOODSTOCK_COUNTDOWN = false`); the WS manifest
  also removes `POST_PROMOTED_NOTIFICATIONS`.

### On my way trip notification (WhenBoat only)

- **Shows:** the same words as the iOS Live Activity trip (`liveContent`).
- **The main screen** keeps the trip's FROM and TO until it ends. A link, a
  shortcut or an alert for another trip opens over it and never ends it.
- **Code:** `app/live/LiveTrips.kt` (trip in memory), `TripGate.kt`,
  `TripService.kt` (`location` foreground service, `START_NOT_STICKY`),
  `TripReceiver.kt`, `LiveTripMode.kt`; the non-exported `.OnMyWay`
  activity alias for the notification action.
- **Starts:** only from a tap in the visible app (the answer panel, the
  reminder sheet or the alert action), never from a link, tile, widget or worker.
- **Tests:** `appTest/live/` (`LiveTripTest`, `LiveTripSourceTest`,
  `LiveTripModeTest`, `LiveTripDriveBandTest`, `TripGateTest`); goldens
  `live_trip_*`. Not yet run on a device or emulator.

### Reminders and the horn

- **Engine:** `planReminder`, `reminderKey`, `reconcile` (with re-key),
  `deliver` (`core/Reminder.kt`).
- **Code:** `app/reminders/ReminderManager.kt` (confirmation only after
  AlarmManager accepts), `ReminderModels.kt`, `ReminderStore.kt`,
  `Receivers.kt` (boot, time, time zone, package replaced, exact-alarm
  permission), `Channels.kt`. Channels `leave_alerts` (horn),
  `leave_alerts_quiet`, `leave_countdown`, `on_my_way`, `after_trip`, and
  `route_alerts` and `route_alerts_quiet` once the rider turns route alerts on.
  Each is created once and kept, so the rider's own changes to it stay. The
  retired `heads_up` is deleted. Horn
  `res/raw/whenboat_horn.wav` (generated by `make assets`).
- **Tests:** `ReminderManagerTest`, `ReminderRekeyTest`, `AppGraphTest`.
- **Retired:** the commute heads-up. Nothing schedules one;
  `app/reminders/HeadsUp.kt` cancels an alarm an earlier build left; its
  notification goes with the deleted channel.

### After an On my way trip (WhenBoat only)

- **Shows:** `Did you make the 7:30 ferry?`, with `Made it` and `Missed it`,
  5 minutes after the boat leaves, and `Remember to pay for parking` for a
  rider who drove, when the saved parking document says that day costs
  ([flows/trip-check.md](flows/trip-check.md)).
- **Engine:** `tripCheck` (`core/TripCheck.kt`), `parkingCosts`. Pinned by
  `fx/trip-check/cases.json`.
- **Code:** `app/live/TripChecks.kt` (an inexact alarm that carries its own
  words), set by `LiveTrips.kt`, shown by `TripReceiver.kt`; channel
  `after_trip`.
- **Tests:** `TripChecksTest`; golden `live_after_trip`. Not yet run on a
  device or emulator.

### The first launch, the sheet after an update and Your ferries

- **Shows:** as on Apple. The quest flavor has no route alerts, so there it
  only pins.
- **Engine:** `core/Welcome.kt`.
- **Code:** `app/welcome/Welcome.kt`, `ui/WelcomeHost.kt`,
  `WelcomeScreens.kt`, `WelcomeClips.kt`, `WelcomeNews.kt`, `YourFerries.kt`.
- **Tests:** `WelcomeFixtureTest`, `WelcomeTest`, `WelcomeScreenTest`
  (goldens `welcome_*`), `wsTest/WoodstockWelcomeTest`.

### Route alerts (not on the quest flavor)

- **Shows:** as on Apple. Channels `route_alerts` and `route_alerts_quiet`,
  created with the first alert.
- **Engine:** `core/RouteAlerts.kt`.
- **Code:** `app/push/` (`RouteAlerts`, `RouteAlertStore`,
  `RouteAlertWorker`, `RouteAlertNotification`), `PushService.kt` in
  `src/phone` (Firebase) and `src/quest` (none), `ui/RouteAlertsSection.kt`,
  `ui/RouteBell.kt` (the bell after TO's name).
- **Tests:** `RouteAlertFixtureTest`, `RouteAlertsTest`, `EndsScreenTest`,
  `RouteAlertsSectionTest`, `HerePrivacyTest`.

### Links

`ui/Navigation.kt` `DeepLink.parse`: `board?from&to`, `sailing/{id}`,
`commute/{evening|morning}`, `remind?sailing`, and a shared boat's
`https://whenboat.app/boat/{boat}`, the one verified App Link
(`service/test/unit/config.test.ts`). A link that names a terminal, or a pair,
the timetable doesn't serve is ignored, as on Apple. WS has no link scheme.

### What the WS flavor removes

`android/app/src/woodstock/AndroidManifest.xml` removes the `whenboat://`
filter, the shortcuts, the tile, On my way (`TripService`, `TripReceiver`,
`.OnMyWay`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`) and
`POST_PROMOTED_NOTIFICATIONS`. `wsTest/WoodstockSurfacesTest` checks the
merged manifest.

### Meta Horizon OS panel (the quest flavor)

WhenBoat's main screen, timetable, sheet, settings and reminders as a 2D
panel on Quest headsets and Meta VR Glasses, from the same code.
`android/app/src/quest/AndroidManifest.xml` removes the tile, the widget,
On my way and `POST_PROMOTED_NOTIFICATIONS`; `Variant.onMyWay` is false.
The full timetable opens in the same panel, as on a phone.
`testQuest/.../QuestSurfacesTest` checks the merged manifest, that On my
way is off and that leave alerts stay; the layout is checked by hand on Meta
Spatial Simulator ([design/horizon-os.md](design/horizon-os.md)).

The [Quest debug tabletop](design/studies/bay/README.md) shows reported
positions and a selected model. It never computes a departure answer.
The release panel, mobile apps, Woodstock apps and web keep their own
surfaces. Only the Quest study uses the immersive runtime.

Its Live boats tab has the 2D map only, with the
[miniatures](design/miniatures.md) and the people and bikes in its rows.

## Live boats and the tabs (every app)

### Tabs

WhenBoat and Woodstock have three tabs on iPhone, iPad and Android: `Next
boat`, `Live boats` and `Settings` (`AppModel.MainTab`, `MainTabBar`).
Settings has no gear or sheet there, and ⌘, opens the tab on an iPad.
Woodstock's second tab reads `Live boat`.
Reset goes back to `Next boat`, where the first run shows. On Android,
Back on another tab returns to `Next boat`. The Mac has two tabs and its
own Settings window; its popover and the web board keep the gear.

### Live boats

What the list says, how a boat is picked and followed, and the code behind
each step: [flows/live-boats.md](flows/live-boats.md). The board's tab is
under [Departure board](#departure-board-whenboatapp).

WhenBoat (iPhone, iPad, Mac, Android) and Woodstock open Live boats in the
[miniature Bay](design/studies/bay/README.md#on-iphone-ipad-mac-and-android)
when live reports arrive (`BayView` and `BayTable`; `BayTests`,
`BaySceneTest`, `BayHandsTest`). 2D is the MapKit or MapLibre map, which
also takes over when the Bay can't be drawn. Both use one report, one poll
and the same list. On a phone the list is a sheet: drag its handle or
title to resize it, and it rests at a fifth, 42 % or 80 % of the
tab's height (`SheetStop`; `SheetStopTests`, `SheetStopTest`,
`LiveBoatsTests`). A tap on the handle opens it or takes it back to part
open. Moving the map docks it low, scrolling the list opens it, and
picking a boat docks it part open. The map stays framed above the
part-open sheet, so it never shifts as the sheet moves. On
iPhone the sheet runs on under the tab bar at every size.

Boats glide steadily between reports unless Reduce Motion
(Remove animations), Wave motion off or, on Android, Battery Saver says
not to. The status line counts the report's age up and the next request
down every second (`LiveBoatsStatus`; `VesselsTests`, `LiveBoatsTest`).
Its dot and text flash when a newer report lands, unless the same settings
say not to. The ✕ on the picked row, the row again, a tap on open water
and `Whole bay` (`Both docks` in Woodstock) unselect a boat, and so does
Escape on iPad and the Mac.
The Bay is one image to a screen reader, and the list has every
boat. Woodstock's opens on its two docks, and its one boat is the panel's
title, with a list only when a second boat is out
([woodstock.md](design/woodstock.md#live-boats); `WoodstockLiveBoatTest`).
With location on, both maps open on the rider and their closest dock
([where the map opens](design/studies/bay/README.md#where-the-map-opens);
`LiveOpeningTests`, `LiveOpeningFixtureTest`, `BayTests`, `BaySceneTest`).

On the 2D map a tap picks the nearest boat within 26 points, and a tap
farther from every boat unselects. A boat under way on a trip has its name
under it.

The 2D Live boats rows on iPhone, iPad, Mac, Android (including Woodstock
and the Quest panel) and the web board show [miniatures](design/miniatures.md).
Woodstock shows its own route's boat. The watch, widgets and alerts have
no Live boats list.
Each row says how many people and bikes the boat carries, and the picked
boat shows large, on the water, over its facts ([flow](flows/live-boats.md#say-what-the-boat-is)).
The illustration adds no spoken text and never determines trip status.

## Web

### Departure board (whenboat.app)

Live boats opens the [miniature Bay](design/studies/bay/README.md) when
live reports arrive. Choose 2D for MapLibre and exact geography.
Links with coordinates open in 2D. If the model fails, 2D takes over.
On the web, San Francisco, Alameda and Oakland gain [more detail](design/studies/bay/tiles/README.md) as
you zoom in (`bay-land.ts`).
With location on, both open on the rider and their closest dock
([where the map opens](design/studies/bay/README.md#where-the-map-opens);
`web/test/live-opening.test.ts`, `web/e2e/live-boats.spec.ts`).
Both views use one report, one poll and the same floating list. On a
phone it is the same sheet, dragged by its handle (`live-sheet.ts`). In 3D,
a tap on a boat, its name on the map or its row centers it and adds a ring. With no boat
picked, an update leaves the camera in place. The 2D map picks and names boats
as [the apps' does](#live-boats). Returning to 2D keeps the original map and its zoom.
The status line counts the report's age up and the next request down every
second, and stays in view as the list scrolls (`drawStatus` in
`live-boats.ts`). Its dot flashes when a newer
report lands, unless reduced motion or Wave motion off says not to. A
screen reader hears only whether positions are live (`#live-heard`). The ✕ on the picked
row, the row again, a click on open water, Escape and `Whole bay` unselect
a boat. The 3D map follows the picked boat, and a pushpin keeps it there
([flow](flows/live-boats.md#follow-the-picked-boat)).

The parking lots at the ferry terminals fill and empty with the day, as
scenery ([flow](flows/parked-cars.md), `bay-lots.ts`, `web/test/lots.test.ts`).

The same 3D map has a page of its own, `/map/sf`: always daylight, without
boats (`bay-page.ts`, `web/e2e/map-page.spec.ts`). Its lots follow an ordinary
day, not the counts.

The picked row has `Share` beside its ✕: a picture of the boat on the 3D Bay,
a caption to edit and a link to it ([flow](flows/share-a-boat.md),
`web/e2e/share-boat.spec.ts`). The apps have it too: `ui/share/` on Android (`ShareBoatTest`), `ShareBoatView.swift`
and `BoatCard.swift` on Apple.

- **Shows:** the route and trip caption (`#caption-text`, `#from`, `#to`,
  `#flip`), the location ask card, the advisory banner (`#advisory`), the
  answer panel (`#answer`, `#headline`, `#detail`, `#next`, `#notes`), the
  track (`#sea`), rows with arrivals (`#rows`), the footnote (`#foot`,
  spoken `#foot-heard`), the journey line (`#you`, FROM heard through
  `#you-heard`), the mode row between it and FROM (`#modes`, `Getting there`
  as four glyphs (Walk, Bike, Drive, Custom time), with location in use, greyed
  with it off, or beside a saved place: `drawModes` in `client/main.ts`;
  [design/mode-picker.md](design/mode-picker.md)),
  the FROM picker's `Closest to me`, `Near you` (`HereSession.nearYou` →
  `nearYou`, at most 4) and every terminal by area, on a map and in a list ([terminal-picker.md](flows/terminal-picker.md)),
  the directions link (`#directions`, ending the journey line or after
  FROM's name, `drawDirections` in `client/journey-ui.ts`; Settings →
  Your timing → `Directions open in`; docs/design/directions.md),
  the full timetable (`#timetable`, with its own advisory
  and connections note; a sheet that `Full timetable` opens, which follows
  the next boat until the rider scrolls, `client/tt-scroll.ts`), share,
  settings, notices.
- **Notes:** `#notes` is composed by `drawAnswer` (`client/main.ts`):
  every engine note (no cap of 3, unlike the apps), then the board's own
  notices (`extraNotes`), then the track's boarding sentence as a visually
  hidden line, then the zone note.
- **Engine:** every module in `engine/`: `answer.ts` (`computeAnswer`,
  `nextTextChange`, `departedRow`, `footnotePlan`), `board.ts`, `trip.ts`,
  `commute.ts`, `near.ts`, `pace.ts`, `travel.ts`, `track.ts`, `labels.ts`,
  `advisory.ts`, `connections.ts`, `reminder.ts`, `time.ts`. It doesn't use
  `live.ts` (no Live Activity on the web) or the glance fixtures.
- **Code:** `web/src/components/Board.astro`, the board's static HTML, which
  `web/src/pages/index.astro` shows; its sheets and the mark
  `web/src/components/{SettingsDialog,ReminderSheet,NoticesSheet,LocationSheet,EndsSheets,ShareSheet,Mark}.astro`;
  `client/main.ts` (orchestration, one scheduler at `nextTextChange`),
  `client/rows-ui.ts` (the table's and the timetable's rows),
  `client/journey-ui.ts` (the journey line and the directions link),
  `client/notices-ui.ts` (the advisory banner and the notices sheet),
  `client/model.ts`, `sync.ts`, `cache.ts`, `snapshot.ts` (bundled
  fallback), `prefs.ts`, `trips.ts`, `route.ts` (a route's link: `from` and `to`
  only), `advisories.ts`, `location.ts`, `here.ts`, `here-session.ts`,
  `travel-table.ts`, `driver-defaults.ts`, `track-foot.ts`,
  `track-motion.ts`, `moves.ts`, `tt-scroll.ts`, `settings-ui.ts`, `directions-ui.ts`. Styles `web/src/styles/tokens.css`, `moves.css`.
- **Tests:** Vitest `web/test/*.test.ts` (engine against every fixture
  family it uses); Playwright `web/e2e/*.spec.ts`, one file per concern
  (`row-tap` also runs in the `webkit` project, a phone-sized mobile WebKit).
  Screenshots `docs/screenshots/web/`.
- **Language:** `client/i18n.ts` picks it (the browser's languages, or
  Settings → Display → Language kept in `localStorage` `wb:lang`), applies
  the `data-i18n` keys, the title and `<html lang>` without a reload, and
  every engine call gets `uiLang()`. The board's own words are
  `client/ui-strings.ts`, one table per language (`e2e/language.spec.ts`).
- **Parity:** no WS variant. No widgets, no Live Activity, no On my way.

### Board alerts ("Remind me to leave")

- **Shows:** the reminder sheet labelled "While this page is open", the
  armed line, the in-page alert with alternatives (over the map while Live
  boats is open), the horn
  (`web/public/sounds/horn.*`, captions `web/public/captions/horn.vtt`).
- **Engine:** `planReminder`, `reconcile`, `deliver`, `alternativesAfter`.
- **Code:** `client/alert.ts`, `client/reminder-ui.ts`,
  `web/src/components/ReminderSheet.astro`.
- **Parity (intentional):** works only while the page is open (one timer).
  A system notification only if the site already has permission; the board
  never asks for it.
- **Tests:** `web/e2e/alert.spec.ts`, `web/test/client.test.ts`.

### whenboat.com (marketing site)

- **Hero clock:** `web/site/components/clock/LeaveClock.tsx` (the only
  React island) through `web/site/lib/clock.ts`, which calls the web
  engine's `computeAnswer` and `operatorLine` on the bundled snapshot.
  Server-rendered at a pinned weekday labelled `Example: …`, then switched
  to the real clock (`web/site/lib/clock-provider.ts`). No track yet.
  `clockView` copies the answer's fields one by one (headline, detail,
  next, notes, zone note), so a new answer field has to be carried through
  `clockView`, `web/site/test/clock.test.ts` and `web/site/e2e/support.ts`.
  Tests `web/site/test/clock.test.ts`, `web/site/e2e/clock.spec.ts`.
- **Screenshots of the apps:** `web/site/components/{Device,Shot}.astro`
  import from `docs/screenshots/`; `web/site/e2e/screens.spec.ts` pins ten
  of them by hash (changing one runs the web checks).
- **Private beta sign-up** (not an answer surface): the form posts to
  `/api/beta`; Worker `web/site/worker/` (`beta.ts`, `store.ts` D1,
  `email.ts` the only sender, `message.ts`); schema
  `web/migrations/0001_beta_signups.sql`. Never joined with app data.
  Runbook [marketing/beta-signup.md](marketing/beta-signup.md). Tests
  `web/site/test/beta*.test.ts`, `web/site/e2e/beta.spec.ts`.
- **Beta links:** `web/site/components/BetaLinks.astro` (TestFlight for
  WhenBoat and Woodstock). Store links on whenboat.com:
  `web/site/lib/stores.ts` and `web/site/components/StoreBadges.astro`
  (Apple's and Google's badges in the page's language), words in each
  language's `site/i18n/strings/<lang>.ts` (`stores`), on every language's
  home page (both apps on both stores); on `whenboat.app/apps`:
  `web/src/data/store-links.json` (both stores set).

## Agents (AI assistants)

Detail: [platforms/agents.md](platforms/agents.md).

### `whenboat` CLI, agent skill and MCP server

- **Shows:** the answer (headline, detail, next, notes, zone note), the
  spoken sentence, up to four rows with their arrivals, the answer's among
  them, the arrive-by line and why a time can't be made (`arrive_by`),
  a day out with its boats back (`plan_day_trip`), a day's rows
  (`ferry_timetable`, with the engine's `dateLine`), the region's notices,
  a terminal's parking, advisories with their attribution, the footnote and
  links to the board and Live boats: as text, as JSON, and in the MCP Apps
  answer card, which can switch direction, minutes, boat and day.
- **Engine inputs:** the API's `/departures` board for the pair (or the
  bundled snapshot through `boardFromCache` when the CLI is offline),
  `/alerts`, `/parking`, a plan of the two typed numbers (browsing plan
  without them), an arrive-by time and minutes after the ferry,
  `lang`, `clock`, the asker's zone. No location, no trip memory, no
  commute model.
- **Code:** `web/agent/src/` (`core.ts`, `mcp.ts`, `ui.ts`, `worker.ts`,
  `cli.ts`); skill `web/agent/skills/whenboat/SKILL.md`; Worker config
  `web/wrangler.mcp.jsonc`.
- **Tests:** `web/test/agent.test.ts` (every location-free scenario and
  the arrive-by cases a question can express, word for word, the MCP protocol and tool annotations, the card).
- **Differs:** no track, no reminders, no directions, no `Near you`, no
  journey line; advisories are listed beside the answer, not a dismissable
  banner. The CLI's own help, errors and offline line are English only.

## Service (not a rider surface)

The API and ingest publish data; they never compute a rider's answer.

| Part | Code | Feeds which surfaces | Tests |
|---|---|---|---|
| API Worker `whenboat-api` | `service/src/api/app.ts`, `/vessels` and `/boats` `service/src/api/vessels.ts`, rate limit `service/src/api/limit.ts`, contract `service/contracts/openapi.yaml` | every client's sync: manifest, terminals, day files, realtime, `/alerts` | `service/test/unit/api.test.ts`, `service/test/workers/` |
| `/departures` (server board) | `service/src/lib/board.ts`, a copy of `engine/board.ts` | the `whenboat` CLI and the MCP server (the apps build boards locally) | `fx/boards/`, `fx/operators/` |
| `/alerts` + owner advisories | `service/src/lib/advisories.ts`, CLI `service/tools/advisory.ts` | the advisory banner on every app and the board | `fx/advisories/` `serve` |
| Ingest Worker `whenboat-ingest` | `service/src/ingest/` (realtime cron; the static import runs in `.github/workflows/ingest.yml`) | the published timetable | `service/test/unit/ingest.test.ts` |
| Operators and transcribed timetables | `service/src/regions/sfbay.ts` (each operator's source, terminals and `enabledIn`), `service/src/regions/transcribed/` (operators with no GTFS: their printed tables, built into a feed by `service/src/lib/transcription.ts` and `lib/gtfs/source.ts`) | every surface's terminals, boards and credits, through the published timetable and the bundled snapshot; nothing in a client names an operator | `operators.test.ts`, `transcription.test.ts`, `fx/operators/` |
| Bundled snapshot | `service/tools/bundle-snapshot.ts` → each app's bundle and `web/public/data/` | first launch and offline fallback everywhere | `service/test/unit/bundle.test.ts` |
| Travel table | `service/tools/travel-table.ts`, `service/src/lib/travel/` | the estimate from where you are | `fx/travel/`, `travel-files.test.ts` |

## Where engine words feed surfaces (quick index)

| Engine output | Swift | Kotlin | TypeScript | Fixture | Surfaces |
|---|---|---|---|---|---|
| Answer (headline, detail, next, notes, zone note, spoken) | `Engine.answer` | `computeAnswer` | `computeAnswer` | `scenarios/` | app panels (iPhone, iPad, Mac window and popover, Android, both WS apps), watch app, Siri snippet, menu-bar label (title; zone note as tooltip), board, whenboat.com, the CLI and the MCP server; widgets and complications (zone note or next line); reminder sheet (zone note) |
| Row words, departed row, footnote | `Engine.rows`, `departedRow`, footnote | `Answer.rows`, `departedRow`, `footnoteLine` | `rowStatus`, `departedRow`, `footnotePlan` | `scenarios/` | app, timetable, board |
| Glance lines (title, ferry, detail, next, spoken) and their next change | `absoluteTitle`, `ferry`, `glanceDetail`, `glanceThird`, `spokenGlance`, `glanceNextChange` (`Glance.swift`) | `glanceText`, `spokenGlance`, `glanceNextChange` | — | `glance/`, `l10n/` | widgets, complications, tile, Android countdown |
| Live content | `LiveContent.make` | `liveContent` | `liveContent` | `live/` | Live Activity, Android countdown, On my way |
| After a trip | `TripCheck.make` | `tripCheck` | `tripCheck` | `trip-check/` | the notification after On my way (iPhone, iPad, Android) |
| Track | `Engine.track` | `track` | `track` | `track/` | app panels, board |
| Trip choice and captions | `TripChooser.choose`, `TripSurface`, `WatchTrip` | `chooseTrip`, `tripCaption` | `chooseTrip`, `tripCaption` | `trip/`, `migration/` | app, widgets, watch (its own choice too), Siri, board |
| Siri, Shortcuts, Spotlight words | `Voice.*`, `IntentAnswers` | `Voice.kt` | `voice.ts` | `siri/` | Siri, Shortcuts, Spotlight (Apple only; WS's two shortcuts) |
| Reminders | `ReminderPlanner` | `planReminder`, `reconcile`, `deliver` | same names | `reminders/` | sheet, notifications, control, board alerts |
| Labels and operators | `Labels.*` | `Labels.kt` | `labels.ts` | `labels/`, `operators/` | timetable, sheet, footnote, About |
| Advisories | `Advisories.select` | `selectAdvisories` | `selectAdvisories` | `advisories/` | main screen and timetable only |
| Connections | `Connections.*` | `connections` | `connections` | `connections/` | timetable only |
| Suspended boats | `Suspension` (`Suspensions.swift`) | `readSuspensions`, `marked` | `readSuspensions`, `markSuspended` | `suspensions/` | every surface with an answer or a row |
| Time to be there, and saved places | `Arrive.swift` | `Arrive.kt` | `arrive.ts` | `arrive/` | main screen, timetable and board (WhenBoat only) |
| Parking lines | `Parking.swift` | `Parking.kt` | `parking.ts` | `parking/` | main screen, timetable, the notification after On my way, board, the CLI and the MCP server |
| How full a boat usually is | `Busy.swift` | `Busy.kt` | `busy.ts` | `busy/` | main screen, timetable and board (WhenBoat only) |
| Cars in the ferry lots | `Lots.swift`, `BayLots.swift` | `Lots.kt`, `BayLots.kt` | `lots.ts`, `bay-lots.ts` | `lots/` | the 3D map in Live boats, and `/map/sf` |
| Likely boat | `Labels.Boat`, `LikelyBoats.swift` | `boatLabel` | `boatLabel` | `labels/` (`boats`, `boatFinds`) | main screen, timetable and board (WhenBoat only) |
| A shared boat's caption, link and picture | `BoatShare.swift` | `BoatShare.kt` | `boat-share.ts` | `boat-share/`, `live-map/rows.json` (`shareable`) | Live boats |
| Live boats rows and status line | `Vessels.swift` | `app/data/Vessels.kt`, `app/ui/LiveBoatsScreen.kt` | `client/live-boats.ts` | `live-map/rows.json` | Live boats |
| From where you are | `Travel`, `Near`, `Pace` | `Travel.kt`, `Near.kt`, `Pace*.kt`, `Here.kt` | `travel.ts`, `near.ts`, `pace.ts` | `travel/`, `near/`, `pace/` | main screen, sheet, On my way, board |
| The picker's `Near you` rows | `Travel.nearYou` (`Near.swift`), `HereController.nearYou(listed:)` | `nearYou` (`Near.kt`), `HereState.nearYou` | `nearYou` (`near.ts`) | `near/` (`nearYou`) | the terminal picker (iPhone, iPad, Android, board) |
| The terminal picker's list, map and names | `TerminalPicker` | `TerminalPicker.kt`, `TerminalLanes.kt` | `picker.ts` | `picker/` | the terminal picker (iPhone, iPad, Mac, Android, board) |
| Journey line | `Journey.*` (`youLocation`, `crowMm`, `youLine`) | `Journey.kt`, `Near.kt` `crowMm` | `journey.ts`, `near.ts` `journeyCrowMm` | `labels/`, `near/` (`crow`) | main screen, board (the leg says `bike ride` for a bike and follows `pastDate`; the distance reads every `slug@source` entry of FROM) |

The full concern-by-platform table, including storage, sync and theme
files, is the `whenboat-feature` skill's
[platform map](../.agents/skills/whenboat-feature/references/platform-map.md).

<!-- files -->

## Code that follows this page

- **Apple:** [HornPreview.swift](../apple/WhenBoat/Services/HornPreview.swift), [MenuBarContextMenu.swift](../apple/WhenBoat/Mac/MenuBarContextMenu.swift), [RemindControl.swift](../apple/Shared/Widgets/RemindControl.swift), [SheetStop.swift](../apple/WhenBoatKit/Sources/WhenBoatUI/SheetStop.swift), [WatchApp.swift](../apple/WhenBoatWatch/WatchApp.swift), [WatchCountdown.swift](../apple/WhenBoatKit/Sources/WhenBoatKit/WatchCountdown.swift), [WatchCountdownAlert.swift](../apple/WhenBoatWatch/WatchCountdownAlert.swift), [WatchCountdownFace.swift](../apple/Shared/Widgets/WatchCountdownFace.swift), [WhenBoatApp.swift](../apple/WhenBoat/App/WhenBoatApp.swift)
- **Android:** [BayMap.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/BayMap.kt), [SheetStop.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/SheetStop.kt)
- **Web:** [live-sheet.ts](../web/src/lib/client/live-sheet.ts)

<!-- /files -->
