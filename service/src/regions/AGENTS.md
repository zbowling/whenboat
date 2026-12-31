# Regions and their operators

Says which operators, terminals, gates and parking lots a region has, and where a
deployment turns each on. [`sfbay.ts`](sfbay.ts) is the one region, and
[`types.ts`](types.ts) explains every field.

Code that reads a feed belongs in [`../lib/gtfs/`](../lib/gtfs/AGENTS.md), not
here. Start with `types.ts`, then `sfbay.ts`. The rules are in
[data-pipeline.md](../../../docs/data-pipeline.md#several-operators-in-one-region).

## What a deployment sees

- `regionById(id, environment)` and `enabledRegions(list, environment)` drop the
  sources a deployment doesn't have on. Without an environment, only sources
  enabled everywhere remain.
- `regionFor` in [`index.ts`](index.ts) is the only place this is decided.
- `sfbay` has four sources: San Francisco Bay Ferry, Golden Gate Ferry, and two
  transcribed ones, the Angel Island Tiburon Ferry and the Treasure Island Ferry.
- A source new to a store is published only by an `add_sources` run
  ([why](../../../docs/data-pipeline.md#a-new-operator-waits-for-a-deliberate-run)).
- Parking and past passenger counts (`busy`) are each on where their own `enabledIn`
  lists the deployment.

## Ids

- San Francisco Bay Ferry's ids never carry a prefix. Every other source has its
  own `idPrefix` ([Ids](../../../docs/data-pipeline.md#ids)).
- A shared terminal keeps one slug, and its first operator's `url`.

## Stay-aboard junctions

- A junction is written here and never inferred from block data. Each needs a
  published table that shows the run as one boat, with the date and the evidence
  beside it.
- `fixtures/stay-aboard` `config` pins the region's list exactly
  ([the rule](../../../docs/data-pipeline.md#stay-aboard-through-trips)).

## Standing schedules

A source may carry its weekly pattern past its feed's calendar
([the rule](../../../docs/data-pipeline.md#standing-schedules-when-the-feeds-calendar-has-lapsed),
[how to renew one](../../../docs/operations.md#operators-and-standing-schedules)).

- `through` is at most 45 days past `checked`. A test fails beyond that.
- Every weekday US holiday up to `through` is in the list, those with normal
  service included. A test fails without one, and the import warns.
- The holidays here count only on carried dates. On the feed's own dates the feed
  decides.

## Golden Gate Ferry

- Its data comes only from the District's own feed, never from 511.
- Its attribution is "Timetable data from Golden Gate Ferry.", with no logo.

## Transcribed operators

An operator with no GTFS of its own has its printed tables in `transcribed/`
([how it works](../../../docs/data-pipeline.md#transcribed-timetables)). Write each
row as the page prints it, so it can be checked by eye. Never use 511's copy.

## Points a rider travels to

`access` and `bridges` feed the travel-time table and the router's questions
([Access points](../../../docs/domain/travel-time.md#access-points-region-config)).

- A point comes from an operator's GTFS, OpenStreetMap or a survey on site
  (`AccessSource`), never from a commercial map. Every one in `sfbay.ts` is from the
  first two.
- `board` is where riders board, when no walk can be routed there, such as San
  Francisco's platforms and Larkspur's pier.
- A point read from another source's feed names that source in `feed`. The table
  then credits each operator whose stops it uses (`FEED_CREDITS`), and a feed
  without a written credit fails the build.
- `drive: null` makes a terminal walk-only. Angel Island is, since no road reaches
  it.
- A second operator's gates at a shared terminal are a second entry, keyed
  `slug@source` (`operatorAccessKey`). The plain slug stays the first operator's.
- No estimate reads a second entry
  ([rule 9](../../../docs/domain/leave-time.md#several-operators)). Where the rider
  is, and the router's walk, count its gates as the terminal's own.
- `line` is a terminal's boarding-line windows. A window adds a note to the answer and no
  minutes ([The line window](../../../docs/domain/travel-time.md#the-line-window)). Only
  Alameda Seaplane has one.
- `parkAndWalkMinutes` is provisional everywhere but Alameda Seaplane
  ([Parking by terminal](../../../docs/domain/travel-time.md#parking-by-terminal)).
- `test/unit/driver-defaults.test.ts` holds the web's bundled copy equal to this
  config. The shipped table must match too, or hold the older numbers the test lists as
  waiting for the next build. No terminal a Golden Gate Ferry pair leaves from has a
  line.

<!-- files -->

Up: [service](../../AGENTS.md)

## Files, by the doc they follow

### [Data pipeline](../../../docs/data-pipeline.md)

- [index.ts](index.ts): The regions as one deployment sees them, without the sources, parking and counts it doesn't have on
- [sfbay-fleet.ts](sfbay-fleet.ts): San Francisco Bay Ferry's boats, the water shuttle's Woodstock and Golden Gate Ferry's
- [sfbay.ts](sfbay.ts): Configures the San Francisco Bay: its operators and feeds, terminals, boats, parking, and the points a rider walks, bikes or drives to
- [transcribed/angel-island-tiburon-ferry.ts](transcribed/angel-island-tiburon-ferry.ts): Angel Island Tiburon Ferry (Tiburon, 21 Main Street ↔ Angel Island, Ayala Cove), transcribed by hand from the operator's page…
- [transcribed/printed.ts](transcribed/printed.ts): Helpers for writing a transcription the way an operator prints its tables, so each row can be checked against the page by eye (lib/transcription.ts)
- [transcribed/treasure-island-ferry.ts](transcribed/treasure-island-ferry.ts): Treasure Island Ferry (San Francisco Ferry Building, Gate B ↔ Treasure Island), transcribed by hand from the operator's page, https://www.tisf.com/ferry, read…
- [types.ts](types.ts): Region and source configuration

<!-- /files -->
