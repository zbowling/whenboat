# Where each concern lives

Paths are relative to the repo root. Kotlin packages are abbreviated:
`core/…` means `android/core/src/main/kotlin/dev/whenboat/core/`, and
`app/…` means `android/app/src/main/kotlin/dev/whenboat/app/`. If a path has
moved, search for the type name. Keep this table current when you move
things.

| Concern | Spec / guard | Swift (apple/) | Kotlin (android/) | TypeScript (web/) | Service |
|---|---|---|---|---|---|
| Leave-time answer, strings | `docs/domain/leave-time.md`, `service/fixtures/scenarios/` | `WhenBoatKit/Sources/WhenBoatKit/Engine.swift` | `core/…/engine/Answer.kt` | `src/lib/engine/answer.ts` | — |
| Time and formatting | scenarios (h12/h24, DST, zones) | `WhenBoatKit/…/Time.swift` | `core/…/engine/` (time helpers) | `src/lib/engine/time.ts` | `src/lib/gtfs/` (GTFS time expansion) |
| Direction / commute windows | `service/fixtures/direction/` | `WhenBoatKit/…/Direction.swift` | `core/…/engine/Direction.kt` | `src/lib/engine/direction.ts` | — |
| Reminder planning (key, fireAt, text), `reconcile` (incl. a renamed trip's `rekey`) and `deliver` | `service/fixtures/reminders/` (`cases`, `reconcile`, `deliver`) | `WhenBoatKit/…/Reminders.swift` (`ReminderPlanner.plan`, `.reconcile`, `.deliver`) | `core/…/engine/Reminder.kt` (`planReminder`, `reconcile`, `deliver`) | `src/lib/engine/reminder.ts` (`planReminder`, `reconcile`, `deliver`, `sameSailing`) | — |
| Labels: a date with nothing to list, an offered sailing, another day's row | `service/fixtures/labels/` (`dateLines`, `alternatives`, `rowDays`) | `WhenBoatKit/…/Labels.swift` (`Labels.dateLine`, `.alternative`, `.rowDay`) | `core/…/engine/Labels.kt` (`dateLine`, `alternativeLabel`, `rowDay`) | `src/lib/engine/labels.ts` (`dateLine`, `alternativeLabel`, `rowDay`) | — |
| Siri, Shortcuts, Spotlight: the route line, spoken answers (`IntentDialog(full:supporting:)`), next ferries heard, the one-terminal rule, reminder confirmation with the route, cancelling an alert, the sailing entity, failure messages, Woodstock's next shuttle | `docs/domain/siri.md`, `service/fixtures/siri/` | `WhenBoatKit/…/Voice.swift` (`Voice.answer`, `.nextFerries`, `.terminalChoice`, `.reminded`, `.cancelChoice`, `.sailingEntity`, `.shuttle`), `Labels.routeLine` | `core/…/engine/Voice.kt` (`Voice.answerDialog`, `.nextFerriesDialog`, …), `Labels.kt` `routeLine` | `src/lib/engine/voice.ts` (`answerDialog`, `nextFerriesDialog`, …), `labels.ts` `routeLine` | — |
| Connections: which ferry a shuttle row is for (timetable label, heard text, the note) | `docs/domain/connections.md`, `service/fixtures/connections/` | `WhenBoatKit/…/Connections.swift` (`Connections.rows`, `.text`, `.note`) | `core/…/engine/Connections.kt` (`connections`, `connectionText`, `CONNECTIONS_NOTE`) | `src/lib/engine/connections.ts` (`connections`, `connectionText`, `CONNECTIONS_NOTE`) | rule not in `src/regions/sfbay.ts` or the catalog yet |
| Walking / drive estimates | `service/fixtures/estimates/` | `WhenBoatKit/…/Estimates.swift` | `core/…/engine/Estimate.kt` | `src/lib/engine/estimate.ts` | — |
| Offline board builder | `service/fixtures/boards/` | `WhenBoatKit/…/BoardBuilder.swift` | `core/…/engine/Board.kt` | `src/lib/engine/board.ts` | `src/lib/board.ts` (`/departures`) |
| Several operators: pair operators, per-pair coverage, carried-forward dates, realtime per operator, operator words, location estimates only to the right gates | `docs/domain/leave-time.md` "Several operators", `service/fixtures/operators/` | `WhenBoatKit/…/BoardBuilder.swift` (`pairOperators`, `locationApplies`, `operatorAlerts`), `Labels.swift` (`operatorWords`, `operatorLine`) | `core/…/engine/Board.kt`, `Labels.kt` (same names) | `src/lib/engine/board.ts`, `labels.ts` (same names) | `src/lib/board.ts` |
| GTFS import, incl. stay-aboard through trips and their realtime fan-out | `docs/data-pipeline.md`, `service/fixtures/stay-aboard/` | — (through trips arrive as ordinary day-file trips) | — | — | `src/lib/gtfs/import.ts`, `src/lib/through.ts`, `src/lib/realtime/normalize.ts`, `src/regions/sfbay.ts` (junctions) |
| Wire models | `service/contracts/openapi.yaml` | `WhenBoatKit/…/Models.swift` | `core/…` models | `src/lib/engine/types.ts` | `src/` contract types + contract tests |
| Local cache + sync | `docs/architecture.md` | `WhenBoatKit/…/SnapshotStore.swift`, `Sync.swift` | `app/…/data/TimetableRepository.kt`, `TimetableCache.kt`, `SyncWorker.kt` | board island cache (`src/`) | — |
| Settings + migration | — | `WhenBoatKit/…/Settings.swift` (tests: `AppLogicTests`) | `app/…/settings/` (test: `SettingsMigrationTest`) | localStorage prefs module | — |
| Surface state (route, plan, rows) | — | `WhenBoatKit/…/ClockState.swift` | `app/…/ui/MainModel.kt`, `RouteModel.kt` | board island | — |
| OS reminders | `docs/platforms/*` | `WhenBoat/Services/ReminderScheduler.swift` (+ `WhenBoatUITests`) | `app/…/reminders/` (test: `ReminderManagerTest`) | foreground alert module (e2e) | — |
| Widgets / complications | design docs | `Shared/Widgets/WhenBoatWidget.swift` | `app/…/widget/Widget.kt` | — | — |
| Telemetry | `docs/privacy/telemetry.md`, contract | `WhenBoatKit/…/Sync.swift` (`Telemetry`) | `app/…/telemetry/Telemetry.kt` | telemetry module | `src/api` telemetry handler |
| Demo data | — | `WhenBoatKit/…/DemoData.swift` | `app/…/data/DemoTimetableFactory.kt` | e2e mocks | `fixtures/feeds/` demo feed |
| Theme / tokens | `docs/design/` | `WhenBoatKit/Sources/WhenBoatUI/Theme.swift` | `app/…/ui/theme/WhenBoatTheme.kt` | `src/styles` / CSS custom properties | — |
| Main screen | `docs/design/` | `WhenBoat/Views/ClockScreen.swift` | `app/…/ui/MainScreen.kt` | `src/pages/index.astro` + components | — |
| Timetable | `docs/design/` | `WhenBoat/Views/TimetableView.swift` | `app/…/ui/TimetableScreen.kt` | board components | — |
| Settings UI | — | `WhenBoat/Views/SettingsView.swift`, `CommuteSetupView.swift` | `app/…/ui/SettingsScreen.kt`, `CommuteEditor.kt` | settings dialog | — |
| Brand assets (icons, mark, horn) | `web/brand/` | generated into `WhenBoat/Resources/`, `WhenBoatUI/MarkPaths.swift` | generated into `app/src/main/res/` | generated into `public/` | — |

## Brand assets

Never edit generated icons, marks or sounds in a platform folder. Change
`web/brand/` instead, then run `make assets`. That regenerates all of these:

- the Apple icons, the `Mark` image and `MarkPaths.swift`
- the Android adaptive and monochrome icons, the status-bar icon,
  `whenboat_mark.xml` and the horn
- the web favicon, the touch and manifest icons, `mark.svg` and the horn
- the Woodstock by WhenBoat icons from `web/brand/woodstock-harbor.svg`:
  `apple/Woodstock/Resources/Assets.xcassets`, the `woodstock` flavor's
  `android/app/src/woodstock/res/` adaptive and monochrome icon,
  `android/store/woodstock/play-icon-512.png` and
  `web/brand/icons/woodstock-icon-1024.png`
  ([docs/design/woodstock.md](../../../../docs/design/woodstock.md#icon))
