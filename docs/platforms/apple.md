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
    timetable. Space flips direction, ⌘R refreshes, ⌘T opens the
    timetable, ⌘D switches direction on the Mac.
  - **Mac menu bar**: `MenuBarExtra`. The label shows `12 min` within the
    hour and `Leave 5:00` otherwise. The popover is the compact screen. The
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
3. The app wakes once at `Engine.nextTextChange` and at the next
   direction change. It never polls.
4. The watch receives settings over WatchConnectivity
   (`updateApplicationContext`) and downloads its own small window (3
   days) into the watch App Group. An App Group doesn't span phone and
   watch.

## Reminders ("Catch this boat")

- `ReminderPlanner` (pure) produces the key, the fire instant and all the
  text.
- `ReminderScheduler` requests notification permission in context, then
  adds a `UNCalendarNotificationTrigger` at the absolute fire instant.
  That trigger survives app termination, offline use and reboot. The
  request sets:
  - sound `horn.caf`, or none when the rider picks Quiet
  - `interruptionLevel = .timeSensitive`, with the matching entitlement.
    Focus settings still decide delivery.
  - `userInfo` with the sailing, so tapping opens that sailing.
- The confirmation (`Boat horn set for 5:00 PM`) is shown only after
  `add()` succeeds and the request appears in the pending list. If sounds
  are off for the app, the confirmation says so. If permission is denied,
  the sheet says so and offers Settings.
- The same key replaces the earlier request, so repeated taps never
  duplicate. A routine heads-up for the same sailing is removed when a
  one-off reminder is armed.
- On every data refresh, `reconcile` checks each armed reminder:
  - Cancelled: the alert is removed, and the rider gets an explanation and
    alternatives.
  - A fresh earlier estimate: the alert moves earlier.
  - A delay: nothing changes.
  - A sailing missing from the data: the alert is kept.
- The watch receives the phone's notifications through the system's normal
  routing, with a haptic. The custom horn plays on the phone; the watch
  plays its own system sound.

## Launch arguments (demo, previews, screenshots)

`-WBDemo YES` installs the synthetic demo timetable into a separate cache
and uses a separate settings suite. `-WBFixedNow 2026-12-07T16:48:00-08:00`
pins the clock. `-WBClock h12|h24` forces the clock format. `-WBOpen
timetable|reminder|settings|setup` opens a sheet. The run script is
`apple/scripts/run-ios.sh`.

## Privacy and backups

- Settings (commutes, stopwatch samples, preferences) live in App Group
  `UserDefaults` and are included in iCloud and device backups by default.
  That's intentional: losing a commute after a phone restore is worse than
  backing up a few numbers. The timetable cache is re-downloadable; it lives
  in the App Group container's Application Support and is also small.
- The privacy manifest (`PrivacyInfo.xcprivacy`) declares the UserDefaults
  required-reason APIs (CA92.1, 1C8F.1). It also declares the optional
  anonymous telemetry as Product Interaction and Coarse Location: not
  linked, not tracking, for analytics.
- There's no location permission, no background location and no
  third-party SDKs.

## Owner inputs

`Config/Base.xcconfig` holds the DEV values (`WB_BUNDLE_PREFIX = dev.whenboat`,
an empty `WB_TEAM_ID`, `WB_API_BASE` on localhost and a placeholder
`WB_SITE_BASE`). Set the real ones in `Config/Local.xcconfig` (gitignored)
or in CI secrets. See [../release/checklist.md](../release/checklist.md).
