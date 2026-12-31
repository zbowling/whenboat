# What the tools share

Gives the command line tools their local files, `wrangler`, a local router, and the
formats of the files the apps ship. It runs in Node only.

A rule that a Worker also needs goes in [`../../src/lib/`](../../src/lib/AGENTS.md), and a
command's own options stay in its file in [`../`](../AGENTS.md).

Start with [`bundle.ts`](bundle.ts) for the bundled timetable,
[`travel-build.ts`](travel-build.ts) for the travel-time table, or
[`wrangler-r2.ts`](wrangler-r2.ts) for writes to a real bucket.

## Stores

- `fs-store.ts` keeps R2's conditional writes, with one queue for each file in the process.
  Two processes that write one folder at once aren't kept apart.
- `wrangler-r2.ts` only gets and puts. It throws on a conditional write, so whatever writes
  through it is last writer wins.

## The bundled timetable

- One raw DEFLATE file, with no zlib or gzip header, of the JSON
  `{apiVersion, region, generatedAt, manifest, terminals, days}`.
- `manifest` and `terminals` come from the API's own handlers, over a publish in memory.
  `days` holds every day file from yesterday to the end of coverage.
- `synthetic` is always false. The command refuses a synthetic feed.
- To change the format, raise `BUNDLE_API_VERSION` and update every reader.

## The travel-time table

- `travel-gh.ts` refuses a GraphHopper on any other machine.
- `travel-build.ts` copies a terminal's `line` windows from the region config into the
  table.
- A walk-only terminal (`drive: null`) gets no `car` request, a drive layer that is 254 in
  every cell, and no drive graph-consistency check. CI accepts that layer only as the
  sidecar records it.
- CI checks the committed copies without a router
  ([CI](../../../docs/domain/travel-time.md#ci-no-routing)).

<!-- files -->

Up: [service/tools](../AGENTS.md)

## Files, by the doc they follow

### [Data pipeline](../../../docs/data-pipeline.md)

- [fs-store.ts](fs-store.ts): ObjectStore over a local directory (CLI `--out`, tests)

### [Address search](../../../docs/domain/address-search.md)

- [search-rows.ts](search-rows.ts): Turns map features and address lists into the address search's rows: one per street, with its house numbers from every source, and one per place

### [Advisories (owner-written banners)](../../../docs/domain/advisories.md)

- [advisory-edit.ts](advisory-edit.ts): Builds and edits stored advisories for tools/advisory.ts, and checks their scope against what the target environment publishes

### [Content packs](../../../docs/domain/content-packs.md)

- [content-files.ts](content-files.ts): The content packs as they are committed (web/brand/bay, service/content) and as they are published

### [Travel time from where you are](../../../docs/domain/travel-time.md)

- [travel-build.ts](travel-build.ts): Computes the travel-time table
- [travel-files.ts](travel-files.ts): Writes, copies and checks the travel table's three files
- [travel-gh.ts](travel-gh.ts): A client for a local GraphHopper 11.1 server
- [travel-validate.ts](travel-validate.ts): Validation for the travel table

### [Timetable data: an answer with no signal](../../../docs/flows/timetable-data.md)

- [bundle.ts](bundle.ts): Makes and reads the bundled timetable, one raw-DEFLATE JSON document per region

### [Operating the WhenBoat service](../../../docs/operations.md)

- [local-r2.ts](local-r2.ts): The R2 bucket `wrangler dev` uses locally, opened through getPlatformProxy with the same persistence directory (.wrangler/state/v3)
- [paths.ts](paths.ts): Where service/ is on this machine, so a tool finds its files from any folder
- [wrangler-r2.ts](wrangler-r2.ts): ObjectStore over `wrangler r2 object get/put`, for the CLIs that write to the API's bucket

<!-- /files -->
