# Event boats: the game and back

**The rider's question.** "Is there a boat to the game, and when does it come
back?"

**State:** the service answers at `/events`. No app or site asks.

```mermaid
flowchart LR
  F[Operator's feed] --> D[Find the event dates]
  D --> W[Work out the boats]
  H[Start times and boats entered by hand] --> W
  W --> O[Usual outbound times]
  W --> R[Return: likely range and latest time]
```

Rules: [domain/event-boats.md](../domain/event-boats.md).

## Steps

### Find the event dates

After each timetable import, the dates on which the feed takes out the
services that make way for event boats. Holidays are left out. A feed that
can't be read leaves the last dates in place.
[Rules](../domain/event-boats.md#rules).
Not on: Web, Apple, Android. The service reads the feed.

<!-- code -->
- Service: `eventDates`, `collectEvents` in [dates.ts](../../service/src/lib/events/dates.ts)
<!-- /code -->

### Work out the boats

The usual boats for that start time, and the return as a range that ends at
the latest time the operator gives. An unknown start time gives neither.
[Rules](../domain/event-boats.md#rules).
Not on: Web, Apple, Android. The service sends them ready to show.

<!-- code -->
- Service: `boatEvents` in [serve.ts](../../service/src/lib/events/serve.ts)
<!-- /code -->
