# Where each concern lives

Paths are relative to the repo root. Kotlin packages are abbreviated:
`core/…` means `android/core/src/main/kotlin/dev/whenboat/core/`, and
`app/…` means `android/app/src/main/kotlin/dev/whenboat/app/`. If a path has
moved, search for the type name. Keep this table current when you move
things.

| Concern | Spec / guard | Swift (apple/) | Kotlin (android/) | TypeScript (web/) | Service |
|---|---|---|---|---|---|
| Leave-time answer, strings, spoken sentence | `docs/domain/leave-time.md`, `service/fixtures/scenarios/` | `WhenBoatKit/Sources/WhenBoatKit/Engine.swift`, `EngineStrings.swift`, `EngineRefresh.swift`, `ClockState.swift` | `core/…/engine/Answer.kt`, `AnswerParts.kt`, `Footnote.kt`, `Speech.kt` | `src/lib/engine/answer.ts` | — |
| Time and formatting | scenarios (h12/h24, DST, zones) | `WhenBoatKit/…/Time.swift` (`WBClock`, the injected clock) | `core/…/engine/Time.kt`, `Format.kt` | `src/lib/engine/time.ts` | `src/lib/gtfs/` (GTFS time expansion) |
| Trip choice, captions, trip memory, setup (the commute model) | `docs/domain/commute-model.md`, `service/fixtures/trip/`, `migration/` | `WhenBoatKit/…/TripChooser.swift`, `TripSurface.swift`, `TripVisit.swift`, `TripMemory.swift`, `TripDevice.swift`, `TripSetup.swift`, `EngineTrip.swift` | `core/…/engine/Trip.kt`, `TripDecision.kt`, `TripMemory.kt`, `Migration.kt`; app `ui/TripController.kt`, `trips/` | `src/lib/engine/trip.ts`, `commute.ts` | — |
| From where you are: travel table, near, pace, hold, driver defaults | `docs/domain/travel-time.md`, `service/fixtures/travel/`, `near/`, `pace/` | `WhenBoatKit/…/Travel.swift`, `TravelBundle.swift`, `Near.swift`, `NearHold.swift`, `Pace*.swift`, `CommuteRules.swift`, `DriverDefaults.swift`, `HereController*.swift` (tests: `HereChecksTests`) | `core/…/engine/Travel.kt`, `Here.kt`, `Near*.kt`, `Pace*.kt`, `CommuteRules.kt`; app `here/`, `data/DriverDefaults.kt` (tests: `HerePrivacyTest`) | `src/lib/engine/travel.ts`, `near.ts`, `pace.ts`; `src/lib/client/here*.ts`, `location.ts`, `travel-table.ts`, `driver-defaults.ts` | `src/lib/travel/`, `tools/travel-table.ts`, `src/regions/sfbay.ts` (`access`, `line`) |
| Direction / commute windows (legacy; the trip model replaced it) | `service/fixtures/direction/` | `WhenBoatKit/…/Direction.swift` | `core/…/engine/Direction.kt` | `src/lib/engine/direction.ts` (only its type is used) | — |
| Reminder planning (key, fireAt, text), `reconcile` (incl. a renamed trip's `rekey`) and `deliver` | `service/fixtures/reminders/` (`cases`, `reconcile`, `deliver`) | `WhenBoatKit/…/Reminders.swift` (`ReminderPlanner.plan`, `.reconcile`, `.deliver`), `SavedReminders.swift`, `ReminderQueue.swift` | `core/…/engine/Reminder.kt` (`planReminder`, `reconcile`, `deliver`) | `src/lib/engine/reminder.ts` (`planReminder`, `reconcile`, `deliver`, `sameSailing`) | — |
| Glance title and ferry (widgets, complications, tile) | `docs/design/surfaces.md`, `service/fixtures/glance/` (Apple and Android only) | `WhenBoatKit/…/Glance.swift` (`absoluteTitle`, `ferry`) | `core/…/engine/GlanceText.kt` (`glanceText`, `glanceNextChange`) | — (no glance surface) | — |
| Live content: the Lock Screen countdown and On my way | `docs/domain/live-activity.md`, `service/fixtures/live/` | `WhenBoatKit/…/Live.swift`, `LiveMake.swift`, `LiveEngine.swift`, `LiveWords.swift`, `LiveCountdown.swift`, `LiveTrip.swift`, `LiveActivityRun.swift`, `LiveTripRun.swift` | `core/…/engine/Live.kt` (`liveContent`) | `src/lib/engine/live.ts` (the web shows nothing from it) | — |
| Boat progress (the track) | `docs/design/studies/motion/spec-draft.md`, `service/fixtures/track/` | `WhenBoatKit/…/Track.swift`; drawing `WhenBoatUI/Track*.swift` (guard `TrackSourceChecks`) | `core/…/engine/Track.kt`; app `ui/Track*.kt` | `src/lib/engine/track.ts`; `src/lib/client/track-foot.ts`, `track-motion.ts` | — |
| Labels: a date with nothing to list, an offered sailing, another day's row, arrivals | `service/fixtures/labels/` (`dateLines`, `alternatives`, `rowDays`) | `WhenBoatKit/…/Labels.swift` (`Labels.dateLine`, `.alternative`, `.rowDay`, `.arrival`) | `core/…/engine/Labels.kt` (`dateLine`, `alternativeLabel`, `rowDay`, `arrivalLabel`) | `src/lib/engine/labels.ts` (`dateLine`, `alternativeLabel`, `rowDay`, `arrivalLabel`) | — |
| Connections: which ferry a shuttle row is for (timetable label, heard text, the note) | `docs/domain/connections.md`, `service/fixtures/connections/` | `WhenBoatKit/…/Connections.swift`, `TimetableConnections.swift` (guard `TimetableConnectionTests`) | `core/…/engine/Connections.kt`; app `data/ConnectionRules.kt` | `src/lib/engine/connections.ts`; `CONNECTION_RULES` in `src/lib/config.ts` | rule not in `src/regions/sfbay.ts` or the catalog yet |
| Advisories (banner selection, dismissal) | `docs/domain/advisories.md`, `service/fixtures/advisories/` | `WhenBoatKit/…/Advisories.swift`, `AdvisoryModel.swift`, `AdvisoryStore.swift` | `core/…/engine/Advisory.kt`; app `data/Advisories.kt`, `ui/AdvisoryBanner.kt` | `src/lib/engine/advisory.ts`; `src/lib/client/advisories.ts` | `src/lib/advisories.ts`, `tools/advisory.ts` |
| Walking / drive estimates | `service/fixtures/estimates/` | `WhenBoatKit/…/Estimates.swift` | `core/…/engine/Estimate.kt` | `src/lib/engine/estimate.ts` | — |
| Offline board builder | `service/fixtures/boards/` | `WhenBoatKit/…/BoardBuilder.swift` | `core/…/engine/Board.kt` | `src/lib/engine/board.ts` | `src/lib/board.ts` (`/departures`) |
| Several operators: pair operators, per-pair coverage, carried-forward dates, realtime per operator, operator words, location estimates only to the right gates | `docs/domain/leave-time.md` "Several operators", `service/fixtures/operators/` | `WhenBoatKit/…/BoardBuilder.swift` (`pairOperators`, `locationApplies`, `operatorAlerts`), `Labels.swift` (`operatorWords`, `operatorLine`, `operatorRanges`) | `core/…/engine/Board.kt`, `Labels.kt` (same names) | `src/lib/engine/board.ts`, `labels.ts` (same names) | `src/lib/board.ts` |
| GTFS import, incl. stay-aboard through trips and their realtime fan-out | `docs/data-pipeline.md`, `service/fixtures/stay-aboard/` | — (through trips arrive as ordinary day-file trips) | — | — | `src/lib/gtfs/import.ts`, `src/lib/through.ts`, `src/lib/realtime/normalize.ts`, `src/regions/sfbay.ts` (junctions) |
| Wire models | `service/contracts/openapi.yaml` | `WhenBoatKit/…/Models.swift` | `core/…/model/Contract.kt`, `Travel.kt` | `src/lib/engine/types.ts`, `src/lib/client/contract.ts` | `src/` contract types + contract tests |
| Local cache + sync | `docs/architecture.md` | `WhenBoatKit/…/SnapshotStore.swift`, `Sync.swift`, `BundledTimetable.swift` | `app/…/data/TimetableRepository.kt`, `TimetableCache.kt`, `BundledTimetable.kt`, `SyncWorker.kt`, `VisibleRefresh.kt` | `src/lib/client/sync.ts`, `cache.ts`, `snapshot.ts` | `tools/bundle-snapshot.ts` (the bundled copy) |
| Settings + migration | — | `WhenBoatKit/…/Settings.swift` (schema 3; tests: `AppLogicTests`) | `app/…/settings/` (schema 7; test: `SettingsMigrationTest`) | `src/lib/client/prefs.ts`, `trips.ts` (localStorage) | — |
| Surface state (route, plan, rows) | `docs/surfaces.md` | `WhenBoatKit/…/ClockState.swift`, `TripSurface.swift` | `app/…/ui/MainModel.kt`, `RouteModel.kt`, `WidgetUiState.kt` | `src/lib/client/main.ts`, `model.ts` | — |
| OS reminders | `docs/platforms/*` | `Shared/App/ReminderScheduler.swift` (+ `WhenBoatUITests/ReminderAcceptanceTests`) | `app/…/reminders/` (test: `ReminderManagerTest`) | `src/lib/client/alert.ts`, `reminder-ui.ts`, `src/components/ReminderSheet.astro` (e2e `alert.spec.ts`) | — |
| Widgets / complications / control | `docs/design/surfaces.md`, `docs/surfaces.md` | `Shared/Widgets/WhenBoatWidget.swift`, `WidgetParts.swift`, `LeaveTimeline.swift`, `RemindControl.swift`; Woodstock `WoodstockWidgets/WoodstockWidget.swift` | `app/…/widget/Widget.kt`, `ui/WidgetUiState.kt`, `tile/LeaveTileService.kt` | — | — |
| Live Activity / live countdown / On my way | `docs/domain/live-activity.md` | `Shared/Widgets/CatchLiveActivity.swift`, `Shared/App/LiveActivities.swift`, `LiveActivityAttributes.swift`, `LiveTripIntents.swift`, `WhenBoat/App/LiveTripController.swift` | `app/…/reminders/LiveUpdate.kt`, `LiveNotification.kt`, `LiveSession.kt`, `live/` | — | — |
| Siri / App Intents / shortcuts | `docs/platforms/apple.md`, `docs/platforms/android.md` | `WhenBoat/Intents/`, `Shared/App/SharedIntents.swift` | `res/xml/shortcuts.xml`, `app/…/shortcuts/Shortcuts.kt` | — | — |
| Telemetry (off in v1) | `docs/privacy/telemetry.md`, contract | `WhenBoatKit/…/Telemetry.swift` (`Telemetry.available = false`) | `app/…/telemetry/Telemetry.kt` (`whenboat.telemetryAvailable=false`) | `src/lib/client/telemetry.ts` (`TELEMETRY_AVAILABLE` in `src/lib/config.ts`) | `src/api/telemetry.ts` |
| Demo data | — | `WhenBoatKit/…/DemoData.swift` | `app/src/debug/…/data/DemoSupport.kt`, `app/…/data/DemoTimetableFactory.kt` | e2e mocks (`e2e/support/`) | `fixtures/feeds/demo` |
| Woodstock variant | `docs/design/woodstock.md` | `WhenBoatKit/…/FixedPair.swift`, `apple/Woodstock/`, `#if WOODSTOCK`, the Woodstock `sources` in `project.yml` | `app/…/Variant.kt`, `src/{whenboat,woodstock}/…/variant/VariantUi.kt`, `src/woodstock/` | — (engine `TrackVariant` / `LiveVariant` only) | — |
| Theme / tokens | `docs/design/` | `WhenBoatKit/Sources/WhenBoatUI/Theme.swift` | `app/…/ui/theme/WhenBoatTheme.kt` | `src/styles/tokens.css` | — |
| Main screen | `docs/design/` | `WhenBoat/Views/ClockScreen.swift`; Woodstock `Woodstock/Views/WoodstockScreen.swift` | `app/…/ui/MainScreen.kt`; Woodstock `woodstock/WoodstockMainScreen.kt` | `src/pages/index.astro` + `src/lib/client/main.ts` | — |
| Timetable | `docs/design/` | `WhenBoat/Views/TimetableView.swift` | `app/…/ui/TimetableScreen.kt`, `TimetableModel.kt` | `#timetable` in `src/pages/index.astro`, `src/lib/client/main.ts` | — |
| Settings UI | — | `WhenBoat/Views/SettingsView.swift`, `TimingSettingsSection.swift`, `TripSetupView.swift`; Woodstock `WoodstockSettingsView.swift` | `app/…/ui/SettingsScreen.kt`, `SettingsSections.kt`, `LocationSettings.kt`, `TripSettings.kt`, `TripSetup.kt` | `src/components/SettingsDialog.astro`, `src/lib/client/settings-ui.ts` | — |
| whenboat.com hero clock | `docs/marketing/site.md` | — | — | `web/site/lib/clock.ts` (the web engine's `computeAnswer`, `operatorLine`), `site/components/clock/LeaveClock.tsx` | — |
| Brand assets (icons, mark, horn, splash) | `web/brand/` | generated into `WhenBoat/Resources/`, `WhenBoatUI/MarkPaths.swift` | generated into `app/src/main/res/` | generated into `public/` | — |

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
