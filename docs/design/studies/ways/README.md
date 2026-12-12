# How much longer can I stay?

Open [the offline demo](index.html). At 4:48, tap the 6:05 row. Set a
sample reminder, then move the demo clock past 4:56. The rider bikes
throughout. The times are invented.

![The next ferry and two choices for staying at work](example.png)

## One way to the terminal, three boats

The [office question](../../../product.md#3-the-core-moments) is whether
to finish a task. Keep the existing mode, countdown and sailing rows.
Put the next arrival beside the answer. Use the space below it for
two different departures. No mode comparison or extra heading.

| Ferry | Leave by | Arrives | More time at work than the 5:20 |
| --- | --- | --- | --- |
| 5:20 | 4:56 | 5:45 | — |
| 6:05 | 5:41 | 6:30 | 45 min |
| 7:00 | 6:36 | 7:25 | 100 min |

Try the last column **only inside the existing reminder sheet**.
Compare leave deadlines, since parking allowances can vary by sailing.
Name the reference ferry. Omit the difference when either deadline
is missing or the difference is nonpositive. Test against the same
sheet without the sentence. Can someone who needs another half hour
give a pickup time without opening anything?

## Boundaries

The sample uses 19 minutes to bike and 5 minutes to arrive early. At
4:56 the answer is `Leave now`. The 4:57 example assumes a fresh estimate
from the same starting point. The rider has stayed at work. Someone
already moving gets [trip progress](../../../domain/live-activity.md)
instead. The demo only shows reachable options. Preserve the engine's
still-in-port notes and the full timetable, including past leave times.

A reminder never changes the headline's sailing. Recheck on tap, confirm
only after system acceptance and preserve other alerts. The demo simulates
one alert at a time. It does not schedule notifications.

Use the native reminder sheet on Apple and Android and the board's dialog.
Keep a single spoken label per row. Wrap at large sizes. Keep Woodstock's
short shuttle flow and glance surfaces unchanged. Before implementation,
pin different parking times, a cancelled row, a missing arrival, an
expired schedule, midnight and both clock formats in all three engines.
