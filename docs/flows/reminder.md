# The reminder: a horn before it's time to go

**The rider's question.** "Tell me when to leave, so I can stop checking."
The rider arms an alert for one boat, and it stays right when the timetable
or the boat changes.

**What goes in.** One sailing, the minutes and buffer the rider agreed to,
and the newest board on the device. An armed alert never reads location.

```mermaid
flowchart TD
  S[Open the sheet: minutes to start from] --> P[Plan the alert]
  P -->|time left| A[Arm it with the system]
  P -->|too late or cancelled| O[Offer the next boats]
  A --> D[New data arrives]
  D --> F[Find the same sailing]
  F --> R{Reconcile}
  R -->|same or later| A
  R -->|earlier| A
  R -->|cancelled or gone| M[Remove it and say so]
  A --> V[The system hands over the alert]
  V --> C[Check again, then sound or drop it]
```

Full rules: [leave-time.md, "Catch this boat"](../domain/leave-time.md#catch-this-boat-one-off-reminders).
Fixtures: `service/fixtures/reminders/`.

## Steps

### Start from the right minutes

The sheet opens with the usual time, or the armed alert's own minutes. An
estimate from here can only make the alert earlier, and at the terminal there is
none.
[Rules](../domain/travel-time.md#the-reminder-sheet-pinned-in-reminders).

<!-- code -->
- Web: `sheetAccessMinutes`, `remindTarget` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `sheetAccessMinutes`, `remindTarget` in [ReminderSheet.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderSheet.swift)
- Android: `sheetAccessMinutes`, `remindTarget` in [Here.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Here.kt)
<!-- /code -->

### Plan the alert

The alert fires 5 minutes before the sailing's leave-by and says when to
leave. With less time than that left, it fires at the leave-by itself. When
the leave-by has passed, or the boat is cancelled, the plan says so and offers
up to two later boats.
[Rules](../domain/leave-time.md#catch-this-boat-one-off-reminders).

<!-- code -->
- Web: `planReminder` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `plan` in [Reminders.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Reminders.swift)
- Android: `planReminder` in [Reminder.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Reminder.kt)
<!-- /code -->

### Arm it with the system

`Boat horn set for 4:55 PM` shows only after the system accepted the
request. Arming the same sailing again replaces its alert. A change in the sheet
takes the line away until the alert is set again.
[Rules](../domain/leave-time.md#catch-this-boat-one-off-reminders).

<!-- code -->
- Web: `alertFromPlan` in [alert.ts](../../web/src/lib/client/alert.ts)
- Apple: `arm` in [ReminderScheduler.swift](../../apple/Shared/App/ReminderScheduler.swift)
- Android: `arm` in [ReminderManager.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/ReminderManager.kt)
<!-- /code -->

### Find the same sailing

A new timetable can rename a trip. The alert follows its boat when exactly
one sailing has the same service date and scheduled departure. Otherwise it
follows none. A reminder sheet that is open follows its boat the same way, and
offers the boats after it when it is gone. On a date with no verified timetable
the boat isn't gone: the sheet says the timetable is missing and offers nothing.
[Rules](../domain/leave-time.md#reconcile-new-data-for-an-armed-reminder).

<!-- code -->
- Web: `sheetUnlisted`, `findSailing` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `locate`, `sameSailing`, `unlisted` in [Reminders.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Reminders.swift)
- Android: `unlistedSailing`, `sameSailing` in [Reminder.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Reminder.kt)
<!-- /code -->

### Reconcile with new data

Every armed alert is checked when data arrives, with its own saved minutes.
It moves earlier, sounds now, or goes away with a reason, which waits for the
rider when the app is closed. The reason ends with its boat's day at the latest.
An alert never moves later, and missing data changes nothing.
[Rules](../domain/leave-time.md#reconcile-new-data-for-an-armed-reminder).

<!-- code -->
- Web: `applyReconcile` in [alert.ts](../../web/src/lib/client/alert.ts); `reconcile`, `removalHolds` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `reconcile` in [ReminderScheduler.swift](../../apple/Shared/App/ReminderScheduler.swift); `removalEnd` in [ReminderNotices.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderNotices.swift); `reconcile` in [Reminders.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Reminders.swift)
- Android: `reconcile` in [ReminderManager.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/ReminderManager.kt); `reconcile`, `rules`, `removalHolds` in [Reminder.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Reminder.kt)
<!-- /code -->

### Check again when it's due

Systems deliver late. When the alert reaches the app it is checked once
more: dropped when the boat has left, replaced by the reason when the boat
is cancelled, else sounded. It says `Leave by 5:00 PM` until the leave-by and
`Leave now` from then on.
[Rules](../domain/leave-time.md#delivery-the-os-hands-over-a-due-alert).

<!-- code -->
- Web: `applyDelivery` in [alert.ts](../../web/src/lib/client/alert.ts); `deliver` in [reminder.ts](../../web/src/lib/engine/reminder.ts)
- Apple: `deliver` in [ReminderScheduler.swift](../../apple/Shared/App/ReminderScheduler.swift); `deliver` in [Reminders.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Reminders.swift)
- Android: `onAlarm` in [ReminderManager.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/ReminderManager.kt); `deliver` in [Reminder.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Reminder.kt)
<!-- /code -->
