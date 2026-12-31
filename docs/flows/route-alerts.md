# Route alerts: hear about a problem without opening the app

**The rider's question.** "Will someone tell me if my ferry has a problem?"
A rider who turns `Route alerts` on gets a notification when the operator or
WhenBoat posts something about a route they picked. It is off until then.

```mermaid
flowchart LR
  B[Tap the bell] --> R
  T[Pick routes] --> R[Register the device]
  C[Check the list every minute] --> N[Spot a new alert]
  N --> M[Match it to routes]
  M --> S[Send it]
  R --> S
  S --> P[Show the notification]
  P --> O[Open the route]
```

Full rules: [route-alerts.md](../domain/route-alerts.md). Fixtures:
`service/fixtures/push/`.

## Steps

### Pick routes

The switch starts with the routes picked before, else those of the trips the
device remembers, else the route on the main screen. The rider adds and
removes routes, each a pair of terminals.
[Rules](../domain/route-alerts.md#opt-in).
Not on: Web, Service. The web board has no route alerts, and picks stay on
the device.

<!-- code -->
- Apple: `setRouteAlerts` in [AppModel+RouteAlerts.swift](../../apple/WhenBoat/App/AppModel+RouteAlerts.swift); `section` in [RouteAlertsSection.swift](../../apple/WhenBoat/Views/RouteAlertsSection.swift); `routes`, `suggested` in [RouteAlerts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlerts.swift); `turnOn` in [RouteAlertsModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlertsModel.swift)
- Android: `turnOn` in [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt); `RouteAlertsSection` in [RouteAlertsSection.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteAlertsSection.kt); `routeAlertRoutes`, `suggestedRouteAlerts` in [RouteAlerts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteAlerts.kt)
<!-- /code -->

### Tap the bell

The bell after TO's name turns alerts on for the route on screen, and off
again. It never adds a route the rider didn't tap.
[Rules](../domain/route-alerts.md#the-bell).
Not on: Web, Service. The web board has no route alerts, and picks stay on
the device.

<!-- code -->
- Apple: `followRoutes`, `unfollowRoute` in [AppModel+RouteAlerts.swift](../../apple/WhenBoat/App/AppModel+RouteAlerts.swift); `following`, `unfollowing` in [RouteAlerts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlerts.swift); `follows` in [RouteAlertsModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlertsModel.swift)
- Android: `follow`, `unfollow` in [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt); `rememberFollowRoutes`, `rememberRouteBells`, `rememberRouteBell` in [RouteBell.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteBell.kt); `following`, `unfollowing` in [RouteBell.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteBell.kt)
<!-- /code -->

### Register the device

An Apple device sends WhenBoat its push token and route ids. An Android
phone subscribes to one Google topic per route. Both do it again when the
picks or the timetable's routes change, and undo it when the switch goes off.
[Rules](../domain/route-alerts.md#registering).
Not on: Web. It has no route alerts.

<!-- code -->
- Apple: `sync` in [RouteAlertsModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlertsModel.swift)
- Android: `sync` in [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt)
- Service: `handleSubscriptions` in [app.ts](../../service/src/push/app.ts)
<!-- /code -->

### Check the list

Every minute in service hours the push Worker reads the stored alerts and
advisories. [Rules](../domain/route-alerts.md#which-alerts).
Not on: Web, Apple, Android. The server decides what to push.

<!-- code -->
- Service: `runCheck` in [run.ts](../../service/src/push/run.ts)
<!-- /code -->

### Match it to routes

An alert is about the routes it names and every route calling at a terminal
it names. One that names nothing is about them all.
[Rules](../domain/route-alerts.md#which-alerts).
Not on: Web, Apple, Android. The server decides what to push.

<!-- code -->
- Service: `routesFor` in [plan.ts](../../service/src/lib/push/plan.ts)
<!-- /code -->

### Spot a new alert

A new alert goes to all its routes, an edited headline replaces the first
notification, and a wider alert goes only to the added routes. The
operator's long-running news stays in the banner.
[Rules](../domain/route-alerts.md#which-alerts).
Not on: Web, Apple, Android. The server decides what to push.

<!-- code -->
- Service: `isNews`, `planPushes` in [plan.ts](../../service/src/lib/push/plan.ts)
<!-- /code -->

### Send it

Apple gets one request per device. Android gets one message per route topic,
so WhenBoat holds no list of its phones.
[Rules](../domain/route-alerts.md#sending).
Not on: Web, Apple, Android. The server sends.

<!-- code -->
- Service: `sendApple`, `sendAndroid` in [run.ts](../../service/src/push/run.ts)
<!-- /code -->

### Show the notification

On Apple the system shows it. The Android app builds it, and drops one that
is late, repeated or about no picked route.
[Rules](../domain/route-alerts.md#the-notification).
Not on: Web, Apple, Service. Apple's system draws the push as sent.

<!-- code -->
- Android: `received` in [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt); `routeAlertPair` in [RouteAlerts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteAlerts.kt)
<!-- /code -->

### Open the route

A tap shows the picked route the alert is about, with its banner. A rider
already looking at that route, either way, stays where they are; anyone else
sees the direction whose boat leaves next.
[Rules](../domain/route-alerts.md#the-notification).
Not on: Web, Service. Nothing to tap.

<!-- code -->
- Apple: `openRouteAlert` in [AppModel+RouteAlerts.swift](../../apple/WhenBoat/App/AppModel+RouteAlerts.swift); `opens`, `way` in [RouteAlerts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RouteAlerts.swift)
- Android: `showEitherWay` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `routeAlertWay` in [RouteAlerts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RouteAlerts.kt)
<!-- /code -->
