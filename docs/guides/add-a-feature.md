# Adding or changing a feature on every surface

The recipe an agent (or a person) follows so a change lands the same way on
Apple, Android and the web, in WhenBoat and in Woodstock. The
[`whenboat-feature`](../../.agents/skills/whenboat-feature/SKILL.md) skill
is the short form of this page. Use it with:

- [state.md](../state.md): what's built and shipped today.
- [flows/](../flows/README.md): the logic step by step, with each
  platform's code beside it. Start here to find what a change touches.
- [surfaces.md](../surfaces.md): every surface, its engine inputs, code
  and tests.
- [product.md](../product.md): whether the change belongs at all.
- [travel-mode.md](travel-mode.md): a worked case for a new way of getting
  there (bike, scooter), the easiest change to get wrong.
- [agent-workflows.md](agent-workflows.md): how the work is split across
  agents and branches (worktrees, build, review, fix, verify, integrating)
  and the process pitfalls.
- [integrate-branches.md](integrate-branches.md): when several features
  built in parallel are merged into one beta.

## The recipe

| # | Step | Where | Done when |
|---|---|---|---|
| 1 | **Check it belongs.** Which core moment does it serve? Does it fit the principles and avoid the "not now" list? | [product.md](../product.md) | You can name the moment. Otherwise stop and ask the owner. |
| 2 | **Write the rule in prose.** Find the step in [flows/](../flows/README.md), then change it, the domain page it links to (table below) and the exact strings. Mark anything not decided as `(recommended)` or an owner question. | `docs/domain/*.md` | The page says what riders see, word for word, in 12 h and 24 h. |
| 3 | **Pin it in fixtures, by hand.** Add or change cases in `service/fixtures/build.mjs` or its module for that family (table below). Write the expectations from the prose, never from an implementation's output. A new field in the answer's text also needs a default in `build.mjs` (`textBoth` / `fill`, and the literal base text near the top). | `service/fixtures/` | `make fixtures` writes the JSON and `node service/fixtures/build.mjs --check` passes. |
| 4 | **Make the three engines pass.** TypeScript first (the reference, the fastest loop), then Swift, then Kotlin. If boards change, also update the service's copy of the board builder. The Swift and Kotlin scenario runners compare the answer's `text` **field by field**, so a new field is silently unchecked until you add it to each runner: `web/test/engine.test.ts`, `apple/WhenBoatKit/Tests/WhenBoatKitTests/FixtureTests.swift`, `android/core/src/test/kotlin/dev/whenboat/core/ScenarioFixtureTest.kt`. | `web/src/lib/engine/`, `apple/WhenBoatKit/Sources/WhenBoatKit/`, `android/core/src/main/kotlin/dev/whenboat/core/engine/`, `service/src/lib/board.ts` | `cd web && npm test`, `make test-apple`, `cd android && ./gradlew :core:test`, `cd service && npm test` |
| 5 | **Wire every surface.** Mark the code for a new step with `Flow: docs/flows/<page>.md#<step>` on each platform it applies to, give the reason after `Not on:` for the others, and run `make flows`. Go down [surfaces.md](../surfaces.md) and decide for each surface: shows it, or intentionally doesn't (write down why). Views render engine output; they never compute or rephrase. | the code paths in the map | Every surface row has a yes or a written no. |
| 6 | **Decide Woodstock.** Same behavior, a gated difference, or not at all. Use the existing gates (below), never a copy. | `apple/Woodstock*`, `android/app/src/woodstock/` | WS builds and its tests pass, with the difference written in [design/woodstock.md](../design/woodstock.md). |
| 7 | **Privacy.** Any new network call, stored value, permission, background mode or SDK? Also: the privacy page and the store worksheet name the travel modes and the kinds of estimate in words; update them when a mode or estimate changes. | [privacy/inventory.md](../privacy/inventory.md), `web/src/pages/privacy.md`, each `PrivacyInfo.xcprivacy`, the Android manifests | The inventory has a row (`web/e2e/privacy.spec.ts` fails without one for a request). The privacy page matches. |
| 8 | **Stores.** Does it change a permission declaration, privacy label, Data safety answer, reviewer note, listing claim or screenshot? | [release/store-worksheet.md](../release/store-worksheet.md), [release/checklist.md](../release/checklist.md) | The worksheet says what changes, flagged for the owner. Agents never edit the stores. |
| 9 | **Verify.** Run the verify script for every product you touched, then the acceptance recipe for each surface. | [`whenboat-verify`](../../.agents/skills/whenboat-verify/SKILL.md) | Every product is `ok` (a `SKIPPED` product is not verified; say so). |
| 10 | **Look at it.** Re-record goldens and screenshots, then open the PNGs. | Roborazzi, `apple/scripts/*.sh`, `npm run screenshots` | You opened every changed image and compared it with `docs/design/`. |
| 11 | **Parity check.** Walk the checklist below. | this page | Every box ticked or its difference written down. |
| 12 | **Docs.** Domain page (rules), platform page (behavior as built), [surfaces.md](../surfaces.md) (a new or changed surface), [state.md](../state.md) (what's built), [testing.md](../testing.md) (what ran where), the product's `AGENTS.md` (commands or invariants). | `docs/`, `*/AGENTS.md` | A reader of the docs alone would build the same thing. |

## Where each kind of change starts

| Kind of change | Spec (prose) | Fixture family (module) | Engines |
|---|---|---|---|
| The answer: states, headline, detail, next line, spoken sentence, footnote, row words | [domain/leave-time.md](../domain/leave-time.md) | `scenarios/` (`build.mjs`) | `answer.ts`, `Engine*.swift` / `ClockState.swift`, `Answer.kt` / `AnswerParts.kt` / `Speech.kt` |
| Which rows show, the highlighted one, what a tap shows, the timetable's days | [domain/leave-time.md](../domain/leave-time.md#a-picked-sailing), [design/components.md](../design/components.md#rows) | `rows/` (`rows.mjs`), `picked/` (`picked.mjs`) | the clients' own row code: `client/model.ts`, `ClockState.swift`, `ui/MainModel.kt` / `ui/TimetableModel.kt` |
| Glance lines, what a screen reader hears and when to redraw (widgets, complications, tile) | [design/surfaces.md](../design/surfaces.md) | `glance/` (`build.mjs`) and `l10n/` `glance` (Apple and Android only) | `Glance.swift`, `GlanceText.kt` |
| Which trip, captions, trip memory, setup | [domain/commute-model.md](../domain/commute-model.md) | `trip/` (`commute-trip.mjs`), `migration/` (`commute-migration.mjs`) | `trip.ts` / `commute.ts`, `TripChooser.swift` / `TripSurface.swift`, `Trip.kt` / `TripDecision.kt` / `TripMemory.kt` |
| From where you are: travel table, near, pace, hold | [domain/travel-time.md](../domain/travel-time.md), [domain/commute-model.md](../domain/commute-model.md) | `travel/` (in `build.mjs` itself, with its per-mode constants and the reach strings), `near/` (`commute-near.mjs`), `pace/` (`commute-pace.mjs`) | `travel.ts` / `near.ts` / `pace.ts`, `Travel*.swift` / `Near*.swift` / `Pace*.swift`, `Travel.kt` / `Near*.kt` / `Pace*.kt` / `Here.kt` |
| A new way of getting there (bike, scooter) | [guides/travel-mode.md](travel-mode.md) first: three mode types, hard-coded walk/drive branches | as above | as above |
| Live Activity, Android countdown, On my way | [domain/live-activity.md](../domain/live-activity.md) | `live/` (`live-content.mjs`) | `live.ts`, `Live*.swift`, `Live.kt` |
| Siri, Shortcuts, Spotlight words | [domain/siri.md](../domain/siri.md) | `siri/` (`siri.mjs`) | `voice.ts`, `Voice.swift` / `IntentAnswers.swift`, `Voice.kt` |
| Engine words in every language | [localization.md](../localization.md) | `strings/` (`strings.mjs`), `l10n/` (`l10n.mjs`) | `catalog.ts` / `i18n.ts`, `EngineCatalog.swift` / `EngineLanguage.swift` / `EngineStrings.swift`, `EngineCatalog.kt` |
| Boat progress (the track) | [design/studies/motion/spec-draft.md](../design/studies/motion/spec-draft.md) | `track/` (`build.mjs`) | `track.ts`, `Track.swift`, `Track.kt` |
| Reminders: plan, reconcile, deliver | [domain/leave-time.md](../domain/leave-time.md) | `reminders/` | `reminder.ts`, `Reminders.swift`, `Reminder.kt` |
| Labels, several operators | [domain/leave-time.md](../domain/leave-time.md#several-operators) | `labels/`, `operators/` | `labels.ts` / `board.ts`, `Labels.swift` / `BoardBuilder.swift`, `Labels.kt` / `Board.kt` |
| Advisories | [domain/advisories.md](../domain/advisories.md) | `advisories/` | `advisory.ts`, `Advisories.swift`, `Advisory.kt`, `service/src/lib/advisories.ts` |
| Connections | [domain/connections.md](../domain/connections.md) | `connections/` | `connections.ts`, `Connections.swift`, `Connections.kt` |
| Terminal parking | [domain/parking.md](../domain/parking.md) | `parking/` (`parking.mjs`; `text` groups in the clients, the rest in the service) | `parking.ts`, `Parking.swift`, `Parking.kt`, `service/src/lib/parking/` |
| Offline boards | [architecture.md](../architecture.md) | `boards/` | `board.ts` (web and service), `BoardBuilder.swift`, `Board.kt` |
| Share links | [domain/share-links.md](../domain/share-links.md) | — (`web/test/parity.test.ts`) | `web/src/lib/client/route.ts`, the apps' link parsers |
| API or data contract | [api.md](../api.md), [data-pipeline.md](../data-pipeline.md) | `boards/`, `operators/`, `realtime/` | `service/contracts/openapi.yaml` first (additive only) |
| Visual design, motion | [design/README.md](../design/README.md) | — | the `whenboat-design` skill |
| A platform integration (widget, notification, intent, tile) | `docs/platforms/*.md` | `glance/` or `live/` if it shows words | [surfaces.md](../surfaces.md) |

Fixture JSON, `build.mjs` and its modules are never reformatted or
generated from an implementation. Every engine reads the same files by
relative path. `glance/` runs on Apple and Android only, `stay-aboard/`,
`feeds/` and `realtime/` in the service only.

## Worked case: adding a line under the answer

A new line in the answer's text (like `notes` or `zoneNote`) touches more
places than the tables suggest. In order:

1. [domain/leave-time.md](../domain/leave-time.md) "Text" (the exact words
   in 12 h and 24 h, and where the line sits among the notes and the zone
   note) and "Spoken answer".
2. `service/fixtures/build.mjs`: the default in `textBoth` / `fill` and in
   the literal base text, then the cases.
3. The engines' text types and where they're built: `answer.ts` and
   `types.ts` (`AnswerText`); `Engine.swift` (`AnswerText`) and
   `EngineStrings.swift`; `Answer.kt` (`AnswerText`), `AnswerParts.kt`,
   `Speech.kt`.
4. The three scenario runners (step 4 of the recipe).
5. The track's spoken panel label: `withSentence` in
   `web/src/lib/engine/track.ts`, `Track.swift` and `Track.kt` inserts the
   boarding sentence after the notes and before the zone note;
   `fx/track` pins `panelSpoken`.
6. Apple: `AnswerText` in
   `apple/WhenBoatKit/Sources/WhenBoatUI/Components.swift` (covers iPhone,
   iPad, Mac, WS iOS, watch and Siri) and `AnswerShape` in
   `apple/WhenBoat/App/AppModel+Support.swift` (or the panel jumps instead
   of easing).
7. Android: the private `AnswerText` in
   `android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt` (covers
   WS too).
8. Widgets and complications, if the line belongs there: the five
   `zoneNote ?? next` sites (pitfalls below).
9. The reminder sheets (Apple `ReminderSheet.swift`, Android
   `sheetZoneNote`) and the Mac menu-bar tooltip (`MenuBar.swift`), if it
   belongs there.
10. Web: `drawAnswer` in `web/src/lib/client/main.ts`.
11. whenboat.com: `clockView` in `web/site/lib/clock.ts`, with
    `web/site/test/clock.test.ts` and `web/site/e2e/support.ts`.

Which surfaces show which lines today is the "Answer lines" rule in
[surfaces.md](../surfaces.md#rules-every-surface-follows).

## Parity checklist (copy into your PR or report)

```markdown
- [ ] Domain prose updated (exact strings, 12 h and 24 h)
- [ ] Flow step updated; `make flows` clean; every step `make flows-drift` lists was compared
- [ ] New files say what they do and name their page; `make code-map` clean
- [ ] Fixtures written by hand; `make fixtures`; `build.mjs --check` clean
- [ ] TypeScript engine passes (`cd web && npm test`)
- [ ] Swift engine passes (`make test-apple`)
- [ ] Kotlin engine passes (`cd android && ./gradlew :core:test`)
- [ ] Service board copy updated if boards changed (`cd service && npm test`)
- [ ] iPhone / iPad (WhenBoat)
- [ ] Mac window, menu-bar popover, menu-bar label
- [ ] Apple Watch app and complications
- [ ] iOS and macOS widgets (and Lock Screen accessories)
- [ ] Control, Live Activity / Dynamic Island, On my way
- [ ] Siri / App Shortcuts / App Intents
- [ ] Notifications and reminders (horn)
- [ ] Android app, widget, tile, shortcuts, live countdown, On my way, reminders
- [ ] Web board (whenboat.app) and its alerts
- [ ] whenboat.com hero clock (if the answer's words changed)
- [ ] Woodstock: iOS app and widgets, Android flavor (same, gated, or not at all; written down)
- [ ] Surfaces that intentionally differ are listed in docs/surfaces.md
- [ ] Privacy inventory and privacy page; store worksheet flagged for the owner
- [ ] Goldens re-recorded and opened; screenshots looked at
- [ ] verify.sh green for every product touched (no SKIPPED called verified)
- [ ] state.md, surfaces.md, testing.md, platform docs updated
```

## The rules (from the root AGENTS.md)

- **Strings come from the engine.** UI code never rephrases, abbreviates or
  adds answer words. The only exception is owner-written advisory text,
  shown verbatim and labelled `WhenBoat advisory`. A few surface joins are
  app-side (Android widget's `Pick your terminal`, ` to {destination}`,
  `Demo timetable`): keep them matched by hand across platforms.
- **Injected clock everywhere.** Only the clock provider (`WBClock`, the
  Kotlin clock, the web's injected clock) reads system time. Work in
  instants; render in the terminal's time zone. Wake at the next text
  change; never tick every second.
- **Conservative.** Round toward `Leave now`. Delays never add time. A
  cancellation removes a sailing. Missing data isn't a cancellation, and
  expired data is never "no service".
- **Offline-first.** Every surface answers from the cache or the bundled
  snapshot. The service never computes a rider's answer.
- **No rider data leaves the device.** No accounts or IDs. Location is in
  memory only, never logged, stored, put in the App Group or backups, or
  sent. Telemetry is off in v1 on every platform (`Telemetry.available`,
  `whenboat.telemetryAvailable`, `TELEMETRY_AVAILABLE`).
- **Demo data is labelled** on every surface that can show it.
- **Brand assets are generated.** Edit `web/brand/` and run `make assets`;
  never hand-edit icons, the mark, the horn or the splash in a platform
  folder.

## Pitfalls we have hit

**Apple**

- Every new Swift file or resource needs `make apple-project` (XcodeGen).
  Commit `WhenBoat.xcodeproj` exactly as XcodeGen writes it.
- Woodstock compiles WhenBoat files **listed one by one** in
  `apple/project.yml`. A new file Woodstock needs must be added to its
  `sources` too, or the Woodstock build breaks.
- Xcode re-saves `WhenBoatWatch.xcscheme` (and sometimes
  `Woodstock.xcscheme`) in its own format while the project is open. CI
  compares against XcodeGen's output. Never stage that local scheme churn;
  regenerate right before staging if you changed `project.yml`.
- WhenBoat-only code sits under `#if !WOODSTOCK` (On my way, intents, the
  watch bridge, background location); arrivals are cut by
  `SailingRowData.showsArrivals`. Keep `Shared/App/` free of app-only types.
- New surfaces read the trip through `TripSurface.state` and the decision
  file only. Source-scanning tests (`HereChecksTests`, `TripFileTests`,
  `TrackSourceChecks`, `ArrivalRowTests`, `TimetableConnectionTests`) fail
  if a surface reaches for location, trip memory, the track, arrivals or
  connections.
- Settings are schema 6 (`UserSettings.currentSchema` in `Settings.swift`);
  add a `SettingsCodec.steps` entry for a new schema.

**Android**

- `src/test` compiles for both flavors but runs for WhenBoat only.
  Woodstock tests live in `src/testWoodstock` (package
  `dev.whenboat.app.woodstock`).
- Woodstock gating: `Variant.current` (`linkScheme`, `commuteSurfaces`,
  `arrivals`), `variantRoutes` / `BrowseRoute.inProduct`,
  `quietWithoutService`, and `src/woodstock/AndroidManifest.xml` removals.
  A new manifest entry for WhenBoat-only features needs a matching removal
  there, and `WoodstockSurfacesTest` checks the merged manifest.
- Roborazzi goldens: after a visual change run
  `./gradlew :app:recordRoborazziWhenboatDebug` and `…WoodstockDebug`,
  then **open the changed PNGs** before committing. CI runs `verifyRoborazzi*`.
- Settings are schema 10 (`SETTINGS_SCHEMA_VERSION` in `AppSettings.kt`):
  bump the version, add a migration step and a `SettingsMigrationTest` case.
- `shortcuts.xml` hard-codes the package; `versionName` must equal Apple's
  `MARKETING_VERSION` (`LicensesTest`).
- Notification channels are created once and never deleted or renamed.

**Both apps**

- The widget's third line (`zoneNote ?? next`) is copied by hand in five
  places and no fixture pins it: `apple/Shared/Widgets/WidgetParts.swift`,
  `apple/Shared/Widgets/WhenBoatWidget.swift`,
  `apple/WoodstockWidgets/WoodstockWidget.swift`,
  `android/app/src/main/kotlin/dev/whenboat/app/ui/WidgetUiState.kt` (shown
  and spoken), and
  `android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockWidget.kt`
  (shown and spoken). Change all five together.
- The apps show at most 3 notes (`prefix(3)`, `MAX_NOTES`); the web board
  shows every note and adds its own notices. Keep that in mind when a
  change adds notes.
- A new enum value in stored data (a travel mode, a trip-memory field) is
  a shape change for older readers: Swift decodes the trip list and the
  watch's trip decision with `try?` as a whole, so one unknown value drops
  everything. Decode unknown values tolerantly or use a new key
  ([travel-mode.md](travel-mode.md#a-new-enum-value-is-a-shape-change-for-older-readers)).
- The feature flags that are off on `main` stay off unless the owner says
  otherwise: `LiveFeatures.woodstockCountdown` (Swift) and
  `LiveFeatures.WOODSTOCK_COUNTDOWN` (Kotlin), and the three telemetry
  flags.
- Units and locale: engine words come in six languages (`lang`; a new
  string goes into every catalog in `service/fixtures/strings/`, and new
  chrome into every platform's strings:
  [localization.md](../localization.md)). Times come in 12 h and 24 h
  (`text.h12` / `text.h24`). Distances follow the phone's region
  (`distanceUnits`,
  [commute-model.md](../domain/commute-model.md#the-journey-line));
  a feature that shows a distance uses them.

**Devices and environment**

- No agent can drive the simulator panel the owner sees. Create your own
  simulators and AVDs, use them, then delete them (the `apple/scripts/*.sh`
  recipes do this; `KEEP=1` keeps them).
- Never touch the owner's running emulator (`emulator-5560`).
- Agents can't capture the Mac screen, can't use physical devices, and
  never deploy, edit the stores, post advisories to staging or production,
  turn on 511 realtime, or turn an operator on for staging or production
  (`enabledIn`) without the owner. See [release/checklist.md](../release/checklist.md).

**Docs and commits**

- Prettier formats only `web/**` and `service/**` (including their
  `AGENTS.md` and `service/fixtures/README.md`); run `npm run format` there.
- `web/e2e/privacy.spec.ts` parses `docs/privacy/inventory.md`, and a
  Swift test reads one item in `docs/release/checklist.md`: keep their
  shapes.
- Scan the staged diff before every commit
  ([release/open-source.md](../release/open-source.md#keep-it-clean)): no
  absolute local paths, personal data, account IDs or secrets, and no AI
  attribution lines.

<!-- files -->

## Code that follows this page

- **Android:** [MutableClock.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/MutableClock.kt)

<!-- /files -->
