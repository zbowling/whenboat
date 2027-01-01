# The trip: which two terminals to show

**The rider's question.** "I opened the app. Does it already know which boat
I mean?" In the morning it shows the way out, in the evening the way back,
without a setting for home or work.

**What goes in.** The terminal the rider is at or near
([where-you-are.md](where-you-are.md)), a pick, the trip memory kept on the
device, and the clock.

```mermaid
flowchart TD
  G{Trip in progress?} -->|yes| K[Keep it]
  G -->|no| M{A live pick?}
  M -->|yes| U[Use the pick]
  M -->|no| L{A located terminal?}
  L -->|yes| D[Way back, habit, or likely destination]
  L -->|no| T[Recent look, way back, or time of day]
  D --> X[Never towards where the rider is]
  T --> X
  X --> S[Show it, then remember the look]
```

Full rules: [commute-model.md, "Which trip"](../domain/commute-model.md#2-which-trip-choosetrip).
Fixtures: `service/fixtures/trip/`. Widgets, the watch and the tile follow the
same steps without a location (`decision` there).

## Steps

### Keep a trip in progress

After `On my way`, the trip's two terminals stay until it ends. Location, the
clock and a trip opened from outside never change them. The flip button and the
pickers go away while it runs, and `Stop` ends it.
[Rules](../domain/commute-model.md#while-a-trip-runs).

The board has no `On my way`, so it never gives its engine a trip.

<!-- code -->
- Web: `chooseByRules` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `heldTrip` in [AppModel+Live.swift](../../apple/WhenBoat/App/AppModel+Live.swift); `byRules` in [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift)
- Android: `pair` in [LiveTrips.kt](../../android/app/src/main/kotlin/dev/whenboat/app/live/LiveTrips.kt); `flipDirection` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `StopsRow` in [MainScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt); `input` in [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt); `inProgress` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Settle a pick

A flip, a choice in the picker or an opened link is a pick, and it wins at
once. The picker changes one end and keeps the other. Choosing today's To as
From swaps the trip ([rules](../domain/commute-model.md#a-pick-changes-one-end)).
A pick lasts until two hours after the rider last saw it, or until they
are at a different terminal from the one where they picked. Location never
ends a pick in its first 15 minutes.
[Rules](../domain/commute-model.md#a-manual-pick).

<!-- code -->
- Web: `pickStop`, `pickLive`, `settlePick`, `pickTrip` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `choose` in [TerminalPickerView.swift](../../apple/WhenBoat/Views/TerminalPickerView.swift); `settle`, `pick`, `pickStop` in [Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Trip.swift); `pickLive` in [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift)
- Android: `pickStop` in [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt); `pickStop`, `picked`, `settlePick`, `pickTrip` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Start from the located terminal

The trip starts where the rider is. Its other end is today's way back when
they came in that way, else their habit from there, else the likely
destination. On a first run, with no trip known yet, the first fix's terminal
starts the trip before a second fix confirms it. A trip already known when the
rider taps `Continue` shows at once, and the location updates it.
[Rules](../domain/commute-model.md#likely-destination).

<!-- code -->
- Web: `chooseByRules` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `tripLocated`, `setupUseLocation` in [AppModel+Location.swift](../../apple/WhenBoat/App/AppModel+Location.swift); `near` in [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift)
- Android: `tripLocated` in [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt); `near` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Take up an unfinished first run

The app was closed before its first trip was remembered. Opened again, with
location on and no trip known, it finds the terminal again before it shows a
trip, so the rider never sees a pair nobody chose.
[Rules](../domain/commute-model.md#what-each-answer-does).

Not on: Web. The board has no screen for finding a terminal: it asks for the
position at each visit and says so under the route.

<!-- code -->
- Apple: `startTrips` in [AppModel+Trip.swift](../../apple/WhenBoat/App/AppModel+Trip.swift)
- Android: `takeUpFirstRun` in [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt)
<!-- /code -->

### Guess the destination

With no habit, the guess is the terminal with the most sailings from here on
today's timetable. A guess teaches the memory nothing.
[Rules](../domain/commute-model.md#likely-destination).

<!-- code -->
- Web: `defaultDestination` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `defaultDestination` in [Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Trip.swift)
- Android: `defaultDestination` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Choose without a location

The trip just looked at stays for two hours, or until its boat leaves. Then
comes its way back. With no look today, the time of day decides: the usual
morning trip, then its way back from noon.
[Rules](../domain/commute-model.md#without-a-located-terminal).

<!-- code -->
- Web: `lastDeparture`, `chooseByRules` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `lastDeparture` in [Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Trip.swift); `lookedAt`, `timeOfDay` in [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift)
- Android: `lastDeparture`, `unlocated`, `timeOfDay` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Never head towards the rider

An automatic trip that ends plainly where the rider is gets turned round. A
fix on the water, or faster than a walk, never turns one, and neither a pick
nor a trip in progress is ever turned.
[Rules](../domain/commute-model.md#never-towards-where-you-are-rule-5).

<!-- code -->
- Web: `neverTowardsHere` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `neverTowardsHere` in [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift)
- Android: `neverTowardsHere` in [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt)
<!-- /code -->

### Delete what an older version stored

Older versions kept saved commutes instead of a trip. The first start moves them
into the times to each terminal, the remembered trips and the rest, stores that,
and deletes the old copy. It goes by what is stored, so a copy that a backup or
an older version brings back goes too.
[Rules](../domain/commute-model.md#the-old-copy-is-deleted).

<!-- code -->
- Web: `startPrefs` in [old-commutes.ts](../../web/src/lib/client/old-commutes.ts)
- Apple: `upgraded` in [Settings.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Settings.swift); `settled` in [TripSetup.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSetup.swift)
- Android: `settleTrips` in [AppGraph.kt](../../android/app/src/main/kotlin/dev/whenboat/app/AppGraph.kt); `withoutTheOldCopy` in [SettingsSerializer.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/SettingsSerializer.kt)
<!-- /code -->

### Remember the look

A trip shown for ten seconds, or acted on, is written to the memory on the
device: the terminals, the date, rounded times and the minutes used. It
holds no coordinates and is never sent.
[Rules](../domain/commute-model.md#trip-memory).

<!-- code -->
- Web: `recordLook` in [trip.ts](../../web/src/lib/engine/trip.ts)
- Apple: `record` in [TripMemory.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripMemory.swift)
- Android: `recordLook` in [TripMemory.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TripMemory.kt)
<!-- /code -->

### Hold the trip on screen

While the screen stays up, the trip changes only on a tap, a confirmed
terminal, a new timetable, or a fix that turns it round. An open
reminder sheet keeps its boat even when the trip turns. Rules that follow the
clock wait for the next time the screen is shown.
[Rules](../domain/commute-model.md#precedence).

<!-- code -->
- Web: `current` in [main.ts](../../web/src/lib/client/main.ts)
- Apple: `shownInstead` in [TripDevice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripDevice.swift); `choose` in [TripVisit.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripVisit.swift)
- Android: `choose` in [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt)
<!-- /code -->
