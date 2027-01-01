# Settings

What the rider chose, stored as one versioned file that a backup may carry.
The trips the app remembers and the picked trip are in [trips/](../trips/AGENTS.md) and stay out of backups; the Settings screens are in [ui/](../ui/AGENTS.md).
Start with [AppSettings.kt](AppSettings.kt), then [SettingsSerializer.kt](SettingsSerializer.kt), which carries older files forward one version at a time.
The rules are in [android.md](../../../../../../../../../docs/platforms/android.md#settings-persistence-backup).

## Reading and writing

- Read through `Profile.settingsNow()` or `Profile.settingsData`, which follow a terminal the timetable renamed. Use `Profile.settings` only to write. A renamed id is never saved back ([android.md](../../../../../../../../../docs/platforms/android.md#renamed-terminals-retiredreplacedby)).
- A new install is `AppSettings.fresh()`, with the product's own `Arrive early`. A test's rider is `Demo.settings`.
- What a version before 7 stored is `LegacySettings`, which only the migration reads. Nothing writes it, and a file that still holds its keys loses them at the next start ([android.md](../../../../../../../../../docs/platforms/android.md#the-commute-model-trips-pace-memory)).
- Read the way of getting to a terminal only through `AppSettings.gettingThereFrom(id)`: each terminal has its own.
- Never a coordinate here.
- `Reset all data` writes `AppSettings.fresh()`, so everything a rider can share goes back to off.

## Changing what is stored

1. Raise `SETTINGS_SCHEMA_VERSION`.
2. Add a step to `SettingsMigrations`.
3. Add a case to `SettingsMigrationTest`, and one to `OldSettingsTest` when the step deletes something.

A migration never moves a leave-by later (`TerminalTime.drove`, `carriedMinutes`).

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [The commute model: where you are, where you're going and your time to the terminal](../../../../../../../../../docs/domain/commute-model.md)

- [AppSettings.kt](AppSettings.kt): The rider's settings, stored as JSON in DataStore with an explicit schema version
- [LegacySettings.kt](LegacySettings.kt): The settings of versions before the commute model, as the migration reads them: saved commutes, the browsed route and Woodstock's minutes to each dock
- [RetiredTerminals.kt](RetiredTerminals.kt): Saved terminal ids follow the feed's renames
- [SettingsSerializer.kt](SettingsSerializer.kt): Settings persistence with explicit schema versions
- [TripMigration.kt](TripMigration.kt): From commutes to the commute model

### [Android](../../../../../../../../../docs/platforms/android.md)

- [SettingsStore.kt](SettingsStore.kt): Reads, changes and resets the rider's saved settings

<!-- /files -->
