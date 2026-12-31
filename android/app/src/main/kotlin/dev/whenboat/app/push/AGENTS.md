# Route alerts

Tells a rider when the operator or WhenBoat posts a notice about a route they follow, once they turn it on.
The code that talks to Google is in `src/phone` and has a stub in `src/quest`; crash reports are in `sharing/`; the switch and the picks are in [RouteAlertsSection.kt](../ui/RouteAlertsSection.kt).
Start with [RouteAlerts.kt](RouteAlerts.kt), then [RouteAlertStore.kt](RouteAlertStore.kt), what is kept on the phone.
The rules are in [route-alerts.md](../../../../../../../../../docs/domain/route-alerts.md).

## Nothing before the rider asks

- Off by default. Firebase never starts by itself: both manifests remove its start-up provider.
- `PushTopics.start()` runs only while route alerts are on or being undone. The other thing that starts Firebase is crash reports, once the rider shares them ([flow](../../../../../../../../../docs/flows/sharing.md#send-crash-reports)). Until one of the two, nothing contacts Google.
- With the `whenboat.firebase.*` properties empty, the switch isn't shown.
- A tap on an alert opens the main screen on that route, with its banner.
