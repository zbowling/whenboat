# Time to the terminal: the minutes behind every leave-by

**The rider's question.** "How long will it take me?" Near departure,
with location on and a travel time known from there, the answer comes from
where the rider is. Everywhere else it is their usual time.

**What goes in.** The fix, the bundled travel table, how the rider gets to
this terminal, their pace and buffer, and past looks in the trip memory.

```mermaid
flowchart TD
  W[Way for this terminal] --> U[Usual time]
  W --> B[Look the fix up in the travel table]
  B --> E[Narrow it with the router's answer]
  E --> P[Scale by pace, never below the floor]
  P --> H[Hold the estimate]
  U --> H
  U -->|location off, none set| N[No time: count to the boat]
  N --> A
  H --> R[Minutes for each sailing]
  B -->|no way there| F[Too far: count to the boat]
  B -->|no usable fix, none set| N
  F --> G[Tell surfaces without location]
  R --> A[The plan for the answer]
  F --> A
```

Full rules: [travel-time.md](../domain/travel-time.md) and
[commute-model.md, "Travel time"](../domain/commute-model.md#3-travel-time-the-estimate-your-pace-and-the-buffer).
Fixtures: `service/fixtures/travel/`, `pace/`, `flag/`.

## Steps

### Read the way for this terminal

Walk, bike, drive or a custom time is remembered per terminal, with an
app-wide default. The terminal the trip leaves from decides. An unknown value
is a walk. [Rules](../domain/commute-model.md#getting-there).

<!-- code -->
- Web: `gettingThereFor`, `chooseMode` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `chooseMode` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift); `gettingThere` in [TripSetup.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSetup.swift)
- Android: `forTerminal`, `chooseMode` in [Pace.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt)
<!-- /code -->

### Look the fix up

The bundled table turns a fix into a band: a lower and an upper bound in
minutes. It gives none for a fix that is old, rough, off the grid or cut off
by water. [Rules](../domain/travel-time.md#lookup-fix--band).

<!-- code -->
- Web: `travelBand` in [travel.ts](../../web/src/lib/engine/travel.ts)
- Apple: `band` in [Travel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Travel.swift)
- Android: `travelBand` in [Travel.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Travel.kt)
<!-- /code -->

### Ask for a more exact time

The table is cautious. With `More exact times` on, the app asks the travel
time service about where the rider is, rounded to its 50 m grid, in the
background: the table's minutes show meanwhile. It is off until the rider
says yes to a question that shows once, under the answer. Nothing is asked
without a boat inside 90 minutes, from a rough or moving fix, near a point
already answered, while the answer starts from a saved place or a cleared
start, or for a rider the app store says is under 13. The answers
stay on the device. [Rules](../domain/travel-time.md#more-exact-times).

<!-- code -->
- Web: `question` in [here.ts](../../web/src/lib/client/here.ts); `drawExactAsk` in [main.ts](../../web/src/lib/client/main.ts); `asksHere` in [exact.ts](../../web/src/lib/engine/exact.ts)
- Apple: `asksHere` in [Exact.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Exact.swift); `consider` in [ExactTimes.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ExactTimes.swift)
- Android: `question` in [HereState.kt](../../android/app/src/main/kotlin/dev/whenboat/app/here/HereState.kt); `exact` in [HereController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/HereController.kt); `asksHere` in [Exact.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Exact.kt)
<!-- /code -->

### Narrow the estimate

An answer for a point within 200 m of the fix narrows the table's band. It
can only bring the upper bound down and the lower bound up, and "can't make
it" stays with the table. Where the two disagree, the table stands.
[Rules](../domain/travel-time.md#more-exact-times).

<!-- code -->
- Web: `exactBand` in [exact.ts](../../web/src/lib/engine/exact.ts)
- Apple: `exactBand` in [Exact.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Exact.swift); `narrowed` in [HereController+Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift)
- Android: `exactBand` in [Exact.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Exact.kt)
<!-- /code -->

### Scale by pace

The rider's pace scales the upper bound, rounded up. It never goes below the
floor, which is what a fast rider can't beat.
[Rules](../domain/commute-model.md#the-floor).

<!-- code -->
- Web: `bandFloor`, `pacedMinutes` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `bandFloor`, `pacedMinutes` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift)
- Android: `bandFloor`, `pacedMinutes` in [Pace.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt)
<!-- /code -->

### Know the usual time

Without an estimate the app uses the rider's typed time, else 10 minutes.
Looks with location can only raise it until there are five days of them, and
then they replace it.
[Rules](../domain/commute-model.md#without-an-estimate-your-usual-time).

<!-- code -->
- Web: `usualMinutes` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `usualMinutes` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift)
- Android: `usualMinutes` in [Pace.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt)
<!-- /code -->

### Know when there is no time

With location off, and no time typed or learned, there is nothing to work
from. The plan says so, and the answer counts to the boat. The same goes
near departure with location on when no fix places the rider and they have no
time of their own. Widgets, the watch, Siri and the tile never see a fix, so
they do it for a trip no look has ever timed. A device with no location at all keeps the 10 minutes.
[Rules](../domain/leave-time.md#no-time-to-the-terminal).

<!-- code -->
- Web: `#trip` in [here-session.ts](../../web/src/lib/client/here-session.ts); `drawBoard` in [main.ts](../../web/src/lib/client/main.ts); `locationOff` in [settings-ui.ts](../../web/src/lib/client/settings-ui.ts); `untimed`, `unplaced`, `neverTimed` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `untimed`, `unplaced`, `neverTimed` in [EngineUntimed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineUntimed.swift); `untimed`, `neverTimed` in [TripSurface.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSurface.swift)
- Android: `shownPlan`, `glancePlan` in [TripsInputs.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripsInputs.kt); `untimed`, `unplaced`, `neverTimed` in [Untimed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Untimed.kt)
<!-- /code -->

### Invite the rider to turn location on

With location off, `On my way` stays in view, greyed, and so do walk, bike and
drive once FROM has a time (in Woodstock, always). A tap says why they need
location and how to turn it on, and opens the app's page in the phone's
settings when the phone won't ask again. `Custom time` still works, and
`Set a custom time` in that sheet goes straight to the minutes. [Rules](../design/mode-picker.md#with-location-off).

<!-- code -->
- Web: `createLocationSheet` in [location-sheet.ts](../../web/src/lib/client/location-sheet.ts); `drawLocation` in [main.ts](../../web/src/lib/client/main.ts)
- Apple: `openLocationSettings` in [AppModel+LocationOff.swift](../../apple/WhenBoat/App/AppModel+LocationOff.swift); `GettingThereRow` in [GettingThereRow.swift](../../apple/WhenBoat/Views/GettingThereRow.swift); `LocationSheet` in [LocationSheet.swift](../../apple/WhenBoat/Views/LocationSheet.swift)
- Android: `EndsRoute` in [EndsRoute.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/EndsRoute.kt); `LocationSheet` in [LocationSheet.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LocationSheet.kt); `locationOff` in [MainModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainModel.kt); `GettingThereRow` in [TravelModeRow.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TravelModeRow.kt)
<!-- /code -->

### Hold the estimate

The minutes don't jitter with each fix. Going below the usual time takes two
precise fixes that agree. An estimate above it stays when its fix gets old or
the next one fails, until the rider opens the app again more than 15 minutes
after it. When the next fix has no estimate but is plainly farther away, the
straight line or the drive figure takes over.
[Rules](../domain/commute-model.md#the-candidate-the-hold-and-the-basis).

<!-- code -->
- Web: `holdCandidate`, `paceHold`, `unbandedBasis` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `candidate`, `next`, `unbandedBasis` in [PaceHold.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PaceHold.swift)
- Android: `holdCandidate`, `paceHold`, `unbandedBasis` in [PaceHold.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/PaceHold.kt)
<!-- /code -->

### Give each sailing its minutes

The estimate from here applies to today's boats once the answer's boat is
within 90 minutes. Below the usual time, it applies only to boats inside
those 90 minutes. Other days keep the usual time.
[Rules](../domain/commute-model.md#the-candidate-the-hold-and-the-basis).

<!-- code -->
- Web: `paceBasis`, `rowBasis` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `rowBasis` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift); `basis` in [PaceHold.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PaceHold.swift)
- Android: `paceBasis`, `rowBasis` in [PaceHold.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/PaceHold.kt)
<!-- /code -->

### Say whether a boat can be reached

A boat past its leave-by, with a usable band, reads `might make it` or
`can't … there in time`. "Can't" takes a confident band whose fastest time
still misses the boat, with five more minutes on the day's last one.
[Rules](../domain/travel-time.md#per-sailing).

<!-- code -->
- Web: `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `reach` in [Engine.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Engine.swift)
- Android: `reach` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Know when it's too far

A walk or bike with no route from here gives no leave time. The answer counts
to the boat, the footnote says `Too far to walk from here`, and `On my way`
goes. Nothing asks for location, which is on. A moving or rough fix counts
when everywhere it could be is that far. The straight line at top speed is also a floor under every
estimate, so missing data can't make a trip look short.
[Rules](../domain/travel-time.md#too-far-from-here).

<!-- code -->
- Web: `beyondWalkBasis` in [pace.ts](../../web/src/lib/engine/pace.ts); `straightFromHere` in [travel.ts](../../web/src/lib/engine/travel.ts)
- Apple: `beyondWalkBasis` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift); `straightFromHere` in [TooFar.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TooFar.swift)
- Android: `beyondWalkBasis` in [Pace.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt); `straightFromHere` in [Straight.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Straight.kt)
<!-- /code -->

### Tell surfaces that have no location

The app leaves a flag on the device when it says too far. Widgets, the watch
and Siri read it for ten minutes, for the same terminal and way only.
[Rules](../domain/travel-time.md#the-too-far-flag).

<!-- code -->
- Web: `tooFarFromFlag`, `nextTooFarFlag` in [flag.ts](../../web/src/lib/engine/flag.ts)
- Apple: `tooFar`, `next` in [TooFarFlag.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TooFarFlag.swift)
- Android: `tooFarFromFlag`, `nextTooFarFlag` in [TooFarFlag.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TooFarFlag.kt)
<!-- /code -->

### Notice the rider is at the terminal

At the gate the travel time to today's boats is zero and the answer counts to
the departure: `Departs in 8 min`. Any operator's gate at the terminal counts,
also for a pair with no estimate from here. Today's rows and track give arrivals
in place of leave times, whatever boat is picked, and a boat after midnight or on
another day keeps its leave time
([track.md](track.md#place-boats-by-time-alone)). When the answer is about such a
boat, or the last one is past its time, the footnote names the usual minutes.
The notes still say that an earlier boat is cancelled, and never when to leave.
[Rules](../domain/commute-model.md#at-the-terminal).

<!-- code -->
- Web: `isAtGate` in [answer.ts](../../web/src/lib/engine/answer.ts); `atFrom`, `atTerminalText` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `atTerminalText`, `atTerminalNotes` in [EngineTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineTrip.swift); `atFrom` in [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift)
- Android: `gateNotes` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt); `atFrom`, `atTerminalText` in [PaceText.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/PaceText.kt)
<!-- /code -->

### Put the plan together

The usual time, the held estimate, the buffer and the too-far result become
one plan. The answer, the rows, the footnote and the journey line all read
that plan.
[Rules](../domain/commute-model.md#the-candidate-the-hold-and-the-basis).

<!-- code -->
- Web: `commutePlan` in [commute.ts](../../web/src/lib/engine/commute.ts)
- Apple: `tripHere` in [HereController+Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift); `tripPlan` in [TripSurface.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSurface.swift)
- Android: `travel` in [HereState.kt](../../android/app/src/main/kotlin/dev/whenboat/app/here/HereState.kt)
<!-- /code -->
