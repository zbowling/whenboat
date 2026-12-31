# Reading an operator's timetable feed

Turns the operators' GTFS ZIPs into one snapshot, with a terminal catalog and a file of
trips for each date. [`import.ts`](import.ts) runs the steps in order, and does no I/O itself.

Downloading on a schedule, keeping last good copies and publishing don't belong here.
They are in [`../pipeline/`](../pipeline/static-import.ts) and
[`../publish/`](../publish/publish.ts). An operator's own values go in
[`../../regions/`](../../regions/AGENTS.md).

Start with `import.ts`, then [`templates.ts`](templates.ts) for the trips and
[`services.ts`](services.ts) for their dates. The steps are in
[Static import](../../../../docs/data-pipeline.md#static-import-libgtfs-libpipelinestatic-importts).

## What rejects an import

Any error rejects the whole import. The run then imports a source at fault again from its
last good copy, publishes, and is reported as failed. It publishes nothing when there is no
such copy, or when the error belongs to no source
([One source failing](../../../../docs/data-pipeline.md#one-source-failing)).

- **A damaged ZIP.** Every table's CRC-32 is checked. A corrupt ZIP, or one that
  understates a size, is refused and never cut short.
- **Frequency-based trips.** Any row in `frequencies.txt` is `unsupported`. Its trip
  is a template, which would publish as one invented departure.
- **Ids that collide.** Two sources with one prefix, an id that reads as another
  source's, or a trip id published twice
  ([Ids](../../../../docs/data-pipeline.md#ids)).

## Version ids

[Versions are content-derived](../../../../docs/data-pipeline.md#versions-are-content-derived).

- `IMPORTER_VERSION` in `import.ts` says when the output changes for the same input.
  Raise it then.
- A single source with none of the options since importer 4 (`usesOperatorOptions`) is
  hashed and stamped as importer 3, byte for byte. So its version id doesn't move.
  San Francisco Bay Ferry's feed on its own is one, unless a
  [feed that starts tomorrow](../../../../docs/data-pipeline.md#a-feed-that-starts-tomorrow)
  still needs its previous copy.
- `test/unit/import.test.ts` pins the ids of seven fixture feeds. Never update them to
  make a change pass.
- A new option on a source goes into the hash only when it is set.

## Coverage

[The rules](../../../../docs/data-pipeline.md#coverage).

- Each operator keeps its own range, and the region's is their union. A date gets an
  operator's trips only inside that operator's range.
- An operator with no published trip keeps its terminals.
- A snapshot of one operator has no `operator` on a trip and no `operators` on a terminal.
  It has `schedule.operators` only when it carries dates past the feed.

## Dates carried past the feed

[Standing schedules](../../../../docs/data-pipeline.md#standing-schedules-when-the-feeds-calendar-has-lapsed).

- A carried date is always marked: `schedule.operators[].carriedForwardFrom`,
  `DayFile.carriedForward`, and a board's `dates[].carriedForward`.
- Nothing is carried past the config's `standingSchedule.through`.
- Holidays come from the config only on carried dates. On the feed's own dates, up to
  the later of `feed_info`'s end and the last `calendar.txt` date, the feed decides.
- Only a `calendar.txt` row that ran on each of its weekdays through the feed's last 21
  days is carried. A short row in the last week is an event, and never is.

## Through trips

`templates.ts` joins consecutive trips of one block at a configured junction, as a
two-stop trip ([the rule](../../../../docs/data-pipeline.md#stay-aboard-through-trips)).

- A junction comes from the region config only, never from the block data.
- A through trip needs a timed boarding stop and a timed alighting stop, the check
  every feed trip's first and last stop passes.

## The route filter

`filter.ts` drops other modes before parsing, validation, coverage and the version
hash, so a bus edit never changes a ferry's version
([Route filter](../../../../docs/data-pipeline.md#route-filter)).

## Transcribed sources

`fetchSource` in [`source.ts`](source.ts) zips a transcription's tables the same way
each time, and answers 304 when nothing changed. So the rest of the import can't tell
it from a download.

<!-- files -->

Up: [service/src/lib](../AGENTS.md)

## Files, by the doc they follow

### [Data pipeline](../../../../docs/data-pipeline.md)

- [csv.ts](csv.ts): RFC 4180 CSV as GTFS uses it: optional UTF-8 BOM, CRLF or LF, quoted fields with doubled quotes, header names trimmed
- [feed.ts](feed.ts): Parses only the GTFS tables and fields WhenBoat needs into typed records
- [fetch.ts](fetch.ts): Conditional, size-bounded download of a static GTFS ZIP
- [filter.ts](filter.ts): Route-type filter
- [import.ts](import.ts): Turns the sources' GTFS ZIPs into one checked snapshot: the version's meta, the terminal catalog and a DayFile for each covered service date
- [issues.ts](issues.ts): The problems an import finds: errors, which reject it, and warnings, which are published with the version
- [services.ts](services.ts): Works out which dates each service runs on, from calendar.txt (optional) and calendar\_dates.txt
- [source.ts](source.ts): A source's feed bytes: downloaded from the operator, or built from a transcription in the region config (lib/transcription.ts)
- [templates.ts](templates.ts): Lists the parsed feeds' trips by service, before import.ts gives them dates, and the terminals they call at
- [validate.ts](validate.ts): Checks a feed's tables against each other
- [zip.ts](zip.ts): Unzips a feed's tables within size limits and checks each one's CRC-32, so a damaged ZIP is refused and never cut short

<!-- /files -->
