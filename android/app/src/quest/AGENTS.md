# WhenBoat on Horizon OS

What differs in the Quest and Meta VR Glasses build, which is WhenBoat itself as a panel.
The screens and rules are WhenBoat's, in `src/main` and `src/whenboat`; the phone side of each file here is in `src/phone`; the tabletop Bay is in `src/questDebug`.
Start with the [manifest](AndroidManifest.xml), the devices, the panel's size and what is left out, then [Panel.kt](kotlin/dev/whenboat/app/panel/Panel.kt), which opens the timetable as a second window.
The design is in [horizon-os.md](../../../../docs/design/horizon-os.md).

## Rules

- `BuildConfig.HORIZON_OS` is true only here, and `Variant.onMyWay` is false.
- The manifest removes the Quick Settings tile, the widget, On my way and `POST_PROMOTED_NOTIFICATIONS`.
- Firebase and Google Play's libraries stay out of this build, so route alerts, crash reports, the store review and the store's age range are stubs, and so is the Filament map. A new phone-only library needs a stub here too.
- Only `questDebug` has the [tabletop Bay](../../../../docs/design/studies/bay/README.md). Keep its Spatial SDK out of the release and phone builds.

## Tests

`./gradlew :app:testQuestDebugUnitTest` runs `src/testQuest` (the merged manifest, On my way off, alerts kept), `src/testQuestDebug` (the tabletop's projection and models) and `PanelLayoutTest`.
