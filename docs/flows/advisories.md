# Advisories: tell riders what the timetable can't

**The rider's question.** "Is something wrong today?" A banner carries an
operator's alert or a WhenBoat advisory. The banner changes no answer, row or
reminder. An operator's alert that calls a service suspended also marks its
boats: [suspensions.md](suspensions.md).

```mermaid
flowchart LR
  W[Write an advisory] --> P[Service publishes the list] --> F[Fetch while the view is on screen]
  F --> S[Select for the pair and the clock]
  S --> B[One banner, and how many more]
  B --> D[The rider dismisses it]
  D --> S
```

Full rules: [advisories.md](../domain/advisories.md). Fixtures:
`service/fixtures/advisories/`.

## Steps

### Write an advisory

WhenBoat posts one from the command line or through the admin API. Both check
it the same way before it is stored.
[Rules](../domain/advisories.md#authoring-owner-only).
Not on: Web, Apple, Android. Riders only read them.

<!-- code -->
- Service: `handleAdmin` in [admin.ts](../../service/src/push/admin.ts)
<!-- /code -->

### Publish the list

The service returns the operator's alerts and the advisories for the whole
region, with or without realtime. [Rules](../api.md#alerts-and-advisories).
Not on: Web, Apple, Android. Clients only read the list.

<!-- code -->
- Service: `alertsFeed` in [advisories.ts](../../service/src/lib/advisories.ts)
<!-- /code -->

### Fetch while someone is looking

A view that shows banners asks when it appears, then every five minutes. A
tapped route alert asks at once, for the notice it is about. The apps also ask
in a background refresh, for the suspended boats. The
request names no route or terminal. A failure keeps the last list, for 48
hours. [Rules](../domain/advisories.md#fetching-and-offline-cache).

<!-- code -->
- Web: `syncAdvisories` in [main.ts](../../web/src/lib/client/main.ts)
- Apple: `refreshAdvisories`, `pollAdvisories` in [Sync.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Sync.swift); `startPolling` in [WatchApp.swift](../../apple/WhenBoatWatch/WatchApp.swift)
- Android: `refresh` in [Advisories.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/Advisories.kt)
<!-- /code -->

### Select the banner

Items for this pair's routes or terminals, active at this moment and not
dismissed, are ordered by severity, then by the newest start. The first is
the banner, and the rest are a count. The operator's alerts are left out on a
pair none of whose operators has realtime.
[Rules](../domain/advisories.md#rules).

<!-- code -->
- Web: `selectAdvisories` in [advisory.ts](../../web/src/lib/engine/advisory.ts)
- Apple: `select` in [Advisories.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Advisories.swift)
- Android: `selectAdvisories` in [Advisory.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Advisory.kt)
<!-- /code -->

### Dismiss it

A dismissal is kept on the device under a key made from the text. Editing
the text shows the advisory again.
[Rules](../domain/advisories.md#dismissal).

<!-- code -->
- Web: `addDismissed`, `pruneDismissed` in [advisories.ts](../../web/src/lib/client/advisories.ts); `dismissKey` in [advisory.ts](../../web/src/lib/engine/advisory.ts)
- Apple: `dismissKey` in [Advisories.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Advisories.swift)
- Android: `dismissing`, `pruned` in [Advisories.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/Advisories.kt); `advisoryDismissKey` in [Advisory.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Advisory.kt)
<!-- /code -->
