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
