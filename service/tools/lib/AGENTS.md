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
