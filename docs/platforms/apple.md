# Apple: iPhone, iPad, Mac, widgets and watch

## Deployment targets

| Platform | Minimum | Why |
|---|---|---|
| iOS / iPadOS | **18.0** | `@Observable` and Swift 6 concurrency without back-deploy shims; interactive and accessory widgets; Control Center / Lock Screen controls (`ControlWidget`); Live Activities with `ActivityContent`; App Intents and Shortcuts phrases; dark and tinted app icon variants. Covers the large majority of active iPhones two OS releases back. |
| macOS | **15.0** | `MenuBarExtra(isInserted:)` + `.window` style, `@Observable`, interactive desktop and Notification Center widgets, iOS-style `group.` App Group identifiers, the same SwiftUI feature set as iOS 18. |
| watchOS | **11.0** | WidgetKit complications (accessory families) and SwiftUI `containerBackground`; pairs with iOS 18. |

Built with Xcode 27.2 (Swift 6.4, `SWIFT_VERSION = 6.0` language mode,
strict concurrency complete). Rules of the next language mode are on in
`project.yml` and `WhenBoatKit/Package.swift`, the same list in both:
`ExistentialAny`, `InferIsolatedConformances` and `MemberImportVisibility`.

## Structure

- `WhenBoatKit` is a local Swift package with two products:
  - `WhenBoatKit` is pure domain and data: models, engine, direction,
    reminders, estimates, board builder, snapshot store, sync, settings with
    migrations, demo data, the advisory banner's model (`AdvisoryModel`),
    the route-count sender (`Telemetry`), which is off in v1 (see
    Privacy and backups), and "from where you are" (`Travel`,
    `HereController`, `HereLocation`, `TravelBundle`; see below). It has no
    UI and never imports CoreLocation.
  - `WhenBoatUI` holds the calm v3 "Sky panel" design
    ([../design/](../design/README.md)): the tokens in `Theme.swift`
    (`WB.bg`, `panel`, `ink`, `ink2`, `blue`, `rule`, with dark and both
    increased-contrast sets; `WB.Metric` geometry; Helvetica Neue type roles
    `Font.wb*` via `Font.custom(_:size:relativeTo:)`) and the components
    (`Masthead`, `GearIcon`, `RouteView` + `FlipButton`, `SkyPanel`,
    `AnswerPanel`/`AnswerText`, `NoteLine`, `WaveFoot`/`WaveShape`, the
    app panel's track `TrackFoot` (see "Boat progress" below), `SailingRow`, `MiniRoute`, `DotSeparatedText`, `WBPrimaryButtonStyle`,
    `WBLinkButtonStyle`, `WhenBoatMark`, and the advisory Notice:
    `AdvisoryNotice`, `AdvisoryGlyphView`, `DismissButton`). The app,
    widgets, menu bar and watch share them.
- `WhenBoat` is one multiplatform app target for iOS, iPadOS and macOS:
  - **iPhone**: the compact screen. The timetable, reminder, settings and
    setup open as sheets.
  - **iPad and Mac window**: two columns, the clock beside the full
    timetable. Space flips direction; ⌘R refreshes, ⌘T opens the timetable
    and ⌘D switches direction (Mac menu bar, and the iPad's hardware-keyboard
    menu).
  - **Mac menu bar**: `MenuBarExtra`. The label is WhenBoat's mark only,
    as a 28 × 14 pt template image, never the app name. In the `leave` and
    `leaveNow` states it adds one short time: `12 min` within the hour,
    `Leave 5:00` further out, or `Leave now`. Its VoiceOver label is the
    spoken summary, and hovering shows the zone note when the Mac is in
    another zone. The popover is the compact screen at 340 pt (the narrow
    layout), then `Open WhenBoat` and `Quit`. Everything it opens stays in
    it: a stop's picker, a reminder, the timetable or the notices show in
    place of the clock under a `Back` (Escape works too) and close back to
    it, and the gear opens the Settings window on its own
    (`MenuBarPopover.openSettingsAlone`). Only `Open WhenBoat` brings the
    main window forward. WhenBoat is menu-bar only by default
    (`LSUIElement`); Settings → Menu bar has Show in Dock and Show in menu
    bar.
- `WhenBoatWidgets` is one widget extension for **iPhone, iPad and the Mac**
  (`supportedDestinations: [iOS, macOS]`, embedded in the app on both), styled
  per [../design/surfaces.md](../design/surfaces.md). It holds:
  - **Small**: `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane` on
    `panel` with the wave (and the boat) along the bottom edge. Title and
    ferry are the engine's glance strings (`Answer.absoluteTitle`,
    `Answer.ferry`, pinned by `service/fixtures/glance`): outside the leave
    states the title is the engine's headline, and the line under it is the
    engine's detail (`glanceDetail`: the boat to come and its day, or why).
    Each widget and complication is one VoiceOver stop with the engine's
    sentence (`spokenGlance`).
  - **Medium (interactive)**: the small layout in a fixed 120 pt column
    (`to Alameda Seaplane` included, as surfaces.md specifies and Android
    shows), then the route in miniature with a ↕︎ flip button, the next line
    and, for demo data, `Demo timetable` (in the right column, so the left
    one ends well clear of the wave). The
    button is `Button(intent: SwitchDirectionIntent())`: it shows the other
    way until the decision's next leg (`TripSurface.flipped`), in the widget
    extension's process, and the timeline reloads. The app makes it a pick
    when it next runs.
  - **Large (iPad and Mac only)**: the medium layout, then the next four
    sailings as rows (`leave 5:00`, status words struck through, the bell for
    an armed alert) with `rule` hairlines.
  - **Lock Screen** rectangular, inline and circular (iOS). The rectangular
    one uses `ViewThatFits`: at large text it drops the third line, and the
    second line falls back to `5:20 ferry` alone, instead of clipping. Demo
    data keeps a visible marker on every accessory: `Demo timetable` stays
    as the rectangular widget's last line to go (then `Leave 5:00 · Demo`),
    inline adds `· Demo`, circular adds `DEMO`, and the watch corner's label
    reads `Demo · Leave by`. With no leave time, circular and corner give the
    boat's departure under `DEPARTS` and `Departs at`, and with no boat to
    take, the boat alone.
  - **Mac**: small, medium and large on the desktop and in Notification
    Center, reading the same App Group as the menu-bar app.
  - **Live Activity and Dynamic Island** (iOS), see below.
  - **Control** (iOS 18): "Remind me for the next boat" in Control Center,
    on the Lock Screen and on the Action button, see below.
- `Shared/App/` is compiled into the app **and** the widget extension:
  `AppConfig`, `ReminderScheduler`, the Live Activity attributes
  (`LiveActivityAttributes.swift`) and adapter (`LiveActivities.swift`),
  `StopTripIntent` (`LiveTripIntents.swift`), and the intents the extension
  needs (`SharedIntents.swift`: `SwitchDirectionIntent`,
  `RemindMeToLeaveIntent`, `SailingEntity`). `WhenBoat/Intents/` holds the app-only intents,
  entities, snippets and the App Shortcuts provider.
- `WhenBoatWatch` is a minimal watch app, with a swap button and a trip
  picker whose choice stays on the watch
  ([The watch's own choice](#the-watchs-own-choice-swap-and-trip-picker)).
  `WhenBoatWatchWidgets` provides
  the complications (rectangular, inline, circular, corner). Its code is
  shared with the phone widgets through `Shared/Widgets/`
  (`LeaveTimeline.swift`: the entry and `LeaveProvider`; `WidgetParts.swift`:
  the glance, leave block, rows and accessories; `WhenBoatWidget.swift`:
  WhenBoat's layouts, the flip and its widget bundle).
- `Woodstock` and `WoodstockWidgets`: Woodstock by WhenBoat, below.

## Woodstock by WhenBoat (iPhone and iPad variant)

Built from the approved study D "Harbor night"
([../design/woodstock.md](../design/woodstock.md)). It's a second app target
in the same project, not a fork: it compiles WhenBoat's model, views and
services file by file (`project.yml` lists them) and links the same
`WhenBoatKit` and `WhenBoatUI`.

| | WhenBoat | Woodstock |
|---|---|---|
| Targets, scheme | `WhenBoat`, `WhenBoatWidgets` | `Woodstock`, `WoodstockWidgets`; scheme `Woodstock` (and `WoodstockUITests`) |
| Bundle ids | `com.whenboat.app`, `.app.widgets` | `com.whenboat.woodstock`, `com.whenboat.woodstock.widgets` |
| App Group | `group.com.whenboat.shared` | `group.com.whenboat.woodstock` (`WB_APP_GROUP` set per target in `project.yml`) |
| Home-screen name | WhenBoat | Woodstock (`CFBundleDisplayName`, also the app's name in its own sentences: `Notifications are off for Woodstock…`) |
| Icon | `WhenBoat/Resources/Assets.xcassets` | `Woodstock/Resources/Assets.xcassets` (generated by `make assets` from `web/brand/woodstock-harbor.svg`) |

**The variant configuration.** Two switches, both set only by the Woodstock
targets:

- Info.plist `WBVariant: woodstock` (app and widget extension). WhenBoatUI
  reads it once (`WBVariant.current`) and resolves `WB.*` to the Harbor-night
  tokens (light, dark and both increased-contrast sets from the study's
  `:root` blocks). Shared components take semantic roles (`WB.accent`,
  `lead`, `dot`, `number`, `sea`, `wave`, `routeLine`, `boat`, `boatEdge`);
  in WhenBoat each role *is* the token it replaced (`accent` is `blue`,
  `number` is `ink`, `boatEdge` is nil), so WhenBoat draws exactly as before
  (unit test `whenBoatRolesAreItsOldTokens`, and pixel-identical WhenBoat
  screenshots before and after). `AppConfig` reads the same key: `fixedPair`
  (the water shuttle) and `appName`.
- Build condition `WOODSTOCK`: leaves WhenBoat-only surfaces out of the
  shared files: On my way trips and their location (`LiveTripController`,
  `StopTripIntent`, the leave alert's action, the adapter's trip session),
  App Intents and App Shortcuts (the intent-changed observer), the watch
  bridge. Woodstock compiles the next shuttle's Live
  Activity (decision 13a): its app `LiveActivities.swift`,
  `LiveActivityAttributes.swift` and `AppModel+Live.swift`, its widget
  extension `CatchLiveActivity.swift`. It is **off**
  (`LiveFeatures.woodstockCountdown` is false, so `LiveActivities.available`
  is false, and the target has no
  `NSSupportsLiveActivities`): `Show on Lock Screen` never shows. The Woodstock targets don't compile `SharedIntents.swift`,
  `WhenBoat/Intents/`, `WhenBoat/Mac/`, `WatchBridge.swift`,
  `SettingsView.swift` or `WhenBoatApp.swift`.

**Settings on the fixed pair.** Woodstock's direction, dock times and margin are the commute
model's (`seed` and the pick, `terminals`, `bufferMinutes`; see
[The commute model](#the-commute-model-which-trip-your-timing-trip-memory)),
its Settings show `TimingSettingsSection(companion: true)`, and a direction
shown for a moment uses its own FROM dock's usual time through
`AppModel.tripState`. `FixedPair.shape` and `choosing` also write the older
browse fields, and a store from before the commute model is moved from them,
so they stay in the settings when the saved commutes are
[deleted](#the-commute-model-which-trip-your-timing-trip-memory):
`browseRoute` is the direction last chosen (remembered in the App Group,
Towards Oakland before any and after Reset), `browseAccessMinutes` the time to
that direction's FROM dock, kept per dock in `accessMinutesByTerminal`
(nil and never encoded in WhenBoat, so WhenBoat's stored settings are
unchanged), and `browseMarginMinutes` the margin. `AppModel.settings` runs
`FixedPair.shape` on every change when `config.fixedPair` is set (and on
load, reload and Reset); the widget provider shapes what it loads too.
A tapped alert or a reminder alternative may show the other direction for
a moment without choosing it (the shared `transientRoute`): its answer uses
the time to *its own* FROM dock (`UserSettings.usualTime`, in
`AppModel.tripState`), never the remembered direction's, which would be
non-conservative when that dock is farther (unit test
`showingTheOtherWayForAMomentUsesItsOwnDock`; UI test
`testAnAlertForTheOtherWayUsesItsDockAndTheSwitchGoesBack`: 8 min to Alameda
Landing, 20 to Jack London Square, the alert shows `Leave by 5:15 PM for the
5:37 PM ferry` and `20 min to the dock`, not the 5:15 ferry). Tapping the
remembered half then goes back to it: `AppModel.browse` and
`returnToTrip` recompute when they end a transient view even if the
saved settings don't change (`endingTransient`; the same fix applies to
WhenBoat's route picker and `Back to my trip` after a tapped alert).

**Only the shuttle.** When the timetable lacks either terminal of the
route, `ClockState.make` falls back to the catalog's first route, which
suits WhenBoat's browsing after a terminal retires. Woodstock's app
(`AppModel.recompute`) and widget (`LeaveProvider.entries`) call
`ClockState.make(…, only: config.fixedPair)` instead, so a timetable
without the shuttle's docks (a suspension retires them, a feed renumbers
them) gives the empty panel under the remembered direction and the
widget's empty state, never another route's answer worked out with
Alameda Landing's minutes under `Towards Oakland`, and nothing to arm an
alert for; a tapped alert for another route shows none either. WhenBoat
passes nil and is unchanged. Android does the same (`woodstockUiState`,
`woodstockWidgetUiState`). Unit test
`neverAnotherRouteWhenTheTimetableLacksTheShuttle`; UI test
`testATimetableWithoutTheShuttleShowsNoOtherRoute` (Debug `-WBDemo YES
-WBDemoNetwork bay`: the demo bay, which has no shuttle).

**Screen.** `Woodstock/Views/WoodstockScreen.swift`: the masthead
(`Masthead(name: "Woodstock", byline: "by WhenBoat")`, one heading), the
`DirectionSwitch` (drawn as two halves; `accessibilityRepresentation` is a
segmented `Picker` given the drawn switch's height, so each segment's
accessibility frame is its half, 44 tall, never over the route below (it
was 98 tall before the height was pinned): XCUITest finds one segmented
control with the chosen half selected. From AX1 the halves stack, where a
segmented control's side-by-side segments would cross them, so the drawn
halves themselves are the elements: a container labelled `Direction` with
the tab-bar trait, each half a button, the chosen one `Selected`, frames
exactly the drawn halves. The exact VoiceOver announcements (`1 of 2`, `Tab`)
are not yet checked on a device; Space presses the other half; halves are
capped at AX2),
the `DockRoute` (dock labels `Alameda Landing` / `Jack London Square` from
`Woodstock.dockLabels`, spoken with the catalog's official names), then
WhenBoat's own `ClockAdvisory`, `ClockPanel` and `ClockFooter` (split out of
`ClockBody` for this; WhenBoat composes them exactly as before; on a day the
pair has no boats, the engine's `noServiceToday`, every Monday, Woodstock
lists no rows (`ClockFooter(listsRows: false)`, `Full timetable ›` 6 pt
under the panel, the track's 48 pt foot with its label lane between) and
the panel puts 30 pt between its words and the wave
(`ClockPanel(waveGap:)`, the study's `.quiet .wave`), with no `Remind me to
leave`, which the panel offers only in the leave states, UI test `testMondayShowsNoRowsAndNoRemindAction`; WhenBoat keeps
its rows and 32 pt in every state; the panel's
`Reminder set · 5:00 PM` reads `AppModel.waitingReminders`, the alerts still
to come of `armedReminders`, the observable mirror of the scheduler's saved list that every arm, removal, reconcile and
delivery refreshes through `recompute`, because SwiftUI can't observe
`ReminderScheduler.armed`), and the
footer `8 min to the dock + 2 min early` at the foot of the screen. iPad:
WhenBoat's two columns. Sheets: WhenBoat's timetable, reminder sheet and
notices list, which take the dock labels from the `terminalLabels`
environment value (empty in WhenBoat), and `WoodstockSettingsView` (your
timing per dock, leave alerts, Display with `Wave motion` alone, privacy, who makes the app (`AuthorSection`), About, Reset).
About has the last date the shuttle's operator is verified through
(`VerifiedThroughRow`, `FixedPair.lastDate`), the timetable's version, the days
saved on the device (`9 days saved offline (Sun Dec 6 – Mon Dec 14)`, from
`SnapshotStore.state.cached`) and `Update now` (`TimetableVersionRows`), then
`Timetable data from San Francisco Bay Ferry. Not affiliated with San Francisco
Bay Ferry.` and the links. WhenBoat's About uses the same rows in
[the same order](../design/components.md#about); with no timetable both show
`NoTimetableRows`.
Leave alerts is `LeaveAlertsSection`, shared with WhenBoat. Its
`Notifications are off for Woodstock` row reads the permission again
each time the scene becomes active (`.task(id: scenePhase)`), so it follows
a change made in iOS Settings, where its own `Turn on notifications` goes,
while the sheet stays open (UI test
`testDeniedNotificationsRowFollowsIOSSettings`: denied in context, then
turned on, off and on in iOS Settings; it needs Woodstock undecided, so it
runs on the acceptance script's fresh simulator and skips elsewhere).

**Widgets.** `WoodstockWidgets/WoodstockWidget.swift`: small, medium (and
large on iPad) on `panel` in the dark set in both appearances
(`.environment(\.colorScheme, .dark)` on the content and the container
background), the number and boat `widgetAccentable`; Lock Screen
rectangular, inline and circular through the shared accessories, with the
TO dock label as the destination. `LeaveProvider` and the parts are
WhenBoat's; no flip, no control. The next shuttle's Live Activity
(decision 13a; [Live Activity](#live-activity-and-dynamic-island-ios)) is
built but off. Gallery copy is WhenBoat's (`Leave for the ferry`).

**Demo mode.** `-WBDemo YES` installs `DemoData`'s `.waterShuttle` network
(the real terminal ids on a synthetic timetable: a boat every 22 minutes,
7-minute ride, no Monday) with the study's 8 min to each dock + 2 min
margin; the footer and widgets say `Demo timetable`.
`-WBDemoAdvisory YES|noService` caches synthetic notices on route 77075 and
at Alameda Landing. Debug `-WBDemoNetwork bay` installs WhenBoat's demo bay
instead, which has no shuttle (the empty state's UI test).

**Connections.** The `Full timetable` towards Oakland names the ferry a
shuttle is for (`For the 6:30 ferry to San Francisco`) with the note above
the list; towards Alameda has none in v1. Never on the main screen's rows,
the widgets or alerts. See [Connections](#connections-shuttle-to-ferry).

**Not built (blocked):** the ride line (`7 min ride`) has no engine string
yet; it needs a ride label pinned in `service/fixtures` first
(docs/design/woodstock.md, "Ride line"). Not in v1: watch, Mac, Live
Activity, controls, App Shortcuts, live boat position.

## Data flow

0. **Bundled timetable.** Every app ships the real region snapshot (every
   operator the region carries; sources in `NOTICE`) built by `service/tools/bundle-snapshot.ts` (`WhenBoat/Resources/Timetable/`
   and `WhenBoatWatch/Timetable/`: `sfbay-snapshot.deflate`, raw DEFLATE of
   `{apiVersion, region, generatedAt, manifest, terminals, days}`, plus the
   `sfbay-snapshot.json` sidecar). On launch (and from the App Intent, and
   after Reset) `BundledTimetable.installIfNeeded` installs it into
   `SnapshotStore` when the cache is empty, or when the bundled schedule
   version is different, was built after the cached one was published, and
   still covers today. A bundle the service has already replaced on this
   device (`state.json` keeps the version last installed, `bundleVersion`)
   stays out, so a service rollback isn't undone at the next launch. It reads the sidecar first (no decompression when
   nothing is needed), checks the sidecar's SHA-256, decompresses with
   `NSData.decompressed(using: .zlib)` (Apple's `.zlib` is raw DEFLATE), and
   stages the terminals, the day files from yesterday on and the manifest
   beside the live timetable, switching to them in one step (see the store
   below). Only the days it writes are parsed: `JSONMembers` finds the
   document's members as byte ranges, so a 10-day install peaks at about
   11 MB instead of about 40 MB for a full parse (measured on the Mac), which
   matters in a widget extension and on the watch. `lastSync` stays empty,
   so the app still asks the service as soon as it can; when the service has
   the same version (the id comes from the feed content) nothing is
   re-downloaded. The phone writes every bundled day (84 in the 2026-12-08
   bundle); the watch writes 8; the widget extension and the App Intents it
   runs write 10, from the containing app's bundle, when they find the store
   empty. A cache that already holds the bundled version but fewer of its
   days (a widget's 10, a watch that has been offline) gets the missing ones
   added in place on the next launch (`.extended`). An expired bundle on an
   empty cache still installs (its last day) and the engine says `Timetable
   expired`. Demo mode never installs it. A fresh install therefore never
   shows an empty "no timetable" screen; the empty state (`Getting the
   timetable…`, the error and `Try again`) remains only for a bundle that
   can't be read.
1. `SyncEngine` downloads the manifest (`If-None-Match`), the terminal
   catalog, and day files from yesterday through 13 days after today (the
   watch: 6). Files go into
   `SnapshotStore` inside the **App Group container** `group.<prefix>.shared`,
   so widgets read exactly what the app downloaded.
   - **The store.** `state.json` (and `realtime.json`) sit at the top; each
     timetable version lives in its own folder, `versions/<generation>/`
     (`manifest.json`, `terminals.json`, `days/<date>.json`), and
     `state.json` names the one readers use. A store written before this
     layout (flat files at the top) is moved into a generation by its first
     refresh, once: its catalog and days of the version being staged are
     hard-linked into the staging folder, each flat file checked first (an
     interrupted refresh from that era may have mixed versions), so the
     upgrade keeps every installed day (the whole bundle) and downloads only
     what is missing or of another version. Reset puts the bundled
     timetable back the same way (`BundledTimetable.reinstall`): staged and
     switched in one step, never through an empty store, with the realtime
     overlay and the sync markers dropped.
   - **One refresh at a time.** Calls that overlap (a launch task and the
     scene becoming active, a wrist raise during a background refresh)
     share the refresh in flight, so no file is fetched twice and no two
     refreshes write one staging folder.
   - **Same version**: missing days in the window are added in place (a
     version's day files never change), the manifest is rewritten (its
     realtime section may have changed), and the recorded coverage is the
     contiguous run of days the store holds from yesterday. Days installed
     from the bundle or downloaded earlier beyond the 14-day window stay
     usable offline; a refresh never shortens the coverage to the window.
   - **New version**: it is downloaded into `versions/<version>.staging`
     (catalog first, then the window's days, each checked against the
     manifest's version) and readers switch to it in one atomic write of
     `state.json`, only once its manifest, catalog and today's file are
     here (a coverage that ends before today has none to wait for). Until
     then an interrupted download leaves the previous timetable in use by the
     app and every widget, and the next refresh resumes the staged days. Once
     today's file is here, a dropped connection or a refusal at a later day
     doesn't hold the new version back: readers switch to it with the days
     that came, and the next refresh asks only for the rest. The generation
     just replaced is kept until the next switch (a widget may still be
     reading it); older ones are removed.
   - **A failed refresh.** A day inside the coverage that answers 404 or has
     no usable file, a dropped connection and a refusal are all failures:
     `.failed(_, changed:)`, where `changed` says that some of it came. The
     days that came are used, of the same version or a new one,
     `lastSync` doesn't move and `lastSyncError` is set. While the answer is
     on screen (the same surfaces as realtime, and the watch app while active)
     `SyncEngine.retryFailed` tries again: after 30 s, then twice as long each
     time up to 5 minutes, at least what a `Retry-After` asks for (up to 15
     minutes), and at once when `NWPathMonitor` says the connection is back.
     An app that was ended meanwhile counts the failure its store still holds as
     the first one, so it tries again 30 s after its next launch.
     A try that brings nothing redraws nothing. Settings says so under
     `Update now` (`SnapshotStore.syncStatus`), which asks at once. Unit
     tests: `SyncMissingDayTests`, `SyncStoppedTests`, `SyncRetryTests`.
   - **Realtime while visible.** The overlay is polled at the manifest's
     `realtime.pollSeconds` (at least 15 s; 60 s when it names none) only
     while the answer is on screen: the iPhone and iPad scene while active,
     the Mac window while on screen and the menu-bar popover while open, and
     the watch app while active. Polling stops as soon as the scene goes
     inactive or the popover closes. On the Mac the windows themselves say
     when (`WindowVisibility`: on screen and not covered, minimized, hidden
     or closed), since the app stays active after its window closes in
     menu-bar mode and the popover keeps its SwiftUI view between openings;
     the popover also refreshes the data each time it opens. A poll that
     starts again within one interval of the last request (the watch scene
     going inactive and active again, a restart after a manifest sync) waits
     out the rest of the interval. The interval is read after every manifest sync, so a
     first launch on the bundled manifest (which advertises no realtime)
     starts polling as soon as the live manifest says realtime exists. Each
     new document recomputes the answer, reconciles reminders and Live
     Activities, and reloads widgets. Demo mode never polls; offline a
     failed fetch just waits for the next turn.
   - **Advisories while visible.** `GET /alerts` (`manifest.links.alerts`,
     or `/v1/regions/{region}/alerts` for a manifest without it) is polled
     while the main view is visible: the iPhone and iPad scene while
     active, the Mac window while on screen (not the menu-bar popover,
     which shows no advisories). At once when the last try was at least
     60 s ago, then every 5 minutes, with `If-None-Match`
     (`SyncEngine.pollAdvisories`). A 200 with a valid document (an object
     for the region whose `alerts` is an array) replaces the cached list
     and sets `fetchedAt`, and drops dismissal keys whose `(source, id)` is
     gone; a 304 sets `fetchedAt`; anything else (offline, 404, 503, an
     invalid document) leaves the cache untouched. The background refresh asks
     once too, for the suspended boats widgets and reminders use
     ([suspensions.md](../domain/suspensions.md)). The watch app asks for
     itself by the same rule while it is active, and in its background
     refresh: it marks suspended boats and shows no banner. Never in demo
     mode. The list is cached per region in the store directory
     (`advisories/<region>.json`: the items as received, the ETag and
     `fetchedAt`), so it's excluded from backups like the timetable.
2. `ClockState.make(settings:store:now:)` builds the board locally and runs
   the engine. Every surface calls it: app, widgets, menu bar, App Intent
   and watch.
3. The app and the watch app wake once at `ClockState.nextRefresh`: the
   earliest of `Engine.nextTextChange` (which includes the next
   terminal-local midnight and every fresh estimate going stale), the next
   direction change, and a listed row's leave-by, departure or fresh
   estimate going stale (an earlier estimate that expires can make a boat
   catchable again). They never poll. They also
   recompute whenever they come to the foreground.
4. Widgets and complications precompute one entry per change of what they
   show (`glanceNextChange`), stepping through each leave-by, a suspended
   boat's included, each terminal-local midnight (so `No more boats today`
   turns into the first morning boat at 00:00), each leg of the decision, each
   listed row's boat leaving (the large widget's rows), and each fresh
   estimate going stale. The timeline reloads at the first transition past the
   precomputed ones (at most 12 h ahead), never on a short poll. The app
   reloads every timeline after new data and after any settings change. While
   a watch countdown runs, the complications add its leave-by and departure
   and count down with the system timer
   ([surfaces.md](../surfaces.md#watch-countdown)); the watch posts its own
   leave-by notification, and plays the horn only while the app is on screen.
5. **Background refresh.** iOS registers `<bundle id>.refresh`
   (`BGAppRefreshTask`, `UIBackgroundModes: fetch`), asked for at least 4 h
   apart, so the system runs it a few times a day. Each run syncs, asks for
   the operator's alerts, reconciles reminders (a cancellation removes its
   alert even while the app is closed) and reloads widget
   timelines. After a sync that worked it looks for newer region and app packs
   last, since iOS may end the run early. The watch schedules `WKApplication` background refreshes the
   same way, and syncs its own window and the alerts. The Mac app refreshes
   when it becomes active; it has no background refresh. Demo mode never
   schedules one.
6. The watch receives settings over WatchConnectivity. The phone sends them
   on activation, when a watch is paired or the watch app is installed, and
   on every change (`updateApplicationContext`). The watch applies the last
   context it received and asks the phone for the current settings when it
   starts. It downloads its own window (7 days) into the watch App Group; an
   App Group doesn't span phone and watch.

## Reminders ("Catch this boat")

- `ReminderPlanner` (pure) produces the key, the fire instant and all the
  text.
- `ReminderScheduler` requests notification permission in context, then
  adds a `UNCalendarNotificationTrigger` at the absolute fire instant: the
  date components carry the terminal's calendar and time zone, so a device
  zone change between arming and firing can't move it (a floating
  wall-clock trigger would). That trigger survives app termination, offline
  use and reboot. The request sets:
  - sound `horn.caf`, or none when the rider picks Quiet
  - `interruptionLevel = .timeSensitive`, with the matching entitlement.
    Focus settings still decide delivery.
  - `userInfo` with the sailing, so tapping opens that sailing in the
    timetable. The tap is a pick (`A pick always wins`, under
    [the commute model](#the-commute-model-which-trip-your-timing-trip-memory)),
    so its pair stays on screen, and the widgets and the watch follow it.
- The confirmation (`Boat horn set for 5:00 PM`) is shown only after
  `add()` succeeds and the request appears in the pending list. If sounds
  are off for the app, the confirmation says so. If permission is denied,
  the sheet says so and offers Settings.
- A confirmation on the main screen (after arming, or after reconcile moved
  the alert earlier) is shown only while the alert it states is armed as
  stated and has yet to sound (`ReminderNotice.confirms`, checked with the
  engine's `ReminderPlanner.confirmationHolds` at every recompute): Remove
  reminder (the sheet or Settings), arming the sailing again with other
  minutes or another sound, the alert sounding, a cancellation, Reset or the
  reminder's end (rule 1) take it away, along with the bell. The app wakes at
  the first of the last two (`ReminderPlanner.confirmationEnd`). ✕ dismisses
  it sooner.
- **An alert that has sounded is no longer set.** The bells, `Reminder set`,
  the sheet and Settings read `AppModel.waitingReminders`
  (`ReminderPlanner.waiting`: the alerts still to come). The reminder itself
  stays saved until its boat leaves (`AppModel.armedReminders`): the panel
  holds its boat, and reconcile still says a cancellation.
- **The sheet.** The confirmation in it goes when the travel time, the margin
  or the sound changes, and when its alert is no longer the one set. An open
  sheet follows a renamed trip (`ReminderPlanner.sameSailing`). When the
  timetable doesn't list the boat it keeps its rows, and says and offers what
  `ReminderPlanner.unlisted` gives: on a verified date the boat is gone, with up
  to two boats after the departure it last showed. On any other date it may
  still run: `No verified timetable for tomorrow yet`, nothing offered, and an
  alert that is set stays set. It says so once when the boat goes just as the
  rider sets the alert. A sheet opened from an alert starts from the
  boat, the minutes and the sound the alert saved. A sheet for a boat it never
  showed has only the boat's id, and says `Voice.missingSailing`.
- **In Settings** each alert still to come is a row (`LeaveAlertRow`, in
  Woodstock too). A tap opens its boat's sheet: over the Settings tab on
  iPhone and iPad, in the main window on the Mac. It can be removed there, by
  a swipe or from the row's menu, and on the Mac with `Remove reminder` in the
  row.
- The same key replaces the earlier request, so repeated taps never
  duplicate.
- On every data refresh (foreground and background, a realtime poll, a
  cache load), `ReminderScheduler.reconcile` runs the engine's pure
  `ReminderPlanner.reconcile(reminder, board, now)` for each armed reminder
  (docs/domain/leave-time.md "Reconcile", pinned by the `reconcile`
  fixtures), on a board built for the reminder's pair with its **saved**
  minutes and sound, and acts on the result:
  - `departed` (now at or past the effective departure: a fresh earlier
    estimate, else the timetable time): the reminder ends silently and its
    pending request is withdrawn, so a boat that left early never gets a
    `Leave now`.
  - `remove` (cancelled, skipping the stop, or gone from a timetable that
    verifies its date): the request is removed. The main screen shows the
    engine's message and its alternatives as one-tap actions in the
    engine's words (`Use the 6:05 PM ferry`, `Use the 7:10 AM ferry
    tomorrow`, `Labels.alternative`), looked for over nine days from the
    sailing's own (`ReminderPlanner.alternativeDays`). Nothing re-arms by
    itself. The message is shown even after the alert sounded. With WhenBoat
    closed on iPhone and iPad (a background refresh), the same words are also
    a notification without a sound, under the alert's own identifier, so they
    replace an alert that is still showing; a tap opens the boat's timetable
    (`ReminderScheduler.post`).
  - `fireNow` (a revised deadline already passed while the saved alert is
    still ahead): delivered once, now (a 1 s trigger), with the engine's
    title and body; the saved alert time becomes now, so the same data
    again changes nothing.
  - `moveEarlier` (a fresh earlier estimate): the request is replaced at
    the earlier instant, and only after the OS accepted it a notice shows
    the engine's confirmation (`Boat horn set for 4:57 PM`, with the bell)
    and summary. Checked by the reminder acceptance run (see below).
  - What these say (`ReminderNotice`) is saved in the App Group defaults
    (`SavedNotices`) until the rider dismisses it or it ends, so it is still
    there when the app was ended in between. The labels of the boats offered are
    made when they are drawn (`ReminderNotice.offers`), and one that has left is
    no longer offered. A removal goes once its boat has an alert again, and by
    itself (`ReminderNotice.removalEnd`): at its boat's timetable departure when
    it offers no boat still to leave, when the last one it offers leaves, or at
    the terminal's midnight after the departure. The app checks at every
    recompute, a launch included, and wakes for it. When a removal's message
    goes, by itself, with ✕, for a new alert or with Reset, its notification
    leaves Notification Center too (`ReminderScheduler.withdraw`). While iOS
    keeps the app closed, both wait for its next run.
  - `keep` (a delay, an estimate that went stale or away, data that doesn't
    verify the date, the same data again): nothing changes and nothing is
    said; a request the OS no longer has (a restore) is re-submitted
    unchanged, never in the past.
  - Notifications turned off: reminders stay listed, the bell reads
    `Reminder set · notifications are off`, and a notice and Settings → Leave
    alerts offer to turn them on. Nothing is re-armed until they are.
  A reminder armed while reconcile runs is merged in, never overwritten.
  The saved list and its edit record are one store (`SavedReminders`,
  WhenBoatKit, in the App Group defaults): every writer (the app's
  scheduler, the one each App Intent makes for Siri, Shortcuts and the
  control, delivery and reconcile) goes through it, so a re-arm or removal
  made through Siri or Shortcuts while the app reconciles stays as the
  rider left it, in the list and the OS queue (`ReminderQueueTests`, which
  also checks that nothing else writes the list). Each read-modify-write of the list or the edit record
  (`put`, `remove`, `restore`, `rekey`, `finishReconcile`)
  holds one lock: an in-process `NSLock` per lock file and `flock` on
  `reminders.lock` in the App Group container
  (`AppConfig.remindersLockFile`; demo mode `reminders-demo.lock`), so the
  app and the widget extension never both read version N and write N+1.
  The details (`SavedRemindersTests`):
  - The list has no setter. Delivery's re-key and reconcile's fire-now
    used to read the list, map it and write it back with nothing held
    between, which dropped an App Intent's `put` made in between. Both are
    `SavedReminders.rekey` now (reconcile's gives way to a key the rider
    changed since it began).
  - Every read (`armed`, `version`, `changed(since:)`, `snapshot()`) takes
    the lock, and reconcile starts from `snapshot()`: the list and its edit
    version of one moment, never one writer's list with the version before
    its record.
  - **Saved first, then the OS** (`SavedReminders.arm`). `arm` used to
    place the request and save after the OS accepted it; a reconcile that
    finished in between saw no change and put the old alert's request back
    over the new one, so the alert sounded at the old, later time. Saved
    first, every writer that places a request for the key meanwhile places
    the saved one. A request the OS refuses takes the save back
    (`restore`), so the alert that was armed stays armed and pending.
    While the OS is awaited the saved list already names the new alert
    (the row's bell can show a moment before the confirmation, which still
    waits for the OS).
  - Reconcile's withdrawal runs under the lock with its merge
    (`finishReconcile(withdraw:)`): a re-arm can't fall between the two
    and lose its request.
  - After a request is in, the saved copy is read again
    (`SavedReminders.settle`, in `arm` and in reconcile's resubmit): if
    another writer changed it while the OS was awaited, the saved copy is
    placed again, or its request withdrawn if it was removed. A saved copy
    that is due, or due within a second (`settleMargin`), is never placed
    again: the writer that saved it (a reconcile's fire-now) placed
    `.after(1)`, and a calendar trigger at an instant already past would
    replace that and never sound. "Due" is read from the injected clock
    (`AppConfig.current.clock`) each round, not from the `now` `arm`
    captured before it asked for permission and awaited the OS
    (`aFireNowWhileArmAwaitedTheOSKeepsItsRequest`).
    **Inferred, not observed on a device:** that a past calendar trigger
    never sounds.
  **Unverified on device:** two processes' requests reaching the OS in the
  order they were sent, and cross-process `UserDefaults` coherence through
  `cfprefsd`, are assumed, not tested (the tests run both writers in one
  process, on separate defaults objects and one lock file).
- **A renamed trip** (a new timetable version renamed its trip id; docs/domain/leave-time.md
  "Finding the sailing"): reconcile's `rekey` (`ReminderPlanner.locate`:
  the one sailing with the same service date and scheduled departure, on a
  board that verifies the date) is applied silently before the action. The
  OS request is identified by the key, so the identical request (same
  `fireAt`, title, body and sound) is added under the new key and only then
  is the old one withdrawn; if the OS doesn't take it, the reminder stays as
  it was and the next data tries again. The bell follows the row's new key.
  A confirmation on screen follows only the ids (`AppModel.followRekey`,
  `ReminderPlanner.followRekey`), so it still states the alert it
  confirmed: when the same data also moved the alert earlier or sounded it
  early, `Boat horn set for 5:00 PM` ends at the next recompute and only
  `Boat horn set for 4:57 PM` stays, as without a rename. The rider's Lock
  Screen choice follows the boat (`LiveActivities.rekey`): a key shown once
  counts as shown under the new key (`LiveActivityPlanner.Shown.rekey`), so an
  activity the rider swiped away or removed isn't brought back by
  `showDue`; a running one is restarted under the new key with its timer
  start and any earlier leave-by it kept (never later). Only the foreground
  app can start one; otherwise `LiveActivities.reconcile` ends the old one
  as gone. A rename that arrives the second the alert is due (rule 5′) has
  no request to move; the old request still carries its reminder (see
  Delivery). No confirmation, no sound, no notice. Checked by
  `RenamedTripTests` (WhenBoatKit) and the reminder acceptance run
  (`-WBDemoRename`, below).
- **Delivery** (docs/domain/leave-time.md "Delivery"). When an alert
  arrives while WhenBoat is in front, `userNotificationCenter(_:willPresent:)`
  runs the engine's `ReminderPlanner.deliver` at that instant, with the
  newest board for the reminder's pair (`ReminderScheduler.deliver`):
  `show` presents the banner and sound as usual (the system stamps it with
  the delivery instant); `drop` (the boat has gone: a fresh earlier
  estimate, else the timetable time, else the saved departure; a delay
  never extends it) presents nothing and ends the reminder; `remove`
  presents nothing and shows reconcile's removal notice with its
  alternatives instead. The reminder judged is the one armed under the
  alert's identifier, else the one its request carries: every leave
  alert's request carries its reminder in `userInfo`
  (`ArmedReminder.userInfoValue`, `ReminderPlanner.delivered`), so an alert
  under the old key of a trip renamed the second it was due, or one whose
  saved reminders a later build can't read, is still judged (shown while
  the boat is in port, nothing once it has gone). A retired routine
  heads-up, and a leave alert with no reminder to judge (a request from an
  older build), is presented unchanged. When
  WhenBoat isn't in front, iOS and macOS present the alert themselves
  without running app code (see Platform differences).
- **Routine heads-up: retired** with the commute windows it
  needed (commute-model.md section 8), and nothing plans one. Each reconcile
  calls `ReminderScheduler.removeRetiredHeadsUps`, which removes the
  requests an older build left pending (`RetiredHeadsUp.identifierPrefix`).
  A rider who had it on is told once.
- The watch receives the phone's notifications through the system's normal
  routing, with a haptic. The custom horn plays on the phone; the watch
  plays its own system sound.

## Rows from another day

A time never describes another day's boat unlabelled.

- **The main screen's rows** sit under their day, `Today`, `Tomorrow` or
  `Mon Dec 14` (`Labels.tableDay`, `Views/ClockRows.swift`), so no day shows in
  a row. VoiceOver still hears it there, after the ferry (`7:10 AM ferry
  tomorrow`, `4:40 PM ferry on Mon`), and the spoken intent answer says it the
  same way.
- **The large widget's rows and the Siri and Shortcuts snippet's** have no day
  over them. A boat on another terminal-local day than today carries it under
  its time in `ink2` (`Labels.rowDay`: `tomorrow`, `Mon`, `Mon Dec 14`; nil
  today). In the widget the day is 11 pt and makes its row 40 pt tall instead
  of 34, and the timeline adds an entry when a row's day changes, at midnight.
- **The timetable's rows** sit under their service date, so one carries a day
  only when its boat departs on another date than its section's (a GTFS 24:30
  trip).

Test: `AppLogicTests.rowsFromAnotherDaySayWhichDay`.

## Arrivals (rows and the timetable)

Built from [../domain/commute-model.md](../domain/commute-model.md)
section 4 (v1 cut (a)), in WhenBoat
on iPhone, iPad and the Mac (window and the menu-bar popover's rows; never
the menu-bar title):

- **The rows are a table** (`WhenBoatUI/SailingTable.swift`,
  [components.md](../design/components.md#rows)), on the main screen
  (`Views/ClockRows.swift`) and in the timetable. At accessibility text sizes
  each row is its time and words, `leave 5:00 · arrives 5:45`.
- **Every row the rider could still take** shows the engine's arrival
  (`ClockState.rows` →
  `SailingRowData.arrival`, from `Engine.rows`' `RowStatus.arrival`). The
  timetable's rows do too. Rows that can't be taken (`cancelled`, `skips
  this stop`, `no boarding here`, `no drop-off at …`, `can't walk there in
  time`) have none; the engine decides. Timetable times only.
- **A boat's estimate** (`SailingRowData.estimate`, the engine's `est. 5:30`)
  is under its time while it is fresh and differs from the timetable, on the
  main screen and in the timetable, in WhenBoat and Woodstock: never on a boat
  that doesn't run ([components.md](../design/components.md#rows)). VoiceOver
  hears it before the arrival, `5:20 PM ferry, leave by 5:00 PM, estimated
  5:30 PM, arrives at 5:45 PM`; `estimated` is WhenBoatUI's own string. Siri's
  list and the widgets leave it out. `RowsFixtureTests` runs `rows/cases.json`
  `estimates`.
- **The boat you're on** (`ClockState.departedRow`, the engine's
  `Engine.departedRow`) is one quiet row, `4:35  departed · arrives 5:00`,
  above the main screen's rows and first in its date's section of the
  timetable (so on iPad and the Mac window, whose rows are the timetable
  column, it shows there), until its timetable arrival. It is not a button:
  no reminder, no hint. `ClockState.nextRefresh` wakes at that arrival
  (it is in `Engine.nextTextChange`, so the state adds nothing of its own).
  In the timetable it keeps its connection line and counts for the note
  (`theBoatYoureOnKeepsItsConnection`). Woodstock's main screen has no
  such row (`SailingRowData.departed`), but its `Full timetable` lists it
  like WhenBoat's (`s.departedRow`), built without an arrival
  (`SailingRowData.rowModel(arrivals: false)`): `6:10  departed`, then
  `For the 6:30 ferry to San Francisco`. Without the row, the shuttle
  rider this line is for would lose it on boarding
  (`WoodstockFlowTests.testTheBoatYouAreOnKeepsItsLineInTheFullTimetable`).
- **A picked boat** (`AppModel+Pick.swift`,
  [leave-time.md](../domain/leave-time.md#a-picked-sailing)). `AppModel.state`
  stays the next boat for every glanceable surface; the main screen, its rows
  and the timetable read `AppModel.shown`. A tap in the timetable sheet closes
  it. The highlighted row (`SailingRowData.selected`) is the boat the panel says
  when to leave for (`ClockState.isShowing`), in the widgets' rows too: none
  under `No more boats today`. `RowsFixtureTests` runs `rows/cases.json`. UI
  tests: `BrowseFerriesTests`.
- **An armed row** says when its alert sounds, `Reminder set for 4:50 PM`
  (`SailingRowData.armedAt`, from `AppModel.armedAlerts`), which is the
  leave-by only when the reminder was armed with the plan's minutes.
- **Layout.** `SailingRowModel.words` joins the engine's words and the
  arrival with ` · ` and `SailingRow` lays them out with
  `DotSeparatedText`, so a narrow row or an accessibility size breaks at the
  dot without drawing it. The answer's `leave 5:00` stays medium `ink`
  (`DotSeparatedText`'s `styling`); the arrival and its dot are regular
  `ink2`, never emphasised. No new token.
- **VoiceOver.** Still one element per row: `5:20 PM ferry, leave by 5:00
  PM, arrives at 5:45 PM, Reminder set for 5:00 PM`, `4:35 PM ferry,
  departed, arrives at 5:00 PM`; a connection line follows as a sentence. A
  row with no words is heard as the ferry alone, `5:20 PM ferry`
  (`Voice.rowSentence`), by Siri too.
- **Where rows show none:** widgets, complications, the watch, App Intents and
  snippets, the reminder sheet, and Woodstock (`#if WOODSTOCK` sets
  `SailingRowData.showsArrivals` to false: its docks are a 7-minute ride
  apart). Notifications and the menu-bar title name no arrival either. A later
  boat that arrives first is not marked.
- **Other arrivals, never a row's.** The Live Activity draws the engine's
  `Arrives 5:45` (`LiveContent.arrival`), and the sheet that shares a boat
  names when it is due at the stop (`ShareBoatView`). With no time to the
  terminal the answer itself names it, `5:20 ferry · arrives 5:45`, wherever
  the whole answer shows, Woodstock included.
  `ArrivalRowTests/onlyTheMainRowsAndTheTimetableShowArrivals` fails if any
  other app, widget or watch source mentions arrivals.

## Timetable

One section per service date, in order: today and the next 7 days, with
yesterday first while one of its boats is still in port or is the boat you're
on (`ClockState.timetableDates`,
[components.md](../design/components.md#timetable), `RowsFixtureTests`). Each
has the date header (`Yesterday · Sun Dec 6`), then its rows, or, for a date
with nothing to list, the engine's one line from the
board's per-pair status (`Labels.dateLine`): `No boats today`, `No boats
on Sat`, `No verified timetable for Thu yet`. A `service` date always has
rows (status is per pair), and today's boats that have all left are the
rows' own departed handling, not a line. The reminder sheet names offered
sailings with `Labels.alternative` (`Use the 6:05 PM ferry`).

### The timetable's own scroll area

Built with the web board's version (docs/platforms/web.md "The
timetable beside the answer"). `TimetableView` is its own `List` under the
heading: beside the answer on iPad and in the Mac window it is as tall as
the window, and on iPhone it fills the sheet.

- **Which row** (`TimetableCentering.target`): a tapped alert's sailing
  when listed, else the answer's boat, else the first row. The alert's sailing
  is marked only in the timetable it opened: closing that sheet, or opening the
  timetable from the main screen, clears it (`AppModel.focusedSailingId`).
- **When it moves** (`TimetableCentering.update`, the web's
  `CenterPolicy` rule): on open (a jump), on a new trip or a new tapped
  alert (a glide), and, until the rider scrolls, when that row changes
  (the boat sailed; a glide). The same row again (a tick, new data) never
  moves it. Under Reduce Motion every move is a jump.
- **Landing far down.** On first appearance a `List` may not have laid out
  a far row yet, so after the scroll the view checks that the row has
  appeared and scrolls again every 80 ms for about a second, unless the
  rider scrolls or the trip changes. `TimetableScrollTests` covers it with
  tomorrow's last boat opened from an alert in the iPhone sheet.
- **The rider's scroll**: a drag, flick or trackpad scroll
  (`onScrollPhaseChange` `.interacting`/`.tracking`). On the Mac a mouse's
  wheel may not report a phase, so there the offset moving while the
  content keeps its height and no centering is in flight also counts. That
  Mac path isn't checked (the Mac window wasn't run).
- **Look.** Day headers are pinned, opaque and edge to edge. A short fade
  at the bottom marks more below. There is no top fade: the pinned header
  always covers that edge, so it could never show.
- **Accessibility.** Beside the answer the column is one region named
  `Timetable`, led by its heading. On the Mac that isn't checked.
- **Centring mostly clamps.** The list holds no departed rows (the boat
  you're on aside), so the answer's boat is row 1 or 2 and the list stays
  at the top. Centring does visible work for a tapped alert's sailing
  further down. The web board lists today's departed rows above the next
  boat, so it centres there.

### The strip beside the clock

An iPhone Duo open and upright shows the time and battery in the top trailing
corner, and its top safe area is as tall as they are across the whole width.
A system navigation bar is drawn beside them. The screens that draw their own
first line do the same through `TopBand` (WhenBoatUI): it reads the covered
areas iOS 27.1 reports (`reservedRegions(kind: .occlusion)`) and is `.none`
unless they leave the leading half of the top edge free. iOS reports them up to
a second after a launch, and the insets at once. Until then a phone 600 pt wide
or more with a tall top inset is taken to have the strip, so the first line
doesn't jump. The masthead of the two-column screen and of the first run, and
Live boats' map buttons, sit level with the clock (`lineTop`). `Timetable` ends
where the status area does, and the full-width lines start under it. At
accessibility text sizes the timetable starts under the status area. In the
first run the name stays in the strip and the rest scrolls below it
(`SetupColumn`). Settings has a system bar.

`TwoColumns` splits that screen, an iPad's and the Mac window's. The answer
column takes half, from 360 to 480 pt, while the timetable keeps at least
320 pt. On a screen too narrow for both, such as this one, the timetable gives
way first, to 308 pt, then the answer column, to 312 pt. Under 360 pt the answer
column uses the narrow phone's margins and number.

### Connections (shuttle to ferry)

Built from [../domain/connections.md](../domain/connections.md)
with its defaults, for the full timetable only: Woodstock's `Full
timetable` (the iPhone sheet and the iPad's right-hand column) and
WhenBoat's timetable when the pair is the water shuttle towards Oakland
(Alameda Bohol Circle → Jack London Water Shuttle: the iPhone sheet, the
iPad's and the Mac window's right-hand column; the Mac is built but not yet
looked at). Both apps draw it with the same `TimetableView` and `SailingRow`.

- **The rules** come from the [region pack](../domain/content-packs.md#the-region-pack)
  (`RegionPack.connections(for:)`), and a test pins the shipped pack to the
  fixtures' `config`: towards Oakland only, T 7, M 25, San Francisco and South
  San Francisco. Towards Alameda is off in v1 (Q5), so Jack London → Alameda
  Landing has no lines and no note. A board of any other region gets none.
- **The boards.** `Connections.timetable(shown:store:style:now:)` builds the
  ferry boards (`oakland` → each ferry terminal) from the same cached day
  files and realtime document as the shown board, over the same window (the
  day before today and 8 more), and calls the engine's `Connections.rows`.
  It all works offline; nothing about the rider is read or sent. A missing
  board (the catalog lacks the terminal, or the demo network, which has no
  ferries) gives that terminal no labels. `AppModel.recompute` keeps the
  result in `AppModel.connections` (sailing id → row), so a new day file,
  realtime document or status change updates the lines; nothing in them
  depends on the clock. Only `TimetableView` reads it: the unit test
  `onlyTheTimetableShowsConnections` fails if any other app, widget, watch,
  intent, menu bar or Live Activity source mentions connections, or if the
  main screen's rows pass one.
- **The line.** One line under the row, below the time, its day and the
  leave-by, from the time's leading edge to the bell column (`SailingRow`'s
  `connection`), in `wbFootnote` `ink2`, the size of the day under the time.
  It wraps and never truncates: the two-ferry form takes two lines on an
  iPhone, and at AX5 a one-ferry line takes two under the stacked time and
  leave-by. A row without a line is drawn exactly as before (the WhenBoat demo
  timetable and main screen, and Woodstock's main screen, recaptured on the
  new build, are pixel-identical to their goldens below the status bar). No
  glyph and no accent: Woodstock never shows it
  in yellow. The engine's strings verbatim: `For the 6:30 ferry to San
  Francisco`, `For the 8:00 ferry to San Francisco and the 8:05 to South San
  Francisco`, `For the 18:30 ferry to San Francisco` in 24-hour time.
- **The note.** `Connections.note`, `WhenBoat's connections, from the
  timetable. Not guaranteed.`, is the list's first row (under the subtitle,
  `Demo timetable` and any advisory banner, before the first section header)
  whenever a listed row has a line. It scrolls with the list, so at the
  largest text sizes it doesn't hold the screen.
- **VoiceOver.** The line is part of the row's one accessibility element,
  after the time and leave-by and before the reminder, as sentences
  (`SailingRowModel.spokenLabel`; a row without a line reads as before, with
  commas). The labels as XCUITest reads the row buttons on the real bundled
  timetable at Tue 5:04 PM, 8 min to the dock + 2 min margin (`WoodstockFlowTests`):
  `6:10 PM ferry, leave by 6:00 PM. For the 6:30 PM ferry to San Francisco`;
  Wednesday's `7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San
  Francisco and the 8:05 AM to South San Francisco`. With an alert set, the
  reminder comes last: `… the 8:05 AM to South San Francisco. Reminder set for
  7:32 AM` (unit test `theRowIsOneElementWithTheConnectionInItsPlace`). The
  button keeps its hint, `Show this ferry`; a row that can't be shown in the
  panel is plain text. The note is plain text, read
  once before the first header. VoiceOver itself, on a device, is not
  checked yet.
- **Not shown** on the answer panel, the main screen's rows, widgets, the
  Lock Screen, the Live Activity, the watch, complications, the Mac menu bar,
  App Intents, notifications, the reminder sheet or confirmations. A reminder
  for a shuttle with a line is a reminder for that shuttle only.

Tests: `TimetableConnectionTests` (WhenBoatKit: the rules, the boards asked
for, the four operator cases through the glue, a missing ferry board, no
other pair, the real bundled timetable's first ordinary Tuesday, the row's
spoken label and its height), the engine's own `ConnectionTests`,
`WoodstockFlowTests` (`testFullTimetableNamesTheFerryAShuttleIsFor`,
`testFridayFollowsFridaysFerries`, `testFullTimetableAtTheLargestTextSize`)
and `WhenBoatUITests/TimetableConnectionTests` (the shuttle pair on iPhone
and iPad; Jack London → Alameda Landing and Oakland → San Francisco have
none). Real data keeps its cache between UI test runs, and a first launch
installs the bundle from the day before, so the Friday test opens on
Tuesday first.

## Advisories (owner-written banners)

Rules: [../domain/advisories.md](../domain/advisories.md). Pinned in
`WhenBoatKitTests` by `service/fixtures/advisories/cases.json`
(`hashVectors`, `dismissKeys`, `routeIds`, `cases`).

- `Advisories.select` (WhenBoatKit, pure) picks the banner, the list,
  `N other notices` and `nextChange` from the cached list at the injected instant;
  `AdvisoryModel` (WhenBoatKit, `@MainActor @Observable`) feeds it the
  board's zone, the clock style, the manifest's operator name, the pair,
  the dismissal keys and the cache. The app wakes at the earlier of
  `ClockState.nextRefresh` and the selection's `nextChange`; nothing polls.
  Whatever changes the selection outside the app's own recompute (a fetch,
  the full route ids arriving from the background scan, a dismissal) calls
  the model's `onChange`, so the app recomputes and reschedules that wake
  (`AdvisoryModelTests`: a Harbor Bay notice that starts later on a Sunday
  is found only by the scan, and its start becomes the next wake).
- **Route ids** come from every cached day file of the live timetable
  (`SnapshotStore.pairRouteIds`, reading only the trips' routes and stops,
  remembered per generation, cached range and pair). The scan runs off the
  main thread (about 45 ms for the 84 bundled days on a Mac, debug); until
  it's back the board's own sailings give a subset, so nothing shows that
  shouldn't.
- **Banner**: the `AdvisoryNotice` component, directly above the answer
  panel (above the panel and the route at accessibility sizes), in the
  iPhone compact screen, the iPad and Mac window's answer column, and above
  the list in the timetable sheet. In the two-column layout the timetable
  column has no copy: the banner above the answer beside it serves both.
  The glyph (`info.circle`, or `nosign` labelled `No service` for
  `NO_SERVICE`) and the 15 pt header verbatim, then `Details` (opens the
  `https://` URL) and `N other notices` side by side (stacked when they don't fit),
  then the attribution broken at its dot, ✕ (`Dismiss`) trailing. It stops
  growing at AX3, like the panel's supporting text. VoiceOver reads the
  header with the glyph's label and the attribution as its value; tapping
  the banner or `N other notices` opens the list.
- **List**: `Notices for this route` (a sheet): every visible item with its
  header, description, `Details`, attribution and ✕.
- **Dismissal**: `{region}|{source}|{id}|{hash}` keys in the settings
  suite's `UserDefaults` (`whenboat.advisories.dismissed`, newest 50; demo
  mode has its own suite). The next visible item takes the banner's place.
- **Never** on widgets, the Lock Screen, Live Activities, the watch app,
  complications, the Mac menu bar label or its popover, or notifications.
  `board.alerts` is never rendered.

## Parking (the line under the answer)

Steps: [../flows/parking.md](../flows/parking.md). Rules:
[../domain/parking.md](../domain/parking.md).

- `ParkingModel` (WhenBoatKit, `@MainActor @Observable`) asks for the document,
  keeps it (`parking.json` in the timetable's cache directory) and makes the
  line. `AppModel+Parking.swift` gives it the boat on the panel and the
  manifest's link. `parking.saved` is the document and when it was last
  confirmed; `parking.listed` is whether the manifest lists parking.
- It asks only while the main screen shows the answer or the full timetable:
  not on Live boats or Settings, in the first run's setup, or under another
  sheet. A saved copy whose time is in the future counts as stale.
- After a failure it waits 5 minutes, also with a source of live counts, where
  the web board and Android wait 2.
- The manifest is read again when the app opens and the last sync is over 3
  hours old. A line whose link is gone hides then.
- The line's `nextChange` is one of the app's wake times, so a count's age
  changes on time and an old count leaves by itself.
- `ParkingLine` is under the answer panel, never in the Mac's menu-bar popover.
  VoiceOver reads the engine's `spoken` text as a button that is `Expanded` or
  `Collapsed`. An invented count or level shows `Demo` and says it.
- `FillBar`, `HourChart` and `LotFullDivider` (WhenBoatUI) draw how full the lot
  is. `AppModel.lot` gives the full timetable each boat's level; only its rows
  carry one (`SailingRowModel.parking`), heard after the likely boat.
- From a saved place, the line and the bars go by the place's way to the
  terminal (`Parking.settings`).
- **Mac:** `Getting there` is not offered there, since location never runs. The
  line shows only for a rider whose stored settings already say Drive.
- Woodstock compiles the model and never calls it.

`-WBDemoParking rules|live|usual` (Debug, demo mode) saves an invented lot at San
Francisco; `live` adds a synthetic count and `usual` synthetic
usual levels for Mondays. With `-WBGettingThere drive` the line
shows. `docs/screenshots/ios/parking-*.png` are made this way at 16:48.

## How full the boat usually is

Steps: [../flows/how-full.md](../flows/how-full.md).

- `BusyModel` (WhenBoatKit) asks for `/busy` and keeps it (`busy.json` in the
  timetable's cache directory) by parking's rules, always every 6 hours.
  `BusyModel.doc` is nil once the manifest stops listing it.
- `AppModel+Busy.swift` makes the words for the panel's boat and each row that
  runs. `BusySection` is under the answer panel; `BusyCell` and `BusyTrips`
  (WhenBoatUI) draw a row's people and the past trips.
- The menu-bar popover, Woodstock and every other surface show none of it.

`-WBDemoBusy YES` (Debug, demo mode) saves invented counts; every fourth
departure has none. `-WBDemoBoats YES` adds the likely boats.

## Live Activity and Dynamic Island (iOS)

Built from [live-activity.md](../domain/live-activity.md) (build
order steps 4, 5 and 8 on Apple: layer 1, layer 2 and Woodstock 13a). Every
word comes from the engine, `LiveContent.make` (WhenBoatKit, pinned by
`service/fixtures/live/cases.json`); the OS draws only the ticking digits and
the bars' fill. Everything is local: `NSSupportsLiveActivities`,
`pushType: nil`, no push token, no server.

- **Where the code is.** `CatchActivityAttributes`
  (`Shared/App/LiveActivityAttributes.swift`: the reminder key, the pair,
  the activity's own minutes, pace, mode, variant and Woodstock's
  `Towards Oakland` label) with `LiveActivityState` as its content state
  (WhenBoatKit `LiveActivityRun.swift`: the engine's content and fallback,
  the `follow` state the next call needs, and the demo offset; the largest
  fixture case encodes to 3,368 bytes, under ActivityKit's 4 KB,
  `LiveActivityRunTests`). `LiveActivities` (`Shared/App/LiveActivities.swift`)
  is the ActivityKit adapter: `show`, `alertSet`, `showDue`, `rekey`, `reconcile`,
  `apply` (each engine result becomes an update, keep, end with final
  content dismissed at `dismissAt`, or end at once:
  `LiveActivityRun.action`), `end`. It never sees location. The views are
  `Shared/Widgets/CatchLiveActivity.swift`; the glyphs are `LiveGlyphView`
  (WhenBoatUI `LiveGlyphs.swift`). `AppModel+Live.swift` is the app model's
  side (both apps); `LiveTripController.swift` is On my way (WhenBoat only).
- **Starts.** Arming a leave alert (the sheet, the alternatives, Remind Me to
  Leave, the control: `alertSet`), **Show on Lock Screen** in the reminder
  sheet, and an alert armed earlier once its boat is within 8 hours and the
  app is in front (`showDue`). A running activity with the same minutes keeps
  its follow state; other minutes replace it. It is never automatic.
- **One countdown at a time**
  ([live-activity.md](../domain/live-activity.md#one-countdown-at-a-time)).
  `LiveActivityPlanner.countdownAlert` says whose turn it is, and
  `LiveActivityPlanner.turn` what starts and what gives way: with alerts for
  the 5:20 and the 6:05, only the 5:20 has a countdown. `showDue` runs it when
  the app opens and after anything that can change the answer: an alert set or
  removed, `Show on Lock Screen` or `Remove from Lock Screen`, a trip started
  or stopped, and the timed look. `byAlert` on the activity's attributes
  tells an alert's countdown from the rider's own; one started by a build
  without it counts as the rider's own until it ends. The countdown that
  gives way ends once the new one is up.
- **What doesn't come back by itself** (`LiveActivityPlanner.Shown`) is two
  values in UserDefaults. `whenboat.liveActivities.shown` has the alerts whose
  countdown has been up: one that gave way leaves it and can come back, one the
  rider removed or swiped away stays. `whenboat.liveActivities.rolled` has each
  countdown that has rolled on to the boat of another alert, with that alert's
  key (`LiveActivityRun.rolledTo`):

  | What happens to the rolled countdown | The other alert's own countdown |
  |---|---|
  | it stays up | starts at its turn and takes over |
  | the rider stops it, or the next look finds it swiped away | goes on the shown list and doesn't start |
  | it gives way, or the rider removes its alert | can start |

  An alert that was already on the shown list stays there in every row, until
  the rider sets it again. Tests: `CountdownTurnTests` (`live/holder.json`),
  `RenamedTripTests`.
- **The countdown (layer 1).** The engine's phases: `Leave here in` to leave-by
  (never later than a leave-by it or the alert with the same minutes already
  showed), `Leave now` until last call, then the next-boat switch (the next
  boat's countdown, with `5:20 ferry departs in` and its own timer until the
  old boat leaves); on the last boat `No more boats today` with tomorrow's
  first. A cancellation rolls to the next boat with its note; a sailing gone
  from a verified board ends with `That sailing is no longer in the
  timetable` (dismissed 10 minutes later); no board or an unverified date
  keeps the activity as it is. A boat that has left ends it with final
  content (`5:20 ferry`, `Arrives 5:45`, `Then 6:05 ferry · arrives 6:30`)
  dismissed at its arrival.
- **Keeping it current without push.** The app evaluates every activity on
  start, every data refresh (`reconcileReminders` → `reconcileLiveActivities`),
  each foreground activation, while it is open at the earliest
  `nextChangeAt` or end (`lookAtLiveActivitiesIfDue`; an instant already
  looked at never wakes it again), and from a background refresh requested
  for that instant (iOS may defer or skip it). Every update carries
  `relevanceScore` 100 and the content's `staleAt` as the stale date. Between
  updates the timers and bars move by themselves, and at `staleAt` every
  presentation draws the content's `fallback` (`context.isStale`), which is
  written to stay true however long it stays up. That iOS re-renders at the
  stale date with the app suspended isn't checked (probe P12).
- **Lock Screen** (`LiveLockScreen`): the route (or Woodstock's direction)
  with the tags, or the button, trailing; the big row (lead 17 medium,
  system timer 40 bold, or a headline 36 bold scaled to one line) with
  `Arrives 5:45` trailing; `lines[0]` (bold when it is a claim or the
  `cannot` sentence); `lines[1]` (bold after a `cannot`; a timed line draws
  its lead and the OS timer); then the bar: the OS fills it between the
  engine's instants, the lamp buoy marks leave-by or be-there-by (hidden
  within 24 pt of the dock), the boat waits at the dock and Woodstock's next
  shuttle is a fainter boat behind; `Likely boarding` under the dock end.
  Reduce Motion draws the bar static. VoiceOver: the route, the big row
  (its lead and the timer's own reading), then one element with the
  engine's `spoken`, which never says a duration. The drop order at
  larger sizes (spec "When it doesn't fit") is built: from xLarge the bar
  goes, from xxLarge `lines[1]` (kept for a `cannot`), and the view caps
  Dynamic Type at xxLarge. Whether it fits on a device at each size isn't checked (probe P11).
- **Colors** (a dark activity on a light Lock Screen was unreadable;
  spec: [live-activity.md "Colors"](../domain/live-activity.md#colors)).
  Every view reads one `LivePalette` (WhenBoatUI `LivePalette.swift`)
  from the environment, never a `WB.*` token. The palette is plain sRGB
  values. `LiveLockScreenOrWatch` reads the appearance, the contrast and
  `isLuminanceReduced` once and sets the palette, `activityBackgroundTint`
  and `activitySystemActionForegroundColor` from it. The Lock Screen
  paints the palette's `ground` itself, opaque. The island's regions
  (`.livePalette(.dark)`), Always-On and the watch draw the dark set.
  Woodstock always draws Harbor night's dark set. `Stop` is an outlined
  capsule, no longer `.bordered`. `LiveGlyphView` takes its colors from
  the palette. `LivePaletteTests` covers contrast in every case, values
  that don't depend on the appearance, and a source check that the
  activity uses no `WB.*`.
- **Dynamic Island.** Compact leading: the glyph (`mark` leave-by, `buoy`
  be-there-by, `dock` departure) and `DEMO` with demo data. Compact
  trailing: the timer to `compact.timer`, in a width for `m:ss`, `mm:ss` or
  `h:mm:ss`, or `Now`. Minimal: the glyph inside a ring the OS fills.
  `isDynamicIslandLimitedInWidth` (iOS 27) draws the minimal treatment in
  the compact slot. Expanded: the glyph, `Arrives 5:45`, then the big row
  with the button, the two lines and the bar (no route).
- **Apple Watch Smart Stack** (`.supplementalActivityFamilies([.small])`,
  `LiveWatch`): the glyph and big row, `6:05 ferry · Can't walk to the
  5:20`, the tags. Not seen on a watch (probe P5, not checked).
- **Buttons** (UI labels). `On my way` (filled in `leaveNow` and after the
  switch) is a `Link` to `whenboat://remind/<sailing>`, which opens that
  sailing's reminder sheet: a URL only navigates (`openReminder`). `Stop`
  (`LiveButton`: a ✕ beside `On my way`, beside the lines in the island, and
  the word when alone and on a trip)
  is `StopTripIntent`, a `LiveActivityIntent` that ends the activity and any
  other countdown showing that boat, in the background too; the app's gate
  then stops a trip's location at once. In the app, `Remove from Lock
  Screen` under the answer names the boat each countdown shows.
- **On my way (layer 2, WhenBoat only).** In
  the reminder sheet beside Show on Lock Screen (`On my way`, then `Stop`)
  while the engine offers it, and as the leave alert's `On my way` action
  (`LeaveAlertCategory`, `.foreground`, received by `NotificationRouter`,
  never a URL). It starts or reuses the activity and sets
  `follow.trip`; the engine undoes a next-boat switch the rider hadn't seen.
  The trip reads location only with `Use my location` on, a precise grant,
  a walk, bike or drive (`LiveTripMode`) and an iPhone (`LiveTripGate.canLocate`;
  never iPad); otherwise it is `You have` with no
  claims. With location: `CoreLocationProvider` (the only CoreLocation
  file, `#if !WOODSTOCK`) runs a `CLBackgroundActivitySession` and
  `CLLocationUpdate.liveUpdates` (`.fitness` walking and riding,
  `.automotiveNavigation` driving; which suits a walk or a ride best is
  probe P1, not checked). A ride's claims use the bike band (maxAge 90 s,
  `Can't bike to the 5:20 ferry in time`; never arrived from the bike band, as a drive).
  Each fix passes `LiveTripGate.check` first (the activity running, a
  located trip not stopped, before `P`, within 90 minutes, the switch, a
  precise grant, Live Activities on; any failure stops location and the trip
  goes on without it), is evaluated at most every 20 s
  (`LiveTripBands`: `travelBand` to FROM and TO plus `floorMinutes`,
  `precise` and `agrees`), and posts only when a word changes, a claim is
  within 45 s of going stale with a newer band (renewal), or the trip's one
  alert goes (`update(_:alertConfiguration:)`). `stopLocation` stops it
  (arrived, a last-boat `cannot`, the cap, departure). At every launch the
  gate runs again and a running located trip resumes its session only if it
  passes (`resume`). The bands and the pending "can't" (`LiveMemory`) stay in
  the controller's memory; the activity holds only the engine's words and
  `follow`. `Info.plist` gains `UIBackgroundModes` `location` (WhenBoat
  only) and the purpose string adds `after you tap On my way, whether you'll
  make your boat`. Still When In Use only.
- **Woodstock (decision 13a; built, off:
  `LiveFeatures.woodstockCountdown`).** The countdown only: `Show on Lock Screen`
  under the answer (`WoodstockLockScreenLink`) and in the reminder sheet;
  the activity follows each next shuttle with no old-boat line, draws the
  next shuttle as a fainter boat, and shows `Towards Oakland` /
  `Towards Alameda` in the route row, in Harbor night (the widget
  extension's `WBVariant`). No On my way, no trips, no location, no
  background mode.
- **Demo clock.** Under `-WBFixedNow` every engine instant is shifted onto
  the real clock (`LiveActivityState.offset`, from `LiveActivityMoment`)
  before the OS draws or schedules it. Debug: `-WBDemoLive show|trip`
  starts the answer's boat at launch (`trip`: then On my way),
  `-WBDemoTrip onTrack|close|cannot|arrived` scripts the trip's band in
  place of OS location (tagged `Demo location`, `Demo travel times`), and
  `-WBDemoLiveAt <instant>` evaluates every activity at a later instant.
  `apple/scripts/live-activity-screenshots.sh` photographs each state on a
  fresh iPhone 17. A leave alert's request moves the same way, by whole
  days (`AppConfig.alertShift`), when the pinned day is already past: the
  OS drops a calendar trigger in the past, so without it every UI test
  pinned to an earlier day fails with `The system didn't keep the alert`.
  `-WBDumpNotifications` reports
  the alert's `fireAt` on the app's clock.
- **Verified** on an iPhone 17 simulator (iOS 27.2), 2026-12-07: see
  [Screenshots](#live-activity-states). The colors were checked again on
  2026-12-08 on the same simulator, from `apple/scripts/live-activity-screenshots.sh`
  (each state's words checked on the Lock Screen before it was
  photographed): every state on the Lock Screen and in the island,
  compact and expanded, in the light and the dark appearance; with
  Increase Contrast the countdown and `cannot-next-boat` in light, and the
  countdown and every trip state in dark; the countdown and every trip at
  xxLarge; and the appearance switched while the activity ran. The
  simulator drew the Lock Screen activity in the dark set in both
  appearances, so the sets seen there are the dark one and the dark
  Increase Contrast one. Each word, `Stop`'s outlined capsule and each
  glyph measured its palette value (to within 1 per channel) on the palette's ground, the
  panel #0D2038 (#0A1A30 with Increase Contrast) on the Lock Screen and
  black in the island; the lowest are in
  [live-activity.md "Colors"](../domain/live-activity.md#colors). A first
  run that day photographed the plain countdown in place of every trip
  state without failing ([Live Activity states](#live-activity-states)),
  so the trip states (`Stop` and the claim lines) were seen only from the
  second run. **Not checked:** anything on a device (the dark activity's
  readability included; probes P1–P16 in the spec): the Lock Screen's
  light set (no simulator drew it), StandBy, the minimal island (two
  activities at once), Always-On, background location in the real world,
  the stale switch with the app suspended, and the watch and CarPlay
  mirrors.

## App Intents: Siri, Shortcuts, Spotlight, controls

All answers come from the timetable on this device; none of them reaches
the network. The App Shortcuts appear in Spotlight and the Shortcuts app by
themselves.

**Phase 1, built:** the rules and every string
Siri says are specified in [../domain/siri.md](../domain/siri.md) and built
in WhenBoatKit's `Voice` (pinned by `siri/cases.json`). Which state and
which words each intent uses is `IntentAnswers` (WhenBoatKit,
`IntentAnswersTests`), from what an intent may read: settings, the trip
decision, the timetable, the injected instant; never location or the trip
memory. Every answer is `IntentDialog(full:supporting:)` (`full` without a
screen, `supporting` beside the snippet). `Shared/App/IntentSupport.swift`
holds `IntentContext`, `ReminderActions` (remind and cancel), the open
request and `OpenReminderIntent`, which only `ReminderActions` runs, so
Woodstock compiles it alone.

| Intent | What it does | Where it runs |
|---|---|---|
| `WhenToLeaveIntent` | For the trip the app would show (the decision file): the answer dialog (`San Francisco to Alameda Seaplane. Leave here in 12 minutes. …`) and `AnswerSnippet` (the engine's route line, the answer in the panel's type, the wave and the boat) | app |
| `NextFerriesIntent` (optional From and To `TerminalEntity`) | Neither: the trip's rows (`FerriesSnippet`), heard as `{route}. 5:20 PM ferry, leave by 5:00 PM. …` (three rows). Both: that pair's rows. One (the "Next ferry from ‹terminal›" phrase): `terminalChoice` picks the other end and the answer dialog adds `Boats from San Francisco also go to …`, heard and read with or without the snippet (`AnswerSnippet`). The same terminal twice, a pair no boat joins or a terminal the timetable no longer lists (`Voice.terminalGone`) is said, with no card repeating the sentence; never the rider's own trip (the old fallback) | app |
| `RemindMeToLeaveIntent` (optional `SailingEntity`) | Arms the leave alert for the next catchable boat (or the chosen ferry) with the rider's usual time and buffer for that terminal (`TripSurface.plan`), shows the Live Activity, and says `Voice.reminded` (`San Francisco to Alameda Seaplane. Boat horn set for 6:40 AM.`) only after the OS accepted it; no leave time for the boat: the app opens on its `Remind me to leave` sheet (`OpenReminderIntent`; on iOS before 18.2 it says `Voice.minutesNeeded`); a chosen ferry the timetable doesn't list: `Voice.missingSailing`, and no alert; no boat: the answer dialog; no trip: `Voice.pickTerminal`; permission off: `Voice.notificationsOff` | app process on iOS (`LiveActivityIntent`), also from the control; on the Mac it opens the app (`openAppWhenRun`), so the Mac control never arms from the widget extension |
| `CancelReminderIntent` | "Cancel my boat alert": `Voice.cancelChoice` picks the next armed alert still ahead and Siri asks its `ask` first (`requestConfirmation`, `Remove the leave alert for the 5:20 PM ferry from … to …?`); after a yes, the scheduler's `remove(key:)` (as `Remove reminder`), its countdown ended, then `Leave alert removed for the 5:20 PM ferry from … to … .` and how many remain, or `No leave alert is set.` | app process on iOS (`LiveActivityIntent`) |
| `SwitchDirectionIntent` | The other way of the trip shown: `TripSurface.flipped` rewrites the decision file and leaves a pending pick for the app (`aFlipOutsideTheAppReversesTheLeg`); says the answer dialog for the flipped trip | widget extension from the widget's ↕︎; app from Siri/Shortcuts |
| `OpenTerminalIntent` (`OpenIntent`) | Spotlight's terminal result: the app shows that terminal to the pick (`IntentAnswers.openPair`) for a moment (`AppModel.takeOpenRequest`, never a pick); the Mac brings the window forward | app |

Entities: `TerminalEntity` (`EntityStringQuery` over the local terminal
catalog, and an `IndexedEntity`: the only thing in the Spotlight index,
names only, refreshed by `TerminalIndex.update` on activation when the
catalog's terminals change, never in demo mode, with
`updateAppShortcutParameters()` for the phrase's values), `SailingEntity`
(the next catchable sailings; ids are the board's sailing ids, read back
with `SailingAddress`; title and subtitle from `Voice.sailingEntity`, with no
`leave by` while the trip's answer has no leave time; never indexed). A
Shortcut's ferry the timetable no longer lists is still an entity: its route,
over what is missing (`Voice.missingEntity`). The query answers every id,
because the system runs an intent whose entity isn't found with no ferry at
all, and that would set an alert for the next boat
(`SiriTests.testRemindingForABoatTheTimetableDroppedSetsNoAlert`). `AppShortcutsTests` checks the sources: providers, limits, the app
name in every phrase, terminals the only indexed type, no hand-built words.

App Shortcuts (5 of 10): "When should I leave for my ferry in WhenBoat?",
"Remind me for the next boat in WhenBoat", "Next ferries in WhenBoat" (with
"Next ferry from ‹terminal› in WhenBoat"), "Cancel my boat alert in
WhenBoat", "Switch direction in WhenBoat" (two or more phrases each). The
provider is compiled into the iOS and Mac app alike (Apple's API is macOS
13+; on the Mac the shortcuts appear in Spotlight and Shortcuts, not tried
by voice). Settings on iPhone and iPad shows a `SiriTipView` for the first
(closed, it stays away until Reset: `@AppStorage("siriTipShown")`) and a `ShortcutsLink`;
both views are unavailable on macOS, so the Mac's Settings has neither.

A Spotlight terminal that cold-launches the Mac app opens its window once
the menu-bar label is up (`MenuBarContextMenu.showMain()` waits for
`openMain`; with the menu-bar icon off, the main window sets it). not
checked on a Mac. A tapped alert opens the window the same way.
`NotificationRouter` keeps a tap that comes before the first view
(`ready(_:)`) and handles it then
([where it lands](../domain/live-activity.md#starting-a-trip)).

**Control** (`RemindNextBoatControl`, iOS 18 and macOS 26): a
`ControlWidgetButton` for `RemindMeToLeaveIntent` labelled "Remind me for
the next boat" with the bell symbol. The first tap asks for notification
permission in context. On the Mac (`if #available(macOS 26.0, *)` in the
widget bundle) the intent opens the menu-bar app and runs there.
**Not checked:** the Mac control in Control Center (needs a signed build on
macOS 26+), the watch mirroring the iPhone control.

**Woodstock** (`Woodstock/Intents/WoodstockIntents.swift`): its own
`WoodstockShortcuts` with two shortcuts, "When's the next shuttle in
Woodstock?" (`NextShuttleIntent`: `Voice.shuttle`, both ways with the one
the app shows first, spoken only, no snippet) and "Remind me for the next
shuttle in Woodstock" (`RemindNextShuttleIntent`: asks `Which way are you
going?` between the two ways (`requestDisambiguation` over
`ShuttleDirectionEntity`, titled with the heard route line), since the way
shown is only where the rider went last; then `ReminderActions.remind` for
that way; a Shortcut can set `Direction`; no countdown, decision 13a). No
controls, Spotlight or indexed entities. Its Settings shows a `SiriTipView`
(closed, it stays away until Reset).

**Verified** (iPhone 17 simulator, iOS 27.2, 2026-12-07, through
AppIntentsTesting in `SiriTests` and `WoodstockSiriTests`): Spotlight finds
the real timetable's terminals; opening Harbor Bay shows Harbor Bay → San
Francisco; the one-terminal, rider's-trip, when-to-leave and cancel intents
and Woodstock's next shuttle run; both Settings show the tip. The spoken
words were not heard (AppIntentsTesting returns no dialog); `swift test`
pins them.

An intent that runs inside the app posts `whenBoatIntentChanged`, and the
app reloads its settings and reminders; the app also reloads settings from
the App Group whenever it becomes active (the widget's flip runs in the
extension).

## The commute model (which trip, your timing, trip memory)

Built from [../domain/commute-model.md](../domain/commute-model.md)
(its fixtures are the spec where they exist). It replaces saved
commutes, their windows, `Browsing other routes` and the routine heads-up
in WhenBoat (iPhone, iPad, Mac, widgets, watch) and Woodstock. Everything
below is on-device; the only thing that leaves the phone is the decision,
to the rider's own watch.

**Verified:** Kit tests (`TripWiringTests`, `TripAnswerTests`, `TripVisitTests`, the shared
`trip`, `pace` and `near` fixtures), all four schemes build, and the
iPhone app was run in a new iPhone 17 simulator (iOS 27.2) in demo mode
for the first run, at a terminal, a long walk, far from every terminal, a
refusal, the morning trip and the evening return, Settings with location
on and off, the memory list, a migrated commute, and the ask and Settings
at the largest text size (those screenshots are not in
`docs/screenshots/` yet, and the existing ones there predate this). The UI
tests `TripSetupTests`, `RoutePickerTests`, `LocationTests` and
`SettingsResetTests` passed on that simulator on 2026-12-07, and again
on a second new simulator, with
`TimetableConnectionTests` and every `WoodstockUITests` case, and the ask
at the largest text size, Settings with location off, the picker in dark
mode and the memory list were looked at again. **Not
verified:** a real device, the real When In Use prompt with this flow,
iPad and Mac layouts of the new screens, VoiceOver on them (the
announcement and the names are set but not heard), `Finding your
terminal…` with its progress indicator and its 15 s fallback on a real
fix (demo fixes land at once), the menu-bar popover counting as a visit, the watch receiving a decision from a paired phone, a widget
following the decision file on a Home Screen, and Woodstock's first run in
a simulator.

- **Which trip is on screen.** `AppModel.tripState()` (`AppModel+Trip.swift`)
  runs, on every recompute: the located terminal (`HereController.located`,
  from `nearestTerminal` and `nearHold`; Woodstock: `nearerEnd` between its
  two docks) → the visit's trip (`TripVisit`, Kit: `TripChooser.settle` on
  the stored pick, then `TripChooser.choose`) → the board → the estimate to
  FROM (`HereController.tripHere`) → the answer. **Nothing changes under
  the rider's thumb:** `TripVisit` chooses again only on a show (a new
  visit: the scene, the Mac window or the menu-bar popover came into view), a newly located
  terminal, a pick or `Closest to me`, the memory, the seed, location on or
  off, or a new timetable; and on a new fix only when it turns the trip on
  screen round (rule 5, [commute-model.md](../domain/commute-model.md#never-towards-where-you-are-rule-5):
  `HereController.tripFix` gives the freshest fix's straight line to each
  terminal, its speed and whether it is on land (`Travel.onLand`), before
  any terminal is confirmed, and `TripChooser.neverTowardsHere`
  tests the shown trip; `aFixTurnsTheTripButNeverLetsTheClockIn`); a clock tick, a realtime poll or a reminder
  reconcile reuses the visit's trip, and the main screen never wakes for a
  rule that turns with the clock (the way back and noon apply at the next
  show; `theTripNeverTurnsWithTheClockWhileItShows`). Widgets and the
  decision keep their own timeline. The caption over the route (`NEAR YOU`,
  `YOUR WAY BACK`, `DEMO LOCATION`, none for a pick) is the engine's
  (`TripChoice.caption`). When location changes the trip within a visit,
  one polite VoiceOver announcement (`TripChooser.announcement`), at most
  once per visit; a rider's own pick, a new visit and a clock rule post
  none (`locationIsAnnouncedOncePerVisit`).
- **A pick always wins.** The flip, a tap on either stop (`TripPickerSheet`:
  `Leaving from` with `Closest to me`, `Near you` and `All terminals`, or
  `Going to`), a `whenboat://board` link and Woodstock's switch all go
  through `AppModel.pickTrip` (`TripChooser.pick`), which stores the pick
  in the device file and records a picked look. So does a tapped leave
  alert or Live Activity (`openSailing`: the spec counts a notification for
  a sailing as an explicit open of a pair). A link or an alert for a pair the
  timetable doesn't serve (`TripScene.serves`) changes nothing and opens
  nothing. Each visit that shows the pick
  renews its `lastShownAt` once, on its first draw, so it stays while the rider keeps coming back
  and lapses two hours after the last visit that showed it; a recompute
  off screen never renews it (`aPickShownAgainStaysPastTwoHoursFromTheTap`).
  `Closest to me` clears it and is the selected row while no pick is live;
  after Don't Allow (or with Location Services off) it opens the app's page
  in the Settings app, as Settings' `Open Settings` does, and leaves the
  stored wish alone; with location on it takes a fix now. A reminder alternative shows its pair for a moment
  (`transientRoute`): never a pick and never a look. The picker sheet is
  drawn on the app's own ground and panels, not the system's grouped grey.
  `Near you` (
  [commute-model.md](../domain/commute-model.md#near-you-the-pickers-closest-terminals))
  lists `HereController.nearYou(listed:)`, the engine's `Travel.nearYou`:
  the located terminal or candidates, then the terminals within 30 minutes
  of the fix `nearHold` last acted on, the quickest way there first, at
  most 4, and no group when that is one terminal or every terminal `All
  terminals` lists. VoiceOver hears "selected" once: `Closest to me` while
  automatic, else the FROM under `Near you` (`near-pick-<id>`) when it is
  there, else under `All terminals` (`pick-<id>`); the checkmarks stay on
  every row of the current terminal. The controller keeps
  that fix and the instant it was read in memory beside the hold
  (`nearFix`): dropped with the switch, a grant that is no longer precise,
  and Reset, never stored. Empty on the Mac (no location). `All terminals`
  lists every terminal with a destination by name (`TerminalChoice.byName`),
  the ones under `Near you` included. Names only. Woodstock has no picker (its
  switch), so no `Near you` either; its two docks would be every terminal
  listed (`bohol-circle-gate-woodstock`). Tests: `NearFixtureTests.nearYou`,
  `HereNearYouTests`, `RoutePickerTests.testNearYouListsTheClosestTerminalsFirst`.
- **A pick changes one end.** `TripPickerSheet.choose` asks the engine's
  `TripChooser.pickStop` (`trip/cases.json` `pickStop`): the other end stays
  while there are boats, and today's `Going to` picked as `Leaving from` swaps
  the trip. Tests: `TripFixtureTests.pickStop`,
  `RoutePickerTests.testTheTerminalYouAreGoingToAsLeavingFromSwapsTheTrip`.
- **While On my way runs**
  ([commute-model.md](../domain/commute-model.md#while-a-trip-runs)) the main
  screen stays on the trip's terminals. `AppModel.heldTrip` reads them from the
  running activity and `chooserInput` gives them to the chooser as its trip in
  progress, so a fix, a pick or a new day changes nothing. `RouteView(held:)`
  draws FROM and TO as plain text with no chevron and leaves the flip button's
  44 pt empty; `Switch Direction` in the menus is off. When a trip starts, a pair
  shown for a moment ends and an open picker closes. A link or `On my way` on
  another boat's alert never ends or moves the trip: a link's pair shows for a
  moment, with `Back to my trip`. A widget's flip is kept for after the trip, and
  the widgets follow it at once. When the trip ends the usual rules choose, with
  nothing announced. iPhone and iPad only: the Mac and Woodstock have no trip.
  Tests: `TripVisitTests.aRunningTripKeepsItsTerminalsUntilItEnds`,
  `LeaveAlertTapTests`, `AccessibilityAuditTests.testMainWhileATripRuns`.
- **Location.** One ask on first run (`TripSetupView`, over the main
  screen, which can't be tapped or read under it): `Where are you leaving
  from?` with `Continue` (the only thing that can raise the OS
  prompt, When In Use) under a line that says so; Woodstock asks `Which
  side are you on?`. `Continue` has the hint `Asks for your
  location.`; at accessibility text sizes only it stays pinned, the wave is
  dropped, and the line is the last thing in the scrolling column, under the
  promise (frame 4a). The first launch's other screens follow the trip
  (`WelcomeView`, [flows/welcome.md](../flows/welcome.md)). Then `Finding your terminal…` with
  the system's progress indicator (`Couldn't find you just now` when the
  attempt itself ends with no fix, never on a separate timer; the first fix
  that names a terminal ends the wait, confirmed or not (`FindOutcome.likely`,
  `AppModel.tripLocated`); `Pick a terminal myself` ends it at any time
  (`setupStopFinding`), and nothing waits past 55 s:
  `FindingWait.maxSeconds`; an app closed before its first trip was
  remembered takes it up at the next launch, `startTrips`; a fix that lands while that list shows still
  moves to the main screen), and the main screen, or the fallback list `Where do you catch the boat?` with one
  line above it for approximate location, no fix, or too far (none for a
  refusal). A rider who already has a trip (remembered, picked, a migrated
  commute or a restore, `TripDevice.knowsTrip`) sees neither: `Use my location`
  shows that trip at once, and the location updates it. The Mac has no location in v1: the list with no ask,
  and nothing at all for a rider with a trip. Demo mode never asks. Refusal
  keeps the stored wish, so Settings shows `Location is off for WhenBoat`
  with `Open Settings`; the switch shows the wish AND a precise grant
  (`TripChooser.setupState`; approximate reads off with `Precise Location
  is off`, and the usual time keeps a typed time). There is one location path: the
  existing `HereController` and `CoreLocationProvider`, which take a fix
  whenever the main screen shows with the switch
  on, and a confirming fix after 20 s, at most twice per trigger, so
  `nearHold` can settle between two close terminals. The refresh follows
  `Pace.refixAt` (pace/cases.json): the band the answer uses, the drive
  floor's beyond the walk table, and a gate fix with no band, so the
  at-the-terminal answer holds; `Custom time` refreshes only
  the gate.
- **At the terminal.** `Departs in 31 min`, `You're at the terminal · 5:20
  ferry`, `Then 6:05 ferry · arrives 6:30` (`Pace.atTerminalText`,
  `AnswerState.atTerminal`), no `Remind me to
  leave`, and no buffer, pace or boarding-line note. The next line names a later
  boat on the same service date even when its own leave time has passed
  (`Engine.following`). The notes say that an earlier boat is cancelled or skips
  the stop, that an estimate is too old to use, or that the timetable's coverage
  is unknown. They never say when to leave (`Engine.atTerminalNotes`). Today's
  rows give arrivals only, whatever boat is picked, or no words when the
  timetable has no arrival. A boat after
  midnight or on another day keeps its leave time (`Engine.Context.atGate`;
  `atTheTerminalOnlyTodaysBoatsLoseTheirLeaveTime`). The footnote leaves the
  minutes out only under this answer: one about another day's boat, or the last
  boat past its time, names the usual time (`Engine.footnoteSegments`). The gate (`atTerminal`) is read at
  the moment of the answer, never kept from the fix's moment, and its
  expiry (the fix's time + 120 s, `TripPlan.gateUntil`) is one of the
  answer's changes: a rider who walked away and reopens the app where no
  new fix arrives reads a leave time again, not `You're at the terminal`
  (`atTheTerminalLapsesWithItsFix`). A pair whose times the travel table
  doesn't cover (San Francisco to Larkspur) has this answer too, and
  otherwise the distance on the You line with the usual time: `tripHere` takes
  `covers: false`, makes no estimate and asks the router nothing, and
  the directions button stays (`TwoOperatorStateTests`).
- **Your timing** (`TimingSettingsSection`, both apps): `Your pace` (three
  steps, with the engine's `From here now: 21 min → 17 min` when there is
  an estimate), `Arrive early` (0 to 30, default 5 in WhenBoat and 2 in
  Woodstock, `UserSettings.newInstallBufferMinutes` from the bundle's
  `WBVariant`; a 0 stored at schema 3 (build 3, default 0) becomes that
  default once, as `SettingsCodec.toV4` takes the blob to schema 4, and any
  other stored value, or a 0 chosen since, is kept; a migrated margin above
  30 is kept and the stepper reaches it), `Getting there` (Walk, Bike,
  Drive, Custom time, each with a quiet SF Symbol in `ink2`:
  `figure.walk`, `bicycle`, `car`, `slider.horizontal.3`; a UI choice, the words are the
  engine's `Pace.gettingThere`; `SettingsCodec` schema 6
  (`toV6`) turns a stored `auto` (walk or drive) into per-terminal choices
  once (see Storage below); Android draws the same four in its own line-icon
  set, the web board none), `Time to the terminal` (only when no estimate
  is in use: location off, another way, or a terminal the rider reaches
  their own way; Woodstock lists both docks) and `Use my location`. `Your
  pace` and `Getting there` show only while an estimate can be made (the
  wish, the grant and Precise Location); with location off or approximate
  it is three rows, in the spec's order: the time to the terminal, the
  buffer and the switch. The time row is named `Time to San Francisco
  Ferry Building`, valued `15 minutes`; a long name wraps on the left with
  the value at the trailing edge, stacked at accessibility text sizes. `Arrive early` is one
  adjustable named `Arrive early at the terminal` (`None`, `1 minute`,
  `5 minutes`) and stacks its label above the stepper at accessibility
  text sizes; a pace choice that changes the footer re-announces it
  politely (`From here now: 21 minutes, now 17 minutes.`). The answer takes
  them through `Plan.trip` (`TripPlan`, in memory only): the usual time `T`
  (`Pace.usualMinutes`: typed, learned from the memory, or 10, read through
  `UserSettings.usualTime(…, catalog:)` on every path so a terminal renamed
  in the catalog keeps its typed and learned time:
  `aRenamedTerminalKeepsItsTypedTimeEverywhere`), the pace on
  estimates only (`PaceHold.basis`, `Pace.rowBasis`), the buffer as
  `marginMinutes`. The footnote is the engine's, one number (`12 min to the
  terminal + 5 min early`, `Your usual 36 min walk + 5 min early` once a
  date before today gives the learned number): no band
  range and no `no estimate from here` beside it. The drive floor beyond
  the walk table applies to every one of today's boats at any hour, and the
  reminder sheet defaults to it too. Any `Getting there` choice in Settings
  or the mode row sets `gettingThereAsked`. `Not walking?` is gone: the
  mode row answers it (the kit's `askMode` went in 1.1).
- **The mode row** ([design/mode-picker.md](../design/mode-picker.md),
  iPhone and iPad in both apps). `Getting there`'s four
  choices as glyphs between the `You` line and FROM, right of the dots
  (`RouteView`'s `modes`; Woodstock's `DockRoute` places the same row with
  `modeRowPlace`; `YouRow`'s `modesToFrom` runs the dotted leg on past it). `TravelModeRow`
  (WhenBoatUI, iOS and macOS only; `symbol` is Settings' glyph too) draws
  it: four equal 44 pt segments (five until 1.1), at most 64 wide, the chosen one a
  `panel` capsule with a 1.5 pt `accent` ring (`blue` | Woodstock `ink`),
  the others `ink2`, glyphs 18 pt scaling to xxxLarge (`glyphCap`), no
  labels. VoiceOver hears a segmented `Getting there` picker of the
  engine's labels (`accessibilityRepresentation`, identifier
  `getting-there`). The words are the rider's language: the caller passes
  `Pace.gettingThereChoices(model.lang)` and the group's name from the app's
  catalog (`String(localized: "Getting there")`, the key Settings uses), so
  the row needs no WhenBoatUI catalog entry. It shows under Settings' own rule,
  `AppModel.choosesGettingThere` (the wish, the grant and Precise
  Location; never the Mac or the menu-bar popover). `GettingThereRow`
  (`Views/GettingThereRow.swift`, shared with Woodstock) shows
  `AppModel.shownGettingThere` (`Custom time` at a FROM with
  `ownTime`, else FROM's way: its own, else the default) and writes through
  `AppModel.chooseGettingThere` (`UserSettings.setGettingThere(_:from:)`:
  FROM's own way, plus clearing FROM's `ownTime` for any other way, in one
  settings write). **Per terminal**: every
  reader asks `UserSettings.gettingThere(from:)` for the leg's FROM
  (`HereController.tripHere`, `ClockState.takesLine`, the usual time, the
  Live Activity's starting mode `AppModel.liveMode(from:)` and
  `LiveActivities.AlertStart` per alert, On my way's `tripMode`, the intents'
  countdown); Settings' `Getting there` (`TimingSettingsSection`) shows and
  sets `AppModel.settingsGettingThere`, FROM's, with the footer
  `Pace.gettingThereFrom(name, lang:)` (`From {terminal}`). `Custom time` asks `Time to {FROM}` on
  every tap: `TypedTimeChoice`, a popover from
  the segment itself (an invisible twin of each segment overlays the
  row, the popover on that one's, `presentationCompactAdaptation(.popover)` on
  iPhone too) with Settings' `typedChoices`, the current minutes checked
  and heard as selected (as Android's radio rows), scrolling at the
  largest text sizes. Choosing writes `typedMinutes` and closes it; a tap
  outside closes it and keeps the mode (iOS 27 drew a `confirmationDialog`
  as a popover too, with no Cancel and no way to mark the current value).
  `Not walking?` and its spoken form are deleted from the WhenBoat and
  Woodstock catalogs in every language; the row adds no string. Debug `-WBOwnTime
  <terminal>` marks a demo terminal as reached your own way. Tests:
  `LocationTests` (`testGettingThereRow`, `…BusAsksTheTime` (the current
  minutes marked), `…AtAnOwnTimeTerminal`, `…AtTheLargestText` (the time
  choice scrolls to 60), `…SpeaksTheAppsLanguage` (Spanish and Traditional
  Chinese labels and `Time to`), and the row's absence with location off), `WoodstockLocationTests.testGettingThereRowInTheDockRoute`,
  `AccessibilityAuditTests.testMainLocationOn` (audits with the row on screen).
- **Bike** (travel-time.md "Bike", both apps). `Getting there` → `Bike`
  estimates the ride from the travel table's bike layer exactly as walk
  and drive: the band (`9 min bike ride from here`, its pace and hold),
  the closest terminal (found on the walk table, as for every mode;
  direction never reads a bike layer), the usual time learned from bike looks only, the
  re-fix 45 s after the band's fix, `Can't bike to the 5:20 ferry in
  time`, the row's `can't bike there in time`, the reminder sheet's cannot
  line, On my way's location (`LiveTripMode` `.bike`) and the trip memory
  (`12 min bike ride away`). A bike never takes a walk's or drive's figure: a table without a bike layer (or a terminal
  with no ride in it, Angel Island) keeps the usual time. A rider whose migrated
  commute biked keeps their own minutes (`ownTime`) until they tap `Use
  WhenBoat's estimate`. Woodstock gets Bike through the same `TimingSettingsSection`.
  The one-shot fix asks ten metres for a ride, as for a walk. Widgets, the
  watch, the Mac, intents and the Live Activity before a trip show the
  usual time (`Your usual 10 min bike ride`). Demo mode's synthetic table
  has a bike layer (`DemoTravel`, the pipeline's cell rule on a made-up
  16 km/h ride, one minute to wheel the bike aboard); Debug
  `-WBGettingThere walk|bike|drive|other` sets the answer in demo
  mode, and the scripted `-WBDemoTrip` follows the trip's mode. Seen on a
  new iPhone 17 simulator (iOS 27.2), 2026-12-07, demo mode: WhenBoat at
  4:48 PM 1.7 km from the Ferry Building, `Leave here by 4:56 · 5:20
  ferry` with `19 min bike ride from here + 5 min early` (the walk from the
  same spot is `Leave here by 5:21 · 6:05 ferry`), Settings' list, the
  Lock Screen's `Can't bike to the 5:20 ferry in time` (scripted trip), and
  Woodstock's `15 min bike ride from here + 2 min early` and its list
  (`LocationTests.testBikeFromHere`). Not checked: a real ride with
  CoreLocation, `.fitness` for a ride on a device, and the real table's
  bands (wide until timed rides tune them).
- **The boarding line adds no minutes.** `Pace.usualTakesLine` and
  `Pace.rowTravel`'s `drives` (pace/cases.json `usualLine`, `rowTravel`)
  still say whether a time is a drive's; no leave-by reads them. The
  footnote's note is the engine's (`Engine.inLineWindow`).
- **Trip memory.** A look is recorded when the main screen has shown one
  trip for 10 seconds, or at once when the rider opens the timetable or an
  alert for it (`TripMemory.record`); an alert the rider sets, or an `On my
  way` once it runs, is a look that counts as a pick (memory only, never the
  stored pick); never for a
  transient pair or under setup. Settings → `Trips WhenBoat remembers`
  (`TripMemoryView`) prints every stored field in words (`TripMemoryText`,
  with a test that fails when a field has none), under day headings read
  in full (`Today`, `Yesterday`, `Friday, December 4`), with the live pick
  first under `Your choice now` (`TripMemoryText.pickRow`; `Forget my
  trips` is on while a pick or an entry exists), one source label per row
  (picked, then guessed, then seeded), each row one VoiceOver sentence
  (`… 12 minute walk away, you picked this.`), and has `Forget my trips`,
  which also clears the pick and the decision, on the watch too. The
  estimate's floor has no words yet (nor on Android).
- **Storage.** Settings schema 7 (schema 3 plus the one-time `Arrive
  early` reset, `SettingsCodec.toV4`, and the per-terminal way of getting
  there, `toV6`: a stored `auto` becomes the default walk with Drive at
  every `drove` terminal, and `pendingGettingThereMigration` until
  `AppModel.startTrips` adds Drive at each terminal the trip memory shows
  was driven to; schema 5, the walk-only step, was never released; schema 7
  moves nothing) in the
  App Group defaults (backed up, as
  before): `useLocation`, `pace`, `bufferMinutes`, `gettingThere` (the
  default), `gettingThereAsked`, `terminals` (typed minutes, `ownTime`,
  the terminal's own `gettingThere` and, from migration only, `drove` per
  terminal) and `seed` (the trip with nothing else to go on), with the
  browse fields, which Woodstock still writes. The **device file** (`trips.json`, the
  app's Application Support, `isExcludedFromBackup`, read by the app
  only): whether setup was answered, the memory, the pick. The **decision
  file** (`trip-decision.json` in the App Group container, excluded from
  backups): at most four legs (`at`, `from`, `to`, `minutes`, `mode`),
  written by `AppModel.writeDecision` after every pick, look, settings
  change and launch, and by background refresh (no fix: the memory and the
  clock). Reset removes it, the device file and a pending widget flip. Neither is ever in `UserDefaults`. `TripDevice`,
  `TripDecision` and `TripLeg` print redacted, like the fix: no log line
  or crash report shows a trip, a leg or the memory.
- **Migration** (`SettingsCodec.toV3` → `TripSetup.migrate`, pure): the
  default commute becomes the seed and two remembered trips at the middle
  of its windows (dated the day before the update, so neither reads as a
  trip looked at today); each leg's minutes become that terminal's time
  (`ownTime` for a bike, transit or other leg, `drove` for a drive leg);
  a terminal two legs leave from keeps the longer time and `drove` from
  either (another commute is listed as dropped); the largest margin
  anywhere becomes the buffer; every commute's walk or drive legs become
  `Getting there` (a browse-only rider who browsed by Drive with location
  on gets Drive); a browsed pair becomes the seed alone (no commute) or,
  beside a commute, one picked trip at noon (a commuter's never-moved
  default browse pair isn't one); a browse time the rider changed fills
  both ends and is kept as `carriedMinutes` for every terminal with no time
  of its own; Woodstock's dock times and margin carry over; location on stays on and setup is never shown. The routine
  heads-up is retired with one alert (`The quiet heads-up before routine
  commutes has gone…`), and its pending requests are removed. What the
  blob can't hold is owed in `pendingTripMigration` until it is stored elsewhere.
  A migrated commuter sees the same direction and leave-by in the morning
  and the evening (`anExistingRiderKeepsTheirAnswer`). Pinned by
  service/fixtures/migration/cases.json (`MigrationFixtureTests`), with
  Android and the web.
- **An older store**
  ([commute-model.md](../domain/commute-model.md#the-old-copy-is-deleted)).
  `SettingsStore.upgrade` runs at launch in the phone's, the Mac's and the
  watch's app, before the first read. In one write it migrates the settings and
  removes `SettingsCodec.retiredKeys`: the saved commutes, the default one, the
  direction flips, the heads-up switch and the stopwatch's samples. It runs for
  a schema below 7, and for any store up to 7 that has one of those keys, since
  builds 3 to 35 write empty ones back under the number they read. Builds 1 and 2
  save over newer settings without the trip's fields; `storedVersion` sees that,
  and their commutes are moved again. A commute that can't be read stops the
  move, and nothing is written. Widgets and intents only read, migrating in
  memory. The watch reads what an older phone sends the same way, and a message
  it can't read leaves its settings as they are.
  `TripSetup.Pending` is what the move still owes. The seeded trips and the
  answered setup leave it once `trips.json` is written (`Pending.settled`; the
  trips also wait for a timetable's time zone to date them). `Forget my trips`
  and Reset drop the trips. The note's list leaves it when the rider closes the note
  (`AppModel.closeMigrationNote`). Tests: `SettingsUpgradeTests`,
  `OwedTripsTests`, `TripFileStoreTests`.
- **Widgets, the watch, intents and the menu bar.** They never read
  location or the memory. Widgets and intents read the decision file
  (`TripSurface.state`), following its legs by the clock (the timeline
  reloads at the next leg). With no decision yet but a migration the app
  hasn't run (a widget-only commuter on the day of the update), they follow
  the decision the app will write from the migrated trips, so the evening
  still shows the way home (`beforeTheFirstOpenAWidgetFollowsTheMigratedCommute`);
  otherwise the seed, else no trip is known (`TripSurface.known`) and nothing
  shows a default pair. Widgets and complications then say `Pick your terminal`
  (`LeaveProvider.pickMessage`), the watch app has a button with the same words
  that opens its trip picker, and Siri, Shortcuts and the control ask the rider
  to pick a terminal in the app. Woodstock falls back to its shuttle. The
  watch gets the decision with the settings over WatchConnectivity
  (`WatchBridge.push(decision:)`) and keeps it in its own excluded file for
  the complications; a trip swapped or picked on the watch overrides it there
  until the phone sends a new trip ([The watch's own
  choice](#the-watchs-own-choice-swap-and-trip-picker)). The menu bar shows
  the app's own state. The widget's flip and `SwitchDirectionIntent` reverse
  the leg in the decision file at once and leave the pair in `trip-pick.json`
  beside it; the app makes it a real pick when it next runs
  (`AppModel.takePendingPick`). `WhenToLeaveIntent` lost its `Commute`
  parameter (there are no saved commutes to choose between). A widget tap
  opens `whenboat://trip`: the trip the app picks.
- **Reminders** are unchanged: the sheet's defaults come from the plan
  (the usual time, the buffer, the line when it applies, and the estimate
  from here by travel-time.md's rule), and an armed alert keeps its own
  origin and minutes.
- **Built in the second parity pass** (commute-model.md "Cross-platform
  parity"): the hint `Not your trip? Tap to change.` under the route
  (`TripDevice.Hint`, WhenBoat only); the first frame (the trip at once,
  its caption held until the first fix or 1 s: `TripFirstFrame`); the
  announcement held while a sheet or setup covers the main screen and
  dropped if the trip changed; a reminder sheet keeps its boat's pair on
  screen until it closes, whatever turns the trip meanwhile
  (`TripScene.shownInstead`); opening the alert sheet is no longer a
  look (opening the timetable is, and a set alert is a picked look); the
  default pair is never a look; widgets with no decision, no pending
  migration and no seed show `Pick your terminal` / `Tap to choose where
  you catch the boat` (`LeaveProvider.pickMessage`); and the migration
  note `Commutes are now trips` in the words Android and the web use
  (`TripSetup.Note`), after setup, for any migrated commute or the
  retired heads-up, at every launch until the rider closes it.
- **Not built:** the break line (no engine function or fixture yet), and
  `NEAR YOU` on Woodstock's switch. The `Your pace` footer reads the estimate when
  Settings opens and doesn't follow a fix that lands while it is open. `You're a
  long way from the ferry` shows only
  when a fix said `far` or `outOfArea`, and a fix that settled nothing
  (still waiting for its second, on the water) gives `Couldn't find you
  just now` (`aWaitingFixIsNeverALongWay`).
- **Telemetry** (off in v1): if route counts return, a count is of the
  unordered pair with no source, so it never says which way the rider
  went or whether location or a pick chose the trip (`aCountIsOfTheUnorderedPair`).

## The watch's own choice (swap and trip picker)

WhenBoat only (Woodstock has no watch app): a swap button and a trip
picker on the watch.

- **Swap.** `WatchSwapButton`: the iPhone's flip (↑↓, `Switch direction`,
  hint `Shows … to …`) in the top-leading toolbar slot, across from the
  time (the clock is in a `NavigationStack` for it). Out of the route's
  row, the route keeps the full width, so on a 42 mm watch the route stays
  on two lines and the answer stays on the first screen, and the two tap
  targets don't sit side by side. It reverses the trip on screen
  (`WatchTrip.swapped`), with a click haptic. It is off, dimmed to the
  secondary ink, when the way back isn't served (checked once with the
  button forced off; no demo route lacks a way back).
- **Picker.** The route is a button (`Choose terminals`, the iPhone's hint)
  that opens `WatchTripPicker` as a sheet: a `List` the Digital Crown
  scrolls, 44 pt rows, short names only (as the route on the clock), a
  click haptic on every pick, and one checkmark at most (sized with the
  row's text): `Use iPhone's trip`, or the watch's own choice. The sheet's
  first header is `Choose terminals` (the iPhone's hint, reused), so
  VoiceOver has context after the close button; as a navigation title it
  scrolled under the close button on 42 mm.
  1. `Use iPhone's trip`: checked while the watch follows the phone
     (`WatchTrip.shows`: also when a stored choice is no longer served); a
     tap clears the watch's choice.
  2. `Your trips` (`WatchTrip.usualTrips`): the phone's decision from the
     leg now onward, then its earlier legs, then the seed, then each of
     those reversed; only served pairs, each once, at most four. Short
     names, `San Francisco → Alameda Seaplane`, read `From … to …`. The
     watch has only the decision and the settings: the trip memory never
     leaves the phone, and this doesn't change that.
  3. `Leaving from` (`WatchTrip.origins`): every terminal with a boat, by
     name as on the iPhone, from the watch's own timetable. These rows only
     open the next list and are never checked. A terminal opens `Going to`
     (`WatchTrip.destinations`): only the terminals it serves, the watch's
     own choice checked. One tap on a trip or a destination picks and closes.
- **The phone's own trip is no choice** (`WatchTrip.choosing`, with
  `WatchTrip.phoneTrip`). A swap or a pick that lands on the trip the
  phone gives now clears the choice instead of storing it: swapping there
  and back, or picking the phone's trip under `Your trips`, follows the
  phone again (the phone's later legs take over), so
  one stray swap can't pin a trip to the wrist and the complications.
- **Where it lives.** `WatchChoice` (from, to, when) in
  `watch-choice.json` beside the decision in the watch's App Group
  (`TripFiles.watchChoice`), `isExcludedFromBackup`, printed redacted. It
  is never sent anywhere: the phone never learns it, and it never becomes a
  phone pick or a trip-memory entry. Demo mode keeps it in memory only.
- **What it shows.** `WatchTrip.state`: `TripSurface.state` on a one-leg
  decision for the choice (`WatchTrip.decision`; the usual time is the
  phone decision's for that FROM, else typed, and never shorter than the
  typed time), with no caption over the route (never the phone's), as
  the iPhone shows a pick. It holds: no later leg of the phone's decision
  takes over. A choice whose pair is no longer served is ignored.
- **When the phone wins** (`WatchTrip.afterPhone`). The phone re-sends the
  same decision on activation, with a settings change and in reply to the
  watch's request: the choice stays. A new decision whose trip now is the
  one the old decision gave now (the phone decided again on a refresh)
  leaves it too. A different trip now (a new automatic choice, a pick or a
  flip on the phone), a first decision, or no decision (`Forget my trips`,
  a reset) clears it.
- **Complications** read the same state: on watchOS `LeaveProvider` follows
  `WatchTrip.decision(phone:choice:…)`, so they show the watch's choice
  (without the caption, which no accessory family shows). The watch app
  reloads their timelines after every change of the choice.
- **Tests.** `WatchTripTests` (WhenBoatKit): the choice applied with its
  caption and holding past the phone's next leg, its usual time, the swap
  and no swap on a one-way route, a renamed terminal, kept by a re-sent or
  re-decided decision, cleared by a new trip, none or a first decision,
  `Use iPhone's trip` (no choice) giving the phone's state exactly,
  swapping back or picking the phone's trip storing no choice, a stored
  choice no longer served not shown as the watch's own, the
  picker's lists (only served destinations), `Your trips`, the file beside
  the decision outside backups, and the complications' state equal to the
  app's. `WhenBoatWatchUITests` (its own scheme, so the `WhenBoatWatch`
  scheme is unchanged) swaps and swaps back (no caption), checks the one
  checkmark, picks Oakland → Main Street Alameda through `Leaving from` and
  `Going to` (Harbor Bay and the Seaplane Lagoon not offered), goes back
  with `Use iPhone's trip`, and picks the phone's own trip (no caption), at
  the default and the largest accessibility text size (where the route
  must leave room for the answer); `apple/scripts/watch-picker-screenshots.sh`
  runs it on new 46 mm and 42 mm simulators and deletes them.
- **Decisions:** the choice is
  local to the watch and never sent; it shows no caption; it lasts until
  the phone sends a new trip, which then wins; `Use iPhone's trip` clears
  it; complications follow it.
- **Owner questions (open).**
  - W1. Should the watch's choice also lapse on its own, like the phone's
    pick (2 hours after it was last shown, `KEEP_HOURS`)? As built it holds
    until the phone sends a new trip, so a morning choice can still be on
    the wrist (and the complications) in the evening if the phone app never
    runs in between.
  - W2. A new decision with the same trip now (the phone deciding again on
    a background refresh, or the rider picking on the phone the trip it
    already showed) keeps the watch's choice. Should any explicit pick on
    the phone win, even of the same trip? That would need the phone to send
    a pick marker with the decision.
  - W3. `Your trips` lists at most four trips, including reverses. Enough,
    or the decision's legs only, with the swap for the way back?
  - W4. `Use iPhone's trip` is UI copy; the iPhone's own picker has
    `Closest to me` in that place. Keep it?
  - W5. The picker's `Leaving from` and `Going to` rows use short names
    (`Oakland`, `Main Street Alameda`), as the clock's route and `Your
    trips` do; the iPhone's picker uses full names (`Oakland Ferry
    Terminal`), which wrap to two or three lines on a 42 mm watch. Short
    names on the wrist, or full names as on the iPhone?
  - W6. The sheet's first header is `Choose terminals` (the iPhone's route
    hint, reused) so the sheet has a name; there is no iPhone string for
    the whole picker. Keep it, use another word (`Trips`), or none?
  - W7. The choice ends when the
    phone's own timeline comes round to it (a morning swap to the way home
    ends at the phone's evening leg, which is that trip): the app clears the stored choice (`WatchTrip.ended`), and the
    complications' later entries follow the phone's legs from that leg on
    (`WatchTrip.caughtUp`). Test: `theChoiceEndsWhenThePhonesOwnTripComesRoundToIt`.

## Renamed terminals

Saved terminal ids are read through the catalog's
`retired[].replacedBy` (`TerminalCatalog.resolved`, at most 4 hops;
`UserSettings.following`) wherever a surface reads them: `ClockState.make`,
`TripSurface`, the two ends of the trip, Route alerts, App Intents and the
watch. So a trip or a typed time saved before a rename keeps its terminal
(parity with the web's `resolveSaved`; `RenamedTerminalTests`). It is
read-time only, so a watch or widget on an older timetable keeps
the id it knows. Not built: the web's reverse lookup for an id newer than
the active catalog (after Reset reinstalls an older bundled timetable).
There is no shared fixture for this; the Swift tests follow the web's
`resolveRetired` cases.

Armed reminders follow too (as the web's `followTerminals`). One armed before
a rename holds the retired ids, which no board has. Reconcile and delivery read
the reminder's terminals through the catalog (`ArmedReminder.following`), build
the board for the pair as named today, and re-key the reminder to the
sailing found there: its id, the key under the new origin id, and the new
terminals (`ReminderPlanner.reconcile(_:following:…)`, `ReminderRekey.from`
/ `.to`). The scheduler then moves the saved reminder and its OS request
exactly as for a renamed trip (same alert, same instant, old request
withdrawn once the new one is in). A tapped alert that still carries old
ids is followed in `AppModel.show(from:to:)`. A terminal gone for good is left
as saved. Kit tests: `RenamedTerminalTests` (`anArmedReminderFollowsTheRename`,
`aFollowedReminderWhoseBoatIsGoneIsRemoved`). **Not run in a simulator:** the
OS request moving to the new key after a real catalog change; the scheduler path is the renamed-trip
one, which `ReminderAcceptanceTests.testRenamedTripThenLateDelivery` covers.

## Design notes

- Type is Helvetica Neue everywhere (`Font.custom` with the PostScript
  names, `relativeTo:` so Dynamic Type scales it). Helvetica Neue has no
  semibold face, so the semibold roles (unit, labels, remind action, links)
  use Bold. The number caps at 132 pt and the one-line headline at 64 pt;
  widths ≤ 360 pt (the Mac popover) use the 16 pt gutter and an 84 pt
  number. Settings and setup are native grouped forms with Helvetica, a
  `blue` tint and 13 pt footers.
- Settings names who makes WhenBoat in a section of its own just above
  About (`AuthorSection`, both apps): a round 64 pt photo
  (`Author.xcassets`), two lines and a link to zacbowling.com. At
  accessibility text sizes the photo sits above the words.
- The leave headline is cut for layout by `HeadlineParts` (WhenBoatKit):
  `Leave here in` / `12` `min`, `1` `hr` `15` `min`, `Leave at` / `6:50`. The
  split is read back from the catalog's templates in the answer's language
  (`answer.leaveInMin`, `leaveInHr`, `leaveInHrMin`, `leaveAt`), as
  Android's `countdownLayout` and the web's `headlineLayout` do: `Sal de aquí en` /
  `11` `min`, `Đi từ đây sau` / `2` `giờ`, `Sal a las` / `6:50`; Chinese puts the
  number first (`11 分鐘後從這裡出發`) and stays one line. The panel passes
  `ClockState.lang` (`AnswerPanel`/`AnswerText` `lang:`). Joining the
  pieces gives the engine's string back exactly (tested against every
  fixture headline and every language's templates, `HeadlinePartsTests`).
  `Leave now` and the other states are one 40 pt line.
- The FROM label shows the engine's caption verbatim plus `· FROM`, e.g.
  `EVENING · AUTOMATIC · FROM`. The design pages show `EVENING · FROM`; the
  engine's in-window caption is `EVENING · AUTOMATIC` (pinned by the
  direction fixtures), and the app doesn't rephrase it.
- Strings joined by ` · ` (the detail `Leave work by 5:00 · 5:20 ferry`, the
  FROM label, the footnote, the reminder sheet's summary) are laid out by
  `DotSeparatedText`: on one line when they fit, otherwise broken at a dot,
  which is then not drawn, with as much on each line as fits; only when a
  part is wider than the line does it wrap inside. A line never starts or
  ends with an orphaned `·` (`EVENING · OUTSIDE COMMUTE HOURS` / `FROM`,
  `Next: tomorrow 6:55 AM ferry` / `leave by 6:40 AM`). `5:00 PM` and
  `15 min` get no-break spaces so they never split. The text is the
  engine's: VoiceOver (and the UI tests) read it as one element with the
  exact string, and a test checks every fixture detail round-trips.
- Everything in the panel under the headline (the detail, next and note
  lines, the zone note and the remind action) stops growing at AX3, so at
  the largest sizes it stays clearly below the 64 pt headline and in order:
  number, detail, next, then the action (at AX5 the uncapped detail was
  about 85 % of the headline, and later the uncapped action outgrew the
  capped detail).
- The footnote is the engine's segments (`Answer.footnote`, pinned by every
  scenario): `15 min to the terminal + 5 min early`, or Woodstock's `8 min
  to the dock + 2 min early`. Where the engine leaves its `operator`
  placeholder the app puts its own words: `San Francisco Bay Ferry
  timetable` (Woodstock: none), or `Demo timetable` as the visible synthetic
  marker, plus `estimates delayed` when realtime is stale. While the board
  carries delays and cancellations the engine adds `Data provided by
  511.org`, a link; the full timetable has it under its title. When no saved
  day file is in the board's window (the timetable has ended or hasn't
  started), the operators and the synthetic marker come from the manifest
  (`BoardBuilder.schedule(of:…)`). VoiceOver hears the engine's spoken
  segments (`15 minutes to the terminal, plus 5 minutes early`).
- The Mac menu bar's and Siri's `WhenToLeaveIntent` say the engine's
  spoken answer (`Answer.spoken`, Kotlin's `Speech.kt` wording): `Leave here in
  12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option:
  leave at 5:45 PM.` The app's answer panel, which draws the track, says
  the track's `panelSpoken`: the same words, plus `The 5:20 PM ferry is
  likely boarding.` after the notes while the timetable says so (see "Boat
  progress"). Rows show and speak
  the engine's row words (`Engine.rows`: `leave 5:00` / `leave by 5:00 PM`,
  `cancelled`, `past leave time`, …).
- The timetable (the iPhone sheet, the iPad's and the Mac window's
  right-hand column, Woodstock's too) shows `Demo timetable` under its
  subtitle for synthetic data, in `wbFootnote` `ink2`, from the footnote's
  source of truth (`schedule.synthetic`), as Android's does (UI test
  `TimetableDemoMarkerTests`: the marker under the subtitle in demo mode,
  none on the real bundled timetable).
- The armed remind action reads `Reminder set · 5:00 PM` with a filled bell
  (`Reminder set · notifications are off` with a crossed bell when they
  are off).

## Boat progress: the answer panel's track (iPhone, iPad, Mac)

The track continuum, the stable rail: spec
[../design/track-continuum.md](../design/track-continuum.md), in 1.1.
Built on Apple (every platform draws it: track-continuum.md "What's built"), on the engine
(`Engine.continuum`, `Engine.continuumLayout`, pinned by
`service/fixtures/track/continuum.json`). It replaces the piecewise rail
of the motion study ([../design/studies/motion/spec-draft.md](../design/studies/motion/spec-draft.md)),
whose glyphs (the plank pier to shore, the lamp buoy), wave and ambient it keeps.
Open questions B to J are built with the spec's defaults. **Not checked on
a device**: built and run
in iPhone 17 simulators (iOS 27.2) and as package renders.

- **Where.** The app's answer panel only: the iPhone screen, the iPad's and
  the Mac window's left column, the Mac menu-bar popover, and Woodstock's
  iPhone and iPad. `ClockPanel` builds `TrackFootInput` from
  `AppModel.rail(_:)` (`ClockState.rail(now:slowestMinutes:noun:)`), the
  `Track`'s `Likely boarding` and `panelSpoken` (`ClockState.track(now:)`,
  still `Engine.track`), and `Engine.buoyCaptionWidest(plan:lang:)`, and
  hands it to `AnswerPanel(track:)`, whose foot becomes `TrackFoot`.
  Widgets, the Live Activity and Dynamic Island, the watch and its
  complications, Siri's snippet and the Mac menu-bar label keep the static
  `WaveFoot` and `answer.spoken` (`TrackSourceChecks`).
- **The window.** `slowestMinutes` (`AppModel.railSlowest`, set with the
  state in `AppModel+Trip.swift`) is the most minutes, margin included,
  among the ways the mode row offers: the walk, bike and drive estimates at
  the fix in memory at the rider's pace, and the rider's own time for the
  bus or another way (`HereController.slowestAccessMinutes`, read only, in
  memory). Nil without the mode row (browsing, the Mac, Woodstock): the
  plan's own. So a mode switch never rescales the rail. The noun is
  `shuttle` on Woodstock (`config.fixedPair`), else `ferry`.
- **At the terminal** the rail has no buoy, the boat the number is for stays the
  solid mark, and the captions of today's boats count to departures as the panel
  does (`Engine.gateWords`, `TrackAtTerminal.swift`; test
  `atTheTerminalTheTrackHasNoBuoy`).
- **What it draws** (WhenBoatUI `TrackScene.swift`, `TrackFrame.swift`,
  `TrackDrawing.swift`, `TrackMotion.swift`): every sailing the engine
  lists, where `continuumLayout` puts it at this width, by time alone: the
  boat the number is for as the solid mark (WhenBoat `ink` with its `blue`
  dash; Woodstock the one yellow boat), later and parked boats as the
  `panel`-filled 1.5 pt `ink2` outline (Woodstock: the 70 % later-sailing
  mark, `TrackDrawing.laterMark`), boats past your leave time (likely
  boarding included) as the dashed silhouette (2.5 on, 2 off), a crowded
  boat as a bead (r 3 `ink2` dot) or a dashed ring in its own time place,
  and the departed boat dashed past the berth, under the pier, at 55 % then
  32 % (`GlyphShape`, cross-fading by weight). The lamp buoy sits at the
  engine's `buoyX` on a 3 pt `panel` halo and is drawn **in front of** a
  missed or departed boat, which keeps its own place under it (decision A).
  Draw order (`TrackScene.drawOrder`, fixtures `motion.drawOrder`): wave,
  past leave, departed, buoy, later, primary, pier, wave over the pilings,
  then the caption's tie. In `rest`, below 240 pt, or once the shown answer
  stalls (`validUntil + 2 s` on the injected clock), the v3 resting boat
  at the berth and nothing else. Increase Contrast draws the wave at 100 %;
  `flipsForRightToLeftLayoutDirection` mirrors it.
- **Motion** (`TrackScene.apply`, `TrackTiming`, the fixtures'
  `motion` numbers): a minute step glides 1.2 s; the buoy stays still. **A
  mode switch moves only the buoy**: it slides 600 ms on a sine
  (`TrackCurve.sine`); each boat it crosses changes its look over 250 ms
  from `Engine.continuumLookDelay`, and the old and new lit boats change
  together at `Engine.continuumLightHop`. No glyph gets a position or
  opacity tween and no ghost is made (`noBoatMovesOnAModeSwitch`, every
  pair of the four ways at 288 to 448 pt, and
  `noBoatMovesOnAModeSwitchAtAnyInstant`, the fixtures' sweeps across the
  day); only your boat, old or new, may change how it is drawn on its own
  bow, and nothing is held at the buoy. The leave-by passing
  cross-fades the looks (600 ms) in place. At its departure a boat glides
  on under the pier (1.2 s) and dims, drifts 10 pt over its 2 minutes on
  the injected clock (a frame a second), then fades (300 ms). A sailing
  entering the window fades in at the parked place (300 ms). A plan,
  window or route change cross-fades the whole rail (200 ms); more than a
  minute at once (back from the background) cross-fades in place. The
  first foot in the process draws the wave on (700 ms). **Reduce Motion:**
  positions jump; the buoy fades in at its new place and the looks
  cross-fade together over 200 ms; a departed boat is placed, no drift; no
  wobble. The panel's height still eases on a text change
  (`AppModel.easesPanel`).
- **Ambient** (`AmbientWave`, `AmbientConditions`), unchanged: the wave
  drifts a wavelength a minute, hulls bob ±1.5 pt over 6 s (past-leave and
  departed 1.5 s behind, later 3 s behind, the later-sailing mark at 70 %;
  beads don't bob), only while the track counts down, the answer is
  current, the panel shows, and neither Low Power Mode nor a hot device
  stops it. Reduce Motion, Auto-Play Animated Images off, Wave motion off
  and `-WBTrackStill` give the still phase-0 pose. Frames: one
  `TimelineView(.animation)` around a `Canvas`, 60 fps while a transition
  runs, 15 for the ambient, paused when nothing moves.
- **The caption** (spec §5, `TrackFootBody`, `TrackCaption.swift`): a tap
  anywhere in the foot and the gap above it (`TrackFoot(tapReach:)`, never
  the panel's text or `Remind me to leave`) goes to the nearest glyph along
  the rail within 36 pt (`TrackScene.nearest`): any drawn boat, a bead, the
  departed boat or the buoy; open water dismisses. The engine's mark shows
  in the lane under the wave, title in bold `ink`, ` · `, status in `ink2`,
  laid out by `DotSeparatedText` (broken only at a dot), centred under its
  glyph and clamped to a 16 pt inset, with a 1 pt `ink2` hairline and a
  1.5 pt dot tying it to the glyph (`TrackScene.tie`, drawn in the frame so
  it rides the bob). It fades in and out over 200 ms, lasts 4 s, a second
  tap on it dismisses it, a tap on another replaces it, and it follows its
  sailing: when its words change (a mode switch) it fades up from 25 % over
  250 ms and restarts its 4 s. `Likely boarding` hides while it shows. The
  captioned sailing's row gets an 8 % `WB.sea` wash (`AppModel.trackEcho`,
  set through `TrackTaps.echo`; never from the menu-bar popover). A
  pointer resting 300 ms on a glyph shows its caption until it leaves; a
  click pins it (`TrackHover`, not on the watch). On the Mac the rail takes
  keyboard focus: arrows walk the glyphs by place, Home and End, Return or
  Space, Escape (`TrackKeys`). `-WBTrackStill` keeps a caption until it is
  dismissed, for screenshots.
- **The lane** is reserved at the widest caption the plan can show
  (`TrackFootInput.laneCaptions`: the engine's `captionWidest`, the buoy in
  every way of getting there (`Engine.buoyCaptionWidest`, the set Android
  and the web measure too, pinned by `continuum.json`), this rail's own
  marks) at this width, text
  size (13 / 17 pt relative to Footnote, capped at AX2) and language, and
  at `Likely boarding`'s own rule: `28 + lines × 17 + 5` pt (50 at the
  default size, one line on a phone in English, two at 288 pt where the bus
  buoy caption wraps). A tap, a mode switch or a minute step never moves
  the rows (`TrackTests/testLargestText`, `testTappingABoatShowsItsCaption`).
- **The tap's answer** (`TapFeedback`, through `\.trackTaps`): the glyph
  wobbles (`TapWobble`, the §17.1 numbers: 2.5× bob, ±3° rock, 2 s; never
  under Reduce Motion, never x), one light haptic on iOS, and the splash
  where `SplashGate` allows it (the sound setting, once a second, not
  within 3 s of a foreground leave alert, never in the menu-bar popover;
  `splash.caf` from `web/brand/splash`, on `AppAudio`'s queue). A hover, a
  dismissal or an assistive activation gets none. **The splash has been
  heard by nobody: don't ship it unheard.**
- **Accessibility** (spec §6): the drawing is hidden; the foot is a group
  (`accessibilityIdentifier("track")`) labelled with the engine's
  `groupLabel` (`Today's boats on the timetable. Their places aren't
  tracked.`), with one plain element per drawn glyph in `marks` order
  (departure order, the buoy right after its boat, `accessibilitySortPriority`),
  44 × 56 pt along the rail, the button trait, the mark's `spoken` as its
  label (`track-boat`, `track-buoy`), and activation showing the caption.
  No value, hint, adjustable action or progress semantics; nothing is
  announced. The elements take no touches (the foot's tap does). The
  answer panel stays one element speaking `track.panelSpoken`.
- **Settings → Display → `Wave motion`** (both apps): on by default, with
  the engine's footer (`TrackConstants.waveMotionWords`).
- **Timing.** Frame times come from `FrameClock`; positions, looks and
  validity from the engine and the injected clock. The model wakes at
  `ClockState.nextRefresh(now:track:rail:)`, which includes the rail's
  `nextChange` (a departed boat's dimming and end).
- **Removed** with the old rail: the piecewise poses (`leaveX`/`passX`),
  the rescale cross-fade on a new leave mark, the sail-off toward the pier,
  the mirrored lingering outline (`TrackLinger`) and the tap that changed
  nothing, and (2026-12-09) `Engine.trackLayout` and its constants.
  `Engine.track` stays, pinned by `track/cases.json`; the panel uses only
  `track.boarding` and `track.panelSpoken` from it.
- **Tests.** WhenBoatKitTests: `TrackMotionTests` (curves, the sine
  against the engine's crossing times, the wave, the ambient, the lane,
  every scene transition on the demo timetable), `TrackContinuumViewTests`
  (the view timings and crossings against `continuum.json` `motion`; no
  boat moves on a mode switch; the light hop at 0.3176 s and 0.0324 s;
  Reduce Motion's switch; a plan change; taps within 36 pt, the departed
  boat a target, the tie, the engine's words and order),
  `TrackSharedRulesTests` (the bob from `track/cases.json` `motion`, a new
  width snaps, a route swap cross-fades the buoy, Reduce Motion ends what
  is in flight, the draw-on waits for a counting rail), `TrackPlayTests`
  (the wobble, the splash gate and its sources, the group of elements) and
  `TrackDrawingTests` (pixels: the pier and buoy, the buoy whole in front
  of a missed boat, no speed dash on an outline, beads and the departed
  boat, the later-sailing mark, the tie; the foot at 288, 308, 358 and 448
  pt, default and AX2, light and dark, with `Likely boarding` and with a
  caption; source checks). `WB_TRACK_RENDERS=<dir>` writes the renders.
  UI tests (`apple/scripts/track-screenshots.sh`, `SIM_PREFIX` names its
  simulators): `TrackTests` (each key instant's words and elements, the
  departed boat under the pier and its caption, tapping your boat, the
  buoy and the next option, the 4 s lifetime, a mode switch that moves
  only the buoy and re-words a caption, Spanish and Traditional Chinese,
  AX5, Wave motion) and `WoodstockTrackTests` (the shuttle's elements, a
  tap on the yellow boat and the buoy, the departed shuttle).
- **Not checked:** everything on a device (the haptic, the splash, VoiceOver
  order and verbosity, the Mac's hover, click and keys, Reduce Motion); the
  lane height in zh and vi beyond the simulator's Traditional Chinese run;
  `@ScaledMetric` at AX2 on a 320 pt device (rendered by the package only).
  The committed `docs/screenshots/ios/track-*` images still show the old
  rail.

## From where you are (location, iPhone and iPad)

Too far from here ([travel-time.md](../domain/travel-time.md#too-far-from-here)):
`HereController.tripHere` reads `Travel.straightFromHere` with no band in
the rider's way; `TripHere.straightFloor` (near departure) joins the drive
floor in `Engine.tripRows`, and `TripHere.tooFar` becomes `Plan.tooFar` in
`tripLocated`. `ClockState.hidesDirections` drops the directions button
(`AppModel.directionsControl`), and `AppModel.panelTrip` and `canStartTrip`
drop `On my way`. `TripHere.unplaced` becomes `Plan.unplaced` (location on,
nothing to place the rider). After every fix, `HereController` books the
next one while the screen is up, whatever the last one said. Woodstock
shares all of it.

Built ([travel-time.md](../domain/travel-time.md)) in
WhenBoat on iPhone and iPad and in Woodstock. Never on the Mac, the watch,
widgets, the Lock Screen, the Live Activity, complications, the menu bar,
App Intents, Siri, Shortcuts or controls, except a WhenBoat trip the rider
started with On my way on an iPhone, whose claim the Live Activity shows
([Live Activity](#live-activity-and-dynamic-island-ios)).

- **The switch is `Use my location`** in `Your timing`
  (`TimingSettingsSection`), asked once on first run, and the estimate
  feeds the commute model's pace and hold
  ([The commute model](#the-commute-model-which-trip-your-timing-trip-memory)).
  The purpose strings are under Permission, below.
- **`More exact times`** ([travel-time.md](../domain/travel-time.md#more-exact-times)):
  `ExactTimes` in `WhenBoatKit` keeps the choice and the answers
  (`exact-times.json`, outside backups) and asks through the pins' router
  client. `ExactAsk` shows the question under the answer; `ExactSwitch` is the
  switch under `Use my location`. While the trip starts from a saved place or a
  cleared start (`TripEnds.startsHere`) the question hides and nothing is asked.
  Not on the Mac, which never reads location. Tests: `HereExactTests`.
- **With location off.** While iOS has location off for the app, also after a
  restore, which brings back the switch but not the permission, Settings shows
  a status row with `Open Settings` (`Location is off for WhenBoat`, or
  `Precise Location is off`). The
  main screen greys what needs it and explains on a tap
  (`LocationSheet`, `AppModel+LocationOff`;
  [mode-picker.md](../design/mode-picker.md#with-location-off)). `Set a custom
  time` there sets `AppModel.customTimeAsk`, which the mode row takes when it is
  on screen (`AppModel.showsModeRow`) and opens its own list. With no row, `Leaving
  from` opens on the minutes and takes it. The rating prompt waits until one of
  them has.
- **Permission.** When In Use only, never Always. Background location
  only during a WhenBoat trip the rider started with On my way
  (`UIBackgroundModes` gains `location` in WhenBoat
  only; Woodstock stays `fetch`; [Live Activity](#live-activity-and-dynamic-island-ios)). Every
  ask goes through turning on `Use my location`, from setup, Settings, the
  location sheet, the `Leaving from` sheet or `Closest to me`:
  `requestWhenInUseAuthorization()` on the tap, when iOS hasn't been asked. The purpose strings (`NSLocationWhenInUseUsageDescription`,
  project.yml): WhenBoat's "WhenBoat uses your location on this device to
  find your closest terminal, work out when you need to leave and,
  after you tap On my way, whether you'll make your boat. Your location
  stays on this device unless you turn on More exact times."; Woodstock's "Woodstock uses your location on this device to
  tell which dock you're closer to and when you need to leave. Your location
  stays on this device unless you turn on More exact times."
  The Mac app's Info.plist carries the key too (one multiplatform target);
  the Mac never asks. No `NSLocationDefaultAccuracyReduced` and no
  temporary full accuracy: under Approximate Location the estimate is off
  (`approximate`) and no fix is taken. Allow Once works for the visit;
  when iOS later says "not determined" again in the same process, the
  switch turns itself off and never asks again by itself.
- **Fixes.** `CoreLocationProvider` (`WhenBoat/Services`, `#if os(iOS)`,
  the only file that imports CoreLocation) behind WhenBoatKit's
  `LocationProvider`: one request per fix, never continuous updates for the
  main screen. It runs `startUpdatingLocation()` until a reading is enough
  (30 m), or 8 s after the ask with the most accurate
  reading so far (`FixReadings`), then stops. When Core Location brings only
  its cached reading for 3 s, as on a device that hasn't moved, the ask falls
  back to `requestLocation()`. Rougher readings before that go
  to `HereController.showEarly`
  ([the first reading](../domain/travel-time.md#the-first-reading);
  `HereEarlyReadingTests`). (A trip's continuous updates are the
  adapter's `TripLocationSource`, WhenBoat only.) The main screen asks at the walk's
  `kCLLocationAccuracyNearestTenMeters` whatever the way, since each fix also
  finds the closest terminal; for a drive the adapter would ask
  `kCLLocationAccuracyHundredMeters` and settle for 100 m. A `rough` fix gets
  one retry at `kCLLocationAccuracyBest`; 15 s timeout. **Finding the terminal, an
  imprecise fix near close terminals gets that retry too**
  (`HereController.wantsPrecise`): a first fix that
  `nearestTerminal` (or a companion's `nearerEnd`) calls `close` and not
  `precise` (over `TravelConstants.preciseAccuracyMeters`, 30 m) is one the
  near hold counts for nothing, so an indoor 40–150 m Wi-Fi answer (not
  `rough`, a walk's 150 m) used to be kept and could end in `Couldn't find
  you`. The retry asks best with its own 15 s timeout; the more accurate of
  the two is the fix (the retry on a tie, the first when the retry is
  rougher or brings nothing; this also holds after a `rough` fix). Far from
  close terminals the first fix decides and nothing waits. Parity with
  Android's walk request, which waits within its 15 s for 30 m or better
  (Android waits on every walk request; Apple only where the near hold
  needs it). `Finding your terminal…`'s 55 s cap
  (`FindingWait.maxSeconds`) is a backstop: the first run ends at the first
  fix that names a terminal, so an ask and its retry take at most 30 s. Tests:
  `HereFindPrecisionTests` (`anImpreciseFixNearCloseTerminalsGetsTheRetryAtBest`:
  65 m then 8 m on each ask finds and confirms the terminal;
  `aRougherRetryKeepsTheFirstFix`;
  `farFromCloseTerminalsAnImpreciseFixGetsNoRetry`;
  `aCompanionJudgesCloseByItsOwnTwoEnds`: Woodstock's
  `nearerEnd` decides `close`). Not checked on a real iPhone: how soon the
  first reading within 100 m comes, how often an ask at ten metres answers over 30 m indoors, and whether
  best then gets under it, aren't checked. A fix is a reading taken at or
  after its ask (`HereFix.taken`, as the web's `maximumAge: 0` and
  Android's provider): Core Location's cached reading, which the updates can
  hand over first, is skipped. After an error the updates
  start again a second later while the grant is precise
  (`LocationPermission.asksAgainAfterError`), since the first request after
  the prompt can fail at once; without the grant it ends the ask.
  `CLLocation` never leaves the
  file: `HereFix.reading` makes integer microdegrees (`⌊deg × 1e6 + 0.5⌋`)
  and measures the age on the real clock (`WBClock.system`, never
  `Date()`), stamped on the app's injected clock (under `-WBFixedNow` the
  pinned instant with the real age). A fix is taken only while the main
  screen shows, whatever the way
  ([commute-model.md](../domain/commute-model.md#when-fixes-are-taken)): when it
  appears with the switch on, a precise grant and no usable band; on pull to
  refresh; when the screen turns to a new route (from-terminal or mode)
  with no usable band; and before the band, or a fix that gave none, stops
  counting (`Pace.refixAt`: 45 s early, so 75 s walk, 45 s drive and bike). A usable band is one the route on screen gets from the fix:
  a fresh reading that is rough, stale, from the future or out of the
  table's area is none, so the next show asks again. With `Custom time` a fix
  finds the closest terminal and the gate alone, and only the gate is refreshed.
  Hiding the screen cancels a pending fix. Never from
  background refresh, reminders, reconcile, intents or widgets.
- **The reminder sheet's cannot line.** For a sailing whose row says
  `can't walk there in time` (or bike, or drive), the sheet says the engine's
  `ReminderPlanner.sheetCannotLine` (`Can't walk to the 5:20 PM ferry in
  time`) in place of `Time to leave now`, and keeps it under the summary
  when the rider's own minutes arm the alert. It is worked out on each
  render from the live clock and fix, so it comes and goes with the row
  (pinned by reminders `sheetCannot`).
- **The engine's input.** `HereController` (WhenBoatKit, owned by
  `AppModel` through `AppModel+Location.swift`) keeps the fix, each
  terminal's lookup and the hold in memory only. Its `tripHere` gives the main
  screen's state alone what the fix says (`ClockState.tripLocated`, called
  only by `AppModel.tripState`): the band to the from-terminal and to the
  other one (the other-end rule), the hold (`PaceHold`), whether the rider is
  at the terminal, and why there is no band (`noFix`, `noTable` or the
  lookup's reason); nil while location is off, denied or approximate. The way
  is FROM's own `Getting there` (`Custom time` takes no band), and a drive
  uses the table's park-and-walk. The answer, rows, footnote
  (with `© OpenStreetMap contributors` linked to
  openstreetmap.org/copyright, and a VoiceOver action) and the reminder
  sheet's default (`ReminderPlanner.sheetAccessMinutes`, with its caption
  under `Your timing` while the stepper still shows it) all come from the
  engine.
- **The table.** `RegionContent.travel()` reads the region pack's travel table,
  `sfbay-travel.deflate` in the app bundle or a newer download, lazily when
  the switch is on. With the switch off, the driver defaults read it once per
  launch. It checks the SHA-256, size, region and `apiVersion`,
  and refuses a synthetic table. The bundled files go in
  `WhenBoat/Resources/Travel/` (the WhenBoat target takes the folder with
  the rest of `WhenBoat/`; Woodstock lists it, `optional: true`), copied
  there by `npm run travel -- ship`. The project (`make apple-project`) has
  both files in WhenBoat's and Woodstock's Copy Bundle Resources. A build
  without them has no table: the rider's usual time
  answers (`noTable`), never an error. The Mac app
  reads only the terminals' facts from it (the driver defaults and the
  directions points), never with a position; the watch and the widget
  extensions don't carry it.
- **Typed-only surfaces.** Widgets, complications, the watch, the Mac menu
  bar, App Intents, Siri, Shortcuts, the control and the Live Activity
  plan with `TripSurface.state`, which takes no `here`, so they can say
  `Leave by 5:00` while the app says `Leave here by 4:39` (the spec's known
  disagreement). The Live Activity and an armed alert keep the minutes the
  rider armed (possibly the sheet's band default), never the position. The
  one exception: during a trip the rider
  started with On my way, `LiveTripController` (in the app, never `Shared/`)
  gives the engine that trip's bands, and the activity shows the engine's
  claim ([Live Activity](#live-activity-and-dynamic-island-ios)).
- **A held time.** `HereController.tripHere` keys `PaceHold` by the rider's way,
  so a time held near departure outlives its band and a fix that gives none.
  `PaceHold.unbandedBasis` then takes the longest of the usual time, the hold,
  the drive figure and the straight line (pace/cases.json `unbanded`), and the
  footnote says `30 min walk from where you were at 4:48`. Tests:
  `HeldTravelTests`.
- **In memory only.** The fix, band, hold and controller print as
  `Fix(redacted)`, `Band(redacted)`, `Hold(redacted)`,
  `HereController(redacted)`, and are never stored, restored, logged or put in
  the App Group. What is kept or sent of what comes from them is listed under
  [Privacy and backups](#privacy-and-backups).
  Settings store only the switch, the way of getting there and the parking
  minutes (backed up like settings; Reset turns the switch off).
- **Demo mode** never calls an OS location API: its provider is an
  injected `Demo location` (WhenBoat: about 1.7 km from the demo San
  Francisco terminal; Woodstock: about 1 km from the demo Alameda dock) on
  a synthetic table built in code (`DemoTravel`, `Demo travel times`). The
  switch is off until turned on, or `-WBFixedLocation` (Debug) turns it on.
- **Tests.** WhenBoatKit: `HereLocationTests` (the adapter's conversion on
  fixed clocks with normal, zero and negative ages and a pinned now; the
  switch, prompts, denied, approximate, a lapsed Allow Once, the rough
  retry, no fix, no table, pending and cancel on hide, the re-fix, the hold
  across hide and show and its release, a new Woodstock dock's default
  minutes, redaction),
  `HereFindPrecisionTests` (finding the terminal: the retry at best near
  close terminals, a companion's own two ends), `HereRouteTests` (no
  estimate for a terminal the table lacks, a rough reading never counts as
  usable), `HereDemoTests` (demo
  screens, every typed surface planning the typed answer with a hold in
  memory, the bundled table's sidecar checks and the real table when the
  pipeline has built it), `HereChecksTests` (the two alignments below, and
  source checks: CoreLocation in one file, no persistence or log APIs in
  the location code, no location state in any typed surface's sources,
  the purpose strings, and the `location` background mode in WhenBoat's
  plist only; also the trip's checks: its session in the
  adapter only, no URL or intent starts a trip, every Live Activity
  presentation has a stale branch, no persistence or log in the trip code).
  Simulator: `apple/scripts/location-acceptance.sh` (`LocationTests`,
  `WoodstockLocationTests`, the real When In Use prompt and fix, and the
  in-memory search).
- **Engine alignment.** `departsToday` (near, the from-here basis, the reach
  class) takes the effective departure's local date, and `no estimate from
  here` shows only for the off reasons that TypeScript's `NO_ESTIMATE_REASONS`
  and Kotlin's `saysNoEstimate` list (never `denied`, `approximate` or
  `notEstimated`).

### The journey line

Not checked on a device. The main screen's route block (iPhone, iPad, the Mac window; Woodstock's
`DockRoute`) carries the journey line
([commute-model.md "The journey line"](../domain/commute-model.md#the-journey-line),
[components.md](../design/components.md#the-journey-line)):
`You · 0.6 mi away · 15 min walk` above FROM, a dimmed You dot and a dotted
leg into the FROM dot, and three `blue` dots fading out after TO. Never on
the menu-bar popover, widgets, the watch, the Live Activity or intents.

- **Strings:** `Journey.youLine` through `ClockState.youLine(from:)`;
  `YouRow` draws them with `DotSeparatedText` (`You` at weight 500, broken
  only between parts, no dot at a break). Nothing is added in the view.
- **Inputs:** `HereController.tripHere` adds, from the same fix as the
  estimate, `Journey.youLocation` (labels/cases.json `youLocations`: the
  travel lookup's own gates with the drive's limits for a drive estimate or
  the drive floor, else the walk's; a 45 m city fix counts, 151 m on foot
  doesn't) and its `youUntil`, `Journey.crowMm` (near/cases.json `crow`,
  nil past 60 km on an axis), `atTo` and `ownWay` to `TripHere`.
  `ClockState.tripLocated` pairs them with the answer's own `travelBasis`
  and `hereBand` (the same fix gave a band in the chosen mode, so a usual
  time kept over it keeps the leg), and sets `nextChange` to just after
  `youUntil` while the line shows, so the line goes with its fix even when
  no band or gate expires.
- **Units:** `DistanceUnits.current` (the phone's measurement system).
- **Accessibility:** the line, its dot and leg and the fading dots are
  `accessibilityHidden`; the FROM button's label is the engine's
  `spokenFrom` (Woodstock's route element says it with its dock words).
- **Privacy:** the distance lives in memory with the answer; nothing new is
  stored, sent or logged.
- Tests: `JourneyFixtureTests`, `NearFixtureTests` (`crow`),
  `JourneyWiringTests`, `LocationTests`/`WoodstockLocationTests`
  `testJourneyLine…`. Mac screenshots: not taken.

WhenBoat's main screen shows the same distance and time under `Where you are
now` instead ([Both ends of the trip](#both-ends-of-the-trip)). `YouRow` stays
for Woodstock.

### Both ends of the trip

Spec: [docs/design/arrive-by.md](../design/arrive-by.md); rules:
[docs/domain/arrive-by.md](../domain/arrive-by.md). WhenBoat's main screen on
iPhone, iPad and the Mac window. Never in Woodstock, widgets, the watch, the
Live Activity, the menu bar or intents: `AppModel.state` stays the next boat,
and only the main screen reads `panelPick.ends` (`MainEnds`).

- **Stored:** `TripDevice.ends` (`TripEnds`) in the device file. A file from
  before, or a damaged value, reads as nothing set, and the rest of the file
  still loads. The types print without names or coordinates.
- **The answer:** `TripEnds.fromEnd` and `toEnd` say what is in use;
  `ClockState.leaving` plans from the place, and `ClockState.arriving` picks
  the boat for the time (`ClockState+Ends.swift`). `nextChange` includes the
  time itself, so the screen wakes when it passes.
- **The route block:** `EndsRoute` puts a `RouteEndRow` above and below
  `RouteView`. The directions glyph ends the `You` line under `Where you are
  now`, else it follows FROM's name. `PlaceModeRow` is the mode row for a saved
  place.
- **The panel:** `AnswerPanel(arrive:)` adds `ArriveProblem` above the answer
  and `There about 8:52` under it, except when the time can't be met: the
  soonest arrival at the top says it. `ClockRows(arrive:)` lists up to four boats
  with `You're there`; when none of them is left it goes back to the usual
  rows. On iPad and the Mac those rows show under the panel only while a time
  is set, and the full timetable doesn't change.
- **The way back:** once the tapped boat differs from `MainEnds.untapped`, the
  answer with no boat tapped, the panel's link names that answer's boat
  (`AppModel.wayBack`).
- **The sheets:** `LeavingFromSheet` applies each tap; `ArriveBySheet` is a
  draft until `Done`, with the boat it finds in a box. `PinScreen` is a MapKit
  map in the Live boats 2D style. A tap, a drag or the arrow keys move the pin.
  Its card scrolls, in 62 % of the space above the keyboard at most. − and + are
  off where `Engine.stepTime` gives nothing, and the picker takes
  `Engine.nextReading`.
- **A pin with a saved place's name** moves that place: `TripEnds.add` gives back
  the place as stored, which the sheets then choose. The pin starts at the place
  in use (`PinScreen.inUse`).
- **The way a place starts on** is `TripEnds.likelyMode`. The place below TO takes
  it when the rider gave only the way there their own minutes, and so does a
  place whose own minutes went with a move (`TripEnds.settled`).
- **The credit:** `ClockState.creditingTheMap` adds the map's to the footnote when
  a place's minutes come from it (`MainEnds.usesTable`), once.
- **No connection:** `OnlineWatch` (`NWPathMonitor`) runs while a sheet is
  open. Offline, one line takes the pin row's place.
- **`Custom time` beside a saved place** (`PlaceModeRow`) opens the minutes, 5 to
  90, and changes nothing until one is picked, unless the place already has its
  own (`TripEnds.tapped`).
- **`On my way`** is hidden from a saved place, which has no position to follow,
  and `LiveTripController.onMyWay` refuses one from any button. A leave alert set
  from a place is stored with `ArmedReminder.fromPlace` and has no action.
- **The travel table** for a place is `AppModel.placesTable(at:)`; `covers` is
  false at a terminal where the trip's boats use other gates than the table's.
- **Travel times for a pin:** `PlaceRouter` asks, from `PinScreen` and, for a
  pin with no answer yet, from the main screen (`AppModel.askFor`). The answers
  are in `SavedPlace.routes`. The demo asks nothing.
- **The timetable** beside the panel centers on `MainEnds.base`, the next boat
  from where the rider leaves.
- **Spoken:** `EndsText.heard` says `15 minutes` for `15 min`.
- **Tests:** `ArriveFixtureTests`, `TripEndsTests` and the UI tests `EndsTests`
  (`apple/scripts/ends-screenshots.sh`: a new iPhone and iPad, light and
  dark). `-WBDemoPlaces YES` saves a demo Home and Work, `-WBOffline YES`
  stands in for no connection, and `-WBOpen leaving-from|arrive-by` opens a
  sheet. Not checked: a device, VoiceOver on a device and the Mac's running
  window (it builds; there is no Mac UI test target).

### Directions to the terminal

Spec: [docs/design/directions.md](../design/directions.md). Not checked on
a device. One quiet
button on the main screen's route block (iPhone, iPad, the Mac window;
Woodstock's `DockRoute`), never the menu-bar popover, widgets, the Live
Activity, the watch or intents (`DirectionsSourceChecks`).

- **Where:** WhenBoatUI's `DirectionsButton.swift`. The text it follows
  lays out a hidden copy of the glyph (`DirectionsGlyph.placeholder`, SF
  Symbol `arrow.triangle.turn.up.right.diamond` as `Text`, so it takes the
  font and baseline): at the right end of the You line
  (`YouRow(directions:)`, in the flip button's 44 pt column, so it never moves
  when the words change), else after FROM's name (an `HStack` on the first baseline, 8 pt).
  `.directionsButton(_:font:)` draws the real button over that copy (an
  anchor preference) after the text's accessibility element: `ink2`, 44 ×
  44 pt, no layout change. The You row sits above FROM (`zIndex`) so its
  target wins the few points it reaches into FROM's row. The route caps
  at AX2 like the line. The Mac never shows the You line, so its button
  always follows FROM.
- **The point:** `DirectionsFlow.loadLayers` reads the travel table's
  `pointsE6` once, off the main thread, when the main view first shows
  (`AppModel.directionsVisible`; demo mode's synthetic table, Debug
  `-WBTravelTable`, else the bundled one, which the Mac now reads too);
  `DirectionsTarget(terminalId:…)` picks the way's point (`Directions.point`)
  for the way of getting to FROM as the mode row shows it
  (`AppModel.shownGettingThere(from:)`, per terminal since 1.1: FROM's own
  way, else the default; `Custom time`, so transit, at a FROM the
  rider reaches their own way). No table or no entry (a terminal newer than the table): no button.
  Since `tt-261205-d59d4878` the table has Treasure
  Island and Tiburon's 21 Main Street too.
- **A tap:** `DirectionsFlow` (WhenBoatKit). iPhone and iPad: the installed
  apps are read again (`MapAppAvailability`, the one `canOpenURL` call,
  `LSApplicationQueriesSchemes` `comgooglemaps`, `waze` in WhenBoat's and
  Woodstock's Info.plist only), then `Directions.tap` opens one app or shows
  `Open directions in` (`confirmationDialog`, a popover on iPad). A pick is
  saved in `UserSettings.directionsApp` (the settings file: backed up,
  synced to the paired watch with the rest, reset with them), then opened;
  Cancel saves nothing. The Mac (`asks: false`): Apple Maps, never asks.
- **Opening:** `DirectionsOpener` (app target): Apple Maps as an
  `MKMapItem` named for the terminal with `MKLaunchOptionsDirectionsModeKey`
  (`init(location:address:)` on iOS and macOS 26, `MKPlacemark` before);
  Google Maps and Waze by their https links (universal links; the browser
  without the app). No position is ever passed.
- **Settings:** `Directions open in`, the last section of
  `TimingSettingsSection` (iPhone and iPad, WhenBoat and Woodstock), shown
  with location on or off, hidden with Apple Maps alone; `Ask next time`
  first. Its footer is the engine's `directions.settingLine`.
- **Words:** every string is the engine's (`directions.*`: label, hint,
  sheet title, app names, Settings); `Cancel` is the system's. No new
  String Catalog entries.
- **Tests:** `DirectionsFixtureTests`, `DirectionsFlowTests` (a fake probe
  and opener: one app opens, more ask, a pick saves, Cancel doesn't, Waze
  only for a drive, the Mac never asks, the shipped table's points, the
  stored choice, the source and Info.plist checks), and the UI tests
  `DirectionsTests` (with `testTheWayIsFromsOwn`: Drive chosen at San
  Francisco opens Apple Maps driving, Alameda Seaplane after the swap
  walks) and `WoodstockDirectionsTests`
  (`apple/scripts/directions-acceptance.sh`: a new iPhone and iPad, then
  screenshots light, dark, AX5, Spanish and Traditional Chinese). Debug
  `-WBMapApps none|googleMaps|waze|googleMaps,waze` stands in for the
  installed apps, and a tap then only notes its link (`directions-opened`):
  no test opens a real app. Not tested: a real Google Maps or Waze install,
  the EU and Japan default navigation app, VoiceOver on a device, the
  Mac's running window (no Mac UI test target; its route block was checked
  rendered offscreen with `ImageRenderer`).

## Driver defaults (parking and the boarding line)

Built on the engine's rule
([travel-time.md](../domain/travel-time.md#driver-defaults-provisional),
provisional). The bundled travel table carries each terminal's parking
(Seaplane 3) and Seaplane's `line` windows. A window adds no minutes; it
only adds the footnote's note.

- **Where the numbers live.** `DriverDefaults` (WhenBoatKit): each
  terminal's usual `parkAndWalkMinutes` and its boarding-line windows,
  copied from the travel table and kept in the settings
  (`UserSettings.driverDefaults`, nil until an app with a table has run and
  never encoded while nil). The table itself is in the app only, and its
  grids still load only while `Use my location` is on. The
  settings are what the widgets, the watch (over `WatchBridge`) and App
  Intents already read, so every surface plans
  with the same numbers.
  These are terminal facts from a bundled file, never a rider's choice and
  never from location; they are backed up with the settings like any other
  key.
- **Who copies them.** `AppModel.refreshDriverDefaults`, once per launch,
  off the main thread, with the location switch on or off (the note shows
  with location off too). It also drops the trips' estimates once when
  the table's version is new (`TripDevice.keepEstimates`, travel-time.md
  "Usual time and the travel table"). Reset keeps them: they aren't
  choices. A table that is gone,
  or that lost a terminal's line, takes its numbers with it. Demo mode
  keeps none (its travel table is a made-up field), except a Debug
  acceptance run's `-WBTravelTable <folder>`. Woodstock keeps none.
- **Every plan carries the windows.** `ClockState.make` puts the board's
  from-terminal's windows on the plan (`Plan.line`, in the board's zone),
  and never for Woodstock's dock.
  `TripSurface.plan` (App Intents) does the same through
  `ClockState.tripPlan`. The engine alone decides whether the
  answer's sailing is in one (`Engine.inLineWindow`), for any way of
  getting there.
- **The words are the engine's.** The footnote reads `15 min to the terminal
  + 5 min early · boarding line may be long at this time`
  (VoiceOver: `The boarding line may be long at this time`). Rows, the
  timetable, the widgets, the watch and the menu bar show each boat's own
  leave-by, unchanged by the window. No view adds or rephrases anything.
- **Reminders.** The sheet's travel stepper starts at
  `ReminderPlanner.sheetAccessMinutes` (a 16-minute plan opens at `16
  min`, window or not), so the alert sounds at the main screen's leave-by. There is no new caption.
  `Remind me to leave` from Siri, Shortcuts, a widget or the control arms
  with the same default (`ReminderActions.remind`), and its Live Activity
  takes those minutes. An armed alert keeps the minutes it was armed with.
- **Settings.** Driving has no parking stepper: `HereController.lookup`
  passes no parking, so the band takes the table's value, as on Android and
  the web. `UserSettings.parkAndWalkMinutes`
  is still decoded so older settings load, and nothing reads it.
- **Not covered.** A terminal renamed after the table was built has no
  entry under its new id until the table is rebuilt (no line). A watch has
  no numbers until its phone has sent them.
- **Tests.** `DriverDefaultsTests` (WhenBoatKit): the copy from a table,
  the settings round trip and a damaged value, the
  main state with and without the numbers (the same leave-by, with the
  note on a commute-hour boat for every way of getting there; the other
  terminal and Woodstock have none), the sheet default and its alert
  time, an intent's plan, and the estimate reset on a new
  table (`aNewTableDropsTheTripsEstimatesOnce`).
  No UI test covers the line and parking reaching an answer through the trip
  engine (unverified in the running app).

## Launch arguments (demo, previews, screenshots)

`apple/scripts/run-ios.sh` starts the app in demo mode at the screenshot
instant and passes on any argument after the simulator's name.

**Every build** (`AppConfig`):

| Argument | What it does |
|---|---|
| `-WBDemo YES` | Installs the synthetic demo timetable into a separate cache and uses a separate settings suite, on the phone and on the watch. The phone then never talks to the paired watch |
| `-WBFixedNow 2026-12-07T16:48:00-08:00` | Pins the clock, on the watch too |
| `-WBClock h12\|h24` | Forces the clock format |
| `-WBOpen <screen>` | Opens a screen at launch (below) |

`-WBOpen` takes:

- a sheet: `timetable`, `reminder` (the answer's boat), `route` (the `Leaving
  from` picker), `route-to` (`Going to`), `leaving-from` and `arrive-by` (the
  [two ends](#both-ends-of-the-trip)), `location` (the sheet that asks to turn
  location on) or `notices` (the advisory list);
- a tab: `live` (Live boats), or `settings` on iPhone and iPad;
- on the Mac, `settings` for the Settings window, and `settings/timing-memory`
  or `settings/settings-privacy` for that page's sheet in it.

Every argument below works in Debug builds only.

**The clock and the first run:**

| Argument | What it does |
|---|---|
| `-WBStartNow <instant>` | The clock starts there and runs, so a minute step or a departure can be watched |
| `-WBStopAt <instant>` | With `-WBStartNow`: the running clock stops there and stays |
| `-WBSetup ask\|fallback` | Shows the first run, in demo mode too, as a rider with no trip yet |
| `-WBSetup done` | Treats the ask as answered for that launch and saves nothing (UI tests on a fresh simulator's real data) |
| `-WBOpenURL whenboat://…` | Opens a deep link at launch: another pair, or a sailing in the timetable |
| `-WBDumpNotifications YES` | Writes the pending notifications and running Live Activities to `Documents/pending-notifications.json`, and adds each state to `pending-notifications.log.jsonl` |

**Demo mode's state and timetable:**

| Argument | What it does |
|---|---|
| `-WBDemoFresh YES` | Starts clean: no trips, pick, decision, reminders or pending notifications from an earlier run, so a UI test can run again on the same simulator |
| `-WBDemoKeep YES\|NO` | `YES` keeps demo mode for a launch without arguments, such as one from an alert's tap. `NO` ends it |
| `-WBDemoLegacy YES` | Starts from a saved commute as schema 2 stored it, migrated at launch |
| `-WBDemoNetwork bay` | Woodstock on WhenBoat's demo bay, which has no shuttle |
| `-WBDemoCancel <tripId>` | Cancels one trip on the fixed day |
| `-WBDemoEarlier <tripId>` | Publishes a fresh estimate 3 minutes early for one, so an armed alert moves earlier |
| `-WBDemoRename <tripId>[,<tripId>…]` | Renames trips on the fixed day to `<tripId>-renamed` at the same times. An armed reminder must follow |
| `-WBDemoDeliverAt <instant>` | Hands every armed alert back a second after launch and judges it at that instant (a late delivery) |
| `-WBDemoDeliverAfter <seconds>` | Makes that wait longer. `LeaveAlertTapTests` uses it with the one above and `-WBDemoKeep` |

**Demo mode's invented data:**

| Argument | What it does |
|---|---|
| `-WBDemoAdvisory YES` | Caches two synthetic advisories, whose headers all say `Demo`. `noService` in place of `YES` makes the first a no-service notice, and `suspended` or `unconfirmed` marks the next 90 minutes' boats |
| `-WBDemoRouteAlerts YES` | Shows the [route alerts](../domain/route-alerts.md) setting, which demo mode otherwise leaves out. Stand-ins take the place of the server and the push token, and its saved picks go at each launch |
| `-WBDemoPlaces YES` | Saves a demo Home and Work ([both ends of the trip](#both-ends-of-the-trip)) |
| `-WBDemoBoats YES` | Gives each of the demo day's sailings a likely boat |
| `-WBDemoBusy YES` | Saves invented passenger counts ([how full](#how-full-the-boat-usually-is)) |
| `-WBDemoParking rules\|live\|usual` | Saves an invented lot ([parking](#parking-the-line-under-the-answer)) |

**The way to the terminal:**

| Argument | What it does |
|---|---|
| `-WBFixedLocation <latE6>,<lonE6>,<accuracy>` | iPhone and iPad: injects a `Demo location` in place of CoreLocation and, in demo mode, turns the switch on. `denied` and `approximate` stand for those answers from iOS |
| `-WBTravelTable <folder>` | Reads `sfbay-travel.deflate` and its sidecar from a folder instead of the bundle, with the sidecar's checks: a freshly built table before it ships |
| `-WBGettingThere walk\|bike\|drive\|other` | Sets the app-wide `Getting there`, in demo mode or on the real timetable. A terminal's own way still wins |
| `-WBOwnTime <terminal>` | Demo mode: the rider reaches that terminal their own way |
| `-WBNoTypedTime YES` | Demo mode: no time is set to any terminal, for the location-off screens |
| `-WBMapApps none\|googleMaps\|waze\|googleMaps,waze` | Stands in for the installed map apps. A directions tap notes its link for the UI tests instead of opening it |
| `-WBOffline YES` | The pin sheets act as with no connection |

**Woodstock**, on real or demo data, saved where the widgets read them:

| Argument | What it does |
|---|---|
| `-WBDockMinutes <n>` or `<a>,<b>` | The time to both docks, or to Alameda Landing and then Jack London Square |
| `-WBMarginMinutes <n>` | The boarding margin |
| `-WBWay outbound\|inbound` | The direction |

**Screenshots and Live Activities:**

| Argument | What it does |
|---|---|
| `-WBWidgetDemo YES\|NO` | Sets one flag in the App Group: the widgets show the demo timetable at the screenshot instant, from a temporary directory, labelled `Demo timetable`. Real data is never touched |
| `-WBTrackStill YES` | Holds the track's ambient at phase 0 and skips its entrances, so screenshots of the track are exact |
| `-WBDemoLive show\|trip` | Demo mode: starts the answer's boat on the Lock Screen at launch. `trip` then starts On my way (WhenBoat only) |
| `-WBDemoTrip onTrack\|close\|cannot\|arrived` | Demo mode: scripts a trip's band in place of OS location, for the trip's way. `-WBGettingThere bike` makes it a ride |
| `-WBDemoLiveAt <instant>` | Demo mode: evaluates every activity at a later instant |
| `-WBStoreShot <folder>` | Mac: draws `window.png`, `label.png` and `popover.png` into the folder, then quits (`Mac/StoreShot.swift`) |
| `-WBStoreShotDelay <seconds>` | Mac: the wait before the first shot, 6 seconds unless set |
| `-WBStoreShotLook light\|dark` | Mac: the app's appearance, whatever the Mac's |
| `-WBStoreShotTravel <minutes>` | Mac: the rider's minutes to the trip's terminal, set before the shots |

## Privacy and backups

- The trip memory, the pick and whether setup was answered live in the
  device file (Application Support, `isExcludedFromBackup`), and the
  decision in its own excluded file in the App Group container: neither is
  in a backup or in `UserDefaults`, and a restored phone asks once again
  only when the restored wish for location has no grant
  (`TripChooser.setupState`). `TripFileTests`.
- Settings (the pace, the buffer, typed times, the seed, preferences) and armed reminders
  live in App Group `UserDefaults` and are included in iCloud and device
  backups by default. That's intentional: losing them after a phone
  restore is worse than backing up a few numbers. Reminders come back
  re-armed by the first reconcile after a restore.
- The timetable cache (the `WhenBoat` directory in the App Group container)
  is **excluded from backups** (`isExcludedFromBackup`, set whenever the
  store opens or is recreated). It is public and re-downloadable.
- The cached advisory list (`advisories/<region>.json`) lives in that
  same excluded directory; the advisory dismissal keys (public ids plus a
  hash) live in App Group `UserDefaults` with the settings, so like them
  they are in the device's own backups (UserDefaults can't be excluded key
  by key). WhenBoat sends neither anywhere, and `GET /alerts` names no
  route, terminal or rider.
- The parking document (`parking.json`) is in the same excluded directory.
  `GET /parking` names no route, terminal or rider either. The past passenger
  counts (`busy.json`, `GET /busy`) are the same.
- **No telemetry in v1.** The anonymous route count (`POST /v1/telemetry`) is behind
  one build-time flag, `Telemetry.available` in WhenBoatKit
  (`Telemetry.swift`), which is `false`. Every Apple app (WhenBoat on
  iPhone, iPad, Mac and watch, Woodstock and all the widgets) builds with it
  off, so:
  - no request and no once-a-day marker: `Telemetry.routeUsed` returns
    before either unless the flag is on *and* the rider turned route counts
    on, and `AppModel` doesn't call it while the flag is off (nor ever in
    demo mode). Launch removes any markers an earlier build left.
  - no switch and no words about route counts: the `Share anonymous route
    counts` switch and its footer (WhenBoat's `SettingsView`, which is also
    the Mac's Settings window, and `WoodstockSettingsView`) show only when
    the flag is on, and the Reset footers and the privacy summary (`What
    stays on this device`) don't mention them. The summary names what the app
    stores and sends: the timetable requests, the rounded places it asks about
    for travel times and the ones it keeps with `More exact times` on, route
    alerts, and what the rider chose to share under `Help improve WhenBoat`.
  - stored settings from earlier builds can't opt anyone in. Those builds
    stored `telemetryEnabled`, on by default; the setting is now
    `UserSettings.shareRouteCounts`, off by default, and the old key is
    never read (the next save drops it).

  A later version can bring route counts back by setting the flag to
  `true`; they are then opt-in: off until the rider turns the switch on.
  Unit tests (`TelemetryTests`): `routeCountsAreOffInThisBuild` pins the
  flag; `noRequestWithTheFlagOffEvenWhenStoredSettingsSayOn` sends through
  a stubbed `URLSession` with an earlier build's `telemetryEnabled: true`,
  with `shareRouteCounts` on and with `enabled: true` outright, and finds no
  request and no marker; `withTheFlagOnOnlyARiderWhoOptedInSends` checks
  the opt-in path itself (one request per pair per day, none for the
  default or the old key); `earlierMarkersAreRemoved`. UI tests:
  `SettingsResetTests` (no route counts anywhere in Settings or the privacy
  summary, and Reset, below) and Woodstock's
  `testSettingsSayNothingAboutRouteCounts`.
- Reset removes the trip memory, the pick, the decision and the record of
  having asked (the first run comes back), reminders, preferences, the cache,
  the cached advisories and parking, the advisory dismissals and any once-a-day
  route-count markers, and shows a closed Siri tip again.
  `SettingsStore.reset()` writes every setting at its
  default (route counts off) in the same step, never leaving the store
  empty, so whatever loads next (activation, the next launch, the Mac's
  popover or window, which share `AppModel`) reads what Reset wrote (unit
  test `resetStoresEveryDefaultAtOnce`; UI test `SettingsResetTests`: the
  boarding margin set to 6 min goes back to 5, and is still 5 on the next
  launch).
- The privacy manifests (`PrivacyInfo.xcprivacy`, one per app and widget
  extension: WhenBoat, its widgets, the watch app and its complications,
  Woodstock and its widgets): the two apps' `NSPrivacyCollectedDataTypes`
  lists what Route alerts and `Help improve WhenBoat` send once a rider turns
  them on, the widgets' and the watch's is empty, and `NSPrivacyTracking` is
  false with no tracking domains. They
  declare the UserDefaults required-reason APIs (CA92.1, 1C8F.1). Only
  WhenBoat's lists Coarse Location, for the rough distance, which Woodstock
  never sends. Route counts would need Product Interaction and Coarse Location
  in each app that sends them, not linked, not tracking, for analytics.
- Location (above) is optional, When In Use only, and iPhone and iPad only,
  with no background location outside a trip the rider started with On my way.
  The exact position is never stored, backed up, logged or sent. What comes
  from it and is kept or sent
  ([what stays on the device](../domain/travel-time.md#what-stays-on-the-device)):
  - **More exact times**, while the rider has it on: points rounded to about
    50 m are sent to be timed, and kept with their answers in
    `exact-times.json`, outside backups.
  - **The trip memory, the pick and the decision** (first bullet): the terminal
    the rider was nearest, 15-minute times, and the estimate's minutes and way.
    The decision also goes to the rider's own watch.
  - **The [too-far flag](../domain/travel-time.md#the-too-far-flag):** a
    terminal, a way and a time in `too-far-flag.json`, kept and sent like the
    decision.
  - **An alert's minutes**, when it was armed while the sheet's default came
    from an estimate: in the App Group with the settings, so in backups, and in
    the Live Activity.
  - **An On my way trip's claim**, in the Live Activity. The OS keeps an ended
    activity's content up to 4 hours.
  - **A rough distance** when On my way starts: a terminal and a range, only
    while the rider shares it ([sharing.md](../flows/sharing.md)).
- Two requests depend on where the rider is: the travel times that More exact
  times asks for, and the Live boats map, which opens on the rider's closest
  dock ([inventory.md](../privacy/inventory.md#third-party-sdks-and-services)).
- Third-party code: Firebase Crashlytics in WhenBoat and Woodstock, which sends
  nothing until the rider shares crash reports (`Services/CrashReporter.swift`),
  Filament for the 3D Bay (`BayEngine`), and Sparkle for updates in the DMG
  build only (`WhenBoatDirect`). The widgets and the watch link none of them.
  MapKit draws the 2D Live boats map and the pin's map, and opens Apple Maps
  for directions.

## Language and localized chrome

Not checked on a device. Languages, glossary and the engine plan: [../localization.md](../localization.md).
Every translation is a machine translation. Spanish has had a first native
speaker's review, which changed three engine terms (localization.md); the
rest is unreviewed.

- **What is translated here:** the apps' own chrome (labels, buttons,
  titles, headers, footers, accessibility labels and hints, Mac menus,
  notification action titles, widget names and descriptions, App Intent
  titles, descriptions and parameters, App Shortcut phrases, the location
  permission prompt). **Not here:** every answer, row, footnote, label,
  confirmation and live word the engine (WhenBoatKit) returns; views show
  those verbatim (invariant 2), and the engine localizes them from its own
  catalog. Advisory bodies stay verbatim.
- **Catalogs**, one `Localizable.xcstrings` per target that draws text,
  holding only the keys its own sources use:
  `WhenBoat/Resources/` (also `InfoPlist.xcstrings`, `AppShortcuts.xcstrings`),
  `WhenBoatWidgets/`, `WhenBoatWatch/`, `WhenBoatWatchWidgets/`,
  `Woodstock/Resources/` (also `InfoPlist`, `AppShortcuts`), `WoodstockWidgets/`,
  and WhenBoatUI's `WhenBoatKit/Sources/WhenBoatUI/Resources/`
  (`resources: [.process("Resources")]` in `Package.swift`). A string in a
  file that several targets compile (`Shared/App`, `Shared/Widgets`, the
  WhenBoat views Woodstock lists) is in each of those targets' catalogs.
  Localizations: `es`, `zh-Hant`, `zh-Hans`, `tl`, `fil` (the same strings
  as `tl`, so a device whose list says Filipino matches; iOS's Add Language
  list names it Filipino, `fil`), `vi`. XcodeGen (2.49) reads the
  catalogs' languages into the project's `knownRegions`.
- **Adding or changing a string:** a literal in `Text`, `Button`,
  `Toggle`, `Picker`, `Link`, `Label`, `Stepper`, `.navigationTitle`,
  `.accessibilityLabel`/`Hint`, `.confirmationDialog` is already a key. A
  `String` handed to a view (`WBValueRow`, `SettingsPageLink`, a helper
  taking `String`, a ternary of literals) must be
  `String(localized: "…")`; in WhenBoatUI always
  `String(localized: "…", bundle: .module)` or `Text("…", bundle: .module)`,
  or it looks in the app's bundle. Never glue English fragments
  (`"at the \(place)"`): write each variant as its own sentence. Use
  `Text(verbatim:)` for text that is never translated (`From → To` built
  from names). Add the key with all six localizations to every catalog of
  every target that compiles the file; Xcode adds new keys on build but
  leaves them untranslated (they then show in English);
  `apple/scripts/check-localizations.sh` (CI's `Every string translated`)
  exports every target's strings with Xcode and fails on any a language
  lacks. Xcode exports only the first phrase of each App Shortcut, so a new
  alternate phrase missing from `AppShortcuts.xcstrings` isn't caught.
  Engine strings never go in these catalogs.
- **Language row** (Settings, WhenBoat and Woodstock, `LanguageSection.swift`):
  the app keeps no language setting; the system's per-app language is the
  only one. iPhone and iPad: `Language` with the language in use by its own
  name (`Bundle.main.preferredLocalizations`), opening
  `UIApplication.openSettingsURLString` (Settings → the app → Language).
  Mac: the same row with `Change…`, which opens System Settings › General ›
  Language & Region (`x-apple.systempreferences:com.apple.Localization-Settings.extension`;
  the app is added under Applications there), and a footer saying so.
  Watch: no row; the watch app follows the watch's own language (set in
  the Watch app on iPhone › General › Language & Region), as every watch
  app does; it doesn't follow the iPhone app's per-app choice.
- **Siri:** App Shortcut phrases are translated in `AppShortcuts.xcstrings`,
  each still with `${applicationName}`. Siri doesn't speak Tagalog or
  Vietnamese, so there those phrases only show in Shortcuts and Spotlight;
  `es` and Chinese phrases are for Siri too (not checked).
- **Fonts:** Helvetica Neue has no CJK glyphs; Chinese falls back to the
  system's (PingFang). Check that Vietnamese stacked diacritics aren't
  clipped by the tight line spacing of the headline and the widgets.
- **Risky spots for longer text (Spanish, Tagalog, Vietnamese):** the
  medium widget's fixed leave column (`WidgetColumns.leave`), the circular
  complication's `LEAVE`, the watch corner's `widgetLabel`,
  `TrackLane.lines` (sized for `Likely boarding` in the engine's language,
  `TrackLane.label`), and the Mac menu.
- **UI tests** match English text: run them with
  `-AppleLanguages (en) -AppleLocale en_US` (or a simulator in English).

### Engine language

CI (the `apple` workflow) builds it and passes the English fixtures and
`L10nFixtureTests`; it hasn't run on a device in another language.

- **The engine** (`WhenBoatKit`): `L10n` (`I18n.swift`) ports i18n.ts
  (`tr`, `formIndex`, `matchLanguage`, `vehicle`, `said`, `sentences`,
  `firstSentence`, `listOf`); `WBTime` takes dates, times, weekdays, months,
  day periods and zone names from the catalog. Every function that words
  something takes a trailing `lang` (default `en`), and `ClockState`,
  `LiveSettings`, `TripChooser.Input`, `IntentAnswers.Inputs` and
  `Advisories.Input` carry one. The engine never reads the device: tests
  and fixtures stay `en` unless they pass a language.
- **One place resolves it:** `EngineLanguage.current` = `L10n.matchLanguage`
  over `Bundle.main.preferredLocalizations.first` (the per-app language),
  then `Locale.preferredLanguages` (`fil` → `tl`). Each target's bundle
  must declare the same localizations, or its pick is `en`.
  - App, Mac window and menu bar, Woodstock: `AppModel.lang` (read once;
    iOS restarts the app when its language changes) into every
    `ClockState`, reminder plan, the sheet, the timetable, Settings
    (`Pace.paceSteps`, `gettingThereChoices`, `paceEffect`,
    `waveMotionWords`, `operatorRanges`), the notices title and the Live
    Activity's settings.
  - Widgets and watch complications: `LeaveTimeline` resolves it when it
    builds the timeline; watch app: `WatchTrip.state(…, lang:)`.
  - Siri and Shortcuts: `IntentContext.lang` into `IntentAnswers.Inputs`
    and `ReminderActions`; `SailingEntity`, Woodstock's direction entity.
  - Reminders: `ReminderScheduler` reconcile and delivery; the
    notification text is the plan's, made when it was armed.
  - Live Activity: `LiveActivities.settings` and `LiveTripController`; its
    content keeps the language it was posted in until the next update.
  - WhenBoatUI: the advisory banner's fixed words and the track foot's
    room for its label.
- **The remembered trips** (`TripMemoryText`, Settings → Your timing):
  the list's own words are chrome, so the app passes them in
  (`TripMemoryWords.localized(lang:)` in `TimingSettingsSection.swift`,
  from WhenBoat's or Woodstock's catalog, the same wording as Android's
  `trip_row_*` strings); the times, the way there (`TravelMode.noun`), the
  spoken route (`route.spoken`) and the day headings (`Monday, December 7` for
  `en`, else `WBTime.absoluteDate`) are the engine's. English defaults
  keep WhenBoatKit's tests in English
  (`TripMemoryTextTests` checks Spanish and Chinese punctuation).
- **Chrome no longer reads engine words:** the Live Activity's demo mark
  is `LiveFace.demo` (the older build's face falls back to its English
  tags); row speech is the engine's whole `voice.row…` sentence
  (`SailingRowData.spoken`, `SailingRowModel.spokenRow`); every heard join is
  the catalog's `punct.*` (`，` and `。` in Chinese), the footnotes, the
  parking and how-full charts, the shared boat's picture and the Live
  Activity's tags included; `Demo timetable` markers are `operator.demo`.
- **Still English, by design:** the short forms with no catalog
  key (`Answer.absoluteTitle` `Leave 5:00` and `ClockState.compactTitle`
  fall back to `answer.leaveAt` and the headline in other languages) and
  the widgets' `Leave` above the time (an app-chrome string, translated in
  the widgets' String Catalog, where Android reads `glanceLeaveLayout`). The Live Activity's
  engine sentence (`LiveEngine`) joins with `. ` too, pinned by `live/`.

## Platform differences

- **Advisories on the Mac menu bar.** The popover is the compact screen
  but shows no advisory banner, and its visibility doesn't fetch `/alerts`
  (docs/domain/advisories.md: never on the menu bar extra). The Mac window
  shows the banner and fetches while it's on screen.

- **Late delivery.** Android runs `deliver` in its alarm receiver and the
  web in its timer, so a late alert for a boat that has gone always shows
  nothing there. iOS and macOS present a notification themselves when
  WhenBoat isn't in front, with the text fixed when it was armed (local
  notifications have no hook at delivery and no expiry), so `deliver` runs
  only for an alert that arrives while WhenBoat is in front. What keeps a
  background `Leave now` from going out for a boat that has gone is
  reconcile, which withdraws the request as soon as the app sees the boat
  leave early, cancelled or gone. Whether iOS or macOS ever hands over a
  missed calendar alert late (after the device was off or the Mac asleep at
  its time) is not verified.
- **Mac.** No background refresh; the app refreshes when its window
  appears or the menu-bar popover opens, and its desktop and Notification
  Center widgets read what it downloaded. So it learns only then that a
  reminder's boat was cancelled, and says so in its window, never as a
  notification. Realtime polling follows the
  window and the popover (`WindowVisibility`). Checked against a local
  stub: launched in menu-bar mode with neither open, it made no request in
  75 s. Opening and closing the window or the popover could not be driven
  in that run (UI automation needs the Mac user's authentication, and the
  menu bar needs Screen Recording), so those transitions are built but
  unverified. No Live Activity (ActivityKit is iOS only; an iPhone's
  activity can still appear on the Mac through the system) and no control
  (Mac controls need macOS 26, above the 15.0 minimum).
- **Settings pages on the Mac.** iPhone and iPad push `Trips WhenBoat
  remembers` and `What stays on this device`. The Mac never pushes inside
  its Settings window or a sheet (a pushed page there gets a round back
  chevron floating in the title bar): each row is the title with a
  `Show…` button that opens the page as a sheet, its title on top and
  `Done` at the bottom (`SettingsPageLink` in `TimingSettingsSection.swift`,
  shared with Woodstock, which keeps the push). No other Mac surface
  pushes: the timetable, notices, reminder and picker sheets are single
  pages. Seen in an unsigned Debug build in demo mode, 2026-12-07, with
  `-WBOpen settings`, `settings/timing-memory` and
  `settings/settings-privacy`.
- **Live Activity without push.** With local updates only, iOS can change
  an activity only while WhenBoat runs. At `staleAt` every presentation
  switches to the content's fallback by itself (the only change iOS makes
  on its own, not checked with the app suspended, probe P12); the next-boat
  switch, `Likely boarding`, the end at departure and a cancellation happen
  at the next foreground, background refresh (one is requested for the
  next change, which iOS may delay) or, during a trip with location, the
  next fix. At the latest iOS ends it 8 hours after it started. A push
  server would make it exact; WhenBoat deliberately has none. Android
  reposts from exact alarms instead.
- **iPad.** Show on Lock Screen (and the automatic start) is offered only
  where ActivityKit reports Live Activities enabled
  (`ActivityAuthorizationInfo().areActivitiesEnabled`); on iPad that is up
  to iPadOS (not verified on the iPad simulator). The large widget is
  iPad and Mac only.
- **Watch.** A swap button and a trip picker whose choice stays on the watch
  ([The watch's own choice](#the-watchs-own-choice-swap-and-trip-picker));
  Android has no watch app. Phone notifications are
  forwarded by the system. It fetches the realtime overlay itself while the
  watch app is active (at the manifest's interval, like the phone), not in
  its background refreshes. One trigger per activation (the scene phase,
  including the initial one), and overlapping activations share one:
  checked on a new Series 11 (46 mm) simulator against a local stub
  advertising realtime every 15 s, launch made one manifest and one realtime
  request (before: two of each), the background none, and the return one
  realtime request, then one every 16 s. It installs only 8 days of the bundled
  timetable.
- **Widgets before the app.** iOS lists an app's widgets in the gallery only
  after the app has run once (checked on a new iOS 27.2 simulator: no
  results for WhenBoat until then), so a widget can't literally come first.
  The real store can still be empty when a widget renders (the app only
  ever ran in demo mode, which has its own store; a purged cache), so the
  widget extension installs 10 days of the bundled timetable itself, from
  the containing app's bundle, and the app adds the rest of that version on
  its next launch. Checked on a new simulator: after a demo-only launch the
  medium widget showed the real timetable and the App Group held a 10-day
  generation; opening the app (offline) extended it to the bundle's end.
  The fallback text, for a bundle that can't be read, is `No timetable yet`
  and `Open the app to download it`: a widget never downloads one. On the Mac,
  reading the containing app's bundle from the sandboxed extension is not
  verified.
- **Dark Home Screen widgets.** iPadOS (and iOS) 27 lights every widget's
  background from the top in dark mode. Measured on one iPad Pro 13"
  (iPadOS 27.2) Home Screen, at matched heights (near the top, the middle,
  near the bottom of each widget): our large widget #2A3B50, #213349,
  #1A2B42 over `panel` #0D2038 (+29/+20/+13 in red), Apple's Reminders
  widget #1F1F1E, #151516, #0D0D0C (+31/+21/+13 over black). The same lift
  on both, so it is the system's treatment, not our background replaced.
  In light mode on the same screen ours measured #F4F8FE to #F5F9FE
  (`panel` #F3F8FE, within the capture's rounding) and Reminders #FFFFFF,
  with no lift.

- **Boat progress on the Mac.** The track, its steps and the ambient run
  in the window and the menu-bar popover alike, each following its own
  window's visibility. Prefer Cross-Fade Transitions has no macOS API
  before macOS 26.4 (the deployment target is 15), so under Reduce Motion
  the Mac's changes are immediate. Built for macOS and exercised by the
  WhenBoatKit tests on macOS (the drawing included). An unsigned Debug
  build used to die at launch in demo mode (`demo install failed`: it may
  not write the App Group container); `SnapshotStore.shared` now puts the
  demo store in a temporary directory when the group's can't be written
  (real data never moves), and the build ran in demo mode with
  `-WBStartNow` on 2026-12-06. **Still not seen**: the Mac window and the
  340 pt popover with the track, `WindowVisibility` stopping the ambient
  when occluded, minimized or closed, the single draw-on across the two
  surfaces, and Mac CPU (the build environment had no access to the
  window server; the 308 pt foot is covered by the package's render test).

## Capabilities the owner must enable (release checklist)

Register on developer.apple.com → Identifiers (or Xcode → each target →
Signing & Capabilities). With automatic signing, Xcode then regenerates the
profiles; for the Mac, the Mac App Store and Developer ID profiles must
include the same group.

| App ID | Platforms | Capabilities |
|---|---|---|
| `com.whenboat.app` | iOS, iPadOS, macOS (one universal App ID) | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); **Time Sensitive Notifications** (iOS); **Declared Age Range** (iOS **and** macOS); **Push Notifications** (route alerts); **Associated Domains** (iOS: `applinks:whenboat.app`); on the Mac the entitlements also carry App Sandbox + outgoing connections, and Hardened Runtime is on |
| `com.whenboat.app.widgets` | iOS, iPadOS, macOS | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); App Sandbox on the Mac |
| `com.whenboat.app.watchkitapp` | watchOS | **App Groups** `group.com.whenboat.watch`; **Time Sensitive Notifications** (the watch countdown's alert) |
| `com.whenboat.app.watchkitapp.complications` | watchOS | **App Groups** `group.com.whenboat.watch` |
| `com.whenboat.uitests` | iOS (development only) | none |
| `com.whenboat.woodstock` | iOS, iPadOS | **App Groups** `group.com.whenboat.woodstock`; **Time Sensitive Notifications**; **Declared Age Range**; **Push Notifications** (route alerts) |
| `com.whenboat.woodstock.widgets` | iOS, iPadOS | **App Groups** `group.com.whenboat.woodstock` |
| `com.whenboat.woodstock.uitests` | iOS (development only) | none |

Nothing else needs a capability: Live Activities are an Info.plist key
(`NSSupportsLiveActivities`, in WhenBoat and Woodstock), App Intents and App Shortcuts don't
need the SiriKit entitlement, controls need nothing, and background fetch
and background location (WhenBoat only, for On my way; App Review
guideline 2.5.4, review notes with a recording of a real trip recommended)
are Info.plist modes. On a
test device, Settings → WhenBoat → Live Activities must stay on (it is by
default; iOS asks once on the Lock Screen after the first activity).

On macOS 15 and later a `group.` App Group works only when a provisioning
profile authorizes it; an ad-hoc signed local build may prompt for access
to data from other apps. The Mac app keeps its settings and cache in the App
Group container.

## Owner inputs

`Config/Base.xcconfig` holds the owner's team (`WB_TEAM_ID = TR92W3L8CQ`),
the bundle prefix (`WB_BUNDLE_PREFIX = com.whenboat`) and the origins:

- `WB_SITE_BASE = https://whenboat.com` (legal and support pages).
  whenboat.com hosts the marketing site and the legal and support pages;
  the web departure board is whenboat.app (`web/src/data/domains.json`).
  Neither redirects to the other. WhenBoat
  on iPhone and iPad claims whenboat.app's `/boat/` links
  ([share-a-boat.md](../flows/share-a-boat.md#open-the-link)); the Mac app and
  Woodstock claim none.
- `WB_API_BASE = https://api.whenboat.com` for Release, and
  `WB_API_BASE[config=Debug] = http://localhost:8787` so Debug builds talk
  to the local Worker. No Info.plist carries an App Transport Security
  exception. `NSAllowsLocalNetworking` was `true` everywhere, then a build
  setting (`YES` for Debug, `NO` otherwise), which reaches the built
  Info.plist as a string, and ATS doesn't read the string `NO` as false.
  Measured on macOS 27.2 with a minimal app fetching plain http from
  `localhost` and a `.local` host: `<false/>` blocks both (-1022);
  `<string>NO</string>`, `<string>YES</string>`, `<true/>` and no key at
  all load both, and public http stays blocked in every case (2026-12-06).
  So the key did nothing in either configuration and is gone
  (`ProjectConfigTests.noTransportSecurityException`). The iOS 27.2
  simulator fetched from `http://localhost` with the setting forced to `NO`
  (checked 2026-12-06), which by the measurement above is the same as no
  key. **Unverified:** a Debug build on a physical device, or the watch
  simulator, reaching a plain-http host on the local network
  (`Config/Local.xcconfig`); if one can't, add a real boolean for Debug
  only (a per-configuration plist or a build phase), never a build-setting
  string.

Override locally in `Config/Local.xcconfig` (gitignored). See
[../release/checklist.md](../release/checklist.md).

## Screenshots

`docs/screenshots/ios/` (iPhone 17, iOS 27.2, demo mode at Mon 2026-12-07
16:48 PT with the status bar pinned to 4:48 unless noted): `main-light`,
`main-dark`, `main-24h` and `timetable` (recaptured 2026-12-06 with
arrivals: `4:35 departed · arrives 5:00` above `5:20 leave 5:00 · arrives
5:45`; the iPad's `main-light` / `main-dark` too, on an iPad Pro 13-inch
(M5) simulator; the other `ios/` captures that show rows predate arrivals),
`main-largest-text` (AX5, dark: the answer leads,
then the detail, the next line and the remind action, all capped at AX3;
the route label broken at a dot), `main-1530-caption-wrap`
(15:30: `EVENING · OUTSIDE COMMUTE HOURS` / `FROM`), `timetable`
(recaptured 2026-12-06 with `Demo timetable` under the subtitle, as were
`advisory-timetable` and `timetable-no-boats-weekend`),
`reminder-sheet`, `settings`, `setup-blocked`, `main-real-bundled` (the real
bundled timetable at the same instant, no network, no demo),
`main-real-realtime-cancelled` (real bundled data at the real clock, Sun
01:07, with a local stub service advertising realtime every 15 s: the
overlay cancelled Monday's 6:55, the answer moved to 7:50, the footnote
said `live estimates` then, and the detail breaks at the dot), the reminder
acceptance run `reminder-0` … `reminder-7` (recaptured 2026-12-06 after the
notice layout change: `reminder-4-main-with-bell` shows the arming
confirmation under the panel, `reminder-5-moved-earlier` is the 4:57 PM
confirmation with the summary in the sentence's column after a 5:17
estimate, `reminder-5-moved-earlier-removed` the same screen after Remove
reminder (no confirmation, no bell), `reminder-6-cancelled` offers `Use the
6:05 PM ferry` / `Use the 7:00 PM ferry` under the sentence),
`reminder-8-late-delivery-in-port` (the alert handed over late at 5:12
while the 5:20, renamed, is still in port: the banner shows and the row
keeps its bell) and `reminder-9-late-delivery-gone` (handed over at 5:21:
no banner, no bell; both from the 2026-12-06 05:08 run),
`reminder-10-renamed-stays-off-the-lock-screen` (the renamed 5:20, taken
off the Lock Screen before the rename, still offers `Show on Lock Screen`)
and `reminder-11-renamed-stays-on-the-lock-screen` (the renamed 6:05 still
offers `Remove from Lock Screen`; both 2026-12-06 05:53, a rerun of that
test on the run's kept grant simulator), and the denied run
`reminder-denied-0-prompt` / `reminder-denied-1-denied` (status bar at the
run's 3:30). The `widget-*-render.png` files are offscreen `ImageRenderer`
renders of the widget views on macOS (the system's widget chrome and
Dynamic Type aren't applied), not home-screen captures.
`widget-lock-rectangular-render.png` was rendered on 2026-12-06 from the
current `WidgetGlance` and `LockScreenRectangular` source (copied verbatim
by a scratch harness) at the demo instant, in the accessory's 172 × 76 pt
and then in 52 and 26 pt of height, which is what larger text leaves the
same lines (the outlines are the harness's frames): each `ViewThatFits`
step keeps the Demo marker. The Lock Screen itself hasn't been captured
(placing an accessory needs manual Lock Screen editing).
Advisories and per-pair dates (2026-12-06, a new iPhone 17 simulator, iOS
27.2, demo mode at 16:48 with `-WBDemoAdvisory`): `advisory-banner-light`,
`advisory-banner-24h`, `advisory-banner-no-service-dark` (the slashed
circle), `advisory-banner-largest-text` (AX5, dark: the banner capped at
AX3, `Details` and `1 other notice` still side by side, the attribution broken at
its dot), `advisory-notices-list` and `-dark`, `advisory-timetable` (the
banner above the timetable sheet's list); and, browsing San Francisco →
Harbor Bay (weekdays only) on Sat Dec 12 at 10:00, `main-no-boats-today-pair`
(`No boats today`, `Next: Mon 4:40 PM ferry · leave by 4:25 PM`) and
`timetable-no-boats-weekend` (`No boats today`, `No boats tomorrow`, then
Monday's rows). `ipad/advisory-banner-light.png` and
`ipad/advisory-banner-no-service-dark.png` (recaptured 2026-12-06 on a new
iPad Pro 13" (M5) simulator, uncropped, the status bar reading `4:48 PM Mon
Dec 7`): the banner above the answer column only. The iPad status bar draws
a 2026 date's weekday wrong (`Thu Dec 7`), and drops the date when the
battery or network flags come in the same `status_bar override` call, so
the run set those first and then `--time "2020-12-07T16:48:00.000-08:00"`
alone (a Monday Dec 7 too; the year isn't drawn). A bare `--time 4:48`
also works: on new iPhone 17 and iPad Pro 13" (M5) simulators (iOS 27.2,
2026-12-06) it exits 0, alone or with the battery and network flags, and
`status_bar list` prints `Time: 4:48`; the ISO form is only needed to pin
the date the iPad draws. `ios/main-rows-other-days.png`
(2026-12-06, a new iPhone 17 simulator, demo mode browsing San Francisco →
Harbor Bay, weekdays only, on Fri Dec 11 at 6:00 PM): `6:40` with no day,
then `4:40` and `5:40` with `Mon` under the time.
`docs/screenshots/ipad/` holds the iPad Pro 13" two-column layout in light
and dark (status bar cropped: the simulator draws the pinned date as "Thu
Dec 7"); `docs/screenshots/watch/app.png` the Series 11 (46 mm) watch app
(its status-bar time can't be pinned). There is no Mac screenshot yet:
capturing the menu bar needs Screen Recording permission on the capturing
Mac.

Surfaces outside the app (`WhenBoatUITests/SurfaceScreenshots`, run only
with `TEST_RUNNER_WB_SCREENSHOTS=1`; iPhone 17 and iPad Pro 13" simulators,
iOS 27.2):

- `ios/countdown-main-screen.png`: `Remove from Lock Screen` with the boat
  a running countdown shows.
- `ios/live-activity-lock-screen.png` (1206 × 568, cropped to the
  activity at (44, 44), 1118 × 480; the simulator draws the pinned date as
  "Thu Dec 7"), `ios/live-activity-island-compact.png` and
  `ios/live-activity-island-expanded.png`, plus the same three with
  `-dark`: recaptured 2026-12-08 by `apple/scripts/live-activity-screenshots.sh`
  (`countdown` and `countdown-dark`, demo mode at 16:48, `-WBDemoLive
  show`). The timer had run for a few seconds of real time. The simulator
  draws the Lock Screen activity in the dark set in both appearances, so
  the light and dark activity are the same apart from the wallpaper around
  it ([Colors](#live-activity-and-dynamic-island-ios)).
- `ios/widget-medium-home.png`: the interactive medium widget on the Home
  Screen (`-WBWidgetDemo YES`, status bar 4:48; recaptured 2026-12-06 with
  `to Alameda Seaplane` back in the left column and the Demo marker on the
  right). `ios/widget-medium-installed-by-widget.png`: a new simulator where
  the app had only run in demo mode, so the widget installed the real
  bundled timetable itself (recaptured 2026-12-06 at the real clock, Sun
  about 5:15 AM, status bar pinned to 4:48; the App Group then held one
  10-day generation, [2026-12-05, 2026-12-15)): `No boats today` (per-pair
  status: no Seaplane boats on a Sunday), `to Alameda Seaplane`, no ferry
  line. `ios/widget-medium-flip-0-before.png` / `-1-after.png` (recaptured
  the same way right after, Sun about 5:18 AM): before and after tapping the
  widget's ↕︎ (the intent ran in the widget extension): San Francisco →
  Alameda Seaplane, then Alameda Seaplane → San Francisco, both `No boats
  today`.
- `ipad/widget-large.png`, `ipad/widget-large-dark.png` (recaptured
  2026-12-06, iPad Pro 13" (M5), iPadOS 27.2, demo widget, cropped from the
  Home Screen): the large widget, light and dark; see "Dark Home Screen
  widgets" for the measured colors.
- `ios/control-center.png`: the control in Control Center.
  `ios/control-first-tap-permission.png`: its first tap, running the intent
  in the app's process, which asked for notification permission in context;
  after Allow it armed the next real boat (Mon 6:55 AM, alert at 6:40 AM).
  That boat was more than 8 hours away, so no activity started, as designed.

```bash
TEST_RUNNER_WB_SCREENSHOTS=1 xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -only-testing:WhenBoatUITests/SurfaceScreenshots/testLiveActivity   # or testAddWidget (TEST_RUNNER_WB_WIDGET_PAGE=0|1|2, TEST_RUNNER_WB_WIDGET_LAUNCH=demo-only), testFlipWidget, testControl
```

No Mac widget capture yet (Screen Recording permission, as for the menu bar).

### Live Activity states

`apple/scripts/live-activity-screenshots.sh` (2026-12-07, a new iPhone 17
simulator, iOS 27.2, demo mode, h12, deleted after the run) photographs
each state on the Lock Screen, then the Dynamic Island compact and
expanded (`LiveActivityScreens.testLiveActivityState`), into
`apple/build/live-activity-screenshots/<state>/` (not committed):
`countdown` (16:48: `Leave here in 12:00`, `Arrives 5:45`),
`countdown-drive` (the car before the leave time), `leave-now`
(evaluated at 17:01), `next-boat-switch` (17:04: `Leave here in 41:00` for the
6:05 with `5:20 ferry departs in 16:00` and a filled `On my way`),
`on-my-way` (a trip without location: `You have` to 5:15, `If you miss it:
6:05 ferry · arrives 6:30`), the scripted trips `on-track`, `might-make`,
`cannot-next-boat` (`Can't walk to the 5:20 ferry in time` over `Next: 6:05
ferry · arrives 6:30`), `arrived` (`You're at the terminal`) and `ended`
(final content at 17:20). It photographs every state
again in dark (`<state>-dark`); with Increase Contrast on (`-hc`) the
countdown and `cannot-next-boat` in light and the countdown and every trip
state (`on-my-way` to `ended`) in dark; the appearance changing while the
activity runs (`countdown-light-to-dark`, `cannot-next-boat-light-to-dark`,
`countdown-dark-to-light`); then `countdown` at 24-hour time, and
`countdown` and every trip state at xxLarge text (`-xxlarge`). All of this
comes after the button flows (`On my way` → `Stop` in the reminder sheet;
`Stop` on the Lock Screen, with the alert kept and the countdown gone after a relaunch;
Woodstock offering no `Show on Lock Screen` while 13a is off).
`ONLY=light|dark|switch|more` runs one set.

Each state names the words its Lock Screen must show and the words it
must not (`TEST_RUNNER_WB_LIVE_EXPECT` and `_REFUSE`; a trip must show
`Stop` or its claim and never the countdown's `On my way`). The test
checks them in the Lock Screen's accessibility tree before it photographs
it. A state that doesn't match is tried twice more, and the script exits 1
naming every state that never matched, with its last try's tree and
Lock Screen (`<state>-lock-screen-tree.txt`). Every try starts from a fresh install:
on a reused install, about every other launch started no activity or came
up without its launch arguments (the onboarding screen). A fresh install
has its own cost. iOS asks again whether to allow the app's Live
Activities (`Allow`, on the Lock Screen), and until that is answered it
shows the activity as the app started it and drops the app's updates to
it. So a trip (an update right after the start) or a later instant
(`-WBDemoLiveAt`) never showed, and the first 2026-12-08 run photographed
the plain countdown with `On my way` in place of every trip state, in
every appearance, without failing. Now the test answers the question and
starts the state again (`<state>-0-app-after-allow.png`). Two throwaway
states go first, because on a new simulator the first launches start no
activity. The status bar, and with it the
Lock Screen clock, is pinned to each state's instant. The system timers run on the real clock from
each state's instant, so the digits are a few seconds under the round
figure. The scripted trips are bands chosen for each claim
(`LiveDemoTrip`), never OS location: background location on a device isn't checked.

### From where you are (`location-*`)

2026-12-06, `apple/scripts/location-acceptance.sh` on a new iPhone 17
simulator (iOS 27.2), status bar pinned to each shot's time. Demo mode
with an injected `Demo location` on the synthetic table (so every
band-derived footnote ends `Demo location · Demo travel times`), unless
noted. `docs/screenshots/ios/`: `location-on` and `location-on-footnote`
(4:48 PM, the demo commute's 15 min walk from work, 1.7 km away: `Leave here in
33 min`, `Leave here by 5:21 · 6:05 ferry`, `Might make the 5:20 ferry if
you leave now`, the 5:20 row `leave now · might make it`, the footnote
`17–39 min walk from here + 5 min margin · Demo timetable · © OpenStreetMap
contributors · Demo location · Demo travel times`), `location-reminder-sheet`
(the 6:05's sheet: `Travel to the terminal: 39 min` with the band's caption
and its link), `location-cant-make-it` (5:12 PM, same spot: `Can't walk to
the 5:20 ferry in time`, row `can't walk there in time`), `location-off`
(location refused, no time set: `Departs in 32 min`, with the greyed ways), `location-settings-off` and
`location-settings-on` (the section and its footer; on: `Getting
there when browsing` Walk), `location-denied` (iOS denied: the switch on,
`Location is off for WhenBoat` and `Open Settings`; the main screen
unchanged). Not demo, CoreLocation for real at `xcrun simctl location …
set 37.812345,-122.276543` (about 1.9 km north of the Oakland terminal) on
the bundled timetable at Mon 4:30 PM, browsing Oakland → San Francisco,
with the pipeline's table read through `-WBTravelTable` (the same table
that later shipped to the bundle; it wasn't there yet when these were
taken): `location-real-prompt` (the switch's When In Use
prompt: Allow Once, Allow While Using App, Don't Allow; no Always),
`location-real-settings`, `location-real-main` and `location-real-footnote`
(`Leave here by 5:06 · 6:00 ferry`, `Might make the 4:55 ferry if you leave
now`, `21–49 min walk from here + 5 min margin · San Francisco Bay Ferry
timetable · © OpenStreetMap contributors`).
`docs/screenshots/woodstock/ios/`: `location-on` (Tue 5:04 PM, Towards
Oakland, 8 + 2 min, 1 km from the dock: `Leave here by 5:19 · 5:48 ferry`,
`Might make the 5:26 ferry if you leave now`), `location-cant-make-it`
(7:12 PM, 2 km away: `No more boats today` with `Can't walk to the 7:16
ferry in time`, the last boat's 5 minutes of slack spent), `location-off`,
`location-settings-off`, `location-settings-on` (`Getting there`) and
`location-denied` (`Location is off for Woodstock`). Seen by eye against
the calm checklist: no new panel line or color, the band label replaces
the plan words in the footnote, the only new link is the attribution.

### Connections (`woodstock/ios/timetable*`, `ios/` and `ipad/timetable-shuttle-connections*`)

2026-12-06, a new iPhone 17 and a new iPad Pro 13" (M5) simulator (iOS
27.2), status bar pinned, the **real bundled timetable** (not demo), 12-hour
unless noted. Woodstock with `-WBDockMinutes 8 -WBMarginMinutes 2 -WBWay
outbound -WBOpen timetable`: `timetable` (recaptured: Tue 5:04 PM, the note
under the subtitle, `For the 6:30 ferry to San Francisco` under the 6:10 and
`For the 7:35 …` under the 7:08, then Wednesday's 7:20, 7:42 (two ferries,
two lines), 8:26 and 8:48), `timetable-connections-dark` (Harbor night dark:
the lines in `ink2`, never yellow), `timetable-connections-24h` (`For the
18:30 ferry to San Francisco`), `timetable-connections-friday` (Fri 7:00 AM:
the 9:24 has no line, the 9:46 is for the 10:05, then 10:08 → 10:35, 10:30
→ 10:55, 11:06 → 11:30, 11:28 → 12:00, as the spec's Friday table),
`timetable-connections-largest-text` (AX5, scrolled to the 6:10 by
`testFullTimetableAtTheLargestTextSize`: the line wraps to two lines under
the stacked leave-by; the note scrolled away), and
`timetable-towards-alameda-no-connections` (no note, no line).
`ipad-light` and `ipad-dark` are recaptured with the same lines in the
right-hand column (the iPad status bar pinned with `--time
"2020-12-08T17:04:00.000-08:00"` alone, after the battery and network flags,
so it reads `Tue Dec 8`). WhenBoat, opened as a tapped alert would
(`-WBOpenURL "whenboat://sailing/x?from=alameda-bohol-circle&to=jack-london-water-shuttle"`,
10 min to the terminal + 5 min margin while browsing):
`ios/timetable-shuttle-connections` and `-dark` (the Sky panel's sheet), and
`ipad/timetable-shuttle-connections` (the two columns after `Done`: the
answer panel has no line, the right-hand timetable has them). Seen by eye
against the calm checklist: no new color, glyph or surface, one quiet line
in the row's smallest type, the note once.

### Woodstock (`docs/screenshots/woodstock/ios/`)

2026-12-06, a new iPhone 17 simulator (`WS iPhone 17`, iOS 27.2) and a new
iPad Pro 13" (M5), status bar pinned. Unless noted: the **real bundled
timetable** (not demo) at Tue 2026-12-08 5:04 PM with `-WBDockMinutes 8
-WBMarginMinutes 2`, which gives the approved study's numbers exactly
(`12 min`, `Leave by 5:16 · 5:26 ferry`, rows 5:26 / 5:48 / 6:10):
`main-light`, `main-dark`, `towards-alameda` (`1 min`, the 5:15 from Jack
London Square), `largest-text` (AX5, dark: the switch stacked and capped at
AX2, the answer next, the route below the panel), `increased-contrast-light`
and `-dark` (Increase Contrast on: the dark set's black page, `#FFD34F`
number), `timetable` (subtitle `Alameda Landing → Jack London Square`),
`reminder-sheet` (From and To in dock labels, `Time to Alameda Landing: 8
min`; the planner's summary says `Alameda Landing → Jack London Square`, `WoodstockFlowTests` checks it),
`reminder-sheet-armed` and `reminder-armed` (from `WoodstockFlowTests`:
`Boat horn set for 5:11 PM`, the panel's `Reminder set · 5:11 PM` with a
filled bell as soon as the sheet closes, the filled `ink` bell on the 5:26
row; the OS queue then held one time-sensitive request with `horn.caf` at
01:11Z), `alert-other-direction` (a tapped alert's Towards Alameda while
Towards Oakland is remembered, 20 min to Jack London Square: `Leave by 5:15
· 5:37 ferry`, `20 min to the dock + 2 min margin`), `largest-text-stacked`
(AX5, light: the stacked halves),
`settings` and `settings-about-small-text` (the About section at a small
text size), `monday-no-service` and `-dark` (Mon 9:12 AM: `No boats today`,
`Next: tomorrow 7:20 AM ferry` / `leave by 7:10 AM`, 30 pt above the wave,
no rows and no remind action, `Full timetable ›` under the panel, as in the
study; the footer at the foot of the screen; recaptured 2026-12-06 on a new
iPhone 17), `ipad-light`, `ipad-dark`. Demo mode (`-WBDemo YES`, the
synthetic shuttle, `· Demo timetable`): `advisory-banner-demo-light`
(`1 other notice`, `ink` glyph and links) and `advisory-banner-demo-no-service-dark`.
Widgets (`-WBWidgetDemo YES`, added through the gallery by
`SurfaceScreenshots/testAddWidget` with `TEST_RUNNER_WB_WIDGET_APP=Woodstock`):
`widgets-small-medium-home-light` and `-dark` (the same dark set in both
appearances), `lock-screen-gallery` and `lock-screen-rectangular`
(`LockScreenWidget/testAddRectangularAccessory`: `Leave 5:16` / `5:26 ferry`
/ `Demo timetable`; `· Jack London Square` doesn't fit beside the ferry at
this width, so the shared `ViewThatFits` drops it), `home-screen-icon-dark`.
Rerun on another new iPhone 17 (2026-12-06 08:20): `testAddWidget` then
`LockScreenWidget` passed with the same rectangular accessory on the Lock
Screen, and the gallery offered the circular one (`LEAVE` / `5:16` /
`DEMO`). The inline accessory isn't placed by any test yet.

```bash
# The flows on a new simulator (switch, memory, the segments' frames, AX5,
# an alert for the other direction, no shuttle in the timetable, Settings'
# permission row following iOS Settings, a horn alert from the panel), then
# the OS queue. It boots the simulator again after installing: on a just-created
# one SpringBoard can lack the app's notification client ("Dropping records
# because local client does not exist"), and `add` fails with "Source is not
# authorized" even after Allow.
apple/scripts/woodstock-acceptance.sh
# Or on a simulator you already have:
xcodebuild test -project WhenBoat.xcodeproj -scheme WoodstockUITests -destination 'platform=iOS Simulator,name=…' \
  -only-testing:WoodstockUITests/WoodstockFlowTests
# Widgets, then the Lock Screen accessory:
TEST_RUNNER_WB_SCREENSHOTS=1 TEST_RUNNER_WB_WIDGET_APP=Woodstock TEST_RUNNER_WB_WIDGET_PAGE=0 xcodebuild test … \
  -only-testing:WoodstockUITests/SurfaceScreenshots/testAddWidget
TEST_RUNNER_WB_SCREENSHOTS=1 xcodebuild test … -only-testing:WoodstockUITests/LockScreenWidget
```

WhenBoat unchanged: the same ten WhenBoat screens (main light, dark, 24 h,
AX5, timetable, settings, reminder sheet, advisory light and no-service dark,
notices) captured on a fresh iPhone 17 and iPad Pro 13" from a build of the
commit before the variant and from this one are pixel-identical, except the
sheets' toolbar buttons (their glass differs between two captures of the
same build too) and the home indicator.

### Reminder acceptance (iOS)

`apple/scripts/reminder-acceptance.sh` runs the grant flow, then on the
same simulator the panel test (`testThePanelSaysReminderSetForItsOwnSailing`:
at 4:48 PM, `Remind me to leave` in the panel, `Set leave alert`, Close, and
the panel's action reads `Reminder set · 5:00 PM` with a filled bell; then
`Remind me to leave` again after Remove reminder), the renamed-trip and
late-delivery test, the renamed-trip Lock Screen test, a cancelled boat's
notice the next day (`testACancelledBoatsNoticeEndsWithItsDay`), its
notification (`testACancelledBoatsNotificationGoesWithItsMessage`) and an alert on
a date with no timetable (`testAnAlertOnADateWithNoTimetableKeepsItsBoat`), and
the deny flow
on a simulator of its own (each created, and deleted unless `KEEP=1`), and
prints the OS notification queue with the running Live Activities (key,
phase, leave-by on the real clock). Last run
(2026-12-06 09:46–09:51, iPhone 17, iOS 27.2, the grant test requiring the
prompt): all five passed, as at 08:32. With `ClockPanel` reading `scheduler.armed`
again (not observable), the panel test fails (`missing: the panel's action
once armed`): the earlier regression, where the toast and the
row said `Reminder set for 5:00 PM` while the panel still offered `Remind me
to leave` with a hollow bell. The same Lock Screen test, built with
the earlier `LiveActivities.rekey` (no shown mark carried), failed on a
fresh simulator: the renamed 5:20 offered `Remove from Lock Screen`, its
activity brought back. The late-delivery steps judge the alert at the
given instant while the app's clock stays at 3:30, so it's `deliver`, not
reconcile, that ends the reminder at 5:21. The queue, read after each
change:

| # | Step | Pending |
|---|---|---|
| 1 | arm the 5:20 | `sfbay\|2026-12-07\|SEA-sf--1720\|sf-ferry-building` at `2026-12-08T01:00:00Z` (5:00 PM PT), `horn.caf`, `interruptionLevel` 2 |
| 2 | duplicate tap | the same one |
| 3 | Remove reminder | none; `Boat horn set for 5:00 PM` and the bell went with it |
| 4 | arm it again | the 01:00Z request |
| 5 | relaunch with a fresh 5:17 estimate (`-WBDemoEarlier`) | moved to `2026-12-08T00:57:00Z`; the screen said `Boat horn set for 4:57 PM` with the summary, the row's bell 4:57 PM |
| 6 | Remove reminder | none; the moved-earlier confirmation, its summary and the bell went with it |
| 7 | arm it again (now at 4:57) | the 00:57Z request |
| 8 | relaunch with the 5:20 cancelled | none; the notice offered `Use the 6:05 PM ferry` and `Use the 7:00 PM ferry` |
| 9 | `testRenamedTripThenLateDelivery`, same simulator: arm the 5:20 | the 01:00Z request under `…\|SEA-sf--1720\|…` |
| 10 | relaunch with the trip renamed (`-WBDemoRename`) | the same 01:00Z request, `horn.caf`, now under `sfbay\|2026-12-07\|SEA-sf--1720-renamed\|sf-ferry-building`, the old one gone; the row kept its bell (`Reminder set for 5:00 PM`), no notice |
| 11 | relaunch, the alert handed over at 5:12 (`-WBDemoDeliverAt`) | the banner `Time to leave for the ferry` / `Leave now for the 5:20 PM ferry …` showed; the reminder stayed |
| 12 | relaunch, the alert handed over at 5:21, after the boat left | no banner, the bell gone, none pending |

At step 10 the running activity moved to the renamed key with the same
timer start and leave-by (`13:49:44Z`, `15:19:44Z` on the real clock), so
the Lock Screen countdown didn't restart. Then
`testRenamedTripKeepsTheLockScreenChoice`, same simulator:

| # | Step | Pending, and running activities |
|---|---|---|
| 13 | fresh demo state, arm the 5:20 and the 6:05 | `…\|SEA-sf--1720\|…` at 01:00Z and `…\|SEA-sf--1805\|…` at 01:45Z (5:45 PM PT), both `horn.caf`; an activity for each |
| 14 | `Remove from Lock Screen` on the 5:20 (as a swipe would) | the sheet then offers `Show on Lock Screen` |
| 15 | relaunch with both trips renamed (`-WBDemoRename SEA-sf--1720,SEA-sf--1805`) | both requests under their `-renamed` keys at the same instants; one activity, the 6:05's, under its renamed key with its timer start unchanged (`13:50:35Z`); the 5:20's sheet offers `Show on Lock Screen` (not brought back), the 6:05's `Remove from Lock Screen` |

The advisory UI test (`AdvisoryBannerTests`: banner, `1 other notice` list, ✕
promoting the next notice, answer unchanged) and `CommuteSetupTests` passed
on a new iPhone 17 simulator the same day, after the banner's dismissal
started going through the app's recompute.
`CommuteSetupTests` was replaced by `TripSetupTests` (the first-run ask,
then `Pick a terminal myself`) when the commute editor was retired.

Why the earlier runs timed out waiting for the permission prompt (it was
never the app: the same build passed on every settled fresh simulator):

1. **A reused simulator.** iOS asks once per install and `xcodebuild test`
   installs over the existing app, so a second run on the same simulator
   gets no prompt (reproduced: run 1 passed, run 2 reported "no permission
   prompt"). `simctl uninstall` does reset it on iOS 27.2 (the app read
   `notDetermined` after a reinstall). The grant test requires the prompt:
   without one it fails and says exactly that. Only a run that sets
   `TEST_RUNNER_WB_PERMISSION_DECIDED=1` carries on when permission is
   already allowed (it then checks the rest of the flow, not the prompt;
   checked on one reused simulator: the first run passed with the prompt,
   the second failed with that message, and the third, with the variable,
   passed);
   `-WBDemoFresh YES` also clears the reminder an earlier run left armed in
   demo mode (which made the sheet say `Update leave alert`).
2. **A just-booted simulator.** On one new simulator the app's calls to the
   notification daemon (pending requests at launch, settings on the tap)
   got no answer for the whole run, so the app never reached the point of
   asking and no prompt appeared; the same simulator passed a few minutes
   later. The script boots with `simctl bootstatus -b`, then launches the
   app once and waits until its debug dump of the OS queue exists (the
   daemon answered) before running a test, and the test waits 15 s for the
   prompt.

<!-- files -->

## Code that follows this page

- **Apple:** [AppConfig.swift](../../apple/Shared/App/AppConfig.swift), [AppModel+Background.swift](../../apple/WhenBoat/App/AppModel+Background.swift), [AppModel+Support.swift](../../apple/WhenBoat/App/AppModel+Support.swift), [AppModel.swift](../../apple/WhenBoat/App/AppModel.swift), [DemoData.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/DemoData.swift), [EmptyClock.swift](../../apple/WhenBoat/Views/EmptyClock.swift), [HeadlineParts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HeadlineParts.swift), [Package.swift](../../apple/WhenBoatKit/Package.swift), [ReminderQueue.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderQueue.swift), [SavedReminders.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SavedReminders.swift), [TimetableCentering.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TimetableCentering.swift), [TimetableView.swift](../../apple/WhenBoat/Views/TimetableView.swift), [TopBand.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TopBand.swift), [TwoColumns.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TwoColumns.swift), [WatchBridge.swift](../../apple/WhenBoat/Services/WatchBridge.swift), [WatchTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/WatchTrip.swift), [WatchTripPicker.swift](../../apple/WhenBoatWatch/WatchTripPicker.swift), [WindowVisibility.swift](../../apple/WhenBoat/Mac/WindowVisibility.swift)

<!-- /files -->
