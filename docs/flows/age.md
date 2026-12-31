# The age range: what the app may offer

**The rider's question.** "My kid has this app. What does it collect?"
The app asks the app store for the rider's age range and holds back what
isn't for them. The leave-by time, the timetable and the reminders are the
same at every age.

The answer stays in memory on the device. It is never saved, logged or sent,
and the app never shows it or asks the rider their age.

```mermaid
flowchart TD
  O[The app comes forward] --> M{Must the store share an age here?}
  M -->|no| U[Unknown]
  M -->|can't be reached| N[Unanswered: ask again next time]
  M -->|yes| S[The store's age range]
  S --> G[The youngest group it allows]
  G --> C[Child: under 13]
  G --> T[Teen: 13 to 17]
  G --> A[Adult: 18 or over]
```

| Group | Sharing data with WhenBoat | Route alerts |
|---|---|---|
| Child | Never offered, nothing sent | Never offered |
| Teen | Never offered, nothing sent | Offered, off until turned on |
| Adult | Offered, off until turned on | Offered, off until turned on |
| Unknown: the store has no age to give | Offered, off until turned on | Offered, off until turned on |
| Unanswered: not asked yet, or the store couldn't be reached | Waits for an answer | Offered, off until turned on |


Fixtures: `service/fixtures/age/`. What is asked and kept:
[privacy/inventory.md](../privacy/inventory.md#the-stores-age-range).

## Steps

### Ask the store

Each time the app starts, at the first window that opens (on the Mac, the
menu-bar window counts), it asks the store whether an age range has to be
shared for this rider, and asks for the range only then. The store may show
its own sheet; WhenBoat shows nothing. Apple is asked about ages 13 and 18.
On Apple's systems the request takes the screen's touches for about a second,
so the first question's `Continue` looks off until it returns, for three
seconds at most. When the store can't be reached, the app asks again the next
time it comes forward. A rider who says no isn't asked again until the app
next starts.

Not asked: iOS, iPadOS and macOS before 26.4, the Mac's direct download, the
Quest app and demo mode. These have no age to give.
Not on: Web. The board doesn't come from an app store.

<!-- code -->
- Apple: `storeAnswer` in [AgeCheck.swift](../../apple/WhenBoat/App/AgeCheck.swift)
- Android: `ask` in [StoreAge.kt](../../android/app/src/phone/kotlin/dev/whenboat/app/age/StoreAge.kt)
<!-- /code -->

### Work out the group

The youngest group the range allows, so "17 or under" is a child and "16 to
20" is a teen. A range with no ages in it is the same as no answer from the
store.
Not on: Web. The board doesn't come from an app store.

<!-- code -->
- Apple: `init` in [AgeRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AgeRule.swift)
- Android: `ageGroup` in [AgeRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/AgeRule.kt)
<!-- /code -->

### Decide what to offer

The table above. Where sharing isn't offered nothing is sent, even if a
switch was turned on earlier. Where route alerts aren't offered, Settings has
no switch, and alerts turned on earlier are turned off and their registration
deleted ([route-alerts.md](route-alerts.md#register-the-device)).
Not on: Web. The board doesn't come from an app store.

<!-- code -->
- Apple: `body` in [AgeCheck.swift](../../apple/WhenBoat/App/AgeCheck.swift); `body` in [RouteAlertsSection.swift](../../apple/WhenBoat/Views/RouteAlertsSection.swift); `allowsSharing`, `allowsAlerts` in [AgeRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AgeRule.swift)
- Android: `ageKnown` in [RouteAlerts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/push/RouteAlerts.kt); `rememberRouteAlerts` in [RouteAlertsSection.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteAlertsSection.kt); `allowsSharing`, `allowsAlerts` in [AgeRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/AgeRule.kt)
<!-- /code -->
