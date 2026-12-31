# Suspended boats

What a rider sees when the operator's own alert says a service is suspended
while its timetable still lists every boat. Pinned by
[`service/fixtures/suspensions/cases.json`](../../service/fixtures/suspensions/cases.json).
If prose and fixtures disagree, the fixtures win. The steps and the code are
in [flows/suspensions.md](../flows/suspensions.md).

## What it does

- The boats the alert covers stay in the list, marked `suspended`. They have
  no leave time and keep their arrival.
- While the next boat is one of them, the answer is `Suspended` in place of a
  countdown, with the boats' timetable times.
- A mark is not a cancellation. The sailing keeps its `scheduled` status, no
  reminder is removed, and nothing says that a boat won't come: `These boats
  may not run`.

Only the operator's alerts do this. A
[WhenBoat advisory](advisories.md) is a banner, whatever its words.

## What counts as suspended

The service reads the header of each operator alert, because the feed's
`effect` for the same outage varies (`REDUCED_SERVICE`, `OTHER_EFFECT`).

- **Suspended:** the header is a whole service and `suspended`, open-ended:
  `The Oakland Alameda Water Shuttle has been suspended until further
  notice`. A time in front, `temporarily`, `today` and a reason (`due to high
  winds`) are allowed.
- **Resumed:** `… has resumed service`, `… service has now resumed`.
- **Neither:** a notice about one boat (`The 5:20 PM ferry has been
  suspended`), about a day to come, or about something other than the boats
  (parking, fares, the snack bar). It stays a banner.

The match is narrow on purpose. An alert worded another way shows only as a
banner. The headers are in the fixture's `headers`.

## How long it lasts

The service works out the list from each alerts feed and the list before it,
and serves it as `suspensions` in `GET /v1/regions/{region}/alerts`:

| Field | Meaning |
|---|---|
| `route` | The operator's route id |
| `service` | `ferry` or `shuttle`, for the line over the headline |
| `start` | The alert's start, or null when it gives none |
| `until` | The alert's stated end. Without one, 3 AM at the end of the service day |
| `state` | `suspended`, or `unconfirmed` |

- A listed alert is `suspended`, with the times it gives now.
- An alert that leaves the feed before its stated end is `unconfirmed` until
  that end. The operator's notices can go before service is back.
- A notice that service has resumed, started no earlier than the suspension,
  ends it at once.
- When the feed stops answering, the list stays as it was. When the feed is
  refused, it turns `unconfirmed`. Either way a suspension ends at its
  `until`.

A client counts the list for 48 hours after it was last confirmed, as it does
for [banners](advisories.md#rules).

## Marking

The client marks a sailing when its route is listed and its timetable
departure is in `[start, until)`. `suspended` wins over `unconfirmed`. A
marked sailing can't be chosen as the next boat.

## The answer

The state is `suspended`, with no primary and no next option, when the first
marked boat of today that could still be caught comes before today's next boat
that isn't marked, or today has no such boat.

| Line | `suspended` | `unconfirmed` |
|---|---|---|
| Over the headline (`text.lead`) | `Shuttle service` or `Ferry service` | the same |
| Headline | `Suspended` | `Unconfirmed` |
| Detail | `Timetable: 5:20, then 6:05` | the same |
| Next | `These boats may not run` (one: `This boat may not run`) | `The alert is gone, but no word yet that service is back` |

- When another route serves the same pair and its boat is next, the countdown
  is for that boat.
- A rider who [picks](leave-time.md#a-picked-sailing) an unmarked boat from
  the rows gets the answer for it.
- The rows say `suspended` or `unconfirmed` where the leave time would be. A
  marked boat's row is not a tap target.
- The next change is when the first marked boat's leave time passes.
- A marked ferry or shuttle has no
  [connection](connections.md).

## Reminders

A reminder set for a marked boat still sounds, and its text ends by saying
that the boat may not run. A mark never removes or moves a reminder.

- **iPhone, iPad and Mac:** the words of a pending alert are fixed when it is
  scheduled, so the app schedules it again with new words when the mark
  comes or goes.
- **Android and the web board:** the words are worked out as the alert sounds.

Each uses the alerts list the device last fetched. A phone fetches it while
the app is open and when the system lets it refresh in the background, so an
alert posted shortly before a reminder may not be in its words.

## Where it doesn't apply

What follows one boat the rider has chosen keeps following it: the Live
Activity, `On my way`, Android's live countdown, the watch countdown, and the
choice of trip. They show nothing about a suspension.

<!-- files -->

## Code that follows this page

- **Apple:** [Suspensions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Suspensions.swift)
- **Android:** [Suspension.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Suspension.kt)
- **Web:** [suspension.ts](../../web/src/lib/engine/suspension.ts)
- **Service:** [suspensions.ts](../../service/src/lib/suspensions.ts)

<!-- /files -->
