# The live countdown: on the Lock Screen, and on the way

**The rider's question.** "Am I still going to make it?" The countdown sits
on the Lock Screen from the tap until the boat leaves, and after `On my way`
it says whether the rider will be there in time.

**What goes in.** The board, the followed boat, the alert's or the sheet's
minutes, and, on a trip with location, fixes taken while it runs. The web
board has the engine but no countdown to show it on.

```mermaid
flowchart TD
  A[Alerts set] --> P[Pick one alert's boat]
  P --> S[Follow a boat]
  S --> F[Find it on the newest board]
  F --> C[Count down to the leave time]
  C -->|last call passes| R[Roll to the next boat]
  R --> C
  C -->|On my way| O[Start a trip]
  O --> G{May location run?}
  G -->|yes| K[Read each fix: on track, close, can't, arrived]
  G -->|no| T[Timetable only]
  K -->|can't| R
  K --> E[End when the boat leaves]
  T --> E
```

Full rules: [live-activity.md](../domain/live-activity.md). Fixtures:
`service/fixtures/live/`.

## Steps

### Pick one alert's countdown

With several alerts set, one countdown shows: the soonest boat's. It keeps the
place after its alert sounds, until its boat leaves, and then the next alert's
turn comes. A countdown the rider started, with `On my way` or `Show on Lock
Screen`, comes before any alert's.
[Rules](../domain/live-activity.md#one-countdown-at-a-time).

<!-- code -->
- Web: `countdownAlert` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `countdownAlert`, `turn`, `Shown` in [Glance.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Glance.swift); `rolledTo` in [LiveActivityRun.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift)
- Android: `plan` in [LiveUpdate.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/LiveUpdate.kt); `countdownAlert` in [GlanceText.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/GlanceText.kt)
<!-- /code -->

### Find the followed boat

The countdown looks its boat up on the newest board by id, then by date and
scheduled time. With no board that vouches for the date, the last content
stays. [Rules](../domain/live-activity.md#when-the-sailing-cant-be-resolved).

<!-- code -->
- Web: `build` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `build` in [LiveMake.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveMake.swift)
- Android: `build` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Count down to the leave time

Every instant comes from one leave-by: `Leave now`, last call, boarding and
departure. The leave-by never moves later than one already shown.
[Rules](../domain/live-activity.md#the-instants).

<!-- code -->
- Web: `countdown` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `countdown` in [LiveCountdown.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveCountdown.swift)
- Android: `countdown` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Roll to the next boat

At last call, with no trip running, it follows the next boat today and names
the old one until it leaves. A cancelled boat rolls at once. It never says
"missed". [Rules](../domain/live-activity.md#the-next-boat-switch-missed).

<!-- code -->
- Web: `build` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `build` in [LiveMake.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveMake.swift)
- Android: `build` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Start a trip

`On my way` is offered for a boat today within 90 minutes that hasn't left.
Only a tap starts it. Opening a link never does.
[Rules](../domain/live-activity.md#starting-a-trip).

<!-- code -->
- Web: `offer` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `offersTrip`, `onMyWayStart` in [LiveActivityRun.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift)
- Android: `start` in [LiveTrips.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/LiveTrips.kt); `offer` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Check that location may run

Before every fix, and at every launch, one gate asks whether the trip is
still running, the boat hasn't left, the 90 minutes aren't up and permission
still stands. If not, location stops. The trip goes on without it until its
boat leaves.
[Rules](../domain/live-activity.md#the-gate-when-location-must-stop).
Not on: Web. The board runs no trips.

<!-- code -->
- Apple: `check` in [LiveTripRun.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveTripRun.swift)
- Android: `tripGate` in [TripGate.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/TripGate.kt)
<!-- /code -->

### Judge the trip from a fix

Each fix gives one claim: arrived, can't, on track, close, or nothing.
"Can't" takes two precise fixes 20 seconds apart, because it changes who
picks the rider up. [Rules](../domain/live-activity.md#claims-engine-rules).

<!-- code -->
- Web: `cannotRaw`, `classify` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `cannotRaw`, `classify` in [LiveTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveTrip.swift)
- Android: `cannotRaw`, `classify` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Word the trip

The claim, the arrival and `If you miss it` come from the engine. When a fix
expires its claim goes, and the timetable's words stay.
[Rules](../domain/live-activity.md#moving-to-the-next-boat-and-back).

<!-- code -->
- Web: `tripContent` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `tripContent` in [LiveTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveTrip.swift)
- Android: `tripContent` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Go back to the first boat

A newer confident fix that can reach the earlier boat undoes a "can't". So
does `On my way` for a boat that rolled away at last call.
[Rules](../domain/live-activity.md#moving-to-the-next-boat-and-back).

<!-- code -->
- Web: `build` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `build` in [LiveMake.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveMake.swift)
- Android: `build` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### End it

It ends when the followed boat has left, with the arrival and the next boat
as its last words. On the last boat it says `No more boats today`. The
rider can stop it at any time, and every countdown showing that boat goes.
[Rules](../domain/live-activity.md#ending).

<!-- code -->
- Web: `cancelledLast`, `ended`, `gone` in [live.ts](../../web/src/lib/engine/live.ts)
- Apple: `stops` in [LiveActivityRun.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift); `cancelledLast`, `ended` in [LiveCountdown.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveCountdown.swift); `gone` in [LiveTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveTrip.swift)
- Android: `cancelledLast`, `ended`, `gone` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### Schedule the next look

No server pushes updates. The phone looks again at the next instant the
content can change, and the content is written to stay true if the system is
late. [Rules](../domain/live-activity.md#keeping-it-current-without-push).
Not on: Web. The board shows no countdown.

<!-- code -->
- Apple: `nextLook` in [LiveActivityRun.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift)
- Android: `scheduleLook` in [LiveTrips.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/LiveTrips.kt)
<!-- /code -->
