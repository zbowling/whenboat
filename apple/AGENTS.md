# apple/ — AGENTS.md

One Xcode project, `WhenBoat.xcodeproj`, is generated from `project.yml` by
XcodeGen and committed. Every Apple surface (app, widgets, complications,
control, Live Activity, Siri, menu bar, watch), with its engine inputs, code
and tests, is in [docs/surfaces.md](../docs/surfaces.md); the cross-platform
recipe is [docs/guides/add-a-feature.md](../docs/guides/add-a-feature.md).
It contains:

| Target | Platform | Sources |
|---|---|---|
| `WhenBoat` | iOS 18+ / iPadOS 18+ / macOS 15+ (one multiplatform target, incl. Mac menu-bar extra, App Intents) | `WhenBoat/` + `Shared/App/` |
| `WhenBoatDirect` | macOS 15+: the same Mac app signed with Developer ID for the DMG, with Sparkle updates and `DIRECT_DISTRIBUTION` ([docs/release/mac-direct.md](../docs/release/mac-direct.md)); the App Store targets never link Sparkle | `WhenBoat/` + `Shared/App/` + `WhenBoatDirect/` |
| `WhenBoatWidgets` | widget extension for iOS **and** macOS: Home Screen, Lock Screen, iPad/Mac large, Mac desktop + Notification Center, Live Activity + Dynamic Island, the Control Center control | `Shared/Widgets/` + `Shared/App/` + `WhenBoatWidgets/` |
| `WhenBoatWatch` | watchOS 11+ app | `WhenBoatWatch/` |
| `WhenBoatWatchWidgets` | watch complications (WidgetKit) | `Shared/Widgets/` + `WhenBoatWatchWidgets/` |
| `Woodstock` | iOS 18+ / iPadOS 18+: Woodstock by WhenBoat, the water-shuttle variant ([docs/design/woodstock.md](../docs/design/woodstock.md)) | `Woodstock/` + WhenBoat's model, views and services listed file by file in `project.yml` |
| `WoodstockWidgets` | Woodstock's Home Screen and Lock Screen widgets, and the next shuttle's Live Activity (built, switched off: decision 13a in `docs/domain/live-activity.md`) | `WoodstockWidgets/` + `Shared/Widgets/LeaveTimeline.swift`, `WidgetParts.swift`, `CatchLiveActivity.swift`, `Shared/App/LiveActivityAttributes.swift` |
| `WhenBoatKit` (local package) | all | `WhenBoatKit/Sources/WhenBoatKit` (domain, data, bundled timetable), `WhenBoatUI` (calm v3 tokens + components, and Woodstock's Harbor-night tokens) |

Live boats opens in 3D in WhenBoat and Woodstock on iPhone and iPad
([the miniature Bay](../docs/design/studies/bay/README.md#on-iphone-ipad-mac-and-android)):
`BayView` and `BayRenderer` draw `BayScene` from WhenBoatKit with
[Filament](https://github.com/google/filament), through the `BayEngine`
package. `make filament` gets its library, which isn't in git; Xcode Cloud gets it
in `ci_scripts/ci_post_clone.sh`. The materials are
in `web/brand/bay/materials/`; `make materials` compiles them for both apps.
Intel Macs have the 2D map only. The models in `WhenBoat/Resources/Bay/`
(`make assets`) ship in the iOS and Mac apps. The rules match Android's `ui/bay/` and the web's
`live-model.ts`: change all three.

## Commands

```bash
make lint-apple                      # swift-format + SwiftLint (strict)
make test-apple                      # swift test: every service/fixtures case (needs Xcode, not just CLT)
make filament                        # get Filament, once after a clone
make apple-project                   # regenerate the .xcodeproj after editing project.yml
make build-apple                     # iOS sim + macOS + watchOS builds, unsigned
make run-ios                         # demo mode at the screenshot instant in the simulator
apple/scripts/reminder-acceptance.sh # reminder grant + deny flows on fresh simulators, then the OS queue
apple/scripts/woodstock-acceptance.sh # Woodstock's flows (switch, AX5, other-way alert, no shuttle, permission row, horn alert) on a fresh simulator
apple/scripts/location-acceptance.sh # from where you are, both apps: demo screens, the real When In Use prompt and fix, the in-memory search
apple/scripts/track-screenshots.sh   # boat progress (the track), both apps: key states on a new iPhone and iPad, light and dark
apple/scripts/watch-picker-screenshots.sh # the watch's swap and trip picker (WhenBoatWatchUITests) on new 46 and 42 mm watches
apple/scripts/live-activity-screenshots.sh # the Live Activity, both apps: every state on the Lock Screen and in the island, light and dark (ONLY=light|dark|switch|more), on a new iPhone 17; exits 1 if a state shows other words than asked
apple/scripts/track-motion.sh        # the track in motion on a running clock (-WBStartNow), recorded on new simulators and cut into stills
apple/scripts/run-ios.sh             # what `make run-ios` runs: build, then launch in demo mode at the screenshot instant
apple/scripts/timetable-screenshots.sh # the timetable's own scroll area (TimetableScrollTests) on a new iPad and iPhone, light and dark
apple/scripts/directions-acceptance.sh # directions to the terminal, both apps: the flows on a new iPhone and iPad (fake installed map apps, nothing opens), then screenshots light/dark/AX5/es/zh-Hant
apple/scripts/check-localizations.sh # every string the apps show, translated in es, zh-Hant, zh-Hans, tl, fil and vi (xcodebuild -exportLocalizations; CI runs it)
apple/scripts/accessibility-audit.sh # both apps: performAccessibilityAudit (every type) + label checks on every screen, light/dark, default/AX5, a new iPhone 17 Pro; any issue not filtered as noise (`A11yFindings.notAnIssue`) fails (a real finding that has to wait goes in `A11yFindings.known` as an expected failure)
```

The acceptance scripts create their own simulators and delete them
afterwards (`KEEP=1` keeps them); never reuse or change a simulator you
didn't create.

Commit `WhenBoat.xcodeproj` exactly as XcodeGen writes it. Xcode, while it
has the project open, re-saves the active `WhenBoatWatch.xcscheme` in its
own format a few seconds after XcodeGen writes it; CI compares against
XcodeGen's output, so regenerate (`make apple-project`) right before
staging the project.

Open in Xcode with `open apple/WhenBoat.xcodeproj`. Use the `WhenBoat`
scheme for iPhone, iPad and Mac, the `WhenBoatWatch` scheme for the watch,
and the `Woodstock` scheme for Woodstock by WhenBoat (`WoodstockUITests` for
its flows).

## Invariants

- Chrome strings are localized through String Catalogs, one
  `Localizable.xcstrings` per target (plus `InfoPlist` and `AppShortcuts`
  for WhenBoat and Woodstock, and WhenBoatUI's own with `bundle: .module`);
  engine strings never go in them. A new user-visible string: a literal in
  a SwiftUI text API, or `String(localized:)` where a `String` is passed,
  whole sentences per variant, added translated to every catalog of every
  target that compiles the file
  ([docs/platforms/apple.md](../docs/platforms/apple.md#language-and-localized-chrome),
  glossary in [docs/localization.md](../docs/localization.md)).
  Settings → `Language` opens the system's per-app language; the app keeps
  no language setting. Engine words take `lang`: every surface passes
  `EngineLanguage.current` (the app via `AppModel.lang`), never a locale,
  and chrome never compares engine words
  ([docs/platforms/apple.md](../docs/platforms/apple.md#engine-language)).
- Domain logic lives only in `WhenBoatKit`. Views render
  `ClockState`/`Answer`; they never compute.
- The commute model
  ([docs/platforms/apple.md](../docs/platforms/apple.md#the-commute-model-which-trip-your-timing-trip-memory),
  spec [docs/domain/commute-model.md](../docs/domain/commute-model.md)):
  there are no saved commutes. The trip on screen is `TripChooser.choose`
  through `TripVisit` in `AppModel.tripState` (`AppModel+Trip.swift`):
  chosen again only on a show, a located terminal, a pick, the memory, the
  seed or new data, never on a clock tick, and a visit that shows a pick
  renews it. A pick (`AppModel.pickTrip`, also a tapped alert) always
  wins; captions and the announcement are the engine's. Every usual time
  is read with `UserSettings.usualTime(…, catalog:)`, so renamed
  terminals keep their minutes. `Plan.trip` (`TripPlan`, in memory, never encoded) carries the
  usual time, the pace and the estimate's hold (it outlives its band,
  `PaceHold.unbandedBasis`); a plan without it follows
  the older rules, which the scenario fixtures still pin. The trip memory,
  the pick and whether setup was answered live in the device file
  (`TripFiles.device`: Application Support, excluded from backups, app
  only); widgets, intents and the watch follow the decision
  (`TripFiles.decision`, `TripSurface.state`) and never read the memory or
  location (`TripFileTests`). Neither file is ever in `UserDefaults`, and
  `TripDevice`, `TripDecision` and `TripLeg` print redacted like a fix. The
  gate (`atTerminal`) is read at the answer's `now`, never cached from the
  fix, and lapses with it (`TripPlan.gateUntil`). `ClockState.takesLine`
  still says whether a typed time is a drive's; the boarding line adds no
  minutes, so no leave-by reads it.
  Settings are schema 6 (`UserSettings.currentSchema`: 4 is 3 plus the
  one-time `Arrive early` reset of a stored 0, `SettingsCodec.toV4`; 6 turns
  a stored `Walk or drive` into per-terminal ways, `SettingsCodec.toV6`; 5
  was never released); add a `SettingsCodec.steps` entry for every new
  schema, and never rewrite the legacy keys' meaning (migration reads
  them for one release). `Commute`, `HeadsUpPlanner` and
  `ClockState.make(settings:store:now:routeOverride:only:)` stay for that
  release and for the older fixtures: new surfaces use `TripSurface`.
- The picker sheet (`TripPickerSheet`) lists terminals by name, with names
  only: never minutes, a distance or a way of getting
  there. Its `Near you` group is the engine's rows
  (`HereController.nearYou(listed:)` → `Travel.nearYou`: the located
  terminal or candidates, then terminals within 30 minutes by the quickest
  way there, quickest first, at most 4, and none when that is one terminal
  or every terminal the picker lists; pinned by `near/cases.json`
  `nearYou`, detail in
  [commute-model.md](../docs/domain/commute-model.md#near-you-the-pickers-closest-terminals)),
  never a list the view builds itself. `TerminalChoice` (WhenBoatKit, `TerminalChoiceTests`) orders
  the picker, the first run's list, the watch's lists (`WatchTrip`) and Siri's.
- `WBClock` is injected everywhere (app, watch, widget provider, App
  Intent); the stopwatch measures elapsed time with `ContinuousClock`.
  Surfaces wake at `ClockState.nextRefresh` / `Engine.nextTextChange`
  (which includes terminal-local midnight) and never poll. Launch
  arguments: `-WBDemo YES`, `-WBFixedNow 2026-12-07T16:48:00-08:00`,
  `-WBClock h24`, `-WBOpen timetable|reminder|settings|route|route-to|notices`
  (Mac: `settings` opens the Settings window, `settings/timing-memory` or
  `settings/settings-privacy` at that page)
  (Debug: `-WBDemoFresh YES` starts demo mode with nothing left armed or
  remembered, `-WBSetup ask|fallback` shows the first run, `-WBSetup done` skips it for one launch,
  `-WBDemoLegacy YES` migrates a schema 2 commute at launch,
  `-WBGettingThere walk|bike|drive|other` answers `Getting there` in demo mode,
  `-WBOwnTime <terminal>` marks a demo terminal as reached your own way).
  The main screen's mode row (`TravelModeRow`, `GettingThereRow`) and
  Settings' `Getting there` show under one rule, `AppModel.choosesGettingThere`,
  and write through the same model calls (docs/design/mode-picker.md), for
  the trip's FROM only: the way of getting there is remembered per terminal
  (`TerminalTime.gettingThere`), read only through
  `UserSettings.gettingThere(from:)`; `-WBGettingThere` sets the default.
- Demo mode uses its own settings suite and cache directory (phone and
  watch), so it never touches real data, and never talks to the paired watch.
- Saved terminal ids are read through the catalog's `retired[].replacedBy`
  (`UserSettings.following`, applied in `ClockState.make`): compare a
  commute's terminals with a state's only after following
  (`AppModel.followedSettings`), and never write the followed ids back
  except when the rider saves the commute.
  An armed reminder's terminals are followed too, in reconcile and at
  delivery (`ReminderPlanner.reconcile(_:following:…)`), which re-keys it
  under the ids the timetable uses now; `AppModel.show(from:to:)` follows
  a tapped alert's pair.
- No App Transport Security exception in any Info.plist or in
  `project.yml` (a build-setting value arrives as a string, which ATS
  doesn't read as false; `ProjectConfigTests`).
- `SavedReminders` judges "already due" on the injected clock
  (`AppConfig.current.clock`), never on a `now` captured before an await.
- The full timetable (`TimetableView`) is its own scroll area. It opens
  on the answer's boat (a tapped alert's sailing first) and follows it until
  the rider scrolls; only a new trip moves it after that, and a tick never
  does. This is the web board's rule (`TimetableCentering`). Rules and tests:
  `../docs/platforms/apple.md` "The timetable's own scroll area".
- Woodstock's `Full timetable` lists the boat you're on (no arrival, with
  its connection line); its main screen doesn't.
- The timetable cache is excluded from backups; settings and reminders are
  backed up.
- `SnapshotStore` keeps each timetable version in `versions/<generation>/`
  and `state.json` names the live one. Replace a timetable only through
  `stage(version:)` + `commit` (readers, the widgets included, switch in one
  atomic write); write in place (`write(_:to:)`) only days of the live
  version. A same-version refresh keeps every contiguous day it holds, and
  restaging the live version (the one-time move of a pre-generation flat
  store) starts from its checked files (`seed`). Overlapping
  `SyncEngine.refresh` calls share one refresh. Never empty the store to
  replace it: Reset uses `BundledTimetable.reinstall`.
- Realtime is polled only while the answer is visible (`AppModel.setVisible`,
  `SyncEngine.pollRealtime`), at the manifest's interval; never in demo mode.
- A failed sync (a covered day that answers 404 included) is tried again only
  while the answer is visible: `SyncEngine.retryFailed`, in the app and the
  watch, after a relaunch too (`lastSyncError`). One that brought nothing
  (`changed: false`) reloads no widgets.
- Advisories (`docs/domain/advisories.md`): `/alerts` is fetched while
  the main view is visible (`AdvisoryModel`, `SyncEngine.pollAdvisories`),
  and in a background refresh, never in demo mode; `Advisories.select` (WhenBoatKit)
  picks the one banner. `AdvisoryModel` (WhenBoatKit) reports every change
  that isn't the app's own recompute (a fetch, the full route ids, a
  dismissal) through `onChange`, so the app reschedules its wake-up. It shows above the answer panel and the timetable
  sheet's list only: never on widgets, the Lock Screen, Live Activities,
  the watch, complications or the Mac menu bar (label or popover). The watch
  app asks too, for suspended boats only (`WatchApp.swift`). Debug
  `-WBDemoAdvisory YES|noService|suspended|unconfirmed` caches synthetic
  ones for screenshots, and
  `-WBDemoBoats YES` names likely boats.
- Parking (`docs/flows/parking.md`): `ParkingModel` (WhenBoatKit) asks only
  where the manifest lists `parking` and only while the main screen shows the
  answer or the timetable. The line (`ParkingLine`) never changes an answer, a
  row or a reminder, and no other surface reads it. `-WBDemoParking
  rules|live` shows an invented lot.
- How full a boat usually is (`docs/flows/how-full.md`): `BusyModel` follows the
  same rules, on the main screen and the full timetable alone. `-WBDemoBusy YES`
  saves invented counts.
- Route alerts ([docs/domain/route-alerts.md](../docs/domain/route-alerts.md)):
  opt-in, off by default. Only `RouteAlertsModel` asks for a push token or
  calls the push Worker, and only while the switch is on or being undone.
  `AppModel.routeAlerts` is nil, and Settings has no switch, without
  `WB_PUSH_BASE`; `WhenBoatDirect` never has it. Debug `-WBDemoRouteAlerts
  YES` shows the setting in demo mode, with nobody contacted.
- The Mac menu-bar popover keeps what it opens: a sheet shows in place of
  its clock (`PopoverSheetContent`), and views that open or close a sheet
  go through `ShowSheet` and `CloseSheet` (`SceneSupport.swift`), never
  `model.presentedSheet` or `dismiss` directly. Settings opens alone
  (`MenuBarPopover.openSettingsAlone`). The route's stops are buttons with
  a `blue` chevron and a press/hover wash (`StopChevron`,
  `StopButtonStyle`; docs/design/components.md "Route").
- Reminder reconcile is the engine's `ReminderPlanner.reconcile`; the
  scheduler only carries out its action (end, keep, remove, fire now, move
  earlier) and shows its words. A `rekey` (a renamed trip) moves the OS
  request to the new key silently, adding the new one before withdrawing the
  old; a confirmation on screen follows only its ids
  (`ReminderPlanner.followRekey`), and the Live Activity's shown mark
  follows it (`LiveActivityPlanner.shown`). Every leave alert's request
  carries its reminder (`ReminderScheduler.userInfo`). An alert that
  arrives while the app is in front goes through `ReminderPlanner.deliver`
  (`NotificationRouter` → `AppModel.presentation`), judged by the armed
  reminder or else the one it carries (`ReminderPlanner.delivered`):
  nothing for a boat that has gone, the removal notice for a cancelled one.
  The main screen and the timetable draw their rows as a table
  (`SailingTable`), each day under `Labels.tableDay`; the widget's rows from
  another day carry `Labels.rowDay` under the time. The Likely boat column
  (`LikelyBoats`) never changes an answer or a row's words
  (`../docs/flows/likely-boat.md`).
  On the Mac, `WindowVisibility` (the window's own occlusion and close)
  says when the main window or the menu-bar popover shows it. A poll
  restarted within one interval waits out the rest of it.
- Negative tracking goes through `Text(_:innerTracking:)` (WhenBoatUI
  `TrackedText.swift`): `.tracking(-…)` also takes the amount off the last
  glyph, SwiftUI clips a text to its frame, and the `8` of `Leave here in 18 min`
  lost its right edge. SwiftLint's `negative_tracking`
  refuses it (the system timer, `Text.leaveTimer`, is the one exemption: it
  can't be attributed, and its -0.02 em stays within a tabular digit's side
  bearing); `TrackedTextTests` renders every last digit at every number
  size, each headline word ending a wrapped line, and the timer, cut at the
  frame's right edge, and expects the same pixels. A glyph before a space
  or line break keeps its advance too (the space takes the amount).
- Widgets and complications show the absolute leave-by time. Only the app,
  the watch app, the Live Activity's system timer and the complications'
  system timer during a watch countdown (`WatchCountdown`, started on the
  watch, docs/surfaces.md "Watch countdown") count down.
- `Shared/App/` is compiled into the app and the widget extension (config,
  reminder scheduler, Live Activity attributes and adapter, `StopTripIntent`,
  the intents the widgets and the control use). Keep it free of app-only
  types; app-only intents live in `WhenBoat/Intents/`. What intents read
  and do without intent types (`IntentContext`, `ReminderActions`) is
  `Shared/App/IntentSupport.swift`, which Woodstock compiles too; which
  state and words each answer uses is WhenBoatKit's `IntentAnswers`
  (docs/domain/siri.md; `IntentAnswersTests`, `AppShortcutsTests`). Live Activity
  strings come from `LiveContent.make` and intent strings from the engine,
  never from the views.
- The Live Activity ([docs/platforms/apple.md](../docs/platforms/apple.md#live-activity-and-dynamic-island-ios),
  spec [docs/domain/live-activity.md](../docs/domain/live-activity.md)) is
  local only (`pushType: nil`, no push token). Its content state is
  `LiveActivityState` (WhenBoatKit `LiveActivityRun.swift`: the engine's
  content, fallback, `follow` and the demo offset; under 4 KB,
  `LiveActivityRunTests`); every engine result goes through
  `LiveActivityRun.action` and `LiveActivities.apply`. Every presentation
  draws `fallback` when `context.isStale` (`HereChecksTests.everyPresentationHasAStaleBranch`).
  Every color in it comes from one `LivePalette` (WhenBoatUI), read from
  the environment, never a `WB.*` token, and the Lock Screen paints its own
  ground. Without that, a dynamic token can resolve in a different
  appearance from the ground behind it, which makes the words unreadable
  (`LivePaletteTests`; spec "Colors").
  `LiveActivities` (Shared) never sees location: On my way is
  `LiveTripController` (WhenBoat only, app process), started only by a
  rider's tap on the answer panel, in the reminder sheet or on the leave alert's `On my way`
  action, never by a URL, intent, widget or background task
  (`noURLOrIntentStartsATrip`). Its location is a `CLBackgroundActivitySession`
  + `liveUpdates` in `CoreLocationProvider` (`#if !WOODSTOCK`), behind
  `LiveTripGate.check` on every fix and at every launch, at most one
  evaluation per 20 s; bands and `LiveMemory` stay in its memory.
  `UIBackgroundModes` `location` is WhenBoat's only. Woodstock's countdown
  (decision 13a: `Show on Lock Screen` under the answer) is built but
  switched off (`LiveFeatures.woodstockCountdown`). Debug:
  `-WBDemoLive show|trip`, `-WBDemoTrip onTrack|close|cannot|arrived`,
  `-WBDemoLiveAt <instant>`. Surface screenshots run with
  `TEST_RUNNER_WB_SCREENSHOTS=1` (`WhenBoatUITests/SurfaceScreenshots`) and
  `apple/scripts/live-activity-screenshots.sh` (`LiveActivityScreens`);
  `-WBWidgetDemo YES` (Debug) puts the widgets on the demo instant.
- Views read the alerts still to come from `AppModel.waitingReminders` (and
  `armedKeys`), never `scheduler.armed`: SwiftUI can't observe the scheduler,
  so a view reading it (the panel's `Reminder set · 5:00 PM`) goes stale.
  They follow `armedReminders`, the mirror `recompute` refreshes, which also
  keeps an alert that has sounded until its boat leaves. Anything that
  changes the armed list ends in a `recompute`.
- Reminder confirmations come from `ReminderPlanner`, and they appear only
  after `UNUserNotificationCenter.add` succeeds. They stay only while that
  alert is armed as stated and has yet to sound (`ReminderNotice.confirms`,
  `ReminderPlanner.confirmationHolds`, checked at every recompute).
- The scheduler hands requests to the OS through `ReminderQueue.schedule`
  (an `AlertQueue`; tested with a fake): a request under the same key
  replaces the old one only once the OS accepts it, so a refused edit
  leaves the armed alert pending. Reconcile ends with
  `ReminderPlanner.merge`: a reminder the rider armed, edited or removed
  while reconcile awaited the OS stays as the rider left it, in the saved
  list and the OS queue. Every writer of the saved list (the app's
  scheduler, each App Intent's, delivery, reconcile) goes through
  `SavedReminders` (WhenBoatKit), whose edit record is in the same App
  Group defaults, never per scheduler; `ReminderQueueTests` fails if
  anything else writes `ArmedReminder.defaultsKey`. The list has no
  setter: change it only through the store's locked operations (`put`,
  `remove`, `rekey`, `restore`, `finishReconcile`), never read then write.
  Save first, then place the OS request (`SavedReminders.arm`), and after
  an awaited placement read the saved copy again (`settle`);
  `SavedRemindersTests` covers each overlap.
- The spoken answer (`Answer.spoken`), the footnote (`Answer.footnote`;
  each surface puts its own timetable and realtime words at the `operator`
  placeholder) and the row words (`Engine.rows`, via `ClockState.rows`)
  come from the engine, pinned by every scenario. `Travel` (WhenBoatKit) is
  the from-here travel table, lookup, band labels and hold
  ([docs/domain/travel-time.md](../docs/domain/travel-time.md)); its
  location types print redacted.
- The Live Activity's content (spec:
  [docs/domain/live-activity.md](../docs/domain/live-activity.md)):
  `LiveContent.make` (`Live.swift` types, `LiveMake.swift`, with
  `LiveEngine`, `LiveWords`, `LiveCountdown` and `LiveTrip` beside it), the
  countdown and On my way in one object with its fallback, pinned by
  `service/fixtures/live/cases.json` (`LiveFixtureTests`). The app's
  Live Activity uses it (above); `CatchGlance` stays for its glance tests
  and the two-operator state test only.
- Boat progress, the track continuum (the stable rail, spec
  [docs/design/track-continuum.md](../docs/design/track-continuum.md),
  [docs/platforms/apple.md](../docs/platforms/apple.md#boat-progress-the-answer-panels-track-iphone-ipad-mac)):
  the engine's `Engine.continuum` and `Engine.continuumLayout`
  (`TrackContinuum.swift`, pinned by `service/fixtures/track/continuum.json`)
  place every sailing by time alone; the panel's foot (`TrackFoot`,
  `TrackScene`, `TrackFrame`, `TrackDrawing`, `TrackCaption`, `TrackMotion`,
  `TrackPlay` in WhenBoatUI) draws them. `ClockPanel` passes
  `AppModel.rail(_:)` (`ClockState.rail(now:slowestMinutes:noun:)`; the
  mode row's slowest way, `AppModel.railSlowest`, so a mode switch never
  rescales the rail) with the `Track`'s `boarding` and `panelSpoken`
  (`Engine.track`, pinned by `track/cases.json`). **A mode switch moves only the buoy** (600 ms sine; the
  looks change as it crosses them, the light hops at
  `Engine.continuumLightHop`); no boat moves, appears or vanishes
  (`TrackContinuumViewTests`). A tap or a resting pointer shows the
  engine's caption, tied to its glyph, in the reserved lane
  (`laneCaptions`), and washes its row (`AppModel.trackEcho`). The foot
  is a group labelled `rail.groupLabel` with one button element per drawn
  glyph speaking `mark.spoken`, in the engine's order; never a value or a
  progress bar. Every word is the engine's. Widgets, the Live Activity,
  the watch, Siri and the menu-bar label keep the static `WaveFoot` and
  `answer.spoken` (`TrackSourceChecks`). The model wakes at
  `ClockState.nextRefresh(now:track:rail:)`. Motion never reads the
  injected clock for timing (`FrameClock`); only a departed boat's drift
  and the answer's validity use it. Settings → Display → `Wave motion`.
  Debug `-WBTrackStill YES` freezes it and keeps a caption for screenshots
  (`apple/scripts/track-screenshots.sh`).
- The tap's answer (`TapFeedback`, motion spec §17.1's numbers): the glyph
  wobbles (never under Reduce Motion, never x), a light haptic, and the
  splash `SplashGate` allows (the sound setting, once a second, never over
  a leave alert or in the menu-bar popover; `splash.caf` from
  `web/brand/splash` via `make assets`, on `AppAudio`'s queue with the
  horn preview). Listen to the splash on a device before it ships.
- From where you are (iPhone and iPad, WhenBoat and Woodstock; never the
  Mac): `Use my location`, asked once on first run (`TripSetupView`) and
  switched in `TimingSettingsSection`; those two taps and `Closest to me`
  are the only things that ask (When In Use only; background only during a
  WhenBoat trip the rider started with On my way). CoreLocation only
  in `WhenBoat/Services/CoreLocationProvider.swift` (`#if os(iOS)`), behind
  WhenBoatKit's `LocationProvider`; one-shot fixes only while the main
  screen shows, at the walk's accuracy whatever the way, and only with no
  usable band to FROM.
  `HereController` (WhenBoatKit) keeps the fix, bands and
  hold in memory only (with the commute model's `nearHold` and `PaceHold`,
  `HereController+Trip.swift`) and gives the main screen's state its
  estimate (`ClockState.tripLocated`, called only from
  `AppModel+Trip.swift`). Every other surface (widgets, watch, menu bar
  label, intents, Live Activity) plans with `TripSurface.state`, which
  takes no location (a trip's claim on the Live Activity is the one
  exception, evaluated by `LiveTripController` in the app); `HereChecksTests`
  fails if their sources reference location state, if CoreLocation is
  imported anywhere else, or if the location code logs or persists. Never
  log, store, restore or put in the App Group anything location-derived.
  Demo mode injects a `Demo location` and a synthetic table (`DemoTravel`);
  Debug `-WBFixedLocation`, `-WBTravelTable` ([docs/platforms/apple.md](../docs/platforms/apple.md#from-where-you-are-location-iphone-and-ipad)).
- The journey line (commute-model.md "The journey line"): the main
  screen's route block only (iPhone, iPad, the Mac window; Woodstock's
  `DockRoute`), never the menu-bar popover
  (`ClockBody.showsJourney`), widgets, the watch, the Live Activity or
  intents. `tripHere` adds the estimate's fix's `crowMm`
  (`Journey.crowMm`), `you` and `youUntil` (`Journey.youLocation`), `atTo`
  and `ownWay` to `TripHere`; `tripLocated` keeps them with the answer's
  own `travelBasis` (the footnote's basis) and `hereBand` in
  `ClockState.journey`, in memory only, and wakes just after `youUntil`; views read `ClockState.youLine(from:)`
  (the engine's `Journey.youLine`) and draw `YouRow` above FROM and
  `RouteLine(continues:)` (the `FadingDots` after TO). Units are
  `DistanceUnits.current` (the phone's measurement system). The drawn line
  and dots are `accessibilityHidden`; FROM (WhenBoat) or the route element
  (Woodstock) speaks `spokenFrom`. `JourneyWiringTests`, and
  `LocationTests`/`WoodstockLocationTests` `testJourneyLine…` (XCUITest
  still lists hidden SwiftUI text, so only the spoken label is asserted).
- Directions to the terminal (docs/design/directions.md): one `ink2` glyph
  button on the main screen's route block only (right end of the You line, else
  after FROM's name; iPhone, iPad, the Mac window, Woodstock's `DockRoute`),
  never the menu-bar popover or any glance surface (`DirectionsSourceChecks`).
  `DirectionsFlow` (WhenBoatKit) holds the travel table's points (read once)
  and the tap: one app opens, more ask `Open directions in`, a pick is
  `UserSettings.directionsApp`; the Mac opens Apple Maps only.
  `MapAppAvailability` is the one `canOpenURL`; `DirectionsOpener` the one
  opener (MapKit, https links; never a position). Words are the engine's
  `directions.*`. Debug `-WBMapApps` fakes the installed apps and stops a
  tap opening anything (`apple/scripts/directions-acceptance.sh`).
- Shuttle-to-ferry connections (docs/domain/connections.md) show in the full
  timetable only (`TimetableView`, both apps): `AppModel.recompute` keeps
  `Connections.timetable` (WhenBoatKit; the ferry boards from the same cached
  day files, the region pack's rules) in
  `AppModel.connections`, and the row draws the engine's line and hears it
  inside its one element (`SailingRowModel.spokenLabel`). Never on the
  answer, the main screen's rows, widgets, the watch, the menu bar, the Live
  Activity, intents, notifications or reminders: `TimetableConnectionTests/
  onlyTheTimetableShowsConnections` fails if another source mentions them.
- Arrivals (docs/domain/commute-model.md section 4): WhenBoat's main rows
  and timetable show the engine's `arrives 5:45` after the row words
  (`SailingRowData.arrival`, laid out by `SailingRow` with
  `DotSeparatedText`) and the boat you're on (`ClockState.departedRow`,
  `departed · arrives 5:00`, not a button) until its timetable arrival.
  Never on widgets, the watch, the Live Activity, intents, notifications,
  the menu-bar title or Woodstock (`SailingRowData.showsArrivals`, `#if
  WOODSTOCK`); `ArrivalRowTests` checks the sources.
- No telemetry in v1: `Telemetry.available` (WhenBoatKit) is the one
  build-time flag and is `false`, so no
  `POST /v1/telemetry`, no once-a-day markers, no route counts switch or
  copy, and `PrivacyInfo.xcprivacy` has nothing for it. If it is ever
  turned on, it is opt-in only (`UserSettings.shareRouteCounts`, off by
  default; earlier builds' `telemetryEnabled` is never read).
  [docs/platforms/apple.md](../docs/platforms/apple.md#privacy-and-backups).
- Owner inputs belong in `Config/Base.xcconfig` or the untracked
  `Config/Local.xcconfig`. Release talks to `https://api.whenboat.com`,
  Debug to `http://localhost:8787`; the site is `https://whenboat.com`.
  Never commit certificates or secrets.
- The real timetable snapshot ships in `WhenBoat/Resources/Timetable/` and
  `WhenBoatWatch/Timetable/` (generated by `make bundle-timetable`; don't
  hand-edit). `BundledTimetable.installIfNeeded` installs it on launch when
  the cache is empty or the bundle is newer and covers today (and adds days
  a same-version cache lacks), never one the service has replaced, so a fresh install never shows an empty
  screen. The widget extension installs 10 days itself, from the containing
  app's bundle, when the store is empty. The travel table ships in
  `WhenBoat/Resources/Travel/` (`npm run travel -- ship`, then `npm run content -- build`; read lazily as
  part of the region pack, `RegionPack.swift`, never by the watch or
  widgets; none means no estimate). After adding resources or sources,
  run `make apple-project`.
- Woodstock is a variant, never a fork ([docs/platforms/apple.md](../docs/platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant)).
  Info.plist `WBVariant: woodstock` picks the Harbor-night palette
  (`WBVariant.current`) and the fixed pair (`AppConfig.fixedPair`,
  `FixedPair.shape` on every settings change; a direction shown for a
  moment, from a tapped alert, gets its own FROM dock's usual time in
  `AppModel.tripState`). The app and its widgets compute
  with `TripScene.make(…, only:)` and `TripSurface.state(…, only: fixedPair)`: a timetable without the
  shuttle's docks gives their empty state, never the catalog's first route
  that `make` falls back to (WhenBoat passes nil and keeps it). The
  `WOODSTOCK` build condition leaves WhenBoat-only surfaces (On my way
  trips and their location, WhenBoat's intents, watch bridge) out of shared
  files; Woodstock's own two App Shortcuts are `Woodstock/Intents`;
  Woodstock's next-shuttle Live Activity is compiled but off (decision
  13a). Shared views take colors from the `WB` roles
  (`accent`, `lead`, `dot`, `number`, `sea`, `wave`, `routeLine`, `boat`,
  `boatEdge`), never `WB.blue`, unless the view is WhenBoat-only; in
  WhenBoat each role is the token it replaced. A file added to the app that
  Woodstock needs must be added to its `sources` in `project.yml`.
- Visual work follows `.agents/skills/whenboat-design`: tokens only from
  `Theme.swift` (`WB.*`, `Font.wb*`), Helvetica Neue, one sky panel, one
  blue accent, one boat on the wave. Strings come from the engine verbatim;
  lay out ` · `-joined strings with `DotSeparatedText` (no orphaned dots).

## Several operators

One region can hold several operators' boats (Golden Gate Ferry beside
San Francisco Bay Ferry). The rules are written once
in [leave-time.md](../docs/domain/leave-time.md#several-operators) and pinned
by `service/fixtures/operators/cases.json`; the engine names (`pairOperators`,
`operatorLine`, `operatorAlerts`, `locationApplies`) are in the feature
skill's [platform map](../.agents/skills/whenboat-feature/references/platform-map.md).
UI code never names an operator itself. Settings → About lists each
operator's last date with `Labels.operatorRanges`. Screen-level tests on
real two-operator data: `TwoOperatorStateTests` (not run in a simulator).
