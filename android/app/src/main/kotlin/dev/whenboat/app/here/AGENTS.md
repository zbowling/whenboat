# From where you are

The rider's place, read once at a time and kept in memory only, and the minutes to the terminal it gives.
How long the way takes is worked out in `:core`; when a reading is taken is [HereController.kt](../ui/HereController.kt)'s; a trip's running location is in [live/](../live/AGENTS.md).
Start with [HereSession.kt](HereSession.kt), then [HereState.kt](HereState.kt), what is held, and [LocationSource.kt](LocationSource.kt), which asks Android.
The rules are in [travel-time.md](../../../../../../../../../docs/domain/travel-time.md) and [android.md](../../../../../../../../../docs/platforms/android.md#from-where-you-are-location).

## Privacy

- Location is off until the rider turns it on (`useLocation`). Android's question, for approximate and precise together, comes only after a tap: `Use my location` in setup, the switch in Settings, the location sheet, `Current location` in the `Leaving from` sheet, or `Closest to me` in the terminal picker.
- Never `ACCESS_BACKGROUND_LOCATION`, and no Google Play services for location.
- Single readings, only while the app is visible. The one exception is a trip the rider started, inside `TripService`.
- [LocationSource.kt](LocationSource.kt) is the only file that sees `android.location.Location`.
- The reading, its bands and the hold live only in `AppGraph.here`: never in saved state, settings, a file, a log or a saved sheet (`HerePrivacyTest`).

## Who may use it

- Only the main screen and the reminder sheet, plus which sailing the tile and `Remind me` open. Widgets, the tile's text, the countdown, shortcuts, notifications and workers keep the rider's own minutes (`HereTypedSurfacesTest`).
- `HereSession` takes every reading, for the closest terminal and for the minutes alike. Don't add a second path.
- Between terminals that are close together, one more reading 20 seconds later confirms which (`HereController.confirm`). `You're at the terminal` lasts only as long as its reading, 120 seconds.

## The travel table

- [TravelTables.kt](TravelTables.kt) reads `assets/travel/sfbay-travel.deflate`, or a newer download. The travel-time pipeline writes it; never edit it by hand. Without one the estimate is `noTable` and no reading is asked for.
- A bike reads the table's bike layer. Without that layer a rider who bikes keeps their usual time, never a walk's or a drive's.
- A terminal the rider reaches their own way counts as `Custom time` here (`tripSide`).
- Where the pair's boats use other gates than the table's, only being at the terminal and the distance count (`HereRoute.covers`, `OtherOperatorsGatesTest`).
- The demo uses a made-up table and place (`DemoTravel`), never Android's location.

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Travel time from where you are](../../../../../../../../../docs/domain/travel-time.md)

- [HereSession.kt](HereSession.kt): The process's one location session
- [HereState.kt](HereState.kt): The in-memory location state: the latest fix, its bands, the last usable band per terminal and mode (for `confident`), and the hold
- [KeptAnswer.kt](KeptAnswer.kt): What the router said about where the rider was: the rounded point, never the fix
- [LocationSource.kt](LocationSource.kt): Where the rider is, once
- [TravelTables.kt](TravelTables.kt): The travel table: the region pack's (data/RegionPack.kt), bundled as assets/travel/{region}-travel.deflate, raw DEFLATE of UTF-8 JSON

<!-- /files -->
