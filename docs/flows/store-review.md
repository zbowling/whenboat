# The store review: when to ask for a rating

**The rider's question.** "It got me there. Why is it asking me something?"
WhenBoat asks for a rating rarely, only after something went well, and never
while the rider has somewhere to be.

The prompt is the system's own: Apple's rating prompt and Google Play's
review card. WhenBoat never draws one, never asks a question first, and has
no button that opens it. The system decides whether anything shows and never
says, so nothing in the app depends on it.

```mermaid
flowchart TD
  O[The app is opened] --> C[Count the day]
  A[A leave alert is set] --> M[A good moment waits]
  B[On my way: at the terminal, and the boat has left] --> M
  M --> D{Two weeks of use, five days, no recent ask?}
  D -->|no| N[Nothing shows]
  D -->|yes| S{The answer alone on screen for 4 seconds?}
  S -->|not yet| W[Keep waiting]
  W --> D
  S -->|yes| R[Record the ask]
  R --> P[The system's own prompt]
```

Fixtures: `service/fixtures/review/`. What is stored:
[privacy/inventory.md](../privacy/inventory.md#stored-on-the-device).

## Steps

### Count the days

The app keeps the date of the first use, how many days it was opened and how
many leave alerts were set. The first use is when the rider answered the
first run, if that was earlier, so someone who has used WhenBoat for months
doesn't start over with an update. Reset forgets all of it. Demo mode counts
nothing.
Not on: Web. The board has no store listing.

<!-- code -->
- Apple: `reviewSeen` in [AppModel+Notices.swift](../../apple/WhenBoat/App/AppModel+Notices.swift); `opened` in [ReviewAsk.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReviewAsk.swift)
- Android: `whileVisible` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `opened` in [ReviewAsk.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/ReviewAsk.kt)
<!-- /code -->

### Notice a good moment

Two things count:

- **A leave alert was set** that will be heard. On the Mac, one set in the
  menu-bar window is counted but never leads to an ask.
- **A boat was caught.** `On my way` found the rider at the terminal and the
  boat has left. A trip that is stopped first, or whose boat is cancelled,
  caught nothing. Woodstock has no `On my way`.

An alert that sounded isn't a good moment: the rider may have missed the
boat. The moment stays in memory and is never saved, because an arrival
comes from the rider's location. An alert's moment ends when the app is
closed. A caught boat's waits for the rider to open the app again.
Not on: Web. The board has no store listing.

<!-- code -->
- Apple: `reviewAlertSet`, `reviewTrip` in [AppModel+Notices.swift](../../apple/WhenBoat/App/AppModel+Notices.swift)
- Android: `noticeArrival` in [LiveTrips.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/LiveTrips.kt); `alertSet`, `arrived` in [StoreReviews.kt](../../android/app/src/main/kotlin/dev/whenboat/app/review/StoreReviews.kt)
<!-- /code -->

### Decide whether to ask

All of these must hold:

- 14 days since the first use, and the app opened on 5 different days.
- No ask in this version, and none in the last 120 days.
- For an alert: at least 3 set so far, this one included, and 15 minutes or
  more before it is time to leave.
- For a caught boat: it left less than 60 minutes ago.
Not on: Web. The board has no store listing.

<!-- code -->
- Apple: `isDue` in [ReviewAsk.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReviewAsk.swift)
- Android: `reviewDue` in [ReviewAsk.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/ReviewAsk.kt)
<!-- /code -->

### Wait for a calm screen

The answer has to be on screen for 4 seconds with nothing over it: no sheet,
picker, first run or note, no advisory banner, no reminder notice and no
trip running. Anything that covers it starts the wait again.
Not on: Web. The board has no store listing.

<!-- code -->
- Apple: `reviewReady` in [AppModel+Notices.swift](../../apple/WhenBoat/App/AppModel+Notices.swift)
- Android: `ReviewPrompt` in [StoreReviews.kt](../../android/app/src/main/kotlin/dev/whenboat/app/review/StoreReviews.kt)
<!-- /code -->

### Ask once

The ask is recorded before the system is told, so a crash or a second window
never asks twice. The Mac's direct download and the Quest app never ask:
neither comes from a store with this prompt.
Not on: Web. The board has no store listing.

<!-- code -->
- Apple: `takeReviewAsk` in [AppModel+Notices.swift](../../apple/WhenBoat/App/AppModel+Notices.swift)
- Android: `take` in [StoreReviews.kt](../../android/app/src/main/kotlin/dev/whenboat/app/review/StoreReviews.kt)
<!-- /code -->
