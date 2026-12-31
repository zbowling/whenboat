# Flows

What WhenBoat does, one rider question at a time. Each page explains why a
flow exists, draws it, and lists its steps in order. Every step links to its
full rules and to the code that carries it out on the web, Apple and Android.
The code links back to the step.

Read a flow page first, then its rules in [domain/](../domain/leave-time.md),
then the fixtures, then the code. Stop when you know enough.

| Flow | What it covers |
|---|---|
| [The answer](answer.md) | Choosing the boat, the state, the words and the rows |
| [Arrive by](arrive-by.md) | The boat that gets a rider there by a time they set |
| [The first launch](welcome.md) | The screens a new rider goes through, the sheet after an update, and pinned routes |
| [The trip](trip.md) | Which two terminals to show, and when that changes |
| [The terminal picker](terminal-picker.md) | The map and the list a rider picks a terminal from |
| [Where you are](where-you-are.md) | Taking a fix and naming the closest terminal |
| [Time to the terminal](time-to-terminal.md) | The minutes behind every leave-by, and too far |
| [The reminder](reminder.md) | Arming an alert, keeping it right, sounding it |
| [The live countdown](live-countdown.md) | The Lock Screen countdown and `On my way` |
| [After the trip](trip-check.md) | Asking whether the rider made the boat, and the parking reminder |
| [The glance](glance.md) | Widgets and other surfaces that can't tick |
| [The track](track.md) | Boats and the buoy on a rail of time |
| [Directions](directions.md) | The link to the right gate in a map app |
| [Connections](connections.md) | The water shuttle that meets the ferry |
| [Advisories](advisories.md) | Choosing and dismissing the banner |
| [Suspended boats](suspensions.md) | Marking boats the operator's alert calls suspended, and stopping the countdown |
| [Route alerts](route-alerts.md) | Opt-in notifications about the routes a rider picked |
| [Live boats](live-boats.md) | From the operator's feed to one line per boat |
| [Share a boat](share-a-boat.md) | The picture and link a rider sends from Live boats, and what the link says later |
| [The likely boat](likely-boat.md) | Guessing which boat runs each sailing in the timetable |
| [How full the boat usually is](how-full.md) | Past passenger counts beside the likely boat, and the bike spots warning |
| [Parking](parking.md) | The price or the live count at the terminal's lot |
| [Cars in the ferry lots](parked-cars.md) | How busy the terminals' lots look on the 3D map, as scenery |
| [Voice](voice.md) | What Siri and Shortcuts say |
| [The store review](store-review.md) | When the apps ask for a rating |
| [The age range](age.md) | What the app store says about age, and what is held back |
| [Helping improve WhenBoat](sharing.md) | What a rider can choose to share, and when the app asks |
| [Timetable data](timetable-data.md) | Publishing, syncing and building a board |
| [App content](app-content.md) | Words and settings the apps take from a download |

## How the links work

Every `###` heading under a page's `## Steps` is a step. Code names the step
it carries out on the last line of its doc comment:

```swift
/// The first sailing that can still be caught.
/// Flow: docs/flows/answer.md#choose-the-boat
```

Use the same line in Swift, Kotlin and TypeScript. Inside a long function, put
`// Flow: …` above the lines that do the step. One declaration can carry
several. Mark the function that makes the decision, not its callers or views.

`make flows` finds the markers and writes the code list under each step.
Don't edit between `<!-- code -->` and `<!-- /code -->` by hand.

## Changing a flow

1. Change the step here and its rules in `docs/domain/`, then the fixtures.
   The full recipe is [add-a-feature.md](../guides/add-a-feature.md).
2. Change the code the step lists, on every platform.
3. For a new step, add the heading and a marker on each platform. When a
   platform has no code for it, say why on its own line:
   `Not on: Web. The board shows no countdown.`
4. Run `make flows`, then `make flows-drift`.

A new page needs a rider's question, a chart, a link to its rules and
fixtures, its steps and a row in the table above.

## What the check catches

| Command | What it does |
|---|---|
| `make flows` | Rewrites the code lists, then checks every link |
| `make flows-check` | Runs the tests and the check without writing. CI fails on it |
| `make flows-drift` | Lists steps whose code changed since `origin/main` on some platforms only, or without a change to the page |

The check fails when a marker names a step that doesn't exist, when a step
lacks code on a platform without a `Not on:` line, when a code list is out of
date, or when a link on a page is broken.

The drift list never fails a build. A fix to one platform is often right, and
the list says which code to compare it with. It can't tell whether two
implementations agree. The [fixtures](../../service/fixtures/) do that.

## Not here

- Layout, motion and controls: [design/](../design/README.md) and
  `docs/platforms/`. Which surface shows what: [surfaces.md](../surfaces.md).
- Share links: [share-links.md](../domain/share-links.md).
- Words in each language: [localization.md](../localization.md).
- The email list on whenboat.com: [beta-signup.md](../marketing/beta-signup.md).
