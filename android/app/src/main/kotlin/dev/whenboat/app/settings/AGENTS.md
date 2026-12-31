# Settings

What the rider chose, stored as one versioned file that a backup may carry.
The trips the app remembers and the picked trip are in [trips/](../trips/AGENTS.md) and stay out of backups; the Settings screens are in [ui/](../ui/AGENTS.md).
Start with [AppSettings.kt](AppSettings.kt), then [SettingsSerializer.kt](SettingsSerializer.kt), which carries older files forward one version at a time.
The rules are in [android.md](../../../../../../../../../docs/platforms/android.md#settings-persistence-backup).

## Reading and writing

- Read through `Profile.settingsNow()` or `Profile.settingsData`, which follow a terminal the timetable renamed. Use `Profile.settings` only to write. A renamed id is never saved back ([android.md](../../../../../../../../../docs/platforms/android.md#renamed-terminals-retiredreplacedby)).
- A new install is `AppSettings.fresh()`. Plain `AppSettings()` is the shape of a file from before version 7, which the migration reads. A test's rider is `Demo.settings`.
- Read the way of getting to a terminal only through `AppSettings.gettingThereFrom(id)`: each terminal has its own.
- Never a coordinate here.
- `Reset all data` writes `AppSettings.fresh()`, so everything a rider can share goes back to off.

## Changing what is stored

1. Raise `SETTINGS_SCHEMA_VERSION`.
2. Add a step to `SettingsMigrations`.
3. Add a case to `SettingsMigrationTest`.

A migration never moves a leave-by later (`TerminalTime.drove`, `carriedMinutes`).
