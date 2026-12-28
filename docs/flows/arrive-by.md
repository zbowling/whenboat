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
repeats in autumn has two of them. − and + move the clock's own reading. The
label names the day when it isn't today. [Rules](../domain/arrive-by.md#what-the-rider-sets).

<!-- code -->
- Web: `stepTime` in [ends-ui.ts](../../web/src/lib/client/ends-ui.ts); `arriveByLabel`, `nextTimeOfDay` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `arriveByLabel`, `nextTimeOfDay` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `firstTime`, `step` in [TripEnds.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripEnds.swift)
- Android: `firstTime`, `step` in [TripEnds.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/TripEnds.kt); `arriveByLabel`, `nextTimeOfDay` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### Time a place

The bundled travel table gives the minutes between a point on the map and the
terminal, in either direction. Without them, or where the trip's boats use
other gates, the rider picks their own.
[Rules](../domain/arrive-by.md#minutes-for-a-place).

<!-- code -->
- Web: `endMinutes` in [ends.ts](../../web/src/lib/client/ends.ts); `placeMinutes` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `PinScreen` in [PinScreen.swift](../../apple/WhenBoat/Views/PinScreen.swift); `placeMinutes` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `minutes` in [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift)
- Android: `placeTime` in [Ends.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Ends.kt); `PinScreen` in [PinScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PinScreen.kt); `placeMinutes` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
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

One reason, in a fixed order, and the soonest boat.
[Rules](../domain/arrive-by.md#when-no-boat-gets-there).

<!-- code -->
- Web: `computeArriving` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `whyNot` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `ArriveProblem` in [ArriveProblem.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/ArriveProblem.swift)
- Android: `ArriveProblemLines` in [MainScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt); `whyNot` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->

### List when each boat gets there

Every boat of the day still in port. One with a known arrival gets it and its
difference; any other keeps its usual words. [Rules](../domain/arrive-by.md#the-lines).

<!-- code -->
- Web: `arrivingRows` in [model.ts](../../web/src/lib/client/model.ts); `computeArriving` in [arrive.ts](../../web/src/lib/engine/arrive.ts)
- Apple: `arriving` in [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift); `rows` in [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift)
- Android: `around` in [Ends.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Ends.kt); `Arrive` in [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
<!-- /code -->
