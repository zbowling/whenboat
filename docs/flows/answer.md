# The answer: when do I leave, and for which boat

**The rider's question.** "Can I finish this, or do I go?" The rider opens
the app, or glances at a widget, and reads one line: `Leave here in 12 min`.

**What goes in.** A board for the pair ([timetable-data.md](timetable-data.md)),
the injected `now`, the minutes to the terminal with the arrive-early buffer
([time-to-terminal.md](time-to-terminal.md)), and a picked boat when the
rider tapped one. The same inputs give the same answer everywhere.
Surfaces that can't tick word it as a clock time ([glance.md](glance.md)).

```mermaid
flowchart TD
  B[Board, now, minutes] --> T[Time each sailing]
  T --> C[Choose the boat]
  P[Rider tapped a later boat] --> C
  C --> S{Decide the state}
  S -->|a boat to catch| W[Word the answer]
  S -->|none left to catch| I[A boat still in port?]
  I --> W
  W --> R[List the rows and the boat you're on]
  R --> N[Wake at the next change]
```

Full rules: [leave-time.md](../domain/leave-time.md). Fixtures:
`service/fixtures/scenarios/`, `picked/`, `rows/`, `suspensions/`, `gates/`,
`labels/`.

## Steps

### Time each sailing

The leave-by is the departure less the minutes to the terminal and the
buffer. A fresh estimate counts only when it is earlier than the timetable,
so a delay never gives extra time. A cancelled or skipped sailing can't be
caught, and a missing update cancels nothing. The deadline is inclusive.
[Rules](../domain/leave-time.md#per-sailing).

<!-- code -->
- Web: `evaluate`, `catchable` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `evaluate` in [Engine.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Engine.swift)
- Android: `evaluate`, `catchable` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Choose the boat

The answer is about the first sailing that can still be caught, by
departure, then scheduled time, then id. The one after it is the next option.
[Rules](../domain/leave-time.md#choosing-the-answer).

<!-- code -->
- Web: `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `order` in [Engine.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Engine.swift); `choose` in [EngineText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineText.swift)
- Android: `options` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Pick a later boat

A tap on a boat's row makes the answer about that boat. A boat past its leave
time reads `Leave now` until it leaves. A pick that can't be reached, or isn't
on the board, changes nothing. At the terminal, neither does a boat past its
own time.
Only the main screen and the timetable read a pick: widgets, Siri and the
countdown stay on the next boat.
[Rules](../domain/leave-time.md#a-picked-sailing).

<!-- code -->
- Web: `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `choose` in [EngineText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineText.swift)
- Android: `pickedAt` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Tap a row

Every boat the rider can catch or still might make is a tap target, the one
already in the panel and boats with no leave time included, and the tap always does the same thing: the
panel shows it. Other rows are plain text. Reminders are set from the panel, never from a
row. [Rules](../domain/leave-time.md#a-picked-sailing).

<!-- code -->
- Web: `canShow` in [model.ts](../../web/src/lib/client/model.ts)
- Apple: `canShow` in [HereController+Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift)
- Android: `canShow` in [MainModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainModel.kt)
<!-- /code -->

### Go back from a picked boat

The panel links to the boat the answer would choose without the pick, by its
time: `Show 5:20 ferry`. There is no link when that answer has no boat to
leave for today, or is about the same boat.
[Rules](../domain/leave-time.md#a-picked-sailing).

<!-- code -->
- Web: `wayBack` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `wayBack` in [WayBack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/WayBack.swift)
- Android: `wayBack` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### The boat of a leave alert

Once a leave alert has sounded, its boat stays in the panel past its leave
time, so `On my way` is still there for it. It goes when the boat leaves, or
when the rider goes back to the next ferry or taps another boat.
[Rules](../domain/leave-time.md#a-picked-sailing).

<!-- code -->
- Web: `heldBoat` in [alert.ts](../../web/src/lib/client/alert.ts)
- Apple: `heldBoat` in [AppModel+Pick.swift](../../apple/WhenBoat/App/AppModel+Pick.swift)
- Android: `heldBoats` in [PickedBoat.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PickedBoat.kt)
<!-- /code -->

### Decide the state

Checked in order: suspended by the operator's alert
([suspensions.md](suspensions.md#stop-the-countdown)), at the terminal, leave or
leave now (or, with no time to the terminal, the boat's own countdown), no
service today, no more today, expired, unverified. Expired or missing data
never reads as "no boats".
[Rules](../domain/leave-time.md#choosing-the-answer).

<!-- code -->
- Web: `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `decideState` in [EngineText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineText.swift)
- Android: `stateFor` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### A boat still in port

When no boat today can be caught on the rider's minutes, one may still be at
the dock. The answer then talks about that boat (`Leave now`, `Too late to
walk`) and never says `No more boats today`.
[Rules](../domain/leave-time.md#a-boat-still-in-port).

<!-- code -->
- Web: `waysThatCatch`, `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `catchingWays` in [Engine.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Engine.swift); `stillInPortText` in [EngineText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineText.swift)
- Android: `catchingWays`, `chance`, `stillInPort` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Count to the boat when there is no time

With no time to the terminal, the answer says when the boat departs and never
when to leave: `Departs in 22 min`. That is so with location off, and near
departure when the rider is too far away or can't be placed. The footnote
says which.
[Rules](../domain/leave-time.md#no-time-to-the-terminal).

<!-- code -->
- Web: `planNow`, `computeAnswer`, `untimedDetail` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `planNow`, `untimedHeld` in [EngineUntimed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineUntimed.swift)
- Android: `state` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt); `planNow`, `untimedLines` in [Untimed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Untimed.kt)
<!-- /code -->

### Word the answer

The engine writes the headline, the detail, the next option, the notes and
the spoken sentence from the string catalog. Screens show them as they are.
[Rules](../domain/leave-time.md#text-english-identical-on-every-platform).

<!-- code -->
- Web: `missedNote`, `computeAnswer`, `noBoatsAhead` in [answer.ts](../../web/src/lib/engine/answer.ts); `thenText` in [pace.ts](../../web/src/lib/engine/pace.ts)
- Apple: `missedNote`, `noBoatsAhead`, `leaveText`, `nextLine` in [EngineText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineText.swift)
- Android: `missed`, `lines`, `noBoatsAhead` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->

### Name the gate

Where the terminal has gates, the line about the answer's boat ends with the
one it leaves from: `5:20 ferry · Gate G`. The trip, the countdown and the
rows say it too. Lines about any other boat don't.
[Rules](../domain/leave-time.md#the-gate).

<!-- code -->
- Web: `afterGate` in [i18n.ts](../../web/src/lib/engine/i18n.ts)
- Apple: `afterGate` in [I18n.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/I18n.swift); `gated` in [LiveWords.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveWords.swift)
- Android: `afterGate` in [I18n.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/I18n.kt); `gated` in [Live.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Live.kt)
<!-- /code -->

### List the rows

Each sailing still in port gets a row. Its status says why it can't be
boarded, whether it can still be reached from here, or its leave-by, with
the arrival beside it. The main screen lists the first three, whatever their
status, and highlights the boat the panel says when to leave for.
[Rules](../domain/leave-time.md#spoken-answer-footnote-and-rows-engine-strings).

<!-- code -->
- Web: `upcoming` in [model.ts](../../web/src/lib/client/model.ts); `rowStatus`, `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `rows` in [ClockState.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState.swift); `rowItems` in [EngineStrings.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineStrings.swift)
- Android: `rows` in [MainModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainModel.kt); `rows` in [AnswerParts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/AnswerParts.kt)
<!-- /code -->

### Set the rows out as a table

The main screen and the timetable show each row in columns: when to leave,
when it departs, when it arrives. Any other words go under the times, and a
heading names each day.
[Rules](../domain/leave-time.md#spoken-answer-footnote-and-rows-engine-strings).

<!-- code -->
- Web: `tableDay`, `tableCells` in [labels.ts](../../web/src/lib/engine/labels.ts)
- Apple: `tableDay`, `tableCells` in [Labels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Labels.swift)
- Android: `tableDay`, `tableCells` in [Table.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Table.kt)
<!-- /code -->

### Show the boat you're on

The latest boat that has left and hasn't arrived by the timetable gets one
quiet line above the rows: `departed · arrives 5:45`. It is never called
live. [Rules](../domain/commute-model.md#the-boat-youre-on).

<!-- code -->
- Web: `departedRow` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `departedRow` in [EngineStrings.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineStrings.swift)
- Android: `departedRow` in [AnswerParts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/AnswerParts.kt)
<!-- /code -->

### Wake at the next change

The answer names the next instant its text can change: a minute boundary, an
estimate going stale, a fix expiring, a boat leaving, midnight at the
terminal. Surfaces redraw then and never poll.
[Rules](../domain/leave-time.md#widgets-and-other-surfaces-that-cant-tick).

<!-- code -->
- Web: `computeAnswer`, `nextTextChange` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `nextTextChange` in [EngineRefresh.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineRefresh.swift)
- Android: `nextTextChange` in [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt)
<!-- /code -->
