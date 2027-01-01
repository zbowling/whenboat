# Terminal parking

How WhenBoat describes parking at the City of Alameda's three ferry lots:
Seaplane Lagoon, Harbor Bay and Main Street, and at the garage beside the
Oakland terminal that validates a rider's ticket.

**State:** the service serves `/parking` in every deployment its
`ParkingConfig.enabledIn` lists, production included. The web board and the
iPhone, iPad, Mac and Android apps show it: prices, spaces and ways to pay. No
source of live counts or usual levels is connected, so nothing says how full a
lot is.
[What isn't built](#not-built) lists the rest.

Parking never changes an answer, a row or a leave alert. It adds one line to
the notification after an `On my way` trip
([flows/trip-check.md](../flows/trip-check.md)).

## Three separate questions

Cars in the lot, bike racks on land and bikes on the boat are three
capacities. A number for one is never used for another. `/parking` covers the
lot. The boat's bike capacity is in [likely boat](../flows/likely-boat.md).
Nothing covers the racks.

## What each source can say

| Source | What it may say | What it never says |
|---|---|---|
| The City's page | Spaces in the lot, price and paid hours | How full the lot is |
| A sensor or a gate count | The spaces taken or open, as live, until `liveUntil` | Anything after that |
| Counts by hand | How full the lot usually is, once enough days are counted | Spaces open now |
| Paid sessions | At most that the lot is likely busy, once checked against real counts | Spaces open or taken; anything about a day or hour that isn't paid |
| Nothing | That there is no current parking data | That there is room |

A full lot doesn't show how many people were turned away.

## Lots and prices

The lots are in `service/src/regions/sfbay.ts`, each with its page and the
date it was checked.

| Lot | Car spaces | Price |
|---|---|---|
| Seaplane Lagoon | 400, 10 of them EV | Tue to Thu, 6 AM to 4 PM: $0.75 an hour, at most $3 a day |
| Harbor Bay | 250, and 2 motorcycle spaces | the same |
| Main Street | 324 | free |

Paying by phone adds $0.35. Accessible EV spaces at Seaplane Lagoon are
free (`exempt`). Source: the
[City's ferry parking page](https://www.alamedaca.gov/RESIDENTS/Auto-Parking-in-Alameda/Ferry-Terminal-Transit-Parking),
checked 2026-12-25.

Ways to pay (`pay`), listed under the price on a lot that charges:

| Lot | Machine | App | Text |
|---|---|---|---|
| Seaplane Lagoon | yes | ParkSmarter | `PAY` to 77447, zone ID SPLFT |
| Harbor Bay | yes | ParkSmarter | not listed: its zone ID is not known |

The City's page says app, text or pay station and links to ParkSmarter. The
text number and the zone ID are from a photo of the sign at Seaplane Lagoon,
received 2026-12-23, which gives the same $0.35 fee.

- **A date with no rule has an unknown price, never a free one.** A rule
  holds from `from` up to, not including, `until`. A price change ends one
  rule and starts the next, so both dates stay right.
- **Holidays are unknown.** The page doesn't mention them, so every holiday
  on a paid day is in `unknownOn`: Veterans Day and Thanksgiving Day in 2027.
  A test fails when one is missing. The price is unknown from 2028 on, until
  that year's holidays are listed.
- **A space count is what the lot holds.** `null` means the page gives no
  number, not that there are none.
- The lot's own local time decides. The start of paid hours is included and
  the end isn't.

## The Oakland garage

`garages` in `service/src/regions/sfbay.ts`: 101 Washington Street, free for up
to 12 hours for a rider who validates the ticket at the dock or on the boat
before going back to the garage. The garage has no overnight parking. Sources:
San Francisco Bay Ferry's
[Oakland terminal page](https://www.sfbayferry.com/terminal/oakland-ferry-terminal/),
and its
[Oracle Park tickets page](https://www.sfbayferry.com/oakland-alameda-oracle-park-ferry-tickets/)
for the 12 hours, both checked 2026-12-31.

- **A garage is apart from the lots** in `/parking`. An app that predates
  `garages` skips it. In `lots`, that app would call it free with no word of
  validating.
- **Nothing says how large or how full it is.** The pages don't.
- **An old source gives no line.** Once the page was last checked over 90 days
  ago, or the saved copy is over 14 days old, the garage isn't named.
- Other lots near the terminal don't validate, so none is listed.

## What a rider reads

A line and its details, from the engine in all six languages. The steps are
in [flows/parking.md](../flows/parking.md).

| When the rider gets there | Line | Under it |
|---|---|---|
| A paid day, before paid hours end | `Parking: $3 a day today` | `400 spaces · paid Tue to Thu until 4:00 PM` |
| A paid day, after them | `Parking: free after 4:00 PM` | `400 spaces · paid Tue to Thu` |
| Another day | `Parking: free today` | `400 spaces · paid Tue to Thu` |
| A lot that is always free | `Parking: free today` | `324 spaces` |
| The price isn't known | `Parking: 400 spaces` | nothing |
| A time with a usual level | `Parking: usually almost full` | `Usually full from 8:10 AM · $3 a day` |
| A live count, within the hour | `Parking: 32 spaces open` | `Live · updated 4 min ago` |
| A live count of none | `Parking: no spaces open` | `Live · updated 4 min ago` |
| At a garage that validates | `Park at 101 Washington St` | `Validate at the dock or on the boat` |

`today` becomes `tomorrow`, `on Fri` or `on Mon Dec 14` by the date the rider
gets there. The details are `Price`, `How to pay`, `Spaces`, `How full` and `Source`, with
the date the source was checked. A garage has only `Price`, `Validation` and
`Source`, and its `Price` ends with `No overnight parking` where a car can't
stay the night. A lot's `Price` ends with `Accessible EV spaces are
free` where they are. `How full` lists EV and accessible spaces
apart, each count with its own age unless the next one's is the same, and says `No current parking data` when there is no live count and no
usual level.

The hour's limit on a live count, the 14 days and the 90 days are
provisional.

## Records

A record is one count for one lot, one kind of space and one stretch of time
(`service/src/lib/parking/types.ts`). It has three times: `interval`, when
the count was true; `collectedAt`, when the source recorded it; and
`ingestedAt`, when WhenBoat received it. A forecast would be about a fourth, so it
is never stored as a record.

- **The method limits the count.** A sensor counts spaces. A gate or a person
  counts spaces, arrivals or departures. Payments count sessions. Any other
  pair is refused.
- **Refused:** an unknown lot, no number, a fraction, a time with no zone, a
  date that doesn't exist, an interval that ends before it starts, or a count
  more than a minute in the future. No count is never read as zero.
- **Suspect:** more cars than `effectiveCapacity`, the spaces in use that
  day. The record is kept and never served. Sessions can outnumber spaces,
  since a car may leave before its session ends.
- **Capacity stays with the record,** so closing part of a lot doesn't
  rewrite older counts.
- **Corrections:** a new record names the one it replaces in `supersedes`,
  from the same source. The result is the same in any order of arrival, so
  a corrected record stays stored and is never served. Of two counts for one
  moment, the one collected later is served, then the one with the greater
  id. A `withdrawn` record removes a count and gives no other.
- Only the listed fields are kept. Anything else a source sends is dropped.

## Live counts

A count is live until two of its source's updates have passed since it was
true, and for 20 minutes at most. From that second on it isn't served.
Late arrival doesn't extend it. `liveUntil` goes out with each reading so a
device with a saved copy can apply the same limit by its own clock.

Only a sensor's or a gate's count of spaces qualifies, and only when it saw at
least 95% of the lot (provisional). General, ADA and EV spaces are separate
readings.

A provider (`service/src/lib/parking/provider.ts`) turns one source into
records. It runs beside the ingest, never in the API or an app. When a source
fails, the last counts stay stored and expire by themselves. The only provider
is synthetic: invented counts for 100-space lots, marked `synthetic: true` and
refused in production.

## Usual levels

How full a lot usually is, from counts of its cars on past days
(`usual` in `/parking`, checked by `service/src/lib/parking/usual.ts`). A
profile has a lot, the weekdays counted, the first and last day, the number of
days, and the percent taken at even steps from `start`.

- **Only the weekdays counted.** Counts from Tuesday to Thursday say nothing
  about Monday, Friday or a weekend. At least 3 days are needed.
- **Never on a holiday.** `notOn` lists those on a counted weekday.
- **Dropped for dates over 180 days after the last count.**
- **Never from payments.** A paid session doesn't show that a car was there.
- **Between two steps** the level rises or falls evenly and rounds up. Outside
  the first and last step there is no level.

| Percent taken | Words |
|---|---|
| under 50 | `usually has room` |
| 50 to 79 | `usually over half full` |
| 80 to 94 | `usually almost full` |
| 95 and over | `usually full` |

`Usually full from` is the first minute at 95, rounded down to 10 minutes; the
minutes between count as full too. The line, the details, the hour chart and
the timetable all use the same levels. The bands, the 3 days and the 180 days
are provisional.

The only levels stored are synthetic, for 100-space lots, marked
`synthetic: true` and refused in production.

## Paid sessions

A paid session is when parking was paid for, not when a car was there.
`service/src/lib/parking/sessions.ts` rebuilds sessions from transactions:

- an extension moves its session's end and never adds a session;
- a refund or a void takes back the payment or extension it names;
- a repeated row counts once;
- a row that names a missing payment, reuses a reference for something else,
  or ends before it starts is left out and listed for the import's report. An
  extension doesn't repair a payment that ends before it starts.

No rule needs a plate, a card or a person's identifier.

## Not built

- The import that makes usual levels from files of past counts.
- Any provider for a real source.

## Checked by

`service/fixtures/parking/cases.json`, all invented: the three engines run
`text`, `textLangs`, `rows`, `reaches` and `nothing`, and the service runs the rest
(records, corrections, live counts, sessions and `usuals`). `service/test/unit/parking.test.ts`
covers the lots, the provider and `/parking`. On the web board,
`web/test/parking-client.test.ts` covers the requests and `web/e2e/parking.spec.ts`
the line. On Android, `ParkingLineTest.kt` covers both. On Apple,
`ParkingModelTests.swift` covers the requests and when there is a line, and
`ParkingTests.swift` the line, the bar and the timetable on iPhone and iPad.

<!-- files -->

## Code that follows this page

- **Apple:** [Parking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Parking.swift), [UsualParking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/UsualParking.swift)
- **Android:** [Contract.kt](../../android/core/src/main/kotlin/dev/whenboat/core/model/Contract.kt), [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt), [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/model/Parking.kt), [UsualParking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/UsualParking.kt)
- **Web:** [parking.ts](../../web/src/lib/engine/parking.ts)
- **Service:** [provider.ts](../../service/src/lib/parking/provider.ts), [records.ts](../../service/src/lib/parking/records.ts), [sessions.ts](../../service/src/lib/parking/sessions.ts), [synthetic.ts](../../service/src/lib/parking/synthetic.ts), [types.ts](../../service/src/lib/parking/types.ts), [usual.ts](../../service/src/lib/parking/usual.ts)

<!-- /files -->
