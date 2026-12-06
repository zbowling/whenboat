# Apple: iPhone, iPad, Mac, widgets and watch

## Deployment targets (chosen deliberately)

| Platform | Minimum | Why |
|---|---|---|
| iOS / iPadOS | **18.0** | `@Observable` and Swift 6 concurrency without back-deploy shims; interactive and accessory widgets; App Intents and Shortcuts phrases; dark and tinted app icon variants. Covers the large majority of active iPhones two OS releases back. |
| macOS | **15.0** | `MenuBarExtra(isInserted:)` + `.window` style, `@Observable`, the same SwiftUI feature set as iOS 18. |
| watchOS | **11.0** | WidgetKit complications (accessory families) and SwiftUI `containerBackground`; pairs with iOS 18. |

Built with Xcode 27.2 (Swift 6.4, `SWIFT_VERSION = 6.0` language mode,
strict concurrency complete).

## Structure

- `WhenBoatKit` is a local Swift package with two products:
  - `WhenBoatKit` is pure domain and data: models, engine, direction,
    reminders, estimates, board builder, snapshot store, sync, settings with
    migrations, demo data and telemetry. It has no UI.
  - `WhenBoatUI` holds the design tokens and the Study A components
    (`AnswerView`, `RouteBlock`, `WakeLine`, `SailingRow`, `Masthead`,
    `WhenBoatMark`). The app, widgets, menu bar and watch share them.
- `WhenBoat` is one multiplatform app target for iOS, iPadOS and macOS:
  - **iPhone**: the compact screen. The timetable, reminder, settings and
    setup open as sheets.
  - **iPad and Mac window**: two columns, the clock beside the full
    timetable. Space flips direction; ⌘R refreshes, ⌘T opens the timetable
    and ⌘D switches direction (Mac menu bar, and the iPad's hardware-keyboard
    menu).
  - **Mac menu bar**: `MenuBarExtra`. The label shows `12 min` within the
    hour, `Leave 5:00` further out, and the engine's headline in every other
    state (`No more boats today`, `Timetable expired`). Hovering shows the
    zone note when the Mac is in another zone. The popover is the compact
    screen; its controls bring the main window forward (reopening it if it
    was closed) and open their sheet there, and the gear opens Settings. The
    item can be removed in Settings → Show in menu bar.
- `WhenBoatWidgets` provides small and medium home-screen widgets plus
  Lock Screen rectangular, inline and circular ones.
- `WhenBoatWatch` is a minimal watch app. `WhenBoatWatchWidgets` provides
  the complications (rectangular, inline, circular, corner). Its code is
  shared with the phone widgets through `Shared/Widgets/`.

## Data flow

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
4. Widgets and complications precompute one entry per change of the
   answer's sailing or state, stepping through each leave-by, each
   terminal-local midnight (so `No more boats today` turns into the first
   morning boat at 00:00) and each direction change. The timeline reloads at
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

## Commute setup

The setup screen runs `validateCommute` on every edit and lists its
messages under the save button, in the spec's order. Saving stays disabled
until the list is empty (windows are same-day, start before end, and the
evening window starts at or after the morning one ends). Routes picked
without a commute use the browsing minutes in Settings → Browsing other
routes (default 10 + 5).

## Launch arguments (demo, previews, screenshots)

`-WBDemo YES` installs the synthetic demo timetable into a separate cache
and uses a separate settings suite, on the phone and on the watch. In demo
mode the phone never talks to the paired watch. `-WBFixedNow 2026-12-07T16:48:00-08:00`
pins the clock. `-WBClock h12|h24` forces the clock format. `-WBOpen
timetable|reminder|settings|setup` opens a sheet. The run script is
`apple/scripts/run-ios.sh`.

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
- **Mac.** No background refresh and no widgets; the menu-bar app refreshes
  when it becomes active.
- **Watch.** No routine heads-ups of its own; phone notifications are
  forwarded by the system.

## Owner inputs

`Config/Base.xcconfig` holds the owner's team (`WB_TEAM_ID = TR92W3L8CQ`)
and bundle prefix (`WB_BUNDLE_PREFIX = com.whenboat`), plus the DEV values
(`WB_API_BASE` on localhost and a placeholder `WB_SITE_BASE`). Set the real ones in `Config/Local.xcconfig` (gitignored)
or in CI secrets. See [../release/checklist.md](../release/checklist.md).
