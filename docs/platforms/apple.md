# Apple: iPhone, iPad, Mac, widgets and watch

## Deployment targets (chosen deliberately)

| Platform | Minimum | Why |
|---|---|---|
| iOS / iPadOS | **18.0** | `@Observable` and Swift 6 concurrency without back-deploy shims; interactive and accessory widgets; Control Center / Lock Screen controls (`ControlWidget`); Live Activities with `ActivityContent`; App Intents and Shortcuts phrases; dark and tinted app icon variants. Covers the large majority of active iPhones two OS releases back. |
| macOS | **15.0** | `MenuBarExtra(isInserted:)` + `.window` style, `@Observable`, interactive desktop and Notification Center widgets, iOS-style `group.` App Group identifiers, the same SwiftUI feature set as iOS 18. |
| watchOS | **11.0** | WidgetKit complications (accessory families) and SwiftUI `containerBackground`; pairs with iOS 18. |

Built with Xcode 27.2 (Swift 6.4, `SWIFT_VERSION = 6.0` language mode,
strict concurrency complete).

## Structure

- `WhenBoatKit` is a local Swift package with two products:
  - `WhenBoatKit` is pure domain and data: models, engine, direction,
    reminders, estimates, board builder, snapshot store, sync, settings with
    migrations, demo data and telemetry. It has no UI.
  - `WhenBoatUI` holds the calm v3 "Sky panel" design
    ([../design/](../design/README.md)): the tokens in `Theme.swift`
    (`WB.bg`, `panel`, `ink`, `ink2`, `blue`, `rule`, with dark and both
    increased-contrast sets; `WB.Metric` geometry; Helvetica Neue type roles
    `Font.wb*` via `Font.custom(_:size:relativeTo:)`) and the components
    (`Masthead`, `GearIcon`, `RouteView` + `FlipButton`, `SkyPanel`,
    `AnswerPanel`/`AnswerText`, `NoteLine`, `WaveFoot`/`WaveShape`,
    `SailingRow`, `MiniRoute`, `WBPrimaryButtonStyle`, `WBLinkButtonStyle`,
    `WhenBoatMark`). The app, widgets, menu bar and watch share them.
- `WhenBoat` is one multiplatform app target for iOS, iPadOS and macOS:
  - **iPhone**: the compact screen. The timetable, reminder, settings and
    setup open as sheets.
  - **iPad and Mac window**: two columns, the clock beside the full
    timetable. Space flips direction; ⌘R refreshes, ⌘T opens the timetable
    and ⌘D switches direction (Mac menu bar, and the iPad's hardware-keyboard
    menu).
  - **Mac menu bar**: `MenuBarExtra`. The label is the owner's mark only,
    as a 28 × 14 pt template image, never the app name. In the `leave` and
    `leaveNow` states it adds one short time: `12 min` within the hour,
    `Leave 5:00` further out, or `Leave now`. Its VoiceOver label is the
    spoken summary, and hovering shows the zone note when the Mac is in
    another zone. The popover is the compact screen at 340 pt (the narrow
    layout), then `Open WhenBoat` and `Quit`; its controls bring the main
    window forward (reopening it if it was closed) and open their sheet
    there, and the gear opens Settings. WhenBoat is menu-bar only by default
    (`LSUIElement`); Settings → Menu bar has Show in Dock and Show in menu
    bar.
- `WhenBoatWidgets` is one widget extension for **iPhone, iPad and the Mac**
  (`supportedDestinations: [iOS, macOS]`, embedded in the app on both), styled
  per [../design/surfaces.md](../design/surfaces.md). It holds:
  - **Small**: `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane` on
    `panel` with the wave (and the boat) along the bottom edge.
  - **Medium (interactive)**: the small layout in a fixed 120 pt column, then
    the route in miniature with a ↕︎ flip button and the next line. The
    button is `Button(intent: SwitchDirectionIntent())`: it flips until the
    next window end exactly like the app (the browsed pair when there's no
    commute), in the widget extension's process, and the timeline reloads.
  - **Large (iPad and Mac only)**: the medium layout, then the next four
    sailings as rows (`leave 5:00`, status words struck through, the bell for
    an armed alert) with `rule` hairlines.
  - **Lock Screen** rectangular, inline and circular (iOS). The rectangular
    one uses `ViewThatFits`: at large text it drops the third line, and the
    second line falls back to `5:20 ferry` alone, instead of clipping.
  - **Mac**: small, medium and large on the desktop and in Notification
    Center, reading the same App Group as the menu-bar app.
  - **Live Activity and Dynamic Island** (iOS), see below.
  - **Control** (iOS 18): "Remind me for the next boat" in Control Center,
    on the Lock Screen and on the Action button, see below.
- `Shared/App/` is compiled into the app **and** the widget extension:
  `AppConfig`, `ReminderScheduler`, the Live Activity attributes and
  controller (`LiveActivities.swift`), and the intents the extension needs
  (`SharedIntents.swift`: `SwitchDirectionIntent`, `RemindMeToLeaveIntent`,
  `SailingEntity`). `WhenBoat/Intents/` holds the app-only intents,
  entities, snippets and the App Shortcuts provider.
- `WhenBoatWatch` is a minimal watch app. `WhenBoatWatchWidgets` provides
  the complications (rectangular, inline, circular, corner). Its code is
  shared with the phone widgets through `Shared/Widgets/`.

## Data flow

0. **Bundled timetable.** Every app ships the real SF Bay Ferry snapshot
   built by `service/tools/bundle-snapshot.ts` (`WhenBoat/Resources/Timetable/`
   and `WhenBoatWatch/Timetable/`: `sfbay-snapshot.deflate`, raw DEFLATE of
   `{apiVersion, region, generatedAt, manifest, terminals, days}`, plus the
   `sfbay-snapshot.json` sidecar). On launch (and from the App Intent, and
   after Reset) `BundledTimetable.installIfNeeded` installs it into
   `SnapshotStore` when the cache is empty, or when the bundled schedule
   version is different, was built after the cached one was published, and
   still covers today. It reads the sidecar first (no decompression when
   nothing is needed), checks the sidecar's SHA-256, decompresses with
   `NSData.decompressed(using: .zlib)` (Apple's `.zlib` is raw DEFLATE), and
   writes the terminals, the day files from yesterday on, then the manifest
   last. `lastSync` stays empty, so the app still asks the service as soon
   as it can; when the service has the same version (the id comes from the
   feed content) nothing is re-downloaded. The phone writes every bundled
   day (87 at the time of writing); the watch writes 8. An expired bundle on
   an empty cache still installs and the engine says `Timetable expired`.
   Demo mode never installs it. A fresh install therefore never shows an
   empty "no timetable" screen; the empty state (`Getting the timetable…`,
   the error and `Try again`) remains only for a bundle that can't be read.
1. `SyncEngine` downloads the manifest (`If-None-Match`), the terminal
   catalog, and day files from yesterday through 14 days out, with realtime
   only while the app is active. Files go into `SnapshotStore` inside the
   **App Group container** `group.<prefix>.shared`, so widgets read exactly
   what the app downloaded.
2. `ClockState.make(settings:store:now:)` builds the board locally and runs
   the engine. Every surface calls it: app, widgets, menu bar, App Intent
   and watch.
3. The app and the watch app wake once at `ClockState.nextRefresh`: the
   earliest of `Engine.nextTextChange` (which includes the next
   terminal-local midnight), the next direction change, and a listed row's
   leave-by or departure. They never poll. They also recompute whenever they
   come to the foreground.
4. Widgets and complications precompute one entry per change of what they
   show, stepping through each leave-by, each terminal-local midnight (so
   `No more boats today` turns into the first morning boat at 00:00), each
   direction change, and each listed row's boat leaving (the large widget's
   rows). The timeline reloads at
   the first transition past the precomputed ones (at most 12 h ahead), never
   on a short poll. The app reloads every timeline after new data and after
   any settings change.
5. **Background refresh.** iOS registers `<bundle id>.refresh`
   (`BGAppRefreshTask`, `UIBackgroundModes: fetch`), asked for at least 4 h
   apart, so the system runs it a few times a day. Each run syncs, reconciles
   reminders (a cancellation removes its alert even while the app is
   closed), re-plans heads-ups and reloads widget timelines. The watch
   schedules `WKApplication` background refreshes the same way and syncs its
   own window. The Mac app refreshes when it becomes active; it has no
   background refresh. Demo mode never schedules one.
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
    timetable. The tap never persists browsing: a pair that is one of the
    commute's directions is shown as a temporary flip with the commute's
    minutes, any other pair as a temporary browse. Widgets and the watch keep
    the commute, and the app returns to it when it goes to the background.
- The confirmation (`Boat horn set for 5:00 PM`) is shown only after
  `add()` succeeds and the request appears in the pending list. If sounds
  are off for the app, the confirmation says so. If permission is denied,
  the sheet says so and offers Settings.
- The same key replaces the earlier request, so repeated taps never
  duplicate. A routine heads-up for the same sailing is removed when a
  one-off reminder is armed.
- On every data refresh (foreground and background), `reconcile` checks
  each armed reminder and returns structured notices:
  - Cancelled: the alert is removed. The main screen shows the engine's
    message and the next (up to two) catchable sailings as one-tap
    `Remind me for the 6:05 PM ferry` actions. Nothing re-arms by itself.
  - Gone from a timetable that covers its date: removed the same way, with
    the later sailings offered.
  - A fresh earlier estimate: the alert moves earlier. If that puts the
    deadline in the past, the alert fires now.
  - A delay: nothing changes.
  - Data that doesn't cover the date: the alert is kept.
  - A request the OS no longer has (a restore, a dropped request): re-armed
    from the stored reminder.
  - Notifications turned off: reminders stay listed, the bell reads
    `Reminder set · notifications are off`, and a notice offers to turn them
    on. Nothing is re-armed until they are.
  A reminder armed while reconcile runs is merged in, never overwritten.
- **Routine heads-up** (Settings, off by default). Same semantics as
  Android: on commute days only, one per commute window, 10 minutes before
  the leave-by of the first boat catchable once the window opens (never
  before the window opens, and only inside it). The text is the engine's
  answer at that instant (`Leave in 10 min` / `Leave work by 4:15 · 4:35
  ferry`). It is quiet (no sound, `.passive`) and is skipped for a sailing
  that has a one-off reminder. Turning it on asks for notification
  permission in context. `HeadsUpPlanner` (pure, `WhenBoatKit`) plans it.
- The watch receives the phone's notifications through the system's normal
  routing, with a haptic. The custom horn plays on the phone; the watch
  plays its own system sound.

## Live Activity and Dynamic Island (iOS)

The activity follows one dated sailing the rider is catching
([../design/surfaces.md](../design/surfaces.md)). Everything is local: the
Info.plist sets `NSSupportsLiveActivities`, requests pass `pushType: nil`,
and there is no push token or server.

- **Starts** when a leave alert is armed (the reminder sheet, the
  cancellation alternatives, the Remind Me to Leave intent and the control),
  or from **Show on Lock Screen** in the reminder sheet, which shows the
  activity without an alert (the link turns into **Remove from Lock
  Screen**). iOS keeps an activity running for at most 8 hours, so one
  starts only for a boat leaving within 8 hours. An alert armed earlier (the
  evening before) gets its activity the first time WhenBoat is in the
  foreground within that window (`LiveActivities.showDue`); an activity the
  rider swiped away is never brought back by itself. Removing the reminder
  ends it; Reset ends all of them.
- **Content** comes from `CatchGlance` (WhenBoatKit, unit-tested):
  `San Francisco → Alameda Seaplane`, `Leave by 5:00`, `5:20 ferry`, and the
  system timer `Text(timerInterval:countsDown:)` to leave-by. The views only
  lay these out. Demo data shows `Demo timetable`.
- **Lock Screen**: the route, the timer as the big number (44 bold), `Leave
  by 5:00 · 5:20 ferry` with the blue middle dot, the wave with the boat
  along the bottom, on `panel`. **Compact**: the mark, then the timer.
  **Minimal**: the timer. **Expanded**: route (leading), `5:20 ferry`
  (trailing), `Leave by 5:00` (center), the timer and the wave (bottom).
  No app name anywhere: the mark is the identity.
- **Stale and ending**: the stale date is leave-by, and from then the views
  say `Time to leave`. Every data refresh (`reconcile`, foreground and
  background) re-plans each running activity: a fresh earlier estimate
  moves leave-by earlier, a delay never moves it later, a departed boat
  ends it, and a cancellation shows `5:20 ferry cancelled` (the compact
  view strikes the time through) and ends it with a 10-minute dismissal.
  Data that doesn't cover the date keeps it unchanged.
- `-WBFixedNow` pins the app's clock, but the system timer runs on the real
  clock, so the controller moves the activity's dates by the difference
  (`LiveActivityMoment.offset`): a screenshot at 16:48 shows 12:00 counting
  down. The offset is 0 without `-WBFixedNow`.

## App Intents: Siri, Shortcuts, Spotlight, controls

All answers come from the timetable on this device; none of them reaches
the network. The App Shortcuts appear in Spotlight and the Shortcuts app by
themselves.

| Intent | What it does | Where it runs |
|---|---|---|
| `WhenToLeaveIntent` (optional `CommuteEntity`) | Speaks `Engine.spokenSummary` and shows `AnswerSnippet`: the route, the answer in the panel's type, the wave and the boat | app |
| `NextFerriesIntent` (optional From and To `TerminalEntity`) | The next sailings as rows (`FerriesSnippet`); speaks the first three as `5:20 PM ferry, leave by 5:00 PM` | app |
| `RemindMeToLeaveIntent` (optional `SailingEntity`) | Arms the leave alert for the next catchable boat (or the chosen ferry) with the rider's minutes for that direction, re-plans heads-ups, shows the Live Activity, and says the planner's confirmation (`Boat horn set for 6:40 AM`) only after the OS accepted it | app process on iOS (`LiveActivityIntent`), also from the control |
| `SwitchDirectionIntent` | The persisted flip (`UserSettings.flippingDirection`, unit-tested) | widget extension from the widget's ↕︎; app from Siri/Shortcuts |

Entities: `TerminalEntity` (`EntityStringQuery` over the local terminal
catalog), `CommuteEntity` (the saved commutes), `SailingEntity` (the next
catchable sailings; ids are the board's sailing ids, read back with
`SailingAddress`). Commutes and terminals are **not** donated to the
Spotlight index (no `IndexedEntity`), so a commute's name never leaves the
app's own storage; Spotlight finds the App Shortcuts.

App Shortcuts phrases: "When should I leave for my ferry in WhenBoat?",
"Remind me for the next boat in WhenBoat", "Next ferries in WhenBoat",
"Switch direction in WhenBoat" (two phrases each).

**Control** (`RemindNextBoatControl`, iOS 18): a `ControlWidgetButton` for
`RemindMeToLeaveIntent` labelled "Remind me for the next boat" with the bell
symbol. The first tap asks for notification permission in context.

An intent that runs inside the app posts `whenBoatIntentChanged`, and the
app reloads its settings and reminders; the app also reloads settings from
the App Group whenever it becomes active (the widget's flip runs in the
extension).

## Commute setup

The setup screen runs `validateCommute` on every edit and lists its
messages under the save button, in the spec's order. Saving stays disabled
until the list is empty (windows are same-day, start before end, and the
evening window starts at or after the morning one ends). Routes picked
without a commute use the browsing minutes in Settings → Browsing other
routes (default 10 + 5).

## Design notes

- Type is Helvetica Neue everywhere (`Font.custom` with the PostScript
  names, `relativeTo:` so Dynamic Type scales it). Helvetica Neue has no
  semibold face, so the semibold roles (unit, labels, remind action, links)
  use Bold. The number caps at 132 pt and the one-line headline at 64 pt;
  widths ≤ 360 pt (the Mac popover) use the 16 pt gutter and an 84 pt
  number. Settings and setup are native grouped forms with Helvetica, a
  `blue` tint and 13 pt footers.
- The leave headline is cut for layout by `HeadlineParts` (WhenBoatKit):
  `Leave in` / `12` `min`, `1` `hr` `15` `min`, `Leave at` / `6:50`. Joining
  the pieces gives the engine's string back exactly (tested against every
  fixture headline). `Leave now` and the other states are one 40 pt line.
- The FROM label shows the engine's caption verbatim plus `· FROM`, e.g.
  `EVENING · AUTOMATIC · FROM`. The design pages show `EVENING · FROM`; the
  engine's in-window caption is `EVENING · AUTOMATIC` (pinned by the
  direction fixtures), and the app doesn't rephrase it.
- The footnote is `Walk 15 min + 5 min margin · San Francisco Bay Ferry
  timetable` (or `10 min to the terminal + …` while browsing), with `Demo
  timetable` as the visible synthetic marker, plus `live estimates` /
  `estimates delayed` when realtime is fresh or stale.
- The armed remind action reads `Reminder set · 5:00 PM` with a filled bell
  (`Reminder set · notifications are off` with a crossed bell when they
  are off).

## Launch arguments (demo, previews, screenshots)

`-WBDemo YES` installs the synthetic demo timetable into a separate cache
and uses a separate settings suite, on the phone and on the watch. In demo
mode the phone never talks to the paired watch. `-WBFixedNow 2026-12-07T16:48:00-08:00`
pins the clock. `-WBClock h12|h24` forces the clock format. `-WBOpen
timetable|reminder|settings|setup` opens a sheet. Debug builds only:
`-WBWidgetDemo YES|NO` sets one flag in the App Group that makes the widgets
show the demo timetable at the screenshot instant (from a temporary
directory, labelled `Demo timetable`), for Home Screen screenshots; real
data is never touched. The run script is `apple/scripts/run-ios.sh`.

## Privacy and backups

- Settings (commutes, stopwatch samples, preferences) and armed reminders
  live in App Group `UserDefaults` and are included in iCloud and device
  backups by default. That's intentional: losing a commute after a phone
  restore is worse than backing up a few numbers. Reminders come back
  re-armed by the first reconcile after a restore.
- The timetable cache (the `WhenBoat` directory in the App Group container)
  is **excluded from backups** (`isExcludedFromBackup`, set whenever the
  store opens or is recreated). It is public and re-downloadable.
- Reset removes commutes, reminders, heads-ups, preferences, the cache and
  the once-a-day route-count markers. It keeps the rider's choice about
  anonymous route counts, so a reset never opts anyone back in.
- The privacy manifest (`PrivacyInfo.xcprivacy`) declares the UserDefaults
  required-reason APIs (CA92.1, 1C8F.1). It also declares the optional
  anonymous telemetry as Product Interaction and Coarse Location: not
  linked, not tracking, for analytics.
- There's no location permission, no background location and no
  third-party SDKs.

## Platform differences

- **Heads-up planning.** Android sets one inexact alarm and computes the
  text when it fires. iOS can't run code at fire time, so it plans every
  heads-up for today and the next two days ahead, with the text computed for
  that instant from local data, and re-plans on every data refresh,
  settings change and reminder change.
- **Mac.** No background refresh; the menu-bar app refreshes when it becomes
  active, and its desktop and Notification Center widgets read what it
  downloaded. No Live Activity (ActivityKit is iOS only; an iPhone's
  activity can still appear on the Mac through the system) and no control
  (Mac controls need macOS 26, above the 15.0 minimum).
- **Live Activity ending.** With local updates only, iOS can change an
  activity only while WhenBoat runs. At leave-by the content goes stale and
  says `Time to leave` by itself; the end at departure happens at the next
  foreground or background refresh (one is requested for the departure
  time, which iOS may delay), and at the latest iOS ends it 8 hours after
  it started. A cancellation is shown the same way, at the next refresh that
  sees it. A push server would make both exact; WhenBoat deliberately has
  none.
- **iPad.** Show on Lock Screen (and the automatic start) is offered only
  where ActivityKit reports Live Activities enabled
  (`ActivityAuthorizationInfo().areActivitiesEnabled`); on iPad that is up
  to iPadOS (not verified on the iPad simulator). The large widget is
  iPad and Mac only.
- **Watch.** No routine heads-ups of its own; phone notifications are
  forwarded by the system. It installs only 8 days of the bundled
  timetable.
- **Widget extensions** don't install the bundled timetable themselves; they
  read what the app (or the App Intent) installed into the App Group. A
  widget added before WhenBoat was ever opened says `Open WhenBoat to
  download the timetable`.

## Capabilities the owner must enable (release checklist)

Register on developer.apple.com → Identifiers (or Xcode → each target →
Signing & Capabilities). With automatic signing, Xcode then regenerates the
profiles; for the Mac, the Mac App Store and Developer ID profiles must
include the same group.

| App ID | Platforms | Capabilities |
|---|---|---|
| `com.whenboat.app` | iOS, iPadOS, macOS (one universal App ID) | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); **Time Sensitive Notifications** (iOS); on the Mac the entitlements also carry App Sandbox + outgoing connections, and Hardened Runtime is on |
| `com.whenboat.app.widgets` | iOS, iPadOS, macOS | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); App Sandbox on the Mac |
| `com.whenboat.app.watchkitapp` | watchOS | **App Groups** `group.com.whenboat.watch` |
| `com.whenboat.app.watchkitapp.complications` | watchOS | **App Groups** `group.com.whenboat.watch` |
| `com.whenboat.uitests` | iOS (development only) | none |

Nothing else needs a capability: Live Activities are an Info.plist key
(`NSSupportsLiveActivities`), there is no Push Notifications capability (no
push), App Intents and App Shortcuts don't need the SiriKit entitlement,
controls need nothing, and background fetch is an Info.plist mode. On a
test device, Settings → WhenBoat → Live Activities must stay on (it is by
default; iOS asks once on the Lock Screen after the first activity).

On macOS 15 and later a `group.` App Group works only when a provisioning
profile authorizes it; an ad-hoc signed local build may prompt for access
to data from other apps. The Mac app now keeps its settings and cache in
the App Group container instead of its sandbox container (no migration:
nothing has shipped on the Mac yet).

## Owner inputs

`Config/Base.xcconfig` holds the owner's team (`WB_TEAM_ID = TR92W3L8CQ`),
the bundle prefix (`WB_BUNDLE_PREFIX = com.whenboat`) and the origins:

- `WB_SITE_BASE = https://whenboat.com` (legal and support pages).
  `whenboat.app` redirects to `.com`; the owner configures that redirect in
  Cloudflare.
- `WB_API_BASE = https://api.whenboat.com` for Release, and
  `WB_API_BASE[config=Debug] = http://localhost:8787` so Debug builds talk
  to the local Worker. `NSAllowsLocalNetworking` stays for Debug.

Override locally in `Config/Local.xcconfig` (gitignored). See
[../release/checklist.md](../release/checklist.md).

## Screenshots

`docs/screenshots/ios/` (iPhone 17, iOS 27.2, demo mode at Mon 2026-12-07
16:48 PT unless noted): `main-light`, `main-dark`, `main-24h`,
`main-largest-text` (AX5: the answer leads), `timetable`, `reminder-sheet`,
`settings`, `setup-blocked`, `main-real-bundled` (the real bundled
timetable at the same instant, no network, no demo), the reminder
acceptance run `reminder-0` … `reminder-6`, and the denied run
`reminder-denied-0-prompt` / `reminder-denied-1-denied`. The
`widget-*-render.png` files are offscreen `ImageRenderer` renders of the
widget views on macOS (the system's widget chrome and Dynamic Type aren't
applied), not home-screen captures; `widget-medium-render.png` predates the
flip button and the fixed leave column (`widget-medium-home.png` is current). `docs/screenshots/ipad/` holds the iPad
Pro 13" two-column layout in light and dark; `docs/screenshots/watch/app.png`
the Series 12 (46 mm) watch app. There is no Mac screenshot yet: capturing
the menu bar needs Screen Recording permission on the owner's Mac.

Surfaces outside the app (`WhenBoatUITests/SurfaceScreenshots`, run only
with `TEST_RUNNER_WB_SCREENSHOTS=1`; iPhone 17 and iPad Pro 13" simulators,
iOS 27.2):

- `ios/live-activity-lock-screen.png`, `ios/live-activity-island-compact.png`,
  `ios/live-activity-island-expanded.png`: demo mode at 16:48, started from
  Show on Lock Screen; the timer had run for a few seconds of real time.
- `ios/widget-medium-home.png`: the interactive medium widget on the Home
  Screen (`-WBWidgetDemo YES`). `ios/widget-medium-flip-0-before.png` /
  `-1-after.png`: the real bundled timetable just before midnight, before
  and after tapping the widget's ↕︎ (the intent ran in the widget extension).
- `ipad/widget-large.png`, `ipad/widget-large-dark.png`: the large widget.
- `ios/control-center.png`: the control in Control Center.
  `ios/control-first-tap-permission.png`: its first tap, running the intent
  in the app's process, which asked for notification permission in context;
  after Allow it armed the next real boat (Mon 6:55 AM, alert at 6:40 AM).
  That boat was more than 8 hours away, so no activity started, as designed.

```bash
TEST_RUNNER_WB_SCREENSHOTS=1 xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -only-testing:WhenBoatUITests/SurfaceScreenshots/testLiveActivity   # or testAddWidget (TEST_RUNNER_WB_WIDGET_PAGE=0|1|2), testFlipWidget, testControl
```

No Mac widget capture yet (Screen Recording permission, as for the menu bar).

The reminder XCUITests need a notification prompt. The simulator keeps an
app's notification grant across `simctl uninstall`, so run them on a freshly
created (or erased) device and give it about 45 s after its first boot;
otherwise `answerPermissionAlert` reports "no permission prompt".
