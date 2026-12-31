# Voice: ask without looking

**The rider's question.** "When's the next ferry?", asked aloud. The spoken
answer is the engine's own sentence, so it can't disagree with the screen.
Siri on Apple devices uses it. The other engines carry the same functions, so
the fixtures hold every copy to one wording.

```mermaid
flowchart LR
  Q[A phrase] --> T[Work out the two terminals]
  T --> A[Say the answer]
  Q --> N[Say the next ferries]
  Q --> R[Say the alert is set]
  Q --> C[Ask, then cancel an alert]
```

Full rules: [siri.md](../domain/siri.md). Fixtures: `service/fixtures/siri/`.

## Steps

### Say the answer

The route, then the engine's spoken answer. With a screen it says only the
first sentence. [Rules](../domain/siri.md#the-answer-dialog).

<!-- code -->
- Web: `answerDialog` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `answer` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `answerDialog` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->

### Say the next ferries

The next three rows, each with its day and its leave-by. With no rows it says
the answer. [Rules](../domain/siri.md#the-next-ferries-dialog).

<!-- code -->
- Web: `nextFerriesDialog` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `nextFerries` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `nextFerriesDialog` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->

### Work out the other terminal

When a phrase names one terminal, the other is the rider's usual one, else
the one with the most sailings. The rest are named after the answer.
[Rules](../domain/siri.md#one-terminal-named).

<!-- code -->
- Web: `terminalChoice` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `terminalChoice` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `terminalChoice` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->

### Say the alert is set

The confirmation is spoken only after the system accepted the alert. For a
chosen boat the timetable doesn't list, it says the boat is gone, or that the
day has no verified timetable. [Rules](../domain/siri.md#reminders).

<!-- code -->
- Web: `reminded`, `missingSailing` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `reminded`, `missingSailing` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `reminded`, `missingSailing` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->

### Cancel an alert

It picks the armed alert with the earliest departure still ahead, asks, and
removes it only after a yes. [Rules](../domain/siri.md#cancelling-an-alert).

<!-- code -->
- Web: `cancelChoice` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `cancelChoice` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `cancelChoice` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->

### Say the next shuttle

Woodstock's riders often don't say which way, so both directions are
answered, the last used first.
[Rules](../domain/siri.md#woodstock-the-next-shuttle).

<!-- code -->
- Web: `shuttleDialog` in [voice.ts](../../web/src/lib/engine/voice.ts)
- Apple: `shuttle` in [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift)
- Android: `shuttleDialog` in [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
<!-- /code -->
