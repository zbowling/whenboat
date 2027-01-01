# The first launch: what new riders see, and what an update shows

**The rider's question.** "What can this do for me, and how do I set it up?"
A new rider goes through a few short screens, each with one thing to say yes
or no to. A rider who updated sees one small sheet about what is new.

```mermaid
flowchart TD
  L["Where are you leaving from?"] --> T[A trip is on screen]
  T --> O{Opened by its icon?}
  O -->|no| A[The answer. The rest waits for an ordinary open]
  O -->|yes| F["Which ferries do you ride? Pin them, with or without alerts"]
  F --> S[Help improve WhenBoat?]
  S --> C["You're all set: what else it can do"]
  C --> A
  U[After an update] --> N{Something new for this rider?}
  N -->|yes| H[One small sheet under the countdown]
  N -->|no| A
```

Woodstock has one route, so its rider is asked about the shuttle's alerts
instead of picking ferries, and it has no last screen.

Nothing is picked or turned on for the rider. The system's questions come only
after a tap that says what they are for. `Not now` is on every screen that
turns something on, and saying no never comes back as a question.

A pin and an alert are two things. The star keeps a route in `Your ferries`,
at the top of the terminal picker, on this device only. The bell adds
[route alerts](route-alerts.md). The last screen's clips are drawn by the
app, so they are in the rider's language, and are in Settings under
`What it can do`, [in About](../design/components.md#about) right after the
version. The Quest app and the Mac have no `On my way`, so neither
shows that clip.

Fixtures: `service/fixtures/welcome/`.

## Steps

### Choose the screens

The first question's `Continue` is off for a moment while the system handles
the [age range request](age.md#ask-the-store). After it is answered, the
screens are, in order: the ferries
to pin (Woodstock: its alerts), [sharing](sharing.md) and what else the app
can do. Leave out alerts where the build, the device or the
[age group](age.md#decide-what-to-offer) has none, and then the ferries screen
only pins. Leave out sharing where the age group may not share. A new rider
never sees the sheet after an update, because these screens cover it.
Not on: Web. The board has no first launch.

<!-- code -->
- Apple: `steps`, `started` in [Welcome.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Welcome.swift)
- Android: `steps`, `Started` in [Welcome.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Welcome.kt)
<!-- /code -->

### Go from screen to screen

The screen the rider is on is saved, so closing the app keeps their place. It
shows at the next ordinary open: from a widget, a reminder, an alert or a link
the rider gets their answer. A saved screen that is no longer offered gives
way to the next one that is. Back goes to the one before, and there is none
before the first.
Not on: Web. The board has no first launch.

<!-- code -->
- Apple: `at`, `next`, `back` in [Welcome.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Welcome.swift)
- Android: `at`, `next`, `back` in [Welcome.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Welcome.kt)
<!-- /code -->

### Pin a route

The ferries are listed from the terminal on screen first, with the trip on
screen at the top, then the rest. Turning on a route's alerts pins it too,
wherever that was done. Turning them off keeps the pin. Unpinning turns the
alerts off first. A route whose terminal was renamed keeps its pin.
When notifications are refused the route is still saved, and the app says that
they are off, with the way to the settings, as after [the bell](route-alerts.md#tap-the-bell).
Not on: Web. The board keeps no list of routes.

<!-- code -->
- Apple: `pin`, `unpin` in [AppModel+Welcome.swift](../../apple/WhenBoat/App/AppModel+Welcome.swift); `absorbing`, `groups` in [Welcome.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Welcome.swift)
- Android: `AppViewModel` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `rememberYourFerries` in [YourFerries.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/YourFerries.kt); `pin` in [Welcome.kt](../../android/app/src/main/kotlin/dev/whenboat/app/welcome/Welcome.kt); `absorbPicks`, `ferryGroups` in [Welcome.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Welcome.kt)
<!-- /code -->

### Switch to a pinned route

A tap on a pinned route shows it, as a [pick](trip.md). It leaves from the
terminal the rider is at, else from the terminal on screen when that is one
of its two ends, else the way its next boat goes.
Not on: Web. The board keeps no list of routes.

<!-- code -->
- Apple: `openFerry` in [AppModel+Welcome.swift](../../apple/WhenBoat/App/AppModel+Welcome.swift); `way` in [Welcome.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Welcome.swift)
- Android: `openFerry` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `ferryWay` in [Welcome.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Welcome.kt)
<!-- /code -->

### Tell riders what is new

The sheet shows at an ordinary open when there is news the rider hasn't seen,
a trip is set up, `On my way` isn't running, no other question has shown since
the app was opened, and the rider doesn't have what it offers already. It
sits below the countdown, which stays in view. WhenBoat's lists at most three
routes: the one on screen, then the latest remembered trips. An answer ends
it. Leaving the app with it open doesn't count as one, but it shows at most
twice.
Not on: Web. The board has nothing to turn on.

<!-- code -->
- Apple: `hasNews`, `newsDone`, `newsLeft`, `offered` in [Welcome.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Welcome.swift)
- Android: `hasNews`, `newsDone`, `newsLeft`, `offeredFerries` in [Welcome.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Welcome.kt)
<!-- /code -->
