# Route alerts: hear about a problem without opening the app

**The rider's question.** "Will someone tell me if my ferry has a problem?"
A rider who turns `Route alerts` on gets a notification when the operator or
WhenBoat posts something about a route they picked. It is off until then.

```mermaid
flowchart LR
  T[The rider turns it on] --> R[Register the device]
  C[Check the list every minute] --> N[Spot a new alert]
  N --> M[Match it to routes]
  M --> S[Send it]
  R --> S
```

Full rules: [route-alerts.md](../domain/route-alerts.md). Fixtures:
`service/fixtures/push/`.

## Steps

### Register the device

An Apple device sends its push token and the routes it wants, and sends the
token again to leave. Unknown routes are dropped.
[Rules](../domain/route-alerts.md#what-the-server-keeps).
Not on: Web, Apple, Android. The server's side of the request.

<!-- code -->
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
notification, and a wider alert goes only to the added routes.
[Rules](../domain/route-alerts.md#which-alerts).
Not on: Web, Apple, Android. The server decides what to push.

<!-- code -->
- Service: `planPushes` in [plan.ts](../../service/src/lib/push/plan.ts)
<!-- /code -->

### Send it

Apple gets one request per device. Android gets one message per route topic,
so WhenBoat holds no list of its phones.
[Rules](../domain/route-alerts.md#sending).
Not on: Web, Apple, Android. The server sends.

<!-- code -->
- Service: `sendApple`, `sendAndroid` in [run.ts](../../service/src/push/run.ts)
<!-- /code -->
