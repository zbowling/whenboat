# Connections: the water shuttle that meets the ferry

**The rider's question.** "Which shuttle gets me to the San Francisco boat?"
Shuttle rows name the ferry they connect with, in both directions.

```mermaid
flowchart LR
  S[Shuttle sailings] --> P[Pair by the timetable]
  F[Ferry sailings] --> P
  P --> R[Realtime removes broken ones]
  R --> W[Name the ferry on the row]
```

Full rules: [connections.md](../domain/connections.md). Fixtures:
`service/fixtures/connections/`.

## Steps

### Pair shuttle and ferry

A shuttle connects with the first ferry its riders have time to walk to, when
the wait isn't long and no later shuttle would do. The way back mirrors it.
Only the timetable makes a pair.
[Rules](../domain/connections.md#the-rule).

<!-- code -->
- Web: `pairDate` in [connections.ts](../../web/src/lib/engine/connections.ts)
- Apple: `pairToFerry`, `pairFromFerry` in [Connections.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Connections.swift)
- Android: `pairToFerry`, `pairFromFerry` in [Connections.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Connections.kt)
<!-- /code -->

### Drop what realtime breaks

A cancelled boat, a late first leg or an early second leg removes the pair.
Realtime never adds one or moves it to another boat.
[Rules](../domain/connections.md#realtime-can-only-remove).

<!-- code -->
- Web: `survives` in [connections.ts](../../web/src/lib/engine/connections.ts)
- Apple: `survives` in [Connections.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Connections.swift)
- Android: `survives` in [Connections.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Connections.kt)
<!-- /code -->

### Show it on the row

The row and its spoken form name the ferries in the engine's words.
[Rules](../domain/connections.md#strings-engine).

<!-- code -->
- Web: `connectionText` in [connections.ts](../../web/src/lib/engine/connections.ts)
- Apple: `text` in [Connections.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Connections.swift)
- Android: `connectionText` in [Connections.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Connections.kt)
<!-- /code -->
