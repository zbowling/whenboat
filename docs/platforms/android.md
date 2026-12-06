# Android

Kotlin + Jetpack Compose (Material 3 restyled with the Study A tokens),
minSdk 29, compile/target SDK 36. Code: [`android/`](../../android/). Commands:
[`android/README.md`](../../android/README.md).

## Architecture

| Module | Contents |
|---|---|
| `:core` (Kotlin/JVM) | Contract models (kotlinx.serialization, field-for-field with `service/contracts/openapi.yaml`); the leave-time engine: `computeAnswer`, `nextTextChange`, `chooseDirection`, `directionCaption`, `validateCommute`, `planReminder`, `walkEstimate`/`accessTotal`, `buildBoard`/`cachedRange`, plus `glanceText`/`glanceNextChange` (widgets) and `spokenAnswer` (TalkBack). Instants via `java.time`; display strings are built by hand so they match the web and Apple ports byte for byte. |
| `:app` | Compose UI, data sync, reminders, widget, telemetry. |

`AppGraph` wires everything by hand (no DI framework). A **profile** bundles a
timetable source, a settings store, a reminder store and a clock. The live
profile uses the service cache and the system clock. The debug-only demo
profile uses a synthetic timetable and a pinned clock, with its own stores, so
demo data never touches real settings or reminders.

Screens are stateless composables fed by pure models (`MainModel.kt`,
`TimetableModel.kt`, `WidgetUiState.kt`, `RouteModel.kt`) computed from one
`UiInputs` value. The JVM tests and the widget use the same models. All
colours, type styles and shapes live in `ui/theme/WhenBoatTheme.kt`. The
widget's colour resources (`res/values*/colors.xml`) mirror those tokens.

The main screen doesn't tick. The ViewModel computes the answer, then sleeps
until the earliest of `nextTextChange(answer)`, the next automatic direction
change or the manual-override expiry, and recomputes once.
`nextTextChange` already includes the next terminal-local midnight, so
`No more boats today` turns into the morning's first `Leave …` and
`tomorrow` labels move on without new data.
When the answer moves to a different sailing it cross-fades over 200 ms, or
switches instantly when `ANIMATOR_DURATION_SCALE` is 0.

## Offline sync

`TimetableRepository` (HttpURLConnection, no SDKs):

1. `GET /v1/regions/sfbay/manifest` with `If-None-Match`.
2. Terminal catalog, when its `scheduleVersion` differs from the manifest's.
3. Versioned day files (`links.day`), yesterday through today + 13, inside
   feed coverage. Yesterday is kept so trips past midnight (GTFS > 24:00)
   stay visible. Files are immutable per version and only missing ones are
   fetched.
4. The new manifest is committed only after today's file is on disk, so a
   failed sync leaves the previous version fully usable. Other versions and
   days older than yesterday are then pruned.
5. Realtime is fetched only while the app is visible, never faster than the
   manifest's `realtime.pollSeconds` (minimum 30 s).

Raw JSON is stored in `filesDir/timetable/`. Boards are always rebuilt locally
with `:core buildBoard`. Board coverage is feed coverage ∩ the contiguous
cached run (`cachedRange`). A phone that has been offline too long therefore
shows **Timetable expired**, not "No boats today". With no data at all it shows
"No timetable yet".

`SyncWorker` (WorkManager) runs periodically every 6 h (1 h flex) with a
network constraint. An app opened with data older than 6 h also syncs
straight away. Every data or settings change goes through
`AppGraph.afterDataChange`, which reconciles reminders, redraws widgets and
reschedules the heads-up.

## Reminders ("Catch this boat")

The sheet opens from the answer, any upcoming row or any full-timetable row.
It pre-fills the matching commute direction's minutes, or the browse defaults,
and works without a commute. `ReminderManager` turns `:core planReminder` into
side effects.

- **Key** `{region}|{serviceDate}|{tripId}|{originId}`. Re-arming the same key
  replaces the alarm (same PendingIntent identity) and never duplicates it.
- **Scheduling**: `setExactAndAllowWhileIdle` when `canScheduleExactAlarms()`;
  otherwise `setAndAllowWhileIdle`, and the sheet says the alert may be late
  and links to "Alarms & reminders".
- **Confirmation honesty**: the engine's `Boat horn set for 5:00 PM` is shown
  only when the alarm was accepted as exact *and* the horn channel is enabled
  with sound. Otherwise the sheet shows the real state: notifications off (no
  alarm), channel blocked (no alarm), channel silent, inexact, or scheduling
  failed.
- **POST_NOTIFICATIONS** is requested when the rider taps "Set reminder",
  never at launch.
- **Reconcile** runs on every data refresh: a cancellation (or a sailing gone
  from the timetable) removes the alarm, stores a notice with up to two
  alternatives the rider picks explicitly, and posts an explanation on the
  quiet channel. A fresh earlier estimate moves the alarm earlier. Delays and
  cleared estimates never move it later. If an estimate pulls the deadline
  into the past, "Time to leave" fires immediately. Dates the cache doesn't
  cover are left untouched.
- **Re-arm** on `BOOT_COMPLETED`, `TIME_SET`, `TIMEZONE_CHANGED`,
  `MY_PACKAGE_REPLACED` and exact-alarm permission changes. A reminder missed
  while the phone was off fires on boot if the boat hasn't left yet.
- **Firing**: the receiver re-checks local data (it posts a cancellation
  notice instead if needed), then posts the engine's title and body. Tapping
  opens `whenboat://sailing/{id}`, which is the full timetable on that date
  with the reminder sheet open.
- The bell on rows has the accessible label "Reminder set for 5:00 PM". The
  sheet inspects, edits and removes the reminder. Changing the viewed route
  never touches reminders.

### Channels

Created once at startup when missing, and never deleted or recreated, so the
rider's changes stick.

| Id | Name | Importance | Sound |
|---|---|---|---|
| `leave_alerts` | Leave alerts | HIGH | `android.resource://<pkg>/raw/whenboat_horn`, USAGE_NOTIFICATION |
| `leave_alerts_quiet` | Leave alerts (quiet) | HIGH | none (vibration on); also carries cancellation notices |
| `heads_up` | Heads-up | LOW | none |

Settings links to each channel's system page and has "Preview boat horn",
which plays the bundled sound only on a tap. `res/raw/keep.xml` keeps the
horn through resource shrinking.

**Heads-up** is optional and off by default. On commute days, at most one
quiet notification per commute window, 10 minutes before the leave time of
the first boat you can catch once the window opens. It posts only when the
fire time is inside the window and uses an inexact alarm. It never duplicates
a one-off reminder for the same sailing: it stays silent when one is armed,
and arming one removes a heads-up already showing for that sailing (each is
tagged by sailing id). Tapping it opens that sailing (`whenboat://sailing/{id}`),
like a leave alert, and never switches the main screen into browsing.
`HeadsUp.message` is pure and covered by `HeadsUpTest`.

## Widget

`LeaveWidgetProvider` is a RemoteViews widget. The small layout (2×1) shows
"Leave 5:00" and "5:20 ferry to Alameda Seaplane". The medium layout adds the
route caption and the next option. On Android 12+ it uses responsive
`RemoteViews(Map<SizeF, RemoteViews>)`; on 10–11 it picks a layout from the
widget options. It never shows a countdown. `updatePeriodMillis="0"`: the
widget redraws on data changes and once at the earliest of
`glanceNextChange` (the next terminal-local midnight, or just after the
leave-by passes: `nextTextChange` without its minute countdown, which the
widget never shows), the next direction change or the override expiry, via a
non-waking `AlarmManager.RTC` alarm. It never polls. The medium layout's
caption is the engine's direction name (`EVENING`) and the route.

States: no commute ("Set up your commute"), no data, expired, no service and
the demo marker. A tap opens `whenboat://board?from&to&commute`, which shows
the automatic commute view when it still matches. Android 12+ uses the
`previewLayout` from `res/xml-v31/`. Settings → "Add the widget to your home
screen" uses `requestPinAppWidget`.

## Commute setup

The caption above the route comes from `:core directionCaption`:
`EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30` (`UNTIL 19:30` in 24-hour
time) or `EVENING · OUTSIDE COMMUTE HOURS`; a route the rider picked instead
of the commute shows `BROWSING`. The commute editor runs
`:core validateCommute` on every change, shows its messages above "Save
commute" (a polite live region) and keeps the button disabled until the list
is empty. `SettingsEditor.saveCommute` refuses an invalid commute too, so a
cross-midnight or overlapping window can't be stored.

## Settings, persistence, backup

- Settings live in a JSON DataStore (`datastore/settings.json`) with an
  explicit `schemaVersion` (currently 2). `SettingsMigrations` upgrades one
  version per step. The v1 → v2 step (one `commute` and a `use24Hour` flag
  become a list of commutes and a three-way clock preference) was written to
  exercise the migration path. Corrupt files fall back to defaults. A file
  from a newer build is read leniently. `SettingsMigrationTest` covers all of
  these against a real DataStore.
- Armed reminders: `datastore/reminders.json`. Telemetry de-duplication:
  `datastore/telemetry.json`. The demo has its own `demo-*.json` files.
- **Backup** (`data_extraction_rules.xml` for 12+, `backup_rules.xml` for
  10–11) includes **only `settings.json`**: commutes, clock format, telemetry
  choice and reminder preferences (sound, heads-up). Excluded:
  - the timetable cache, which is re-downloadable and dated;
  - armed reminders, which are alarms tied to this device and expire within
    hours, so restoring them elsewhere would ring for stale sailings;
  - telemetry state and demo data.
- "Reset all data" clears all stores, cancels alarms, the heads-up and the
  demo, deletes the cache and requests a fresh sync.

## Deep links

- `whenboat://board?from=…&to=…[&commute=…]`
- `whenboat://sailing/{id}`
- `https://<whenboat.webHost>/board?…` and `/sailing/{id}` with
  `autoVerify`. The host comes from `gradle.properties` and is a placeholder
  (`whenboat.example`). The owner must publish
  `/.well-known/assetlinks.json` for verification.

## Telemetry

"Share anonymous route counts" is on by default and explained in one line.
When it's on, at most one `route` event is sent per terminal pair per
region-local day: `POST /v1/telemetry` with `{schema:1, platform:"android",
appVersion, events:[{type:"route", region, from, to, source}]}` and nothing
else. A pair is marked before sending (at-most-once), failures are not
retried, and demo data is never reported.

## Accessibility

- The answer is one merged TalkBack node from `:core spokenAnswer`, e.g.
  "Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next
  option: leave at 5:45 PM.", and it's a polite live region.
- Text scales with the system. The headline shrinks only as far as needed
  for its longest word to fit, with a 40 sp floor. Number and unit stay
  together. The top bar wraps at 200 %.
- Targets are 48 dp. High-contrast tokens are used when Android's contrast
  setting is ≥ 0.5 (API 34+) or high-text-contrast is on. Layout uses
  start/end and is RTL-safe. The 24-hour clock follows the system or a
  Settings override.

## Permissions

| Permission | Why |
|---|---|
| `INTERNET` | Download timetable data; optional route counts. |
| `ACCESS_NETWORK_STATE` | WorkManager waits for a network before background refreshes. |
| `POST_NOTIFICATIONS` | Leave alerts. Requested in context when setting a reminder. |
| `SCHEDULE_EXACT_ALARM` | On-time alerts. Optional: denied means inexact, and the app says so. `USE_EXACT_ALARM` is not used. |
| `RECEIVE_BOOT_COMPLETED` | Re-arm alerts and the widget refresh after a reboot. |

There's no location permission, no maps and no third-party SDKs.

## Lint and CI

ktlint 1.8.0 runs through Spotless (`ktlint_official`, 140 columns,
`@Composable` naming allowed; see `android/.editorconfig`). detekt 1.23.8 runs
with `android/config/detekt.yml`: defaults plus Compose-only relaxations, no
baseline. Android Lint uses `android/lint.xml` with `abortOnError` and
`checkDependencies`. All three report zero issues. CI
(`.github/workflows/android.yml`) runs lint, then tests and screenshot
verification, then the debug APK.

## Verification

### JVM tests

| Suite | Count | Result |
|---|---|---|
| `:core` ScenarioFixtureTest: 29 scenarios × h12/h24, incl. `expect.nextChange` | 58 | pass |
| `:core` DirectionFixtureTest, incl. h12/h24 captions | 11 | pass |
| `:core` CommuteValidationFixtureTest (`validation`) | 5 | pass |
| `:core` ReminderFixtureTest: 7 × h12/h24 | 14 | pass |
| `:core` EstimateFixtureTest: 8 walk + 5 access | 13 | pass |
| `:core` BoardFixtureTest | 5 | pass |
| `:core` EngineExtrasTest: speech, glance, nextTextChange, glanceNextChange, zone name, cachedRange | 7 | pass |
| `:app` ReminderManagerTest (fake alarm scheduler + fake clock) | 17 | pass |
| `:app` SettingsMigrationTest | 7 | pass |
| `:app` TelemetryReporterTest | 3 | pass |
| `:app` TimetableRepositoryTest (fake service on fixture data) | 5 | pass |
| `:app` ModelTest, DeepLinkTest (captions, midnight refresh, commute validation) | 14 | pass |
| `:app` HeadsUpTest (window, commute days, no duplicate of a one-off reminder) | 4 | pass |
| `:app` ScreenshotTest (Roborazzi + Robolectric native graphics, SDK 36) | 9 | pass |

The screenshot goldens in `android/app/src/test/screenshots/` cover the main
screen in light, dark, 24 h, 200 % font and high contrast, plus the medium,
small, dark-medium and picker-preview widgets. They were recorded on macOS
arm64. CI verifies them on Linux with a 1 % pixel tolerance. If font
rasterisation differs there, re-record on CI and commit.

### Emulator (Android 16 / API 36, google_apis arm64, Pixel 7 AVD, America/Los_Angeles)

These were observed with `dumpsys alarm` and `dumpsys notification` on the
debug build in demo mode.

- **Acceptance**: demo at 15:30, where the 4:35 boat is still catchable. Picked
  the 5:20 with 15 min + 5 margin and got exactly one `RTC_WAKEUP` alarm,
  `origWhen=2026-12-07 17:00:00.000 window=0 exactAllowReason=permission`,
  tag `LEAVE_ALERT`. The sheet showed "Boat horn set for 5:00 PM".
- **Permission denied** ("Don't allow"): the sheet said "Notifications are off
  for WhenBoat, so no reminder was set." and no alarm existed.
- **Exact alarms not granted** (default for target 36): an inexact alarm with
  `window=+1h`, and the sheet showed "Alert set for about 5:00 PM…" plus the
  settings link. After `appops set … SCHEDULE_EXACT_ALARM allow`, the
  permission broadcast re-armed it as exact (`window=0`).
- **Duplicate taps** (3×) left one pending alarm and one stored reminder.
- **Direction flip** showed "MORNING · UNTIL 7:30" and left the alarm unchanged.
- **Cancellation** (`whenboat.demo.cancel=T1720`): the alarm was cancelled
  (history `Reason=alarm_cancelled`, nothing pending). The notice "The 5:20 PM
  ferry was cancelled, so its reminder was removed." appeared with "6:05 PM
  ferry" and "7:00 PM ferry" to pick, and was posted on `leave_alerts_quiet`.
  Picking an alternative opened its sheet with the alert at 5:45 PM.
- **Remove reminder**: no alarm left pending.
- **Firing**: re-armed, then set the emulator clock to Mon Dec 7 16:59:45.
  At 17:00 a notification was posted on channel `leave_alerts` with the title
  "Time to leave for the ferry" and the body "Leave now for the 5:20 PM ferry
  from San Francisco to Alameda Seaplane.", and the stored reminder was
  removed. The clock was restored afterwards.
- **Channels**: `leave_alerts` importance 4 with
  `mSound=android.resource://dev.whenboat.app/raw/whenboat_horn`;
  `leave_alerts_quiet` importance 4 with no sound; `heads_up` importance 2.
- **Zone**: with the device in America/New_York the answer adds "Times in
  Pacific Time", so Android's `ZoneId` display name matches the fixture.
- **Captions and other-day details** (2026-12-05, after the spec change):
  demo at Mon 12:00 showed `EVENING · OUTSIDE COMMUTE HOURS`; at Sat 10:00
  it showed "No boats today" with `Next: Mon 7:10 AM ferry · leave by 6:50 AM`.
- **Commute validation**: unticking every day in "Edit commute" showed
  "Pick at least one day" above "Save commute", and the button was disabled
  (uiautomator `enabled=false`).
- **Widget**: pinned from Settings. It showed "Leave 5:00 / 5:20 ferry to
  Alameda Seaplane / DEMO TIMETABLE". Tapping it opened the
  "EVENING · AUTOMATIC" view.

Screenshots are in [`docs/screenshots/android/`](../screenshots/android/):
`main-light`, `main-dark`, `main-24h`, `main-large-font`, `timetable`,
`reminder-sheet-armed`, `widget-home`, `widget-picker-preview`,
`main-outside-commute-hours`, `main-next-another-day`,
`commute-editor-validation`.

### Not verified

- The horn's **audio** (the emulator ran with `-no-audio`). A person needs to
  listen to it on a device.
- Live sync against the real service. It wasn't running during this work.
  Sync is covered by `TimetableRepositoryTest` against a fake API on fixture
  data.
- A real reboot (`BOOT_COMPLETED`) and Doze behaviour. The re-arm logic is
  covered by JVM tests, and `TIME_SET` re-arm was exercised on the emulator.
- Heads-up notifications on a device. Only the scheduling and message logic
  was checked (`HeadsUpTest`). Removing a showing heads-up when a reminder is
  armed was checked only by reading the code.
- The midnight refresh on a device (the instant is covered by the fixtures
  and `ModelTest`). The window-order validation messages were checked only in
  JVM tests; on the emulator only "Pick at least one day" was exercised.
- TalkBack navigation by a person. The merged node text was checked with
  uiautomator.
- Android 10–11 devices. The widget layout picking and the
  `fullBackupContent` path there were checked only in code and with lint.
