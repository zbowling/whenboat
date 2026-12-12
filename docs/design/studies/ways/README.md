# Could another way save this boat?

Open [the demo](index.html) offline. Compare Walk, Bike and Drive, then expire
the estimates. All times are invented. The draft uses a fixed Monday at
4:48 PM in the terminal's time zone.

![A driver can leave at 17:00 and arrive at 17:45](example.png)

## What the rider gains

The [answer](../../../domain/leave-time.md) can name ways to catch an earlier
boat. Try expanding that note in place. Keep the chosen way's answer visible.
Compare leave deadlines for **one** sailing, including the early margin.
Show the arrival difference only when both arrivals are published.

| Way | Travel including parking | Arrive early | Leave for 5:20 | Time left at 4:48 |
| --- | --- | --- | --- | --- |
| Walk | 31 min | 5 min | 4:44 | 4 min short |
| Bike | 19 min | 5 min | 4:56 | 8 min |
| Drive | 16 min including 4 to park and walk | 5 min | 5:00 | 12 min |

Walking catches the 6:05. Leaving by 5:29 gives 41 minutes.
Switching to Bike saves 45 minutes at the destination, just as much
as driving. Driving buys four more minutes before leaving.

## Choices to test

- Start collapsed on the main screen. The demo opens the comparison to
  show the rows. Compare with a sheet opened from the mode row.
- A tap changes this trip only. Keep the terminal default. Offer the
  original choice in the same list. Never move an armed alert silently.
- Ask riders which boat they would take and when they would leave.
  Check whether they confuse time left with time saved.

## Cases for the engines

Use the same fix and each mode's own freshness bound in
[travel time](../../../domain/travel-time.md). Compare the result of a tap,
including parking exactly once. Keep Bus or another way manual. Omit
missing estimates. Hide the comparison without a usable alternative,
on an active trip or with an expired timetable. A cancellation removes
the row's target. A delay buys zero minutes. At the deadline show
`Leave now`. One second past it, the mode cannot promise that boat.

Start with hand-written 12 h and 24 h cases in all three engines.
Include identical arrivals, overnight arrivals, a missing arrival and a
stale Bike fix beside a fresh Walk fix. Translate the spoken summary
and each row in all six catalogs. Announce the selected way and deadline.
Keep focus on the selected row.

Try this on WhenBoat's phone, tablet, Mac window and web board. Leave the
short shuttle trip, glance surfaces and spoken answer unchanged. The
demo uses sample copy and a static wave. It changes no app behavior.
