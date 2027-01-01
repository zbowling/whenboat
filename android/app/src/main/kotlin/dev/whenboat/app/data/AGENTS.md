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

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [API reference: downloads](../../../../../../../../../docs/api-downloads.md)

- [Json.kt](Json.kt): How the app reads the service's JSON and its own files

### [WhenBoat API](../../../../../../../../../docs/api.md)

- [Api.kt](Api.kt): Every request the app itself makes to the service

### [Address search](../../../../../../../../../docs/domain/address-search.md)

- [PlaceSearch.kt](PlaceSearch.kt): Asks the service what the text in the address field could mean

### [Advisories (owner-written banners)](../../../../../../../../../docs/domain/advisories.md)

- [Advisories.kt](Advisories.kt): Advisory banners: the region's GET /alerts list, cached as received, and this device's dismissal keys

### [Content packs](../../../../../../../../../docs/domain/content-packs.md)

- [AppPack.kt](AppPack.kt): The index of the words and settings that replace the ones built into the apps
- [ContentStore.kt](ContentStore.kt): What every content pack has in common
- [RegionPack.kt](RegionPack.kt): The index of what the apps know of a region besides its timetable
- [SandboxRules.kt](SandboxRules.kt): Rules that came as a script in the app pack, run in the JavaScript sandbox of the system's WebView

### [The router: travel times for a place a rider sets](../../../../../../../../../docs/domain/travel-router.md)

- [PlaceRouter.kt](PlaceRouter.kt): Asks the service how long the way is between a place the rider pinned and a terminal

### [Travel time from where you are](../../../../../../../../../docs/domain/travel-time.md)

- [DriverDefaults.kt](DriverDefaults.kt): Driver defaults: each terminal's usual park-and-walk minutes and its boarding-line windows, as the bundled travel table lists them
- [ExactTimes.kt](ExactTimes.kt): `More exact times`: the rider's yes or no, and the router's answers for the rounded points it was asked about

### [How full the boat usually is](../../../../../../../../../docs/flows/how-full.md)

- [BusyStore.kt](BusyStore.kt): How many people and bikes past boats carried: the API's `/v1/regions/{region}/busy`, kept on the device in datastore/busy.json, which backup rules exclude

### [The likely boat: which one is coming](../../../../../../../../../docs/flows/likely-boat.md)

- [LikelyBoats.kt](LikelyBoats.kt): The boat likely to run each sailing: the API's `/v1/regions/{region}/boats`

### [Live boats: where the boats are](../../../../../../../../../docs/flows/live-boats.md)

- [Vessels.kt](Vessels.kt): Live boat positions: the API's `/v1/regions/{region}/vessels` (the operator's GTFS-realtime vehicle positions joined to the timetable)

### [Parking at the terminal](../../../../../../../../../docs/flows/parking.md)

- [ParkingStore.kt](ParkingStore.kt): What parking costs at the listed terminals and how full the lots are: the API's `/v1/regions/{region}/parking`, kept on the device in datastore/parking.json…

### [Timetable data: an answer with no signal](../../../../../../../../../docs/flows/timetable-data.md)

- [BundledTimetable.kt](BundledTimetable.kt): The timetable snapshot bundled in the APK, so the app answers before it has ever reached the service
- [SyncWorker.kt](SyncWorker.kt): Background timetable refresh, about four times a day, only with a network
- [TimetableCache.kt](TimetableCache.kt): Raw JSON on disk, exactly as the service sent it
- [TimetableRepository.kt](TimetableRepository.kt): Offline-first sync against service/contracts/openapi.yaml: bundled snapshot (installed when the cache has nothing older) → manifest (If-None-Match) → terminal…
- [TimetableSnapshot.kt](TimetableSnapshot.kt): The saved timetable in memory (manifest, terminals, day files, realtime), which every board is built from
- [TimetableSource.kt](TimetableSource.kt): What a timetable has to do for the app, and how a sync can end
- [VisibleRefresh.kt](VisibleRefresh.kt): What the app does while it is on screen: bring stale data up to date first, then try a sync that failed again until one works, and fetch realtime…

### [Android](../../../../../../../../../docs/platforms/android.md)

- [DemoConfig.kt](DemoConfig.kt): What a debug demo starts with, from its clock and cancelled trips to where its rider stands
- [DemoTimetableFactory.kt](DemoTimetableFactory.kt): What a debug build supplies for the demo, from its timetable and settings to its travel times and location
- [JsonFile.kt](JsonFile.kt): How the small files of rider choices are read and written: whole, on the IO dispatcher, under their store's own lock

<!-- /files -->
