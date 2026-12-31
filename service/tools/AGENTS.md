# Command line tools

Imports a timetable, posts an advisory and builds the files the apps ship, from a
terminal or a CI job. Each file here is one command, and opens with its options.

Work that a Worker does too goes in [`../src/lib/`](../src/lib/AGENTS.md). What only
the tools share, such as files, `wrangler` and a local router, goes in
[`lib/`](lib/AGENTS.md). Nothing in `src/` imports from here.

Start with [`import.ts`](import.ts), which runs the same library as the ingest Worker.
How to run each one: the [commands](../AGENTS.md#commands), and
[operations.md](../../docs/operations.md).

## Writing to a real bucket

- `advisory`, `content`, `busy`, `basemap` and `search` write to staging and
  production through `wrangler r2 object`, with your own Cloudflare login. A write to
  production needs `--yes`.
- `import --s3` uses a bucket-scoped key from the environment, and needs `--env`.
- What agents never do is in the [service guide](../AGENTS.md#what-agents-never-do).

## Importing a timetable

`npm run import -- <import|rollback|status> [--dir|--file [SOURCE=]PATH]… [--out DIR | --local-r2 | --s3]`

- `--env staging|production` also picks the sources. Without it the run is local
  development, which sees every source.
- With `--dir` or `--file` only the sources named are imported. A path with no name is
  the region's first source.
- With `--env` and no `--dir` or `--file`, a source the store has never imported is held
  back, and `held` in the summary names it. `--add-sources` imports it
  ([why](../../docs/data-pipeline.md#a-new-operator-waits-for-a-deliberate-run)).
- `--now` pins the import's time, never the wall clock that cleanup and failures use.

## Advisories

`npm run advisory -- <add|edit|end|remove|list>`, or `make advisory`
([runbook](../../docs/operations.md#posting-an-advisory),
[rules](../../docs/domain/advisories.md#cli)).

- `--env local` is the default, and `--persist-to` changes its folder. `--out DIR` writes
  to a folder instead, for tests.

## The bundled timetable

`npm run bundle` ([the folders it writes](../AGENTS.md#commands)). The format is in
[lib/](lib/AGENTS.md#the-bundled-timetable).

- It downloads the live feeds and refuses a synthetic one.
- It uses production's view of the region, so the apps ship what production serves.
- In CI, `bundle-timetable.yml` runs it weekly and by hand, and uploads an artifact. It
  never commits.

## Content packs

`npm run content -- <build|check|publish|detail>`
([changing a pack](../../docs/domain/content-packs.md#changing-them)).

- The Bay pack comes from `web/brand/bay`, and the region and app packs from
  `../content/`.
- After a new travel table, or an edit to `content/sfbay.tables.json` or
  `content/app.source.json`, raise that file's `revision` and run `build`.
- `content/rules.js` is written by `npm run rules` in `web/`. Don't edit it.
- `publish --env local|staging|production` refuses a changed pack whose revision isn't
  above the published one.

## The travel-time table

`npm run travel -- <build|validate|snaps|check|ship>`
([rules](../../docs/domain/travel-time.md#precompute-pipeline),
[results and choices](../../docs/data-pipeline.md#travel-time-table-npm-run-travel)).

- It runs by hand, never in CI, and talks only to a GraphHopper on this machine. Start
  that from `.data/routing/`:
  `java -Xmx8g -jar graphhopper/graphhopper-web-11.1.jar server ../../travel/graphhopper.yml`.
- A full build takes about an hour, with 19 entries and the bike layer. The script gives
  Node a 24 GB heap, since a build that size runs out of the default one.
- `build` writes into `.data/travel/`. A complete build also rewrites its record,
  `../travel/sfbay-travel.json`, and so do `validate` and `ship`. `--terminal SLUG` builds a partial table to try
  things out, and `ship` refuses one.
- `ship` copies a checked, validated and complete build into
  `apple/WhenBoat/Resources/Travel/`, `android/app/src/main/assets/travel/` and
  `web/public/data/`, which also gets the plain table.
- `ship --field-checks-open` is the beta mode, and how the shipped table went out. Every
  automated check must pass, and only the ground truth and landmarks measured by hand may
  be open. It records those as `fieldChecksOpen` in the sidecar and in
  `travel/sfbay-travel.json`.
- A graph-consistency sample listed in `travel/graph-exceptions.json`, with its reason,
  date and approver, passes only when it matches one recorded failure exactly. `ship`
  copies the list into `fieldChecksOpen.graphExceptions`.

What `../travel/` holds:

- `graphhopper.yml`, and the custom models it adds to GraphHopper's own `foot`, `car` and
  `bike`. GraphHopper 11.1 refuses a file named like one of its own.
- `ground-truth.json`: trips timed by hand.
- `landmarks.json`: places whose times are known. `rangeToSet` marks a placeholder range.
- `sfbay-travel.json`: the shipped build's sidecar, committed as the record of how it was
  made.

## The address search's index

`npm run search -- <fetch|build|ask|upload>` makes it from OpenStreetMap and Overture Maps
([rules](../../docs/domain/address-search.md#the-index)).

## The router

`npm run router:check` asks a Valhalla on this machine what the router Worker would ask,
around every terminal
([Checking the answers](../../docs/domain/travel-router.md#checking-the-answers)).
