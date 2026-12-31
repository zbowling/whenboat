# After an On my way trip

**The rider's question.** "I'm aboard. Did I forget to pay for parking?"

Five minutes after the boat leaves, one notification asks a rider who tapped
`On my way` whether they made it. For a rider who drove on a day parking
costs, it also says `Remember to pay for parking`. A rider who missed the
boat is one tap from the next one.

**State:** iPhone, iPad and Android ask the question. The parking reminder
shows only where the service lists `parking`.

```mermaid
flowchart TD
  T[On my way] --> B{Will the boat sail, and can the rider still reach it?}
  B -->|no, and the trip moves to a later boat| B
  B -->|no, and there is no later boat| N[Nothing]
  B -->|yes| S{Stopped before the boat left?}
  S -->|yes| N
  S -->|no| P{Drove, and parking is known to cost that day?}
  P -->|no| Q["Did you make the 7:30 ferry?"]
  P -->|yes| R["Did you make the 7:30 ferry? Remember to pay for parking"]
  Q --> A{The answer}
  R --> A
  A -->|Made it| D[It goes]
  A -->|Missed it| O[The app opens on the next boat]
```

The trip itself: [live-countdown.md](live-countdown.md). When parking costs:
[domain/parking.md](../domain/parking.md). Fixtures:
`service/fixtures/trip-check/`.

## Steps

### Decide whether to ask

The question names the boat by its timetable time and is due 5 minutes after
the departure the trip plans for. When the trip moves to a later boat, so does
the question. Nothing is asked about a boat that is cancelled, skips the
terminal or is gone from the timetable before it leaves, or when the trip has already said the rider can't reach the day's
last boat. An app pack can bring
[a newer version of this decision](app-content.md#ask-a-downloaded-rule).

<!-- code -->
- Web: `tripCheckRule` in [trip-check.ts](../../web/src/lib/engine/trip-check.ts)
- Apple: `rule` in [TripCheck.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripCheck.swift)
- Android: `tripCheckRule` in [TripCheck.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TripCheck.kt)
<!-- /code -->

### Add the parking reminder

Only for a rider who drives to that terminal ([as the parking line
decides](parking.md#show-it-only-to-a-rider-who-drives)), and only when a car
left when they reach the lot has to be paid for that day. Before paid hours on
a paid day it does, because the car is still there when they begin. A price
that isn't known adds nothing: the reminder never guesses.

<!-- code -->
- Web: `parkingCosts` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `costs` in [Parking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Parking.swift)
- Android: `parkingCosts` in [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt)
<!-- /code -->

### Keep it with the trip

The system holds one local notification, replaced each time the trip is
looked at. `Stop` or a swipe before the boat leaves takes it back, as does any
other end of the trip before then, and Reset always does. After the departure
it stands as set. Starting another trip clears the last question. With
[`tripCheck` switched off](../domain/content-packs.md#the-app-pack), nothing is
asked, even when an earlier start of the app had set it.

On Android it has its own channel, `After your trip`, so a rider can turn it
off alone. On iPhone and iPad it comes only when notifications are already
allowed: `On my way` never asks for them there. A trip swiped off the Lock
Screen while the app isn't running still asks.

Not on: Web. The board has no trips.

<!-- code -->
- Apple: `follow` in [TripCheckAlert.swift](../../apple/WhenBoat/App/TripCheckAlert.swift)
- Android: `planCheck` in [LiveTrips.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/LiveTrips.kt); `plan` in [TripChecks.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/TripChecks.kt)
<!-- /code -->

### Take the answer

`Made it` clears the notification and does nothing else. `Missed it`, or a tap
on the notification, opens the app on the answer for the trip's two terminals.
The answers are never stored or sent.

Not on: Web. The board has no trips.

<!-- code -->
- Apple: `openTripCheck` in [TripCheckAlert.swift](../../apple/WhenBoat/App/TripCheckAlert.swift)
- Android: `dismiss` in [TripChecks.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/TripChecks.kt)
<!-- /code -->
