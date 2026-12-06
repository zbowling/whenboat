# WhenBoat Android — agent notes

Offline-first "pocket ferry clock". All answers are computed on device by
`:core`; the service (`../service`) only supplies data. Product name: exactly
"WhenBoat".

## Layout
- `core/` pure Kotlin/JVM: contract models (`model/Contract.kt`) and the engine
  (`engine/`: Answer, Board, Direction, Reminder, Estimate, Format, Time,
  GlanceText, Speech). No Android imports.
- `app/` Compose app. `data/` (HTTP, file cache, sync, WorkManager), `settings/`
  (DataStore + schema migrations), `reminders/` (alarms, channels, receivers,
  heads-up), `widget/` (RemoteViews), `telemetry/`, `ui/` (pure models
  `*Model.kt`/`WidgetUiState.kt`, screens), `ui/theme/WhenBoatTheme.kt` (the
  ONLY place for colours, type and shapes; widget colours mirror it in
  `res/values*/colors.xml`).
- `app/src/debug/` demo timetable (built from fixtures copied at build time);
  `app/src/release/` has no demo.
- Fixtures: `../service/fixtures` (read by relative path; never edit them).

## Commands (from `android/`)
```bash
export JAVA_HOME=$(mise where java) ANDROID_HOME=~/Library/Android/sdk
./gradlew spotlessCheck detekt :app:lintDebug          # lint (spotlessApply fixes format)
./gradlew :core:test                                    # golden fixtures
./gradlew :app:testDebugUnitTest :app:verifyRoborazziDebug
./gradlew :app:recordRoborazziDebug                     # re-record goldens (review the PNGs)
./gradlew :app:assembleDebug :app:installDebug
./gradlew resolveAndLockAll --write-locks               # after any dependency change
adb shell am start -n dev.whenboat.app/.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00
```
Demo extras (debug only): `whenboat.demo` true/false, `whenboat.fixedNow`
(RFC 3339), `whenboat.demo.cancel=T1720` (synthetic realtime cancellation).

## Invariants
- Every rider-facing answer/notification string comes from `:core`; don't
  rephrase in UI. Engine changes must keep all fixtures green in h12 and h24.
- Nothing reads the system clock directly: use `Profile.clock` / injected `Clock`.
- No per-second ticking: recompute at `nextTextChange`/`glanceNextChange` only
  (both already include the next terminal-local midnight).
- The route caption is `:core directionCaption` (or `BROWSING_CAPTION`); the
  commute editor shows `validateCommute` messages and can't save until empty.
- The heads-up never duplicates a one-off reminder for the same sailing, and
  every notification tap opens its sailing without entering browsing mode.
- Widgets show absolute leave-by ("Leave 5:00"), never a countdown.
- "Boat horn set for …" only after AlarmManager accepted an exact alarm on an
  enabled horn channel; otherwise show the real state.
- Reminder key `{region}|{serviceDate}|{tripId}|{originId}`; re-arming replaces.
  Delays never move an alert later; cancellations remove + explain.
- Channels `leave_alerts`, `leave_alerts_quiet`, `heads_up` are created once,
  never deleted or recreated.
- Expired/unknown data shows the engine's honest states; never fabricate.
- No location permission, no third-party SDKs, no analytics beyond the opt-out
  route counter (`telemetry/`).
- Versions: `gradle/libs.versions.toml` (pinned) + `*/gradle.lockfile`.
  compileSdk/targetSdk 36 caps Compose BOM at 2026.06.01 (see catalog note).
- Settings schema changes: bump `SETTINGS_SCHEMA_VERSION`, add a step in
  `SettingsMigrations`, add a case to `SettingsMigrationTest`.

## More
`README.md` (setup), `../docs/platforms/android.md` (architecture, verification).
