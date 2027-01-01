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
- While a trip runs, the main screen keeps its FROM and TO (`LiveTrips.pair`, [flow](../../../../../../../../../docs/flows/trip.md#keep-a-trip-in-progress)). Nothing opened from outside ends or moves it.
- `Variant.onMyWay` is false in Woodstock and on Horizon OS, whose manifests remove the service, its permissions, its receiver and the alias.

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Live Activity: the leave countdown and "On my way"](../../../../../../../../../docs/domain/live-activity.md)

- [LiveTripMode.kt](LiveTripMode.kt): Which way of getting there a trip reads location for, and the features built but switched off
- [LiveTrips.kt](LiveTrips.kt): "On my way": a trip the rider started, for one dated sailing, shown the whole time by one notification
- [TripGate.kt](TripGate.kt): The gate: when location must stop
- [TripReceiver.kt](TripReceiver.kt): The trip's own broadcasts, all from its PendingIntents (not exported): `Stop` and the rider swiping the notification away end it; its alarm makes it look again…
- [TripService.kt](TripService.kt): The trip's location foreground service

### [After an On my way trip](../../../../../../../../../docs/flows/trip-check.md)

- [TripChecks.kt](TripChecks.kt): The notification after an On my way trip: it asks whether the rider made the boat and, for one who drove on a day parking costs, reminds them to pay

<!-- /files -->
