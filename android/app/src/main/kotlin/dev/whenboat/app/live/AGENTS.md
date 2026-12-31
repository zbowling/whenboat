# On my way

The trip a rider starts with `On my way`, which follows them to the terminal and stops by itself. WhenBoat on phones only.
The countdown with no trip is in [reminders/](../reminders/AGENTS.md); what a trip says is `:core liveContent`'s; the one location reading the main screen takes is in [here/](../here/AGENTS.md).
Start with [LiveTrips.kt](LiveTrips.kt), the trip in memory, then [TripGate.kt](TripGate.kt), which says when location must stop, and [TripService.kt](TripService.kt), which reads it.
The full rules are in [android.md](../../../../../../../../../docs/platforms/android.md#live-countdown-live-update) and [live-activity.md](../../../../../../../../../docs/domain/live-activity.md#layer-2-on-the-way-location).

## Starting and stopping

- A trip starts only from a tap in the visible app: the answer, the sheet, or a notification's `On my way`, which reaches the app through the `.OnMyWay` alias that no other app can name. A link never starts one (`LiveTripSourceTest`).
- The answer's button uses the reminder sheet's defaults, and checks the sailing and the minutes again after Android's notification question.
- Location runs only inside `TripService`, and only while `TripGate` holds.
- Nothing brings a trip with location back after the process ends.
- `Variant.onMyWay` is false in Woodstock and on Horizon OS, whose manifests remove the service, its permissions, its receiver and the alias.
