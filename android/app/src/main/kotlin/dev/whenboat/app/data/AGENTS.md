# Timetable and other data

How the app gets its timetable, keeps it on the phone and goes on answering with no signal.
What the data means is the engine's ([:core](../../../../../../../../core/src/main/kotlin/dev/whenboat/core/engine/AGENTS.md)); the rider's choices are in [settings/](../settings/AGENTS.md) and [trips/](../trips/AGENTS.md).
Start with [TimetableRepository.kt](TimetableRepository.kt), the sync, then [TimetableSnapshot.kt](TimetableSnapshot.kt), which every board is built from, and [Api.kt](Api.kt), which makes every request except the 2D map's own (its library loads the tiles).

## The timetable

- `TimetableRepository` is empty until `load()` has read the disk, on the IO dispatcher and under its lock. Code that reads a snapshot off the screen waits for `AppGraph.ready()` first.
- Day files and catalogs are kept per schedule version, and `load()` reads only the manifest's version. A failed update never pairs a new catalog with old days ([android.md](../../../../../../../../../docs/platforms/android.md#from-the-service)).
- The bundled timetable never goes back over a service timetable that replaced the same bundle version ([android.md](../../../../../../../../../docs/platforms/android.md#bundled-snapshot)). `Reset all data` puts the bundle straight back.
- `assets/timetable/`, `assets/travel/` and `assets/content/` are generated, the first by `make bundle-timetable`. Never edit them by hand.
- With no day file to hand, the manifest names the operator for the footnote (`TimetableSnapshot.board`).
- Data that is missing or out of date is never "no service". Pass the engine what there is, and show its words.

## A full or failing disk

- The app keeps answering. A cache write throws `IOException`, which the repository turns into `Failed("storage")`, keeping what it had.
- App-wide scopes use `StorageErrors`, which logs an `IOException`.
- WorkManager starts on demand with `WhenBoatApplication`'s configuration, whose handlers log a database it can't open. The manifest removes its start-up initializer. Don't add it back.

More: [Storage](../../../../../../../../../docs/platforms/android.md#bundled-snapshot).

## The other documents

- **Advisories** ([Advisories.kt](Advisories.kt)) are asked for while the app is visible and after a background sync, which needs them to mark suspended boats. When and how often: [android.md](../../../../../../../../../docs/platforms/android.md#advisory-banners).
- **Driver defaults** ([DriverDefaults.kt](DriverDefaults.kt)), each terminal's usual parking and boarding-line times, are read whatever the location switch says and go on every plan through `UiInputs.driver` ([android.md](../../../../../../../../../docs/platforms/android.md#driver-defaults)).
- **Likely boats** ([LikelyBoats.kt](LikelyBoats.kt)) name only sailings that run, and never change an answer or a row's words ([flow](../../../../../../../../../docs/flows/likely-boat.md)).
- **Parking and passenger counts** ([ParkingStore.kt](ParkingStore.kt), [BusyStore.kt](BusyStore.kt)) are kept only where the manifest lists them, and only in WhenBoat ([parking](../../../../../../../../../docs/flows/parking.md), [how full](../../../../../../../../../docs/flows/how-full.md)).
- **More exact times** ([ExactTimes.kt](ExactTimes.kt), [PlaceRouter.kt](PlaceRouter.kt)) are the only requests that carry a place: always rounded, and only for a pin the rider saved or once they turned on `More exact times` ([travel-time.md](../../../../../../../../../docs/domain/travel-time.md#more-exact-times)).

## The debug demo

The factory behind [DemoTimetableFactory.kt](DemoTimetableFactory.kt) is in `src/debug`; `src/release` has none. WhenBoat's demo is built from engine fixtures that Gradle copies in for debug builds, and Woodstock's is a made-up shuttle week (`ShuttleDemoTimetable`). The demo has its own stores and clock, so it never touches a rider's settings or reminders, and every surface says `Demo`.
