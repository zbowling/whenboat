# Android

Kotlin + Jetpack Compose (Material 3 restyled with the calm v3 "Sky panel"
tokens from [`docs/design/`](../design/README.md)), minSdk 29, compile/target
SDK 36. Application id `com.whenboat.app` (the Kotlin namespace stays
`dev.whenboat.app`). Code: [`android/`](../../android/). Commands:
[`android/README.md`](../../android/README.md).

## Architecture

| Module | Contents |
|---|---|
| `:core` (Kotlin/JVM) | Contract models (kotlinx.serialization, field-for-field with `service/contracts/openapi.yaml`); the leave-time engine: `computeAnswer`, `nextTextChange`, `chooseDirection`, `directionCaption`, `validateCommute`, `planReminder`, `walkEstimate`/`accessTotal`, `buildBoard`/`cachedRange`, plus `glanceText`/`glanceNextChange` (widgets, tile), `liveUpdateText`/`liveUpdateStartsAt` (the live countdown) and `spokenAnswer` (TalkBack). Instants via `java.time`; display strings are built by hand so they match the web and Apple ports byte for byte. |
| `:app` | Compose UI, data sync, reminders and the live countdown, widget, Quick Settings tile, app shortcuts, telemetry. |

`AppGraph` wires everything by hand (no DI framework). A **profile** bundles a
timetable source, a settings store, a reminder store and a clock. The live
profile uses the service cache and the system clock. The debug-only demo
profile uses a synthetic timetable and a pinned clock, with its own stores, so
demo data never touches real settings or reminders.

Screens are stateless composables fed by pure models (`MainModel.kt`,
`TimetableModel.kt`, `WidgetUiState.kt`, `RouteModel.kt`) computed from one
`UiInputs` value. The JVM tests and the widget use the same models. All
colours (light, dark and both increased-contrast sets, named exactly as in
`tokens.md`: `bg`, `panel`, `ink`, `ink2`, `blue`, `rule`), type roles and
geometry live in `ui/theme/WhenBoatTheme.kt`. The widget's colour resources
(`res/values*/colors.xml`) mirror those tokens.

### Calm v3 on Android

- **Type:** Arimo (Helvetica/Arial metrics, SIL OFL 1.1) is bundled as one
  variable font in `res/font/` and used for every role, including Material
  components. The number is 96 sp (84 at ≤ 360 dp), capped at 132 dp; other
  headlines are 40 sp, capped at 64 dp; route labels stop growing at 20 dp; the
  wordmark is a fixed 17 dp. On API 34+ Android's own non-linear font scaling
  already keeps the number near 100 dp at 200 %.
- **Main screen:** masthead (mark + `WhenBoat` + gear), the route with the
  dashed ferry line (hollow FROM dot, filled TO dot) and the flip button on a
  `panel` circle, the sky answer panel (lead, number + unit, detail with a
  `blue` middle dot, next, ⓘ notes, zone note, the remind action, then the wave
  with the boat at its foot), notices under the panel, up to three rows, `Full
  timetable` and the footnote. The engine's `Leave in 12 min` is laid out as
  lead + number + unit by `countdown()`, which only splits the text and must
  rejoin to it exactly; any other headline is one line.
- **Accessibility sizes:** from a system font scale of 1.5 the answer panel
  moves directly under the masthead, before the route. Nothing truncates:
  names wrap, a number never leaves its unit, the detail's middle dot stays
  with the part before it.
- **Timetable:** title, `San Francisco → Alameda Seaplane`, then one section
  per service date (`TODAY · MON DEC 7`, a heading) with plain rows. Rows say
  `past leave time`, `cancelled` (struck through), `skips this stop`, `no
  boarding here` or `no drop-off at …` in words. No date chips.
- **Reminder sheet:** grouped sections (Route and ferry, Your timing with
  steppers and the sound), the `panel` alert block (`ALERT AT`, `5:00 PM`, the
  engine summary), the outcome line with a filled bell only after the OS
  accepted the alarm, and the filled `blue` button `Set leave alert` /
  `Update leave alert`.
- **Settings:** Commutes, Leave alerts, Display, Privacy, About, Reset (and
  Debug in debug builds), as plain Material 3 rows tinted `blue`.
- **The boat:** `Mark` recolours the generated `whenboat_mark.xml` at the use
  site (hull `ink`, speed dash `blue`). The widget can't recolour a drawable
  per path, so `:app:themedWidgetMark` derives `widget_mark.xml` from the same
  generated file at build time with `@color/ink` / `@color/blue`, and the brand
  asset stays single-sourced.

The main screen doesn't tick. The ViewModel computes the answer, then sleeps
until the earliest of `nextTextChange(answer)`, the next automatic direction
change or the manual-override expiry, and recomputes once.
`nextTextChange` already includes the next terminal-local midnight, so
`No more boats today` turns into the morning's first `Leave …` and
`tomorrow` labels move on without new data.
When the answer moves to a different sailing it cross-fades over 200 ms, or
switches instantly when `ANIMATOR_DURATION_SCALE` is 0.

## Offline sync

### Bundled snapshot

Every build ships the real SF Bay Ferry timetable in
`assets/timetable/sfbay-snapshot.deflate` (built by `make bundle-timetable`
from the live feed: raw DEFLATE of `{apiVersion, region, generatedAt,
manifest, terminals, days}`, where the manifest, catalog and day files are
exactly what `/v1` serves for that version; sidecar `sfbay-snapshot.json`).
`BundledTimetable` streams it through `Inflater(nowrap = true)` and
`android.util.JsonReader`, so only the manifest, the catalog and the kept day
files are ever in memory, and it stops after the manifest when nothing is
needed. `TimetableRepository.installBundled()` runs at app start (and at the
start of every sync):

- nothing cached, or the bundle's `publishedAt` is newer than the cached
  manifest's (another version): install it like a sync would, catalog and
  yesterday … today + 13 first, then the manifest (no ETag), then prune;
- the same version: copy over only the missing days of that window, so a
  phone that stays offline rolls forward through the bundle's coverage;
- a newer version from the service: leave the cache alone.

Until that first check finishes the UI says `Getting the timetable…`. The
bundled manifest has `realtime.supported: false`; realtime status comes from
the live manifest after the first successful sync.

### From the service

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
shows **Timetable expired**, not "No boats today". With no data at all (which
the bundled snapshot makes rare) it shows "No timetable yet" and `Try again`.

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
| `leave_countdown` | Leave countdown | DEFAULT | none, no vibration, no badge; the ongoing countdown (DEFAULT keeps its status-bar icon and its eligibility for promotion) |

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

`LeaveWidgetProvider` is a RemoteViews widget in the calm v3 style: one sky
panel (`panel`, system corner radius), no border.

- **Small (default 2×2):** `Leave` (15 sp `ink2`), `5:00` (52 sp bold `ink`),
  `5:20 ferry` (15 sp medium), `to Alameda Seaplane` (13 sp `ink2`, 2 lines),
  and the wave along the bottom edge with the boat on its second crest. The
  boat is dropped below 120 dp of width. `Demo timetable` sits at the end of
  the `Leave` line when the data is synthetic.
- **Medium (≥ 250 dp wide):** the same stack on the left; on the right FROM/TO
  in the route style (hollow and filled dots joined by the dashed line, short
  names, `EVENING · FROM`) and the engine's next line (`Next option: leave
  5:45`).
- Other states (`No more boats today`, `Timetable expired`, `Set up your
  commute`, `No timetable yet`) show the headline at 24 sp over its detail.

The widget text is the engine's glance text (`Leave 5:00`, `5:20 ferry to
Alameda Seaplane`) split only for layout; `leaveParts`/`ferryParts` must
rejoin to it exactly. It never shows a countdown. On Android 12+ it uses
responsive `RemoteViews(Map<SizeF, RemoteViews>)` (narrow, small, medium); on
10–11 it picks a layout from the widget options. `updatePeriodMillis="0"`:
the widget redraws on data changes and once at the earliest of
`glanceNextChange` (the next terminal-local midnight, or just after the
leave-by passes), the next direction change or the override expiry, via a
non-waking `AlarmManager.RTC` alarm. It never polls.

A tap opens `whenboat://board?from&to&commute`, which shows the automatic
commute view when it still matches. Android 12+ uses `res/layout/widget_preview.xml`
(the small layout with example values) in the picker; 10–11 use
`widget_preview_image`. Settings → "Add the widget to your home screen" uses
`requestPinAppWidget`.

## Shortcuts, Quick Settings tile and live countdown

The Android extras from [`surfaces.md`](../design/surfaces.md). None of them
names the app: each shows the mark and the engine's text.

### App shortcuts

`res/xml/shortcuts.xml` declares three **static** shortcuts, so the launcher's
long-press menu and the Google assistant have them from install, before the
app has ever run:

| Id | Label (long / short) | Opens |
|---|---|---|
| `evening` | Evening commute / Evening | the default commute in the evening direction |
| `morning` | Morning commute / Morning | the default commute in the morning direction |
| `remind_next` | Remind me for the next boat / Remind me | the reminder sheet for the boat the main screen answers with |

- **Commute shortcuts** do exactly what the flip button does
  (`withDirection` in `RouteModel.kt`): asking for the automatic direction
  clears a manual flip, asking for the other one flips until the next window
  end (`MORNING · UNTIL 7:30`). With no commute they open the commute setup.
- **Remind me** opens the sheet over the main screen; nothing is armed until
  the rider taps `Set leave alert`. With no boat to catch, the main screen's
  honest answer is all that shows. A cold start waits for the bundled
  timetable and reads the stores, so the sheet is pre-filled with the
  commute's minutes, not defaults.
- **Assistant:** the same file declares the `actions.intent.OPEN_APP_FEATURE`
  capability, with each shortcut's names (`res/values/strings.xml`
  `shortcut_*_names`) as inline inventory: "Hey Google, open evening commute
  on WhenBoat". The assistant starts `MainActivity` with a `feature` extra
  that `Shortcuts.linkForFeature` maps back to the shortcut's link, by id or
  name in any case.
- Shortcut intents are explicit and use `whenboat://commute/{evening|morning}`
  and `whenboat://remind[?sailing=…]`. Those hosts aren't in the manifest's
  intent filter, so a browser can't open them.
- `targetPackage` in `shortcuts.xml` must equal the application id; resource
  files can't use manifest placeholders, so `GlanceSurfacesTest` fails if
  `whenboat.applicationId` changes without it.
- **Dynamic shortcuts:** none are published. The three must be static for the
  assistant and the launcher to see them from install, and Android refuses a
  dynamic shortcut with a static one's id, so a dynamic copy would show twice.
  Handing dynamic shortcuts to Google's assistant needs
  `androidx.core:core-google-shortcuts`, which pulls in Firebase App Indexing
  (a third-party SDK, so ruled out). Instead the app calls
  `ShortcutManagerCompat.reportShortcutUsed` when the rider does the same
  thing in the app (the flip button, the panel's `Remind me to leave`), which
  is what launchers rank shortcuts by.
- Icons are adaptive icons on `panel`: the themed boat (`widget_mark`, from
  the brand file) for the commutes, the filled `blue` bell for Remind me.

### Quick Settings tile

`tile/LeaveTileService.kt`, a non-active tile named "Leave time" in the tile
editor, with the mark (`ic_stat_whenboat`) as its icon.

- **Label** `Leave 5:00`, **subtitle** `5:20 ferry`: the widget's glance text
  (`tileUiState` in `WidgetUiState.kt`, from `widgetUiState`), so it never
  counts down. Other states show the engine's headline and detail (`No more
  boats today`, `Set up your commute`).
- It's computed from local data when the panel opens, and follows the stores
  while it listens, so setting or removing an alert from the sheet it opened
  shows at once. Nothing polls.
- **Active** (accent) only while a leave alert is set for that sailing, with
  the state description "Reminder set for 5:00 PM"; inactive otherwise.
  TalkBack reads the engine's full glance text (`Leave 5:00. 5:20 ferry to
  Alameda Seaplane`).
- **Tap** opens the reminder sheet for exactly the sailing the tile showed
  (`whenboat://remind?sailing={id}`), over the main screen; with no sailing it
  opens the app. On a locked phone it unlocks first. Android 14+ uses the
  `PendingIntent` form of `startActivityAndCollapse`.
- Demo data puts `Demo` first in the subtitle (`Demo · 5:20 ferry`) so a
  narrow tile can't cut the marker off.
- Android 16 QPR2 adds small tiles that show only the icon; a rider resizes
  the tile to see its label.

### Live countdown (Live Update)

`reminders/LiveUpdate.kt`. While a leave alert is set, one ongoing, silent
notification on the `leave_countdown` channel:

- **Title** `Leave by 5:00 · 5:20 ferry`, **text** `San Francisco → Alameda
  Seaplane` (`:core liveUpdateText`, the Lock Screen layout of the iOS Live
  Activity), and a **system chronometer counting down to leave-by**
  (`setUsesChronometer` + `setChronometerCountDown`, `when` = leave-by). The
  app never redraws it per minute.
- **Android 16:** `ProgressStyle` draws the route line in the design's style:
  hollow FROM dot, filled TO dot, a `blue` segment, and the boat
  (`widget_mark`) waiting at the start. It's the route, not a timer, so it
  never claims progress it can't update. The notification asks to be promoted
  (`setRequestPromotedOngoing`, `POST_PROMOTED_NOTIFICATIONS`). Where Android
  promotes it, the status bar shows a chip with the mark and the countdown,
  never the app name, and it sits at the top of the shade and on the Lock
  Screen.
- **Android 10–15:** the same ongoing notification and chronometer without
  the style.
- **Starts** when the alert is set, or 3 hours before leave-by for a later
  alert (`liveUpdateStartsAt`, the horizon after which the headline stops
  counting down), via a non-waking, inexact `AlarmManager.RTC` alarm. Only the
  soonest alert gets a countdown.
- **Ends** at departure (`setTimeoutAfter`), when the rider removes the alert,
  on Reset, and when the horn alert or a cancellation notice takes its place.
  Those reuse the reminder's notification id, so the rider sees one
  notification at a time: at leave-by `Time to leave for the ferry` replaces
  the countdown, and a cancelled sailing's `Reminder removed` notice replaces
  it. Refreshes only ever remove notifications on the `leave_countdown`
  channel, so they never remove the alert or the notice.
- It's refreshed through `AppGraph.afterDataChange` (data, settings, boot,
  clock and package updates), after an alert is set or removed, and after each
  alert fires (so the next alert's countdown can start).
- Tapping it opens that sailing (`whenboat://sailing/{id}`), like the alert.
- The demo's clock is pinned, so the chronometer's target is shifted onto the
  device clock (`AppGraph.refreshLiveUpdate`). Its subtext is `Demo timetable`.
- Riders can turn it off per app (Android's Live Updates switch) or silence the
  channel; Settings → Leave alerts links to "Leave countdown in notifications".

### AppFunctions: follow-up

Not implemented. `androidx.appfunctions` (with `appfunctions-compiler`, a KSP
processor) reached a stable **1.0.0 on 2026-11-18**, but every release, from
1.0.0-alpha13 through 1.0.0 and 1.1.0-alpha01, declares `minCompileSdk=37` and
`minAndroidGradlePluginVersion=9.1.0` in its AAR metadata. This project builds
with compileSdk 36 (see the note in `gradle/libs.versions.toml`: Compose BOM
2026.08+, core 1.19+ and lifecycle 2.11+ also need 37, so they move together),
and only `platforms;android-36` is installed. Adopting it means:

1. Raise compileSdk to 37 together with the libraries in that catalog note,
   install `platforms;android-37.0`, and re-record the screenshot goldens.
2. Add the KSP plugin and `androidx.appfunctions:appfunctions` +
   `appfunctions-compiler` 1.0.0. They bring Guava, `kotlinx-coroutines-guava`
   and AppSearch 1.1.0; check the APK size and update the privacy inventory.
3. Expose read-only functions only, such as "when should I leave for my
   ferry?" answered with the engine's text (like the iOS `WhenToLeaveIntent`).
   Setting an alert stays a tap in the app, because the honesty rules need the
   OS's answer shown to the rider.

Callers are system agents (Gemini) on Android 16+, through
`android.app.appfunctions`, which compileSdk 36 already has.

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
- `whenboat://commute/{evening|morning}` and `whenboat://remind[?sailing={id}]`:
  shortcuts and the tile only, in explicit intents (not in the intent filter).
- `https://whenboat.com/board?…` and `/sailing/{id}` with `autoVerify`. The
  host comes from `whenboat.webHost` in `gradle.properties`. `whenboat.app`
  redirects to `whenboat.com` (configured by the owner in Cloudflare). The
  owner must publish `https://whenboat.com/.well-known/assetlinks.json` with
  the release certificate for `com.whenboat.app` for verification.

Release builds use `https://api.whenboat.com`; debug builds use
`http://10.0.2.2:8787` (cleartext allowed only for the emulator host in the
debug network security config).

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
  option: leave at 5:45 PM.", and it's a polite live region. The remind
  action is a separate button.
- The route is one node: "Evening, automatic. From San Francisco Ferry
  Building to Alameda Seaplane Lagoon Ferry Terminal". Rows read "5:20 PM
  ferry, leave by 5:00 PM, reminder set for 5:00 PM". Timetable section
  headers are headings. Icon buttons are labelled Settings, Switch direction,
  Dismiss.
- Text scales with the system, within the caps in `tokens.md`. From font
  scale 1.5 the answer panel comes first. Headlines shrink only as far as
  needed for their longest word to fit (28 sp floor); the number shrinks with
  its unit and then wraps between quantities, never between a number and its
  unit.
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
| `RECEIVE_BOOT_COMPLETED` | Re-arm alerts, the widget refresh and the countdown after a reboot. |
| `POST_PROMOTED_NOTIFICATIONS` | Android 16+: lets the leave countdown show as a Live Update (status-bar chip). A normal permission granted at install; riders can switch Live Updates off per app. |

There's no location permission, no maps and no third-party SDKs.

## Platform differences

- **Widget font.** The Pixel Launcher (API 36 emulator) renders RemoteViews
  text in the system sans-serif: app font resources (`@font/arimo`, also the
  TTF referenced directly) aren't applied in the launcher process. The widget
  layouts still name Arimo, so a host that honours it uses it; the Roborazzi
  goldens inflate the layouts in-process and therefore show Arimo. Everything
  else (colours, sizes, the wave and the themed boat) matches.
- **Route caption.** The design study shows `EVENING · FROM`; Android shows
  the engine's caption verbatim plus `FROM`, i.e. `EVENING · AUTOMATIC ·
  FROM` (and `MORNING · UNTIL 7:30 · FROM`, `BROWSING · FROM`). Shortening it
  needs a spec + fixture change in `service/fixtures/direction/`.
- **Number at 200 %.** Android 14+ scales large text non-linearly, so the
  96 sp number stays near 100 dp instead of reaching the 132 dp cap.
- **Live countdown vs the iOS Live Activity.** After leave-by iOS keeps the
  activity as `Time to leave` until departure; on Android the horn alert
  (`Time to leave for the ferry`) takes the countdown's place at leave-by. A
  cancellation shows the existing `Reminder removed` notice in its place
  instead of `5:20 ferry cancelled` for 10 minutes. Either way the rider sees
  one notification, and nothing waits for a push server.
- **Live Update promotion** needs Android 16 QPR2 (API 36.1): there the
  countdown gets the `PROMOTED_ONGOING` flag and the status-bar chip. Android
  16.0 (API 36.0, build BE2A) draws the same `ProgressStyle` notification but
  doesn't promote it. With exact alarms denied, the horn can be a few minutes
  late, and the chronometer runs past zero until it arrives.
- **Shortcut labels.** The Pixel launcher (API 36.1 emulator) cuts `Morning
  commute` to `Morning commu…` in the long-press menu: it measures the long
  label before laying out its add-to-home button. `Evening commute` and
  `Remind me` fit. The short labels (`Morning`, `Evening`, `Remind me`) are used
  wherever a launcher does fall back.
- **Tile size.** Android 16 QPR2 adds a new tile as a small, icon-only tile;
  the label shows once the rider makes it large. Earlier versions always show
  the label and subtitle.

## Lint and CI

ktlint 1.8.0 runs through Spotless (`ktlint_official`, 140 columns,
`@Composable` naming allowed; see `android/.editorconfig`). detekt 1.23.8 runs
with `android/config/detekt.yml`: defaults plus Compose-only relaxations, no
baseline. Android Lint uses `android/lint.xml` with `abortOnError` and
`checkDependencies`. ktlint and detekt report no issues; Android Lint reports
no errors and 18 warnings, all in the widget layouts, `widget_wave.xml` and
unused strings (`browsing`, `arrives`) and the `rule` colour. CI
(`.github/workflows/android.yml`) runs lint, then tests and screenshot
verification, then the debug APK.

## Verification

Last run 2026-12-06 on macOS arm64 with
`.agents/skills/whenboat-verify/scripts/verify.sh android` (spotless/ktlint +
detekt, `:core:test`, `:app:testDebugUnitTest` + `:app:verifyRoborazziDebug`,
Android Lint, debug APK: all ok).

### JVM tests

| Suite | Count | Result |
|---|---|---|
| `:core` ScenarioFixtureTest: 29 scenarios × h12/h24, incl. `expect.nextChange` | 58 | pass |
| `:core` DirectionFixtureTest, incl. h12/h24 captions | 11 | pass |
| `:core` CommuteValidationFixtureTest (`validation`) | 5 | pass |
| `:core` ReminderFixtureTest: 7 × h12/h24 | 14 | pass |
| `:core` EstimateFixtureTest: 8 walk + 5 access | 13 | pass |
| `:core` BoardFixtureTest | 5 | pass |
| `:core` EngineExtrasTest: speech, glance, live countdown text and start, nextTextChange, glanceNextChange, zone name, cachedRange | 8 | pass |
| `:app` ReminderManagerTest (fake alarm scheduler + fake clock) | 17 | pass |
| `:app` SettingsMigrationTest | 7 | pass |
| `:app` TelemetryReporterTest | 3 | pass |
| `:app` TimetableRepositoryTest (fake service on fixture data) | 5 | pass |
| `:app` BundledTimetableTest (the real committed snapshot: raw DEFLATE matches the sidecar, first launch offline, offline roll-forward, newer cache kept / older replaced, early stop) | 6 | pass |
| `:app` ModelTest, DeepLinkTest (captions, countdown and widget splits rejoin to the engine text, timetable sections, midnight refresh, commute validation) | 17 | pass |
| `:app` HeadsUpTest (window, commute days, no duplicate of a one-off reminder) | 4 | pass |
| `:app` GlanceSurfacesTest (tile text, armed state and empty states; shortcut links, assistant feature names, the commute flip, `shortcuts.xml` package and names; the countdown's start horizon, its notification fields under Robolectric, the horn replacing it, removal, no permission) | 11 | pass |
| `:app` ScreenshotTest (Roborazzi + Robolectric native graphics, SDK 36) | 16 | pass |

The screenshot goldens in `android/app/src/test/screenshots/` were
re-recorded for calm v3 on purpose. They cover the main screen in light, dark,
24 h, 200 % font, high contrast (light and dark) and at 360 dp, the timetable
(light, dark), the armed reminder sheet (light, dark), and the small, medium,
dark and picker-preview widgets. They were recorded on macOS arm64. CI
verifies them on Linux with a 1 % pixel tolerance. If font rasterisation
differs there, re-record on CI and commit.

### Emulator (Android 16 / API 36, google_apis arm64, AVD `whenboat-api36`, America/Los_Angeles)

Observed on the debug build (`com.whenboat.app`) in demo mode at the fixed
instant (Mon 2026-12-07 16:48 PT) unless noted, with `uiautomator`,
`dumpsys alarm` and `dumpsys appwidget`.

- **Bundled snapshot:** a fresh install with no service running wrote
  `manifest.json`, `terminals.json` and 15 day files of
  `sb-2026-12-04-dbd47722` (yesterday … today + 13) to `files/timetable/` at
  first launch.
- **Main screen:** matches the v3 studies in light and dark; the merged
  TalkBack text is "Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM
  ferry. Next option: leave at 5:45 PM." and the route reads "Evening,
  automatic. From San Francisco Ferry Building to Alameda Seaplane Lagoon
  Ferry Terminal". 24-hour system clock: `Leave work by 17:00 · 17:20 ferry`.
  Font scale 2.0: the answer panel comes first, nothing truncates.
- **Reminder:** from the panel's `Remind me to leave`, `Set leave alert` gave
  one `RTC_WAKEUP` alarm `origWhen=2026-12-07 17:00:00.000 window=0
  exactAllowReason=permission`, tag `dev.whenboat.app.action.LEAVE_ALERT`,
  and the sheet showed the filled bell with "Boat horn set for 5:00 PM";
  the panel then showed `Reminder set · 5:00 PM` and the 5:20 row a bell.
  (Notification and exact-alarm permissions were granted with `pm grant` /
  `appops` for this run.)
- **Other states:** Mon 12:00 shows `EVENING · OUTSIDE COMMUTE HOURS · FROM`;
  Sat 10:00 shows `No boats today` with `Next: Mon 7:10 AM ferry · leave by
  6:50 AM`. Unticking every day in "Edit commute" shows ⓘ "Pick at least one
  day" and disables "Save commute".
- **Widget:** pinned from Settings (the picker shows the 2×2 small preview),
  then resized to 4×2: `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane`,
  `Demo timetable`, the route with `EVENING · FROM`, `Next option: leave 5:45`,
  the wave and the themed boat, in light and dark. Its text renders in the
  system sans-serif (see Platform differences).

### Emulator: shortcuts, tile and live countdown

Run 2026-12-06 on two AVDs, both google_apis arm64 in America/Los_Angeles, in
demo mode at Mon 16:48 PT unless noted: `whenboat-api361` (Android 16 QPR2,
API 36.1, build BE4B.251210.005, Pixel launcher) and `whenboat-api36` (API
36.0, BE2A.250530.026.F3).

- **Shortcuts (36.1):** `cmd shortcut get-shortcuts` lists `evening`,
  `morning`, `remind_next` as manifest shortcuts with the adaptive icons. Long
  press in the launcher shows `Evening commute`, `Morning commu…` (see
  Platform differences) and `Remind me`. Tapping `Remind me` opened the sheet
  for the 5:20 with walk 15 + margin 5 and `ALERT AT 5:00 PM`. The assistant's
  intent (`--es feature "Morning commute"`) showed `MORNING · UNTIL 7:30`; the
  evening shortcut's intent then cleared the flip (`Evening, automatic`).
- **Live countdown (36.1):** `Set leave alert` posted one notification on
  `leave_countdown`, flags `ONGOING_EVENT|ONLY_ALERT_ONCE|PROMOTED_ONGOING|SILENT`,
  title `Leave by 5:00 · 5:20 ferry`, text `San Francisco → Alameda Seaplane`,
  subtext `Demo timetable`, `ProgressStyle`, timeout `PT32M`. The status bar
  showed the chip with the mark and a countdown (`11:47`), and no app name, in
  light and dark. `Remove reminder` removed the alarm and the notification.
- **Horn replaces it (36.1):** with the clock set to 16:59:40, at 17:00:01 the
  same id held `Time to leave for the ferry` on `leave_alerts` and the
  countdown and chip were gone.
- **Cancellation replaces it (36.1):** armed at 15:30, then
  `whenboat.demo.cancel=T1720`: the same id held `Reminder removed` / "The
  5:20 PM ferry was cancelled, so its reminder was removed." on
  `leave_alerts_quiet`.
- **Android 16.0:** the same notification with `ProgressStyle`, not promoted
  (no `PROMOTED_ONGOING`, no chip). It was re-posted after an app update
  (`MY_PACKAGE_REPLACED`).
- **Tile:** added with `cmd statusbar add-tile`. On 16.0 it reads `Leave 5:00`
  / `Demo · 5:20 f…` (marquee), inactive; tapping it opened the sheet for the
  5:20; after `Set leave alert` it turned active at once with the state
  description "Reminder set for 5:00 PM". On 36.1 the new tile is small and
  shows only the mark (active while armed); `dumpsys` shows the same label,
  subtitle, content description and state.

Earlier runs on the same AVD (before calm v3, unchanged logic) also covered
permission denied, inexact alarms, duplicate taps, the synthetic cancellation
notice, firing at 17:00 on `leave_alerts`, channels and a non-Pacific device
zone; see git history for that log.

Screenshots are in [`docs/screenshots/android/`](../screenshots/android/):
`main-light`, `main-dark`, `main-24h`, `main-large-font`,
`main-large-font-scrolled`, `timetable`, `reminder-sheet`,
`reminder-sheet-armed`, `widget-home`, `widget-home-dark`,
`widget-picker-preview`, `main-outside-commute-hours`,
`main-next-another-day`, `commute-editor-validation`, and for the extras
`shortcuts`, `live-update`, `live-update-dark`, `live-update-chip`,
`live-update-chip-dark`, `live-update-replaced-by-alert`,
`quick-settings-tile`, `quick-settings-tile-armed`,
`quick-settings-tile-icon-only`.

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
- Android 10–11 devices. The widget layout picking, the inset wave (no
  corner clipping before 12) and the `fullBackupContent` path there were
  checked only in code and with lint.
- The countdown on Android 10–15 (no `ProgressStyle`) and on hardware,
  including the Lock Screen (the emulators had no lock screen set) and the
  chip on a real Pixel. Only the 36.0 and 36.1 emulators were used.
- The assistant. "Hey Google, open evening commute on WhenBoat" needs the app
  installed from Google Play with its `shortcuts.xml` capability processed;
  only the intent the assistant sends (the `feature` extra) was exercised.
- The 3-hour start alarm firing on a device (the timing is covered by
  `GlanceSurfacesTest`), and the tile's unlock-then-open path on a locked
  phone.
- The release build against `https://api.whenboat.com` and App Links on
  `whenboat.com` (needs the deployed API and `assetlinks.json`). The first
  sync after the bundle installs was checked only against the fake service.
- Increased contrast and RTL on a device: covered by the Roborazzi goldens
  (high contrast) and by start/end layout code only.
