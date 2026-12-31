# Trip memory

Which trips the app remembers, the one the rider picked, the places they saved, and what widgets follow.
Which trip to show is `:core`'s `chooseTrip`; the screen's side of it is [TripController.kt](../ui/TripController.kt); choices that belong in a backup are in [settings/](../settings/AGENTS.md).
Start with [TripStore.kt](TripStore.kt), then [TripWorld.kt](TripWorld.kt), what the engine reads of the timetable, and [TripEnds.kt](TripEnds.kt), both ends of the trip.
The rules are in [commute-model.md](../../../../../../../../../docs/domain/commute-model.md) and [arrive-by.md](../../../../../../../../../docs/design/arrive-by.md).

## What is kept, and where

- The trip memory, the pick and the widgets' decision are files under `noBackupFilesDir`: never in settings, never in a backup.
- The trip memory and the decision never hold a coordinate. Only a pin the rider saved does, in [TripEnds.kt](TripEnds.kt).
- The caption over the route is the trip choice's own (`TripChoice.caption`), or none.

## What widgets follow

- Widgets and the tile follow the decision, never the location held in memory.
- A tap on a widget (`auto=1`) is never a pick.

The whole model on Android: [android.md](../../../../../../../../../docs/platforms/android.md#the-commute-model-trips-pace-memory).

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../../../../../../../docs/design/arrive-by.md)

- [StoredEnds.kt](StoredEnds.kt): TripEnds as the device file has it
- [TripEnds.kt](TripEnds.kt): Both ends of the trip: the places a rider saved, where they leave from, where they go after the ferry and the time they need to be there

### [The commute model: where you are, where you're going and your time to the terminal](../../../../../../../../../docs/domain/commute-model.md)

- [TripStore.kt](TripStore.kt): The trip memory, the pick and when setup was shown: one small file on this device, and the decision the widget and the tile follow, in its own file
- [TripWorld.kt](TripWorld.kt): What `chooseTrip` reads of the timetable: the terminals and the pairs this product shows, retired ids, and for the pairs a rule may ask about, each date's…

### [The router: travel times for a place a rider sets](../../../../../../../../../docs/domain/travel-router.md)

- [PlaceRoutes.kt](PlaceRoutes.kt): The router's answers for a pinned place, kept with the place, and what is still to be asked

<!-- /files -->
