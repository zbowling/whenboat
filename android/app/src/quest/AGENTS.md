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

<!-- files -->

Up: [android](../../../AGENTS.md)

## Files, by the doc they follow

### [WhenBoat on Meta Horizon OS](../../../../docs/design/horizon-os.md)

- [kotlin/dev/whenboat/app/panel/Panel.kt](kotlin/dev/whenboat/app/panel/Panel.kt): The panel bridge, Horizon OS side (the quest flavor): the Meta VR Layout SDK's SpatialScene around the app, and the full timetable as its own window beside the…

### [The 3D Bay](../../../../docs/design/studies/bay/README.md)

- [kotlin/dev/whenboat/app/ui/bay/FilamentBay.kt](kotlin/dev/whenboat/app/ui/bay/FilamentBay.kt): Horizon OS has no 3D map in its panel

### [Route alerts: a notification when a route has a problem](../../../../docs/domain/route-alerts.md)

- [kotlin/dev/whenboat/app/push/PushService.kt](kotlin/dev/whenboat/app/push/PushService.kt): Horizon OS has no Google Play services, so this build has no route alerts

### [The age range: what the app may offer](../../../../docs/flows/age.md)

- [kotlin/dev/whenboat/app/age/StoreAge.kt](kotlin/dev/whenboat/app/age/StoreAge.kt): Horizon OS has no Play Store, so there is no age range to ask for

### [Helping improve WhenBoat: what a rider can share](../../../../docs/flows/sharing.md)

- [kotlin/dev/whenboat/app/sharing/Crashlytics.kt](kotlin/dev/whenboat/app/sharing/Crashlytics.kt): The Horizon OS build has none of Google's libraries, so it has no crash reports

### [The store review: when to ask for a rating](../../../../docs/flows/store-review.md)

- [kotlin/dev/whenboat/app/review/StoreCard.kt](kotlin/dev/whenboat/app/review/StoreCard.kt): Horizon OS has no Play Store, so the app never asks there

<!-- /files -->
