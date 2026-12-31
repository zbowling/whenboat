# Route alerts: a notification when a route has a problem

A rider can ask for a notification when the operator posts an alert, or
WhenBoat an advisory, about a route they ride. It is off until they turn it
on. The [banner](advisories.md) shows the same text to everyone who opens
the app.

Pinned by [`service/fixtures/push/cases.json`](../../service/fixtures/push/cases.json).
If prose and fixtures disagree, the fixtures win. Fix the prose.

## Opt-in

- `Route alerts` is off by default, and the app works the same with it off.
  A switch in Settings turns it on, or the bell beside a route. The first
  launch and the sheet after an update offer it, with nothing picked for the
  rider ([flows/welcome.md](../flows/welcome.md)).
- Until it is on, the app creates no push token and contacts neither
  WhenBoat's push Worker nor, on Android, Google.
- Turning the switch on keeps the routes picked before. With none, it suggests
  the routes of the trips the device remembers, and with none of those, as on
  a new install, the route on the main screen. Only routes in the timetable
  are suggested. The rider can add or remove any route. Notification
  permission is asked for at that moment.
- A pick is two terminals, in either direction, because route ids change
  with the timetable. A renamed terminal keeps its picks.
- Woodstock has one route, so its Settings show the switch and no list.
- Turning it off deletes the registration: the row on WhenBoat's server
  (Apple), or the topic subscriptions and the Firebase installation
  (Android). Offline, the app does it at the next chance. It also clears the
  route alerts still showing on the device. Reset does the same.
- A rider the app store says is under 13 has no switch, and alerts turned on
  earlier are turned off ([flows/age.md](../flows/age.md)).
- The switch and the picks are left out of backups, so a restored phone
  starts with it off.

The web board, the watch app, widgets and the Meta Horizon OS build have no
route alerts. A paired Apple Watch mirrors the iPhone's notifications. The
switch is also missing from a build without the settings it needs
([operations.md](../operations.md#route-alert-pushes)), from an Android phone
without Google Play services, and from the directly downloaded Mac app.

## The bell

On the main screen of WhenBoat and Woodstock a bell follows TO's name. It is filled while alerts
are on and the route on screen is picked, in either direction.

- Tapping an empty bell turns alerts on for that route, and a confirmation
  names it, so it isn't taken for `Remind me to leave`. The notification
  permission is asked for at that tap. When notifications are off, the
  confirmation says so instead and offers the way to turn them on.
- With alerts off, only the tapped route is picked. Picks kept from before
  don't come back.
- Tapping a filled bell takes the route out. With no route left, alerts go off
  and the registration is deleted.
- In Woodstock, with its one route, the bell and the Settings switch do the
  same thing.
- There is no bell where there is no switch, or in the Mac's menu-bar window.

The same bell is beside each route in `Your ferries`. Every route with
alerts on is pinned there ([flows/welcome.md](../flows/welcome.md#pin-a-route)).

## Registering

The app turns the picks into the route ids that serve them, in either
direction, and registers those. It registers again when the token, the picks
or the timetable's route ids change, and every 30 days. A failed call is
tried again at the next data refresh.

## Which alerts

The Worker reads the list [`/alerts`](advisories.md#the-feed) serves, once a
minute, and compares it with what it has already handled.

1. **Active only.** An alert counts while it is active, by the banner's rule
   6. One that starts later is pushed when it starts, so a tap always finds
   its banner.
2. **Routes.** The published routes it names, plus every route that calls at
   a terminal it names. An alert that names nothing is about every route. One
   that names only unpublished routes is about none.
3. **New.** An alert never seen before is pushed to all its routes.
   **News isn't pushed.** An operator alert is news (a survey, a fare offer)
   when its effect is not one that sounds and no period active now has both a
   start and an end at most 24 hours apart. It shows in the banner only, and
   isn't remembered, so one that turns into a closure goes to all its routes.
   The effect alone can't tell, because the feed labels some closures
   `OTHER_EFFECT`. WhenBoat's own advisories are always pushed.
4. **Edited.** A changed header is pushed again and replaces the earlier
   notification. A changed description pushes nothing, because the
   notification doesn't show it.
5. **Wider.** When routes are added, only riders of the added routes who
   didn't have it get it.
6. **Renamed routes.** When none of the routes an alert went to is published
   any more, a new timetable renamed them. Nothing is pushed.
7. **Remembered.** An alert that leaves the list and returns with the same
   header is not pushed again. It is forgotten 90 days after it was last
   listed.
8. **Service hours.** Between the region's last and first boats nothing is
   checked. An alert posted overnight is pushed in the morning if it is still
   active.
9. **First run.** The first check of a region, and every check while sending
   is off, remembers what is listed and pushes nothing.
10. **Feed faults.** More than 10 pushes in one check are held and logged,
    and looked at again a minute later.

A push never changes the answer, a row or a reminder.

## The notification

| Part | What |
|---|---|
| Title | `{operatorName} alert` or `WhenBoat advisory`, as on the banner, in the phone's language |
| Body | The alert's header, word for word |
| Sound | The system's own, only for `NO_SERVICE`, `REDUCED_SERVICE`, `SIGNIFICANT_DELAYS`, `DETOUR`, `MODIFIED_SERVICE` and `STOP_MOVED`. Any other effect, or none, arrives silently. An edit never sounds a second time. The horn stays for leave alerts |
| Tap | Opens the rider's route that the alert is about, with its banner showing |
| Expiry | Delivery stops when the alert ends, or after 4 hours if that is sooner |

The operator's feed labels closures and news alike `OTHER_EFFECT`, so an
operator alert with that label arrives silently even when it is a closure.

A tap keeps the direction on screen when it is already that route. Otherwise
it opens the direction whose next boat leaves first, whatever the travel time.
A cancelled boat, or one that can't be boarded, doesn't count. On a tie, or with
no boat either way, it opens the pair's own order.

A rider of several routes in one alert gets one notification. On Apple the
Worker sends one per device. On Android one message goes to each route's
topic, and the app drops a message whose tag and header it has shown, one
that has expired, and one about no picked route.

## Sending

`whenboat-push` is its own Worker (`service/src/push/`). The API and the
ingest Worker don't know it exists. It also answers the
[admin API](../operations.md#admin-api).

- **Apple:** one request per device, straight to APNs. Devices are read from
  D1 in pages and queued in groups of 100.
- **Android:** one FCM data message per route topic. Google holds the
  subscriptions.
- **No repeats.** An alert and the push it owes are written to D1 before
  anything is queued. Queueing is tried at most three times.
- **Failures.** A busy or unreachable provider is retried up to five times,
  with longer waits, and never past the expiry. A device token that APNs
  reports as gone is deleted.
- **Off switch.** `PUSH_ENABLED` must be `true` for anything to be sent.

## What the server keeps

Apple only, and only while the switch is on: the device token, the app
(WhenBoat or Woodstock), APNs' sandbox or production, the route ids, and the
date of the last registration. No address, name, location or trip times. An
app registers again when the token, the routes or the timetable's route ids
change, and at least once a month. A registration not renewed for 60 days is
deleted.

For 90 days it also keeps each push it sent: the alert, its header and routes,
and how many devices and topics Apple and Google accepted, refused or no longer
knew. These are counts only, with no device token.

The requests are in
[`service/contracts/push.yaml`](../../service/contracts/push.yaml).

<!-- files -->

## Code that follows this page

- **Apple:** [AppModel+RouteAlerts.swift](../../apple/WhenBoat/App/AppModel+RouteAlerts.swift), [RemotePush.swift](../../apple/WhenBoat/Services/RemotePush.swift), [RouteAlerts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlerts.swift), [RouteAlertsModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlertsModel.swift), [RouteAlertsSection.swift](../../apple/WhenBoat/Views/RouteAlertsSection.swift), [RouteBell.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/RouteBell.swift)
- **Android:** [Channels.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/Channels.kt), [Firebase.kt](../../android/app/src/phone/kotlin/dev/whenboat/app/push/Firebase.kt), [PushService.kt](../../android/app/src/phone/kotlin/dev/whenboat/app/push/PushService.kt), [PushService.kt](../../android/app/src/quest/kotlin/dev/whenboat/app/push/PushService.kt), [RouteAlertNotification.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlertNotification.kt), [RouteAlertStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlertStore.kt), [RouteAlertWorker.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlertWorker.kt), [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt), [RouteAlerts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteAlerts.kt), [RouteAlertsSection.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteAlertsSection.kt), [RouteBell.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteBell.kt), [RouteBell.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteBell.kt)
- **Service:** [app.ts](../../service/src/push/app.ts), [message.ts](../../service/src/lib/push/message.ts), [plan.ts](../../service/src/lib/push/plan.ts), [providers.ts](../../service/src/lib/push/providers.ts), [run.ts](../../service/src/push/run.ts), [store.ts](../../service/src/push/store.ts)

<!-- /files -->
