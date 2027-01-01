# The track: how close it is, as a picture

**The rider's question.** "How much slack do I have?" Boats move towards the
pier on a rail of time. The buoy marks the rider's cut-off for the way they
are getting there.

```mermaid
flowchart LR
  A[The answer] --> P[Phase of each boat]
  P --> W[Window of minutes on the rail]
  W --> B[Boats, marks and the buoy]
  B --> L[Places for the panel's width]
```

Full rules: [track-continuum.md](../design/track-continuum.md). Fixtures:
`service/fixtures/track/`.

## Steps

### Tell each boat's phase

By the clock and the timetable a boat is approaching, boarding or departed.
The dock time is the departure less the boarding lead.
[Rules](../design/track-continuum.md#33-the-buoy).

<!-- code -->
- Web: `boatPhase` in [track.ts](../../web/src/lib/engine/track.ts)
- Apple: `boatPhase` in [Track.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Track.swift)
- Android: `boatPhase` in [Track.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Track.kt)
<!-- /code -->

### Set the window

The minutes on the rail come from the gap between boats and the slowest way
the rider could choose. Changing the way never rescales it.
[Rules](../design/track-continuum.md#31-the-window-w).

<!-- code -->
- Web: `continuumWindow` in [track.ts](../../web/src/lib/engine/track.ts)
- Apple: `continuumWindow` in [TrackContinuum.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackContinuum.swift)
- Android: `continuumWindow` in [TrackContinuum.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TrackContinuum.kt)
<!-- /code -->

### Place boats by time alone

Each usable sailing today sits at its minutes to the pier. The rider's way
changes a boat's look and the buoy, never where a boat is. While the rider is at
the terminal, today's boats say when they depart and arrive, whatever boat is
picked, and have no buoy
([rules](../design/track-continuum.md#at-the-terminal)).
[Rules](../design/track-continuum.md#32-which-sailings-and-their-roles).

<!-- code -->
- Web: `continuum` in [track.ts](../../web/src/lib/engine/track.ts)
- Apple: `gateWords` in [TrackAtTerminal.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackAtTerminal.swift); `continuum` in [TrackContinuum.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackContinuum.swift)
- Android: `continuum` in [TrackContinuum.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TrackContinuum.kt)
<!-- /code -->

### Fit it to the panel

The engine turns minutes into points for a width. Boats that would overlap
become beads, and the rider's boat is always drawn whole.
[Rules](../design/track-continuum.md#35-positions-continuumlayoutrail-width).

<!-- code -->
- Web: `continuumLayout` in [track.ts](../../web/src/lib/engine/track.ts)
- Apple: `continuumLayout` in [TrackContinuum.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackContinuum.swift)
- Android: `continuumLayout` in [TrackContinuum.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TrackContinuum.kt)
<!-- /code -->
