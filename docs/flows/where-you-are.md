# Where you are: the terminal the rider is at or near

**The rider's question.** "It knows I'm at the office, right?" With location
on, the app names the closest terminal, and stays quiet when it can't tell.

**What goes in.** One location fix, the bundled travel table, and the
terminal held from the last few minutes. The fix stays in memory: it is
never stored, logged or sent.

```mermaid
flowchart TD
  F[Take a fix] --> E[Show the first reading]
  E --> J
  F --> A{At a terminal's gate?}
  A -->|yes| H[Hold the terminal]
  A -->|no| C[Compare every pair of terminals]
  C -->|one is plainly nearest| H
  C -->|unclear| Q[Keep the candidates]
  Q --> H
  H --> T[The trip and the travel time]
  H --> N[Near you, in the picker]
  T --> J[The journey line]
  T --> R[Fix again before this one expires]
  R --> F
```

Full rules: [commute-model.md](../domain/commute-model.md#closest-terminal-nearestterminal).
Fixtures: `service/fixtures/near/`, `labels/`, `pace/` (`refixAt`).

## Steps

### Take a fix

One fix is taken when the main screen appears, on pull to refresh and on a
tap, only while the switch is on and permission is given. Widgets, the
watch, Siri and reminders never take one.
[Rules](../domain/commute-model.md#when-fixes-are-taken).

<!-- code -->
- Web: `#locate` in [here-session.ts](../../web/src/lib/client/here-session.ts)
- Apple: `requestFix` in [HereController.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController.swift)
- Android: `locate` in [HereSession.kt](../../android/app/src/main/kotlin/dev/whenboat/app/here/HereSession.kt)
<!-- /code -->

### Show the first reading

Until a fix counts, the journey line reads `You · finding your location…`.
The first reading within 100 m replaces it with the distance and the time at
once (`about 15 min walk`), while the same request goes on to a sharper one,
which drops the `about`. That
early reading names no terminal, turns no trip, and is never held or
remembered. [Rules](../domain/travel-time.md#the-first-reading).

Not on: Web. The browser gives one reading per request, so there is no early
one. The board still shows `finding your location…` until it comes.

<!-- code -->
- Apple: `showEarly` in [HereController.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController.swift)
- Android: `early` in [HereState.kt](../../android/app/src/main/kotlin/dev/whenboat/app/here/HereState.kt)
<!-- /code -->

### Check for a terminal's gate

A precise fix within about 100 m of one gate, after its own error, means the
rider is at that terminal, whichever operator's gate it is. Two equally near
terminals mean neither.
[Rules](../domain/commute-model.md#at-a-terminal-atterminal).

<!-- code -->
- Web: `atTerminal` in [near.ts](../../web/src/lib/engine/near.ts)
- Apple: `atTerminal` in [Near.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift)
- Android: `atTerminal` in [Near.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Near.kt)
<!-- /code -->

### Compare two terminals

Of two terminals, the nearer is the one that is plainly quicker to reach by
the travel table. An old, rough or moving fix, or one on the water, decides
nothing. [Rules](../domain/commute-model.md#which-of-two-is-nearer-nearerend).

<!-- code -->
- Web: `nearerEnd` in [near.ts](../../web/src/lib/engine/near.ts)
- Apple: `nearerEnd` in [Near.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift)
- Android: `nearerEnd` in [Near.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Near.kt)
<!-- /code -->

### Name the closest terminal

A terminal is the closest when it beats every other within 20 km. Otherwise
the result is up to three candidates, and none is named.
[Rules](../domain/commute-model.md#closest-terminal-nearestterminal).

<!-- code -->
- Web: `nearestTerminal` in [near.ts](../../web/src/lib/engine/near.ts)
- Apple: `nearestTerminal` in [Near.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift)
- Android: `nearestTerminal` in [Near.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Near.kt)
<!-- /code -->

### Hold the terminal

One stray fix doesn't move the rider. A held terminal changes only after a
second fix at least 20 seconds later agrees, and lapses after 15 minutes.
[Rules](../domain/commute-model.md#hysteresis-nearhold).

<!-- code -->
- Web: `nearHold` in [near.ts](../../web/src/lib/engine/near.ts)
- Apple: `next` in [NearHold.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/NearHold.swift)
- Android: `nearHold` in [NearHold.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/NearHold.kt)
<!-- /code -->

### List the terminals near you

The picker offers up to four terminals: the held one, then those within 30
minutes, quickest first. The group is left out when it would say nothing new.
[Rules](../domain/commute-model.md#near-you-the-pickers-closest-terminals).

<!-- code -->
- Web: `nearYou` in [near.ts](../../web/src/lib/engine/near.ts)
- Apple: `nearYou` in [Near.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift)
- Android: `nearYou` in [Near.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Near.kt)
<!-- /code -->

### Fix again before it expires

While the screen stays up, the next fix comes 45 seconds before the estimate
in use expires, so an answer from here doesn't lapse.
[Rules](../domain/commute-model.md#when-fixes-are-taken).

<!-- code -->
- Web: `refixDue` in [here.ts](../../web/src/lib/client/here.ts); `refixAt` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `refixAt` in [CommuteRules.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/CommuteRules.swift); `scheduleRefix` in [HereController.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController.swift)
- Android: `tripRefixAt` in [HereState.kt](../../android/app/src/main/kotlin/dev/whenboat/app/here/HereState.kt); `refixAt` in [CommuteRules.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/CommuteRules.kt)
<!-- /code -->

### Draw the journey line

`You · 0.6 mi away · 15 min walk`, or `You · finding your location…` while
the first fix is on its way, shows above the first terminal while the
fix counts and the rider is away from both ends. Its minutes are the ones
the leave time used, never a second estimate. A pair whose boats use another
operator's gates has the distance alone
([why](../domain/leave-time.md#several-operators)).
[Rules](../domain/commute-model.md#the-journey-line).

<!-- code -->
- Web: `legLabel`, `youLine` in [journey.ts](../../web/src/lib/engine/journey.ts)
- Apple: `legLabel`, `youLine` in [Journey.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Journey.swift)
- Android: `legLabel`, `youLine` in [Journey.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Journey.kt)
<!-- /code -->
