# Arrive by: the boat for a time

**The rider's question.** "Which boat gets me there by 9:00?" The rest of the
app answers for the next boat. This flow starts from the time they need to be
somewhere and works back to when to leave.

**What goes in.** The board and the plan, as for [the answer](answer.md), plus
the time, when it was set, and the minutes from the ferry to where they're
going.

```mermaid
flowchart TD
  S[Set the time] --> A[When each boat gets there]
  F[Find an address] --> Q
  Q[Ask the router about a pin] --> P
  P[Minutes for a place] --> A
  A --> C{A boat in time?}
  C -->|yes| B[The latest one, 5 min to spare if possible]
  C -->|no| N[Say why, and offer the soonest]
  B --> W[The answer for that boat, and the lines]
  N --> W
  A --> R[The arrival on each row]
```

Full rules: [arrive-by.md](../domain/arrive-by.md).
Fixtures: `service/fixtures/arrive/`.

## Steps

### Set the time

A time with no date is the next time the clock reads it, and an hour that
repeats in autumn has two of them. A new setting starts at the first full hour,
at least an hour away, that a boat makes. − and + move the clock's own reading
by 15 minutes, and do nothing when that isn't earlier or later than the time
set. In the hour that repeats, the second of the two counts when the first is
on the wrong side. The label names the day when it isn't today.
The sheet closes, with nothing saved, when another destination comes on screen:
its time and place were for the other one. So does the pin's map when its
terminal changes.
[Rules](../domain/arrive-by.md#what-the-rider-sets).

<!-- code -->
- Web: `startTime` in [ends-ui.ts](../../web/src/lib/client/ends-ui.ts); `arriveByLabel`, `nextTimeOfDay`, `stepTime`, `firstTime` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `arriveByLabel`, `firstTime`, `nextTimeOfDay`, `stepTime` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift)
- Android: `arriveByLabel`, `nextTimeOfDay`, `stepTime`, `firstTime` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### Find an address

While the rider types, the service is asked what the text could mean. The one
they pick puts the pin there and names the place; the closest number on a street
asks them to check the pin. Where the service has no address search
the field goes and the pin stays. Offline the map is off, so there is neither.
[Rules](../domain/arrive-by.md#what-is-asked-about-a-place).

<!-- code -->
- Web: `placeSearch` in [ends-ui.ts](../../web/src/lib/client/ends-ui.ts); `findPlaces` in [place-search.ts](../../web/src/lib/client/place-search.ts)
- Apple: `ask` in [PlaceSearch.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PlaceSearch.swift)
- Android: `ask` in [PlaceSearch.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/PlaceSearch.kt)
<!-- /code -->

### Ask the router

Once a pin stays put, the service is asked how long the way is, by its rounded
point, the terminal and the direction. The answer is kept with the place. When
it is slow, busy or can't be reached, the table answers.
[Rules](../domain/arrive-by.md#what-is-asked-about-a-place).

<!-- code -->
- Web: `pinMoved` in [ends-ui.ts](../../web/src/lib/client/ends-ui.ts); `openQuestions` in [ends.ts](../../web/src/lib/client/ends.ts); `createRouter` in [router.ts](../../web/src/lib/client/router.ts); `routerPoint` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `askFor` in [AppModel+Ends.swift](../../apple/WhenBoat/App/AppModel+Ends.swift); `ask` in [PinScreen.swift](../../apple/WhenBoat/Views/PinScreen.swift); `questions` in [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift); `ask` in [PlaceRouter.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PlaceRouter.swift); `routerPoint` in [Routed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Routed.swift); `question` in [TripEnds.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripEnds.swift)
- Android: `ask` in [PlaceRouter.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/PlaceRouter.kt); `question` in [PlaceRoutes.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/PlaceRoutes.kt); `askFor` in [EndsController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/EndsController.kt); `routesFor` in [PinScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PinScreen.kt); `routerPoint` in [Routed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Routed.kt)
<!-- /code -->

### Time a place

The router's answer gives the minutes between a point on the map and the
terminal, in either direction. Until there is one, the bundled travel table
does, unless the trip's boats use other gates. Without either, the rider picks
their own.
[Rules](../domain/arrive-by.md#minutes-for-a-place).

<!-- code -->
- Web: `endMinutes` in [ends.ts](../../web/src/lib/client/ends.ts); `placeMinutes`, `routedMinutes` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `PinScreen` in [PinScreen.swift](../../apple/WhenBoat/Views/PinScreen.swift); `placeMinutes` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `minutes` in [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift); `routedMinutes` in [Routed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Routed.swift)
- Android: `placeTime` in [Ends.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Ends.kt); `PinScreen` in [PinScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PinScreen.kt); `placeMinutes` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt); `routedMinutes` in [Routed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Routed.kt)
<!-- /code -->

### Work out when each boat gets there

The timetable's arrival, a fresh delay and the minutes after the ferry,
rounded up. [Rules](../domain/arrive-by.md#when-a-boat-gets-the-rider-there).

<!-- code -->
- Web: `thereAt` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `thereAt` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift)
- Android: `thereAt` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### Choose the boat for the time

The latest boat with 5 minutes to spare, then the latest that is tight. If
none gets there in time, the one that gets there soonest. It is always the boat
the answer names, so at the terminal one past its leave time is out.
[Rules](../domain/arrive-by.md#which-boat).

<!-- code -->
- Web: `computeArriving` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `init` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift)
- Android: `inTime` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### Word the lines

When the rider gets there, how early or late that is, and what the next boat
would mean. [Rules](../domain/arrive-by.md#the-lines).

<!-- code -->
- Web: `computeArriving` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `next` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift)
- Android: `next` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### Say when it can't be done

One reason, in a fixed order, and the soonest boat. The row with the time says
`Can't make 9:00 AM` when that is certain.
[Rules](../domain/arrive-by.md#when-no-boat-gets-there).

<!-- code -->
- Web: `computeArriving`, `useInstead` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `useInstead`, `whyNot` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `ArriveProblem` in [ArriveProblem.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/ArriveProblem.swift)
- Android: `ArriveProblemLines` in [MainScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt); `whyNot`, `useInstead` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### List when each boat gets there

Every boat of the day still in port. One with a known arrival gets it and its
difference; any other keeps its usual words. [Rules](../domain/arrive-by.md#the-lines).

<!-- code -->
- Web: `arrivingRows` in [model.ts](../../web/src/lib/client/model.ts); `computeArriving` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `arriving` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `rows` in [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift)
- Android: `around` in [Ends.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Ends.kt); `Arrive` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->
