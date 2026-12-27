# Suspended boats: don't send riders to an empty dock

**The rider's question.** "Is my boat running?" The timetable lists every
boat even while the operator says the service is suspended. WhenBoat stops
the countdown and marks the boats.

```mermaid
flowchart LR
  R[Read the operator's alerts] --> M[Mark the boats]
  M --> S[Stop the countdown]
  M --> A[Say it in the reminder]
```

Full rules: [suspensions.md](../domain/suspensions.md). Fixtures:
`service/fixtures/suspensions/`.

## Steps

### Read the operator's alerts

The service finds the routes an alert calls suspended, and until when. An
alert that goes early is kept as `unconfirmed` until its stated end or a
notice that service has resumed.
[Rules](../domain/suspensions.md#what-counts-as-suspended).
Not on: Web, Apple, Android. Clients read the finished list.

<!-- code -->
- Service: `suspensionsAfter` in [suspensions.ts](../../service/src/lib/suspensions.ts)
<!-- /code -->

### Mark the boats

Each device marks the boats of a listed route that leave in that time. They
stay in the list and can't be the next boat.
[Rules](../domain/suspensions.md#marking).

<!-- code -->
- Web: `markSuspended` in [suspension.ts](../../web/src/lib/engine/suspension.ts)
- Apple: `marked` in [Suspensions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Suspensions.swift)
- Android: `marked` in [Suspension.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Suspension.kt)
<!-- /code -->

### Stop the countdown

When the next boat is marked, the answer is `Suspended` or `Unconfirmed` with
the timetable's times. [Rules](../domain/suspensions.md#the-answer).

<!-- code -->
- Web: `computeAnswer` in [answer.ts](../../web/src/lib/engine/answer.ts)
- Apple: `haltedBoats` in [Suspensions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Suspensions.swift)
- Android: `haltedBoats` in [Suspension.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Suspension.kt)
<!-- /code -->

### Say it in the reminder

A reminder for a marked boat still sounds and says the boat may not run.
[Rules](../domain/suspensions.md#reminders).

<!-- code -->
- Web: `alertText` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `reword` in [ReminderScheduler.swift](../../apple/Shared/App/ReminderScheduler.swift); `reworded` in [ReminderText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderText.swift)
- Android: `armedText` in [Reminder.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Reminder.kt)
<!-- /code -->
