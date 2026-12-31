# The glance: widgets and other surfaces that can't tick

**The rider's question.** "What time do I leave?", asked of a Home Screen, a
wrist or a menu bar. These surfaces redraw rarely, so they show a clock time
and never a countdown that could be wrong. A watch complication shows the
system's own timer while a
[watch countdown](../surfaces.md#watch-countdown) runs.

**What goes in.** The same answer as the main screen
([answer.md](answer.md)), for the trip chosen without a location
([trip.md](trip.md)).

```mermaid
flowchart LR
  A[The answer] --> T[A title that stays true]
  T --> R[Redraw at the next change]
  R --> A
```

Full rules: [leave-time.md, "Widgets"](../domain/leave-time.md#widgets-and-other-surfaces-that-cant-tick).
Fixtures: `service/fixtures/glance/`. Which surface shows what:
[surfaces.md](../surfaces.md).

## Steps

### Say it as a clock time

The title is `Leave 5:00` with `5:20 ferry` under it, also when the main
screen says `Leave now`. With no time to the terminal it is
`Departs at 5:20`, and a widget says where the boat goes under it. In every
other state the title is the engine's headline over its detail, which names
the next boat with its day. A face too small for that shows `LEAVE` or
`DEPARTS` over the time, or only the boat when there is no time.
[Rules](../domain/leave-time.md#widgets-and-other-surfaces-that-cant-tick).
Not on: Web. The board is always a live page.

<!-- code -->
- Apple: `absoluteTitle`, `ferry`, `glanceDetail` in [Glance.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Glance.swift)
- Android: `glanceText` in [GlanceText.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/GlanceText.kt)
<!-- /code -->

### Redraw when the glance changes

A glance redraws at the answer's next change, leaving out the changes it
doesn't show: the minute countdown and a departed boat's arrival. An estimate
going stale and a suspended boat's leave time both count.
[Rules](../domain/leave-time.md#widgets-and-other-surfaces-that-cant-tick).
Not on: Web. The board is always a live page.

<!-- code -->
- Apple: `entries` in [LeaveTimeline.swift](../../apple/Shared/Widgets/LeaveTimeline.swift); `glanceNextChange` in [Glance.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Glance.swift)
- Android: `glanceNextChange` in [GlanceText.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/GlanceText.kt)
<!-- /code -->
