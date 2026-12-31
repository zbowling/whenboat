# WhenBoat Android — agent notes

Offline-first "pocket ferry clock". All answers are computed on device by
`:core`; the service (`../service`) only supplies data. Product name: exactly
"WhenBoat". Application id `com.whenboat.app`; the Kotlin namespace (and so
component class names) stays `dev.whenboat.app`.

Two product flavors (dimension `variant`) build two apps from this code:
`whenboat` (default; WhenBoat, unchanged) and `woodstock` ("Woodstock by
WhenBoat", `com.whenboat.woodstock`, home-screen name `Woodstock`, the
Oakland–Alameda Water Shuttle companion, `../docs/design/woodstock.md`).
Woodstock is a variant, not a fork: the same engine, fixtures, bundled
snapshot, API and shared code paths. A third flavor, `quest`, is WhenBoat
itself as a panel app for Meta Horizon OS (Quest headsets, Meta VR
Glasses): WhenBoat's sources plus `src/quest/AndroidManifest.xml`, with
`BuildConfig.HORIZON_OS` true
([docs/design/horizon-os.md](../docs/design/horizon-os.md)).

Every Android surface (main screen, timetable, sheet, widget, tile,
shortcuts, live countdown, On my way, reminders), with its engine inputs,
code, tests and goldens, is in [docs/surfaces.md](../docs/surfaces.md); the
cross-platform recipe is
[docs/guides/add-a-feature.md](../docs/guides/add-a-feature.md).

Live boats opens in 3D in the `whenboat` and `woodstock` flavors
(`ui/bay/`, models in `src/phone/assets/bay/`), drawn with Filament on OpenGL
ES 3 (`src/phone/.../ui/bay/FilamentBay.kt`; `quest` has a stub). The materials
are in `web/brand/bay/materials/`; `make materials` compiles them for both apps
([the miniature Bay](../docs/design/studies/bay/README.md#on-iphone-ipad-mac-and-android)).
Its rules match `BayScene.swift` and the web's `live-model.ts`: change all three.

Only `questDebug` includes the [tabletop Bay](../docs/design/studies/bay/README.md).
Keep its Spatial SDK dependencies out of release and phone builds.
Run `./gradlew :app:testQuestDebugUnitTest` for the projection and asset checks.

## Layout
- `core/` pure Kotlin/JVM: contract models (`model/Contract.kt`) and the engine
  (`engine/`: Answer, Board (per-pair date status), Direction, Reminder (plan,
  reconcile with re-key, deliver, `unlistedSailing`, `removalHolds`), Labels (dateLine, alternativeLabel,
  rowDay), Advisory (banner selection), Estimate, Format, Time, GlanceText
  (title/ferry; `liveCountdownText`, the older live-countdown line that the
  `glance` fixtures' `live` lines pin, which the app no longer calls), Live
  (`liveContent`: the Live Activity and live update's content object for the
  countdown and On my way, pinned by `live/cases.json` in `LiveFixtureTest`;
  the app's countdown and On my way read it), Speech (spokenAnswer,
  spokenGlance: every time with its day period), AnswerParts (the main
  screen's row status, the footnote's segments: `Answer.rows`,
  `Answer.footnote`, `Answer.spoken`, which the UI renders unchanged),
  Footnote (`footnotePlan`, `footnoteLine`), Travel (`travelBand`,
  `bandLabel`: fix → band from the travel table), Connections
  (`connections`, `connectionText`, `CONNECTIONS_NOTE`: the full timetable's
  shuttle-to-ferry labels), Here (`holdBasis`,
  `nearDeparture`, `sheetAccessMinutes`, `remindTarget`, `sheetCannotLine`: the
  sheet's words for a boat a row says can't be reached; the answer's
  optional `here`; Fix, Band, Held and Here print redacted), TrackContinuum
  (the stable rail, `docs/design/track-continuum.md`: `continuum`,
  `continuumLayout`, `continuumLookDelay`, `continuumLightHop`, pinned by
  `track/continuum.json` in `TrackContinuumFixtureTest`; the app draws it in
  `ui/TrackFoot.kt` and `ui/TrackDrawing.kt`) and Track (the older model:
  `track`, `boatPhase`, `boardingLeadMinutes`, `track/cases.json`; the app reads only its
  `panelSpoken` and resting `boarding` label)). No Android imports.
- `app/` Compose app. `data/` (HTTP, file cache, bundled snapshot, sync,
  WorkManager, `Advisories.kt`: the `/alerts` cache and dismissals,
  `DriverDefaults.kt`: each terminal's usual parking and boarding-line
  windows from the region pack's travel table, read whatever the location switch
  says and put on every plan through `UiInputs.driver`;
  `../docs/platforms/android.md` "Driver defaults"), `settings/` (DataStore + schema migrations), `reminders/`
  (alarms, channels, receivers, the retired commute heads-up (`HeadsUp.kt`,
  which only cancels an older build's); the live countdown: `LiveUpdate`,
  `LiveNotification` (the engine's content → the notification, the
  exact-alarm rule), `LiveSession` (its one session file)), `live/` (On my
  way: `LiveTrips` the trip in memory, `TripGate`, `TripService` the
  `location` foreground service, `TripReceiver`; WhenBoat only), `widget/`
  (RemoteViews), `tile/` (Quick Settings), `shortcuts/` (+ `res/xml/shortcuts.xml`),
  `telemetry/` (off in v1), `ui/` (pure models `*Model.kt`/`WidgetUiState.kt`, screens),
  `ui/theme/WhenBoatTheme.kt` (the ONLY place for colours, type and shapes;
  widget colours mirror it in `res/values*/colors.xml`). Fonts: Arimo
  (SIL OFL 1.1) in `res/font/`.
- `app/src/main/assets/timetable/` the bundled real timetable (generated by
  `make bundle-timetable`, never hand-edited).
- `app/src/debug/` demo timetable (built from fixtures copied at build time;
  Woodstock's is `ShuttleDemoTimetable`, a synthetic shuttle week);
  `app/src/release/` has no demo.
- Release signing reads the gitignored `keystore.properties`. The release
  workflow (`.github/workflows/release.yml`,
  [docs/release/ci-release.md](../docs/release/ci-release.md)) passes the
  upload key through `ANDROID_UPLOAD_*` environment variables, which win
  over the file, and the build number from the release tag as
  `-Pwhenboat.versionCode`.
- Flavors. `Variant.kt` (main) is what shared code asks
  (`Variant.current`: link scheme, whether
  the commute surfaces exist). Each flavor's `variant/VariantUi.kt` has the same
  functions (`VariantMainScreen`, `VariantSettingsScreen`, `variantTimetable`,
  `variantStopLabel`, `variantWidgetUiState`) and `variantRoutes` (the pairs
  the product shows: WhenBoat `null` = all; Woodstock its two directions):
  `src/whenboat` calls
  WhenBoat's own screens, `src/woodstock` Woodstock's (`woodstock/`: the
  direction switch, dock labels, its main and settings screens, widget text).
  Woodstock's palette (study D) is in `WhenBoatTheme.kt` with WhenBoat's;
  shared components read role tokens (`lead`, `dot`, `num`, `sea`, `boat`,
  `boatEdge`) that default to WhenBoat's colours. Flavor resources
  (`src/woodstock/res`) rename the app, give the widget its always-dark
  `widget_*` colours, and the generated icons (`make assets`, never edit).
  `src/woodstock/AndroidManifest.xml` removes the `whenboat://` and shared-boat
  https link filters (Woodstock claims no link; WhenBoat claims
  `https://whenboat.app/boat/` only), the shortcuts, the QS tile, On my way (the trip's service, its permissions, receiver and alias) and `POST_PROMOTED_NOTIFICATIONS` (while its countdown is off).
  `src/quest/AndroidManifest.xml` adds the Horizon OS device list and panel
  size and removes the QS tile, the widget, On my way and
  `POST_PROMOTED_NOTIFICATIONS`; `Variant.onMyWay` is false there.
- Fixtures: `../service/fixtures` (read by relative path; never edit them).
- The answer panel's foot is the stable rail (docs/design/track-continuum.md,
  both flavors): `ui/TrackModel.kt` (pure: `TrackUi`
  with the engine's `continuum`, the rail key and the lane captions;
  `footTarget` from `continuumLayout`; how it moves: `footChange`,
  `glyphMotion`, `slideBeat`, `buoyMove`; taps and captions: `tapped`,
  `captionAfterTap`, `captionLeft`, `elementCenters`; the wave and
  `ambientRuns`), `ui/TrackRules.kt` (the draw order and the bob, pinned by
  the fixtures), `ui/TrackFoot.kt` (the Canvas, the caption lane,
  `TrackCaption`, the accessibility elements, the ambient),
  `ui/TrackAnimator.kt` (the per-glyph `Animatable`s), `ui/TrackDrawing.kt`
  (the wave, boats, buoy and pier), `ui/TrackMotion.kt` (`TrackMotion`,
  Battery Saver and Remove animations watched), `ui/TrackPlayful.kt` (the
  tap's `Wobble`, `splashAllowed`) and `ui/Splash.kt`.
  `../docs/platforms/android.md`, "The track".

## Commands (from `android/`)
```bash
export JAVA_HOME=$(mise where java) ANDROID_HOME=~/Library/Android/sdk
./gradlew spotlessCheck detekt :app:lintWhenboatDebug :app:lintWoodstockDebug :app:lintQuestDebug  # lint (spotlessApply fixes format)
./gradlew :core:test                                    # golden fixtures
./gradlew :app:testWhenboatDebugUnitTest :app:verifyRoborazziWhenboatDebug     # WhenBoat
./gradlew :app:testWoodstockDebugUnitTest :app:verifyRoborazziWoodstockDebug   # Woodstock
./gradlew :app:testQuestDebugUnitTest                   # Horizon OS: src/testQuest + PanelLayoutTest
./gradlew :app:recordRoborazziWhenboatDebug             # re-record goldens (review the PNGs); …WoodstockDebug
./gradlew :app:assembleDebug                            # every flavor's debug APK (WhenBoat, Woodstock, Horizon OS)
./gradlew :app:testWhenboatDebugUnitTest --tests '*AccessibilityAuditTest'  # a11y audit (ATF); baseline src/test/a11y, WHENBOAT_A11Y_RECORD=1 re-records
./gradlew :app:installWhenboatDebug :app:installWoodstockDebug
# testDebugUnitTest, installDebug, record/verify/compareRoborazziDebug: aliases that run both flavors
./gradlew resolveAndLockAll --write-locks               # after any dependency change
adb shell am start -n com.whenboat.app/dev.whenboat.app.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00
adb shell am start -n com.whenboat.woodstock/dev.whenboat.app.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-08T17:04:00-08:00   # the study's Tue 5:04 PM
adb shell cmd statusbar add-tile com.whenboat.app/dev.whenboat.app.tile.LeaveTileService
adb shell cmd shortcut get-shortcuts --flags 15 com.whenboat.app
```
Demo extras (debug only): `whenboat.demo` true/false, `whenboat.fixedNow`
(RFC 3339), `whenboat.startNow` (RFC 3339: the clock starts there and runs,
to watch a departure), `whenboat.demo.cancel=T1720` (synthetic realtime cancellation),
`--ez whenboat.demo.boats true` (a likely boat on each of the day's sailings),
`--ez whenboat.demo.busy true` (invented past passenger counts),
`whenboat.demo.location=37795500,-122418700,10` (the injected fix, `Demo
location`; the switch and the grant still apply).
Emulators: create your own AVD for a run and delete it afterwards; never
use or change an emulator you didn't create (`emulator-5560` is in use).
Live Updates (promoted countdown, status-bar chip) need an API 36.1 image;
36.0 shows the notification unpromoted. The demo has no advisories; to see the
banner on a device, serve `/alerts` to the debug build
([docs/platforms/android.md](../docs/platforms/android.md#serve-alerts-to-a-debug-build)).

## Invariants
- The rail never implies live tracking: each boat is a sailing, its x moves
  only in the engine's minute steps (and the departed boat's glide past the
  berth and 10 dp drift from the clock provider), and **a mode switch moves
  only the buoy**: no boat appears, vanishes or moves because of a mode
  switch at any instant (`noBoatMovesOnAModeSwitch` and
  `noBoatMovesOnAModeSwitchAtAnyInstant`, and on screen in `TrackTapTest`);
  only your boat may change how it is drawn on its own bow. W comes
  from the slowest offered mode (`offered` in `MainModel.kt`); a plan change
  (`railKey`: pair, W, margin, typed time) cross-fades the whole rail. The
  ambient (drift and bob, ≤ 15 fps from the frame clock, never a decision)
  runs only while `ambientRuns` holds: counting down, animations not
  removed, `Wave motion` on, no sheet or dialog, not Battery Saver, RESUMED,
  the foot on screen and the answer current on the clock provider
  (`validUntil + 2 s`). Widgets, tile, countdown and notifications stay
  static with `answer.spoken`.
- Every word the rail shows or speaks is the engine's (`RailMark` title,
  status and spoken, `groupLabel`, `captionWidest`), in the engine's
  language; the view only joins title and status with ` · `. TalkBack gets
  a traversal group labelled `groupLabel`, then one `Role.Button` per drawn
  glyph in the engine's order (`traversalIndex`), 48 dp wide across the
  foot (`elementCenters`: never covering each other); activating one shows
  its caption. The caption (hidden from accessibility: the element said
  it) lasts 4 s, follows its sailing across a mode switch, hides the
  resting label, and washes its row (`Rows(washed)`, `TrackCaption`
  hoisted by the screen). The panel above stays one stop with
  `track.panelSpoken`; never progress semantics. A tap wobbles the glyph
  (never its x; none under Remove animations) with the haptic and the
  splash request. The splash goes through `SplashGate` only. Check it by
  ear before it ships (`../docs/testing.md`). `res/raw/whenboat_splash.wav` is
  `web/brand/splash/splash.wav` (`make assets`; `TrackPlayfulTest` compares
  the bytes).
- App chrome is in strings.xml in six languages (`values`, `-es`,
  `-b+zh+Hant`, `-zh`, `-tl` = `-fil`, `-vi`; the Woodstock flavor too). A
  new string goes into every folder with the same name and placeholders
  (`LocalizationTest`, lint `MissingTranslation`); pure models get words
  through `UiInputs.words` (`ui/ChromeWords.kt`), never an English literal.
  The Language picker is `LanguageSection` (`locale/AppLanguage.kt`:
  `LocaleManager` on 13+, `AppLocales.wrap` in `attachBaseContext` below);
  `currentEngineLanguage(context)` is the engine's language id, and every
  `:core` wording call passes it (`UiInputs.lang`, `rememberEngineLanguage()`,
  `AppGraph.engineLanguage()`); never compare against or parse the
  engine's English (`countdownLayout`, `glanceLeaveLayout` read the catalog).
  Regexes run on ICU on a device and on the JVM in tests: escape both braces
  (`\{\w+\}`), since ICU rejects a bare `}` that the JVM accepts (the
  translated build once crashed at launch on exactly that, with every test green).
  `../docs/platforms/android.md` "Languages (app chrome)".
- Every rider-facing answer/notification string comes from `:core`; don't
  rephrase in UI. Engine changes must keep all fixtures green in h12 and h24.
- WhenBoat (the `whenboat` flavor) is unchanged by Woodstock: its tests and
  goldens (`src/test`) pass as they are. Shared code reaches Woodstock only
  through `Variant`, the role tokens and the flavor bridge, never a copy of a
  rule. `src/test` compiles for both flavors but runs for WhenBoat only; the
  woodstock test tasks run `dev.whenboat.app.woodstock.*` (`src/testWoodstock`,
  goldens in `src/testWoodstock/screenshots`).
- Woodstock: the direction is `settings.browse` (from/to terminal ids), on the
  device only; Reset clears it. Its time to each dock is
  `AppSettings.minutesToTerminal` (schema v3), the margin `browse.marginMinutes`.
  Dock labels (`Alameda Landing`, `Jack London Square`) are never in engine
  strings. It claims no link scheme or host (its own links are explicit
  `woodstock://` intents), and has no commutes, heads-up, shortcuts, tile or
  On my way (their channels aren't created). Its countdown, `Show on Lock
  Screen` under the answer (the next shuttle and the one after; its alerts
  don't start one), is built but off
  (`LiveFeatures.WOODSTOCK_COUNTDOWN`).
- Woodstock shows only the shuttle. Every pair passes `BrowseRoute.inProduct`
  (`RouteModel.kt`, from `variantRoutes`): `resolveRoute`, `defaultPair` (none
  rather than another route), `AppViewModel.setBrowse`, board and sailing
  links (MainActivity is exported, so an explicit intent can carry any link).
  `woodstockUiState` drops an answer for any other pair.
- Woodstock's no-service day (`noServiceToday`, every Monday) is the study's:
  no rows and no `Remind me to leave` (neither the action nor the panel's
  tap), 30 dp from the words to the wave. The shared `AnswerPanel` does it
  only with `quietWithoutService = true`; WhenBoat never passes it and keeps
  its rows and remind action in every state.
- The widget sets its headline colour on every update (`num` only for the
  leave time, else `ink`): launchers reapply updates onto the shown views, so
  an attribute set in one state and not another sticks.
- Nothing reads the system clock directly: use `Profile.clock` / injected `Clock`
  (`AppGraph.systemClock` is the provider; `AppGraph.elapsedMillis` the
  monotonic one).
- No per-second ticking: recompute at `nextTextChange`/`glanceNextChange` only
  (both already include the next terminal-local midnight). Countdowns outside
  the app are system chronometers. The exceptions, while the Live boats tab is
  on screen, are its status line (`LiveBoatsStatus`) and what a shared link
  says of its trip (`sharedTripLine`).
- The route caption is the trip choice's (`TripChoice.caption`), or none.
- The commute heads-up is retired: nothing schedules one, and each start
  cancels an alarm an older build left. Every notification tap opens the timetable at its sailing's row, with no
  sheet and without entering browsing mode.
- Widgets and the tile show absolute leave-by ("Leave 5:00"), never a
  countdown. Glance surfaces show the mark, not the app name.
- The live countdown and On my way (`../docs/domain/live-activity.md`,
  "Android: Live Update"; `../docs/platforms/android.md` "Live countdown"):
  every word is `:core liveContent`'s, mapped by `LiveNotification.parts`
  (the page's table); the system draws only the chronometer and the bar.
  Without exact alarms nothing is posted whose truth ends before `endAt` (the
  engine's fallback instead; `LiveNotificationTest` walks every post). The
  countdown's `follow` is one file under `noBackupFilesDir`, never with a
  `cannot` roll or anything else from location. The horn takes the
  countdown's place and gains `On my way`; dismissed, the countdown comes
  back. The answer panel uses the reminder sheet's defaults for `On my way`
  and rechecks the sailing and minutes after the notification ask. The route
  shows short names and keeps full names for TalkBack and the picker.
  A trip starts only from a tap in the visible app (the answer, sheet or
  non-exported `.OnMyWay` alias from a notification action), never a link
  (`LiveTripSourceTest`); its location runs only in `TripService` while the
  gate (`TripGate`) holds, and nothing restores a trip with location after
  the process ends.
- A row time never describes another day's boat without its day: main rows
  sit under a `:core tableDay` heading (labels fixture `tableDays`),
  timetable rows after midnight show `:core dayLabel`, as on the web.
- Rows are a table (`ui/SailingTable.kt`). Its Likely boat column comes from
  `data/LikelyBoats.kt`, names only sailings that run, and never changes an
  answer or a row's words (`../docs/flows/likely-boat.md`).
- The likely boats, the parking copy and the passenger counts reach the main
  screen and the full timetable as one `RowFacts` (`AppViewModel.rowFacts`,
  `UiInputs.with`).
- The parking line (`ui/ParkingLine.kt`, `data/ParkingStore.kt`) and the
  timetable's lot bars show only where the manifest lists `parking` and only to
  a rider who drives (`AppSettings.drivesTo`): from a saved place, by that
  place's way alone. They never change an answer, a row or a leave alert
  (`../docs/flows/parking.md`).
- Live boats never shows a report as live once `keepsReport` says it is too old
  (`LiveReturnTest`). Its rows, groups and status run
  `../service/fixtures/live-map/rows.json` (`LiveRowsTest`).
- How full a boat usually is (`ui/BusySection.kt`, `ui/BusyPeople.kt`,
  `data/BusyStore.kt`) shows only where the manifest lists `busy`, on the main
  screen and the full timetable alone (`../docs/flows/how-full.md`).
- "Boat horn set for …" only after AlarmManager accepted an exact alarm on an
  enabled horn channel; otherwise show the real state. Every "Reminder set"
  (remind action, rows, timetable rows, sheet, tile) goes through
  `reminderDelivery`: `about 5:00 PM`, `notifications are off`. Inexact alerts
  are a window ending at leave-by plus an idle backup; exact alerts get the
  same idle backup (it survives revoking "Alarms & reminders"). Every alert
  Android hands over (alarm, backup, or one missed while off, found by a
  re-arm) goes through `:core deliver` with the newest board: `drop` after
  departure (never `Leave now`), `remove` posts the notice, `show` posts the
  alert stamped with the delivery instant (`setWhen`), never the planned
  one. Every process start re-arms (`AppGraph.rearmAll`). Restricted battery
  use (`isBackgroundRestricted`) is never confirmed as on time.
- The widget refresh is exact when allowed and always backed by a 10-minute
  window alarm; the medium layout is only used where `mediumMinSize` says every
  line fits (ScreenshotTest's fit check).
- Reminder key `{region}|{serviceDate}|{tripId}|{originId}`; re-arming replaces.
  A renamed trip (reconcile's `rekey`) moves the stored reminder, its notices
  and its alarm to the new key silently, at the same instant; only a reminder
  that stays armed gets an alarm under the new key (never one set just to be
  taken back). It keeps `ArmedReminder.notificationId` (never derive the id
  from the current key), and a sounded alert still showing is retargeted
  silently (`ReminderPoster.retarget`).
  New data goes through `:core reconcile` for every stored reminder (saved
  minutes and sound): never later, never twice; cancellations, skipped stops
  and sailings gone from a verifying timetable remove + explain with
  `alternativeLabel`s, from the nine days the sheet offers boats from
  (`TimetableSnapshot.boardFrom`), in a notice that ends with its boat's day
  at the latest (`:core removalHolds`); a move earlier shows the engine confirmation only after
  AlarmManager accepted it. An alert sounds once: the reminder is then kept
  `sounded` (no alarm) until departure, and screens/tile/countdown use
  `ReminderState.armed` (not yet sounded) only.
- The commute model (`docs/domain/commute-model.md`): stored
  settings are schema v10 (v8 added the one-time `Arrive early` reset, v10
  the way of getting there per terminal) with `tripModel` on, and the main screen shows the
  engine's trip (`ui/TripController.kt`), not a commute. `AppSettings()` in
  code is the shape of a file from before v7, which the migration reads; use
  `AppSettings.fresh()` for a new install and `Demo.settings` for a test's
  rider. The trip memory, the
  pick and the decision live in `trips/TripStore.kt` under
  `noBackupFilesDir`: never in settings, never in a backup, never a
  coordinate. Widgets and the tile follow the decision, never the in-memory
  location state, and a widget's tap (`auto=1`) is never a pick. One location
  path: `HereSession` takes every fix; a fix between close terminals gets
  one confirming fix 20 s later (`HereController.confirm`), and the gate
  result expires with its fix (120 s). Migration never moves a leave-by
  later (`TerminalTime.drove`, `carriedMinutes`).
  Detail:
  [docs/platforms/android.md](../docs/platforms/android.md#the-commute-model-trips-pace-memory).
- The journey line (`docs/domain/commute-model.md` "The journey line";
  both flavors, main screen only): `:core
  youLine`'s `You · 0.6 mi away · 15 min walk` above FROM
  (`ui/JourneyModel.kt` gathers its inputs, `ui/JourneyRail.kt` draws it).
  Its basis is the footnote's own (`Answer.travel`), its distance the
  straight line (`:core crowMm`) from the fix the leave time used, worked
  out once per fix in `HereState` memory (`HereState.journey`: `:core
  youLocation` on the lookup the answer's number came from, `crowMm` null
  past 60 km on an axis, `hereBand`; at TO by the answer's gate test) and
  never ticking; the screen wakes just after the fix stops counting. Units are the phone's region
  (`deviceDistanceUnits`). The rail marks are measured from their texts
  (`RailMark`), so wrapping never moves a dot; three static dots fade out
  after TO. The line, dots and leg are not in the semantics tree: TalkBack
  hears FROM as `spokenFrom` on its button (`spokenFromStop`; Woodstock's
  route is one element, `spokenRoute` with its dock words). Widgets, the
  tile, the countdown and notifications never show it
  (`JourneyModelTest`, `TripScreenshotTest`, `WoodstockTripTest`).
- Directions (`docs/design/directions.md`; both flavors, main screen
  only): one quiet glyph ending the journey line, else after FROM's name
  (`ui/DirectionsButton.kt`); a separate 48 dp target laid over it, since
  FROM is one TalkBack element. The point is the travel table's
  (`DriverDefaults.directions`), the links and words `:core Directions`
  with the way of getting to FROM as the mode row shows it
  (`AppSettings.shownGettingThere`: its own, else the default; `other` at
  a FROM reached the rider's own way). A tap is
  `openDirections` (`ui/OpenDirections.kt`): Google Maps in a non-browser
  app, else a `geo:` pin, else the browser; no chooser, nothing stored.
  Tests fake `MainActions.onDirections` and never open a real app.
- Arrivals (`docs/domain/commute-model.md` section 4): main and timetable
  rows show the engine's `arrives 5:45` after the status (`RowWords`), and
  the main screen `Answer.departed` above the rows (`departed · arrives
  5:45`, plain text). Never on the panel, widgets, tile, countdown,
  notifications or the sheet; Woodstock leaves both out (`Variant.arrivals`).
- Connection labels (`docs/domain/connections.md`): only in the full
  timetable (`TimetableModel.connectionsOn` → `:core connections`, the
  engine's label and heard line verbatim, the note once above the list), never
  on main rows, widgets, the tile, the countdown, reminders or notifications.
  The rules come from the region pack (`data/RegionPack.kt`). `ink2`, no glyph, never Woodstock's yellow.
- Advisory banners (`docs/domain/advisories.md`): one per view, above the
  answer panel and above the timetable list, chosen by `:core
  selectAdvisories` from the cached `/alerts` list only. Fetched only while
  visible (≥ 60 s gap, then every 5 min). Never on widgets, the tile, the live
  countdown or shortcuts, and never part of the answer. Header
  and description are shown verbatim.
- Route alerts (`push/`, `docs/domain/route-alerts.md`): opt-in, off by
  default. Firebase starts only through `PushTopics.start()`, never by itself
  (both manifests remove its start-up provider), so nothing contacts Google
  until the switch is on. `src/phone` holds the Firebase code, `src/quest`
  has none. With the `whenboat.firebase.*` properties empty the switch isn't
  shown.
- The live countdown, the leave alert and the cancellation notice share one
  notification id per reminder (`ArmedReminder.notificationId`, stable across
  re-keys and re-arms); the countdown alone has the tag `countdown` (a
  countdown with no alert has its own id). A trip has its own id
  (`LiveTrips.NOTIFICATION_ID`, null tag).
  The alert and notice cancel the countdown before posting, and refreshes only
  cancel (`countdown`, id), so a refresh working from a stale
  `activeNotifications` can never remove a queued alert.
- Rows that can't be tapped are plain text, never disabled buttons; don't put
  the `selected` semantic on a row that must stay an action (Compose drops its
  click): say the state with `stateDescription`.
- Every screen sets a `paneTitle`. A control that opens another screen takes
  a `FocusRequester` that `ReturnFocus` (driven by `Navigator.returnedFrom`)
  focuses on the way back; keyboard and D-pad only, as Compose keeps touch
  mode focus off buttons. Spoken counts use plurals ("1 minute").
- Channels `leave_alerts`, `leave_alerts_quiet`, `leave_countdown`,
  `on_my_way`, `after_trip` and, for the first route alert, `route_alerts` and
  `route_alerts_quiet` are created once, never deleted or recreated; only their
  name and description follow the app's language (`Channels.relabel`). The
  retired heads-up's `heads_up` is deleted at every start.
- `res/xml/shortcuts.xml` hard-codes `targetPackage="com.whenboat.app"`
  (resources can't use placeholders); `GlanceSurfacesTest` fails if it and
  `whenboat.applicationId` disagree.
- Expired/unknown data shows the engine's honest states; never fabricate.
- A full or failing disk keeps the app answering: cache writes throw
  `IOException` that the repository turns into `Failed("storage")`; app
  scopes use `StorageErrors`; WorkManager starts on demand with
  `WhenBoatApplication`'s configuration, whose exception handlers log when it
  can't open its database (its startup initializer is removed in the
  manifest; don't add it back); an unsaved reminder takes its alarm back.
- Nothing reads the disk on the main thread at launch: `TimetableRepository`
  is empty until `load()` (IO, under its lock); anything that reads a snapshot
  outside the screen waits for `AppGraph.ready()` (receivers via `async`).
- Reset keeps `telemetryEnabled` (opt-in since settings v4) and reinstalls the bundle; the bundle never
  goes back over a service timetable that replaced the same bundle version.
- Tests needing fixed dates use `Synthetic` (test bundle + `FakeService`);
  only `BundledTimetableTest` reads the shipped asset, via its sidecar.
- Robolectric tests that read posted notifications run on a plain
  `Application` (`@Config(application = Application::class)`):
  `WhenBoatApplication` starts the graph in the background and its startup
  cancels countdowns, racing the test. Every other Robolectric test runs on
  `TestWhenBoatApplication` (`src/test/resources/robolectric.properties`),
  which stops that startup after each test: Robolectric's posted
  notifications are one static map, so a leftover startup could cancel a
  later test's countdown (Linux CI flake). Keep `WhenBoatApplication` open;
  `TestHarnessTest` fails if `robolectric.properties` goes missing.
- Location (`../docs/domain/travel-time.md`; `here/`, `ui/HereController.kt`,
  `ui/HereModel.kt`): opt-in (`useLocation`, off), coarse + fine asked only
  after a tap: setup's `Use my location`, the switch in Settings, the location
  sheet, `Where you are now` in the `Leaving from` sheet or `Closest to me` in
  the terminal picker. Never
  `ACCESS_BACKGROUND_LOCATION`, no Play services. One-shot fixes only while
  the activity is visible (`LocationSource`), except during an On my way
  trip: `AndroidLocationUpdates` inside
  `TripService` until the gate stops it. `here/LocationSource.kt` is the only
  file that sees `android.location.Location`. Fix, bands and hold live in
  `AppGraph.here` memory only: never in SavedStateHandle, rememberSaveable,
  DataStore, files, logs or a saved sheet (`HerePrivacyTest`). Only the main
  screen and the reminder sheet (and the tile's and `Remind me`'s choice of
  sailing) get `here`; widgets, tile text, countdown, shortcuts,
  notifications and workers stay typed (`HereTypedSurfacesTest`). The demo
  uses `DemoTravel` (synthetic table, injected fix, `--es
  whenboat.demo.location <latE6>,<lonE6>,<accuracy>`), never the OS. The
  table is `assets/travel/sfbay-travel.deflate` (the pipeline's ship step
  writes it; never hand-edited); without it the estimate is `noTable` and no
  fix is asked for.
  Bike reads the table's optional bike layer (none: `noTable`, the usual
  time, never a walk or drive figure); a terminal with `ownTime` is `Custom
  time` to the location side (`tripSide`). The main screen's
  `Getting there` row (`ui/TravelModeRow.kt`, both flavors, between the journey line and FROM;
  docs/design/mode-picker.md) shows while `MainUiState.gettingThere` is
  non-null (location on and precise, Settings' own rule), writes what
  Settings writes (`choosingGettingThere`, which also clears an own-time
  FROM) and asks `Time to {FROM}` for `Custom time` without a typed
  time. It replaced `Not walking?` and `GettingTherePicker`. Four choices:
  `Walk or drive` (`auto`) was removed in 1.1. The way of getting there is
  remembered per terminal
  (`TerminalTime.gettingThere`; read it only through
  `AppSettings.gettingThereFrom(id)`): the row and Settings write the
  trip's FROM's, and settings v10 turns a stored `auto` into Drive at each
  driven terminal and the default walk (the memory's half in
  `AppGraph.settleTrips`).
- Firebase and Google Play SDKs are on phones only, not in the quest flavor:
  Firebase Messaging (route alerts, once turned on), Firebase Crashlytics
  (crash reports, only once the rider shares them) and Google Play's review
  and age signals libraries. No analytics SDK. No telemetry in
  v1: `whenboat.telemetryAvailable=false` in
  `gradle.properties` → `BuildConfig.TELEMETRY_AVAILABLE`. Off means
  `AppGraph.telemetry` is null (no `POST /v1/telemetry`, no
  `telemetry.json`; an earlier build's is deleted at start and on Reset), no
  `Share anonymous route counts` switch (`RouteCountsToggle`) and no
  route-count copy. If it comes back it is opt-in only
  (`telemetryEnabled` defaults off; v4 turned every older "on" off).
  `RouteCountsOffTest`, `WoodstockRouteCountsOffTest` and AppGraphTest's
  `v1*` cases fail if it comes back by accident.
- The footnote, the main rows' words and the spoken answer come from
  `:core` (`Answer.footnote`/`rows`/`spoken`); the app only fills the
  footnote's operator segment (`operatorFootnote`: `Demo timetable` or
  `{source} timetable`; Woodstock `Demo timetable` or nothing). With no day
  file to hand the manifest names the operator (`TimetableSnapshot.board`). Its
  attribution segment (with a band label) is a link (`FootnoteText`).
- Timetable cache: day files and catalogs are per schedule version
  (`days/{v}/`, `catalogs/{v}.json`); `load()` reads only the manifest's
  version, so a failed update never pairs a new catalog with old days.
- Versions: `gradle/libs.versions.toml` (pinned) + `*/gradle.lockfile`.
  compileSdk is 37 and targetSdk 36; the note in the catalog lists the
  libraries to raise together.
- A full-timetable row is the engine's row words, like a main row
  (`computeAnswer(dayBoard).rows`: `5:20  leave 5:00 · arrives 5:45`, no day
  period in any column; TalkBack and the armed reminder keep it). The boat
  you're on keeps its connection line, and is picked across day boards in
  the engine's order (`TimetableReviewTest`).
- Saved terminal ids follow the catalog's `retired[].replacedBy`
  (`settings/RetiredTerminals.kt`) as they are read, never saved back:
  read settings through `Profile.settingsNow()` / `settingsData`, and use
  `Profile.settings` only to write. An armed reminder's board is asked for
  by its pair as named now (`TimetableSnapshot.boardFor`).
- Woodstock's `Full timetable` lists the boat you're on (no arrival, with
  its connection line); its main screen doesn't.
- Sharing a boat (`ui/share/`, [share-a-boat.md](../docs/flows/share-a-boat.md)):
  the picture is `BoatPicture`'s, over the 3D scene `BayStage.picture` draws,
  or the boat's portrait without one. It is handed over from
  `cacheDir/shared` through the `FileProvider`, which gives out nothing else.
- A shared boat's link, `https://whenboat.app/boat/…`, is the only https link
  claimed or read (`DeepLinkTest`, service `config.test.ts`). Android checks
  the claim against `web/public/.well-known/assetlinks.json`, so it holds for
  builds Google Play signs.
- Third-party license texts live in `assets/licenses/` and are listed in
  `LICENSES` (`ui/LicenseEntry.kt`): a new license needs its text there, a
  row in `../THIRD_PARTY_NOTICES.md` and `/licenses`. Don't add packaging
  excludes for license files (`LicensesTest`).
- The widgets' big number keeps `clipChildren="false"` on the two layouts
  above it and its invisible shadow (room for its tracking on Android
  10–14; `WidgetNumberClipTest`).
- `versionName` is the Apple apps' `MARKETING_VERSION` (`LicensesTest`).
- Settings schema changes: bump `SETTINGS_SCHEMA_VERSION`, add a step in
  `SettingsMigrations`, add a case to `SettingsMigrationTest`.

## More
`README.md` (setup), `../docs/platforms/android.md` (architecture, surfaces,
verification).

## Several operators

One region can hold several operators' boats (Golden Gate Ferry beside
San Francisco Bay Ferry). The rules are written once
in [leave-time.md](../docs/domain/leave-time.md#several-operators) and pinned
by `service/fixtures/operators/cases.json`; the engine names (`pairOperators`,
`operatorLine`, `operatorAlerts`, `locationApplies`) are in the feature
skill's [platform map](../.agents/skills/whenboat-feature/references/platform-map.md).
UI code never names an operator itself. Settings → About lists each
operator's last date with `operatorRanges`. Screen-level tests on real two-operator data:
`TwoOperatorModelTest`, `TwoOperatorScreenshotTest` (`TwoOperators.kt`).
