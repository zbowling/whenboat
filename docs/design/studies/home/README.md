# Last boat home

Open [the demo](index.html) offline. Try the reminder, expand Commute
defaults and change the way from work. Switch the demo case to At home,
Away, Last boat cancelled or Alert declined. Times are invented.
The demo simulates a reminder in memory. It never asks for permission.

![The work side uses Bike and the home side uses Drive](example.png)

## Two ends of one commute

Try Home and Work as labels for public terminals. Pick a pair with service
in both directions and the usual way from each side. Store the two terminal
IDs, two modes and selected days on this device only. Exclude them from
backup. Forget commute removes the pair and its reminder. No address,
geofence, background lookup or inference about where someone sleeps.

Use the [trip picker](../../../domain/commute-model.md) to recognize a
side. A deliberate selection or a trip in progress wins. For a fresh,
unambiguous match on a selected day, suggest the opposite terminal.
Else keep the existing picker and offer the saved route manually.
A one-trip change leaves the default intact. Weekends can use the
ordinary terminal setting. Compare weekday defaults with a day picker
for hybrid schedules. Keep setup optional in Settings.

## One evening, one reminder

Start with a quiet line under the return timetable. Tapping opens the
detail shown in the demo. Compare this with showing the line only when
the final sailing becomes the main answer. Ask riders which version
gives them enough time to wrap up.

Use the [last sailing rule](../../../domain/leave-time.md) for this
direction and service day. Use the terminal's time zone, including
departures past midnight. Only claim a last boat with complete, verified
coverage. Never substitute tomorrow's first boat. Distinguish a boat
still in port from one the rider can reach. Show the existing alternative
ways if the selected way misses it.

| Fixed Monday at 4:48 PM | Leave by | Offer once |
| --- | --- | --- |
| 5:20 ferry, 15 min walk, 5 min early | 5:00 | 4:55 |
| Same ferry, 19 min bike, 5 min early | 4:56 | 4:51 |
| Alert time reached or passed | Keep the answer | No |
| Final sailing cancelled, all others gone | No more boats today | No |
| Expired or partial schedule | Keep the data warning | No |

Use the existing reminder keyed by dated sailing and boarding terminal.
Check again on tap. Confirm only after OS acceptance. A refusal leaves
the time visible. A refresh that removes the boat cancels its alert.
Offer an earlier boat only if reachable. Never move an alert to a
different boat without a tap. Delays cannot extend the deadline.
An offline device can miss a cancellation. Show the schedule age.

## Scope to test

WhenBoat on Apple and Android gets the setting and one-shot reminder.
The web board can show the same detail with its foreground alert limit.
Keep Home and Work labels off shared and locked screens. Woodstock by
WhenBoat keeps its two-dock flow. Widgets, watch, tile and Siri use
the chosen trip without a separate picker.

Pin the table, reversal, ambiguous location, override, DST, reset and
notification refusal in fixtures or platform tests before rollout.
Check all six languages, 24-hour time and spoken deadlines. Decide
whether to allow a reminder lead other than five minutes.
