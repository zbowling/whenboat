# Content packs

A content pack is a set of files and tables the apps bundle and can also
download, so they can change without an app release. There are three:

- The **Bay pack**: the 3D map's models and the tables that must agree with
  them.
- The **region pack**: a region's travel times and shuttle connections.
- The **app pack**: words and settings that replace the ones built into the
  apps, and rules as a script.

Pinned by `service/fixtures/content/bay.json`, `region.json`, `app.json` and
`rules.json`.

- The endpoints, and every field of each pack's index:
  [api-downloads.md](../api-downloads.md)
- How the apps, the API and publishing fit together, and what happens when a
  download fails: [architecture-downloads.md](../architecture-downloads.md)

## Rules for every pack

1. **Things that must agree travel together.** A dock's shape and the place a
   boat lies at it are in one pack, under one revision.
2. **One format, one reader.** The bundled copy is read by the same code as a
   download, so every app start tests the format.
3. **Any failure keeps the copy in use.** A pack is used only when all of it
   checks out: its values, the length and SHA-256 of each file, and that each
   file can be read or drawn.
4. **The higher revision wins.** A saved download is used only when its
   revision is above the bundled one, so an app update is never held back by an
   old download. To go back, publish the old contents under a new, higher
   revision.
5. **Formats only grow.** Readers ignore fields they don't know, and a missing
   table is empty. A change that would break an older reader gets a new format
   number at its own address, and the old address keeps serving the old one.
   No reader looks at app versions.
6. **A download says as little as it can.** Every rider asks for the same packs,
   with no parameters. Only [finer models](#finer-models) are asked for by
   place, in blocks of about 3 km.

## The Bay pack

The models of the land, the docks and each boat, with the tables that place
boats at docks and pick the model for a boat's name. Its index is `bay.json`
([fields](../api-downloads.md#bay-pack-index)).

The pack also has the laser-scanned city, about 119 MB in 146 files. Each file is a
block of about nine tiles, 21 at most, with one model of the whole block, one of each tile
and a finer one of the tiles within 500 m of a ferry dock. Every device holds
all of them, and the app picks what to draw
([how](../flows/live-boats.md#draw-the-city-as-finely-as-it-shows)). A change to
one neighborhood is a download of its block alone.

### Finer models

Every device has the pack, so the map works anywhere and offline. Finer models
come on top of it, as far as a device needs and has room for:

| Level | Off by | Where |
|---|---|---|
| Block | 42 m | in the pack |
| Far tile: every building by itself, on simpler ground | 15 m | in the pack |
| Near tile: roofs, streets and trees | 5 m | in the pack within 500 m of a ferry dock, downloaded elsewhere |
| Finer still | less than the one before | downloaded, for any tile that has one |

A block lists its downloads in `detail`, each named by its hash, and a tile lists
its models in them in `more`, with how far each is from the real thing (`error`, in
meters) and its triangles. An app draws a finer one where the error of the one
before it would show, and stops at the most triangles its device can draw
([how](../flows/live-boats.md#download-the-near-models-of-what-is-close)). So a
better model of a place needs no app update: publish its file, then a pack
whose index names it. A phone that can't draw it keeps the level before.

- A request has the file's name and nothing else: no position, no ID. The name
  says which block of about 3 km the map is close to.
- The API keeps no record of which files are asked for.
- A device keeps up to 128 MB of them in the system's cache folder, and lets the
  longest unused go. A file it has is never asked for again.
- None is downloaded in Low Data Mode, with Data Saver on, or in demo mode.

### Building fronts

A near model has plain walls, and beside it is a small part that says what each
wall is: `fronts` in the tile, or in its entry of `more`. From that the shader
draws windows with depth, doors, garages, shops, cornices and siding, with no more
triangles ([`front.glsl`](../../web/brand/bay/materials/front.glsl), the same file
on every platform). Each wall has the ground at its foot, its height, a style, a
number of floors, whether it faces a street, a yard or a neighbor, and a seed that
varies the paint and the layout. The part lists the wall of each triangle.
`withWalls` in `bay-unpack.ts` and `BayWalls` in both apps read it.

- For downloaded tiles the parts of a block are one more file in `detail`, about
  100 KB, asked for before the model. The models' own files stay as they are.
- Until a part is here, or without it, the walls have plain windows.
- From afar only the rows of windows are drawn, and then their average color.
- A building over 24 m, by its walls or by its floors at 3.3 m each, is drawn
  as a tower (`tower` in `front.glsl`): curtain wall, stone piers, ribbons or
  single windows, by its paint and seed, with a lobby by the door and on
  some a louvered top. The steps of a tower match it, by
  the building's floors. Its glass mirrors the sky and a made-up row of
  buildings across the street, which are not real ones. Old houses, brick and
  civic buildings keep their own fronts at any height.
- [`facades.py`](../design/studies/bay/tiles/README.md#building-fronts) works out the
  styles and writes `web/brand/bay/tiles/fronts/`. `city.mjs` leaves out a part made
  for another version of its model, and names the tile.

The web board reads the same files: the near tiles beside the docks from its
copy of the pack's blocks, and the rest from the API, by the index it was built
with. So a finer model is published once for every platform, and before the
board or an app that names it.

## The region pack

The [travel table](travel-time.md) and the [shuttle connection](connections.md)
rules, as in the fixtures' `config`. Its index is `sfbay.json`
([fields](../api-downloads.md#region-pack-index)).

A rule of a `kind` the reader doesn't know is left out, and the rest are used.
A travel table that is synthetic, for another region or in another
`apiVersion` refuses the pack.

Steps and code:
[timetable-data.md](../flows/timetable-data.md#use-the-newest-region-pack).

## The app pack

Words, settings and [rules](#the-rules). Its index is `app.json`
([fields](../api-downloads.md#app-pack-index)).

**Text** reaches the engine's strings: the answers, the rows, notifications,
Live boats and the meanings of boat names. The labels of buttons and settings
are in each app's own resources and change with an app update. A template is
left out, and the built-in one stays, when its placeholders aren't those of
the one it replaces, or it uses a plural form the language doesn't have.

**Settings** are named in each app, with the built-in value and its limits:

| Name | Built in | Limits | What |
|---|---|---|---|
| `bay3d` | `true` | | The 3D map in Live boats. Off leaves the 2D map |
| `likelyBoat` | `true` | | The boat likely to run a ferry |
| `parking` | `true` | | The parking line, the lots in the timetable and the reminder to pay |
| `tripCheck` | `true` | | The question after a trip |
| `rating` | `true` | | The ask for a store rating |
| `ratingDays` | `5` | 1 to 60 | Days of use before that ask |
| `ratingAlerts` | `3` | 1 to 50 | Leave alerts set before that ask |

A name the app doesn't know, a value of another type and a number outside its
limits are left out. No setting changes an answer: the watch works its own
answers out with the values built into it, and every surface has to agree.

The watch has no app pack, so new words reach it with an app update.

Steps and code: [app-content.md](../flows/app-content.md).

### Switching a setting

The [admin API](../operations.md#admin-api) can set a **switch** for a setting,
without a commit. The switch is laid over the published pack's own value and
written into the published index, so the apps read it like any other setting.
Taking it off brings back the pack's value, or the built-in one.

- `switches` holds them, and `base` the revision and settings of the pack they
  are laid over. Apps ignore both.
- A switch publishes the index under a revision above 1,000,000. Committed
  packs count up from 1, so an app update never bundles a higher one and drops
  a switch.
- Publishing a committed pack keeps the switches. Its revision is compared with
  the one in `base`. A publish stops if a switch was set while it ran; run it
  again. One set in the last moment, during the index's own upload, is still
  overwritten, so look at the flags after publishing.
- With no app pack published, a switch publishes the committed one.
- A switch reaches a phone after its next timetable sync and shows at the next
  start. It isn't an instant stop.

Steps and code: [app-content.md](../flows/app-content.md#switch-a-setting).

## The rules

Some of the engine's decisions can come as a script, which the phone runs with
the JavaScript engine it already has: JavaScriptCore on iPhone, iPad and Mac,
and the WebView's sandbox, a process of its own, on Android.

| Rule | Decides | An answer |
|---|---|---|
| `tripCheck` | [The question after a trip](../flows/trip-check.md) | `{"ask": true, "afterMinutes": 5, "title": "tripCheck.title", "body": null}`, or `{"ask": false}` |

1. **One JSON object in, one out.** A rule gets every fact it needs, times as
   milliseconds since 1970. A field that is null may be left out. It has no
   clock, no network and no storage. `npm run rules` refuses a script that
   reads the clock.
2. **It decides, and the app does the rest.** The answer names strings by their
   catalog keys and counts minutes. The app checks both: a string must be one
   it can fill, and the question comes 0 to 60 minutes after the departure.
3. **The built-in rule is always there.** It decides when the pack has no
   script, on a phone without the engine, and when the script fails, takes too
   long or gives an answer the app can't use. After a failure the script isn't
   asked again until the app's next start.
4. **It comes from the reference engine.** The script is built from
   `web/src/lib/rules`, so the web, the script and the rules built into the apps
   pass the same fixtures.
5. **No answer depends on one.** "Leave here in", the rows and the leave alerts
   are the same on every surface, and the widgets and the watch run no script.

Android asks again only when something other than the time has changed.

## When the apps look

The 3D map loads the newest Bay pack the device holds, then looks for a newer
one in the background. The apps look for newer region and app packs after a
timetable sync that worked, in the open app or in the background, whatever the
location settings are. A new pack is used the next time the
app starts, so nothing changes under a rider's finger. Only files whose
SHA-256 the device doesn't have are fetched. The files of the pack in use stay
until a later update has replaced it.

The apps don't look in Low Data Mode (iPhone, iPad, Mac), or on a metered
network with Data Saver on (Android). Downloads live in the system's cache
folder, which the system may empty; the bundled copy is then used until the
next look. The web board ships the same contents with each deploy and downloads
no pack, only the [finer models](#finer-models). Demo mode on iPhone, iPad and Mac always uses the bundled copies.

Steps and code: [live-boats.md](../flows/live-boats.md#use-the-newest-3d-models).

## Changing them

The Bay pack:

1. Edit the models or `tables.json` in `web/brand/bay`, and raise `revision`.
2. After a change to a tile's near model, run `city.mjs`, then
   [`facades.py`](../design/studies/bay/tiles/README.md#building-fronts) for that tile.
3. After a change to `bay.glb` or the [tiles](../design/studies/bay/tiles/README.md),
   run `node web/brand/bay/city.mjs`, which packs the land and the city for the
   apps in a few minutes. The finer models go in `web/brand/bay/detail`, which isn't
   committed: the same Node packs the same files again.
4. Run `make assets`. It writes `bay.json` and copies the pack into the apps,
   and fails when the contents changed under the same revision.

The region pack:

1. Edit `service/content/sfbay.tables.json`, or ship a new travel table
   (`npm run travel -- ship`), and raise `revision` in `sfbay.tables.json`.
2. From `service/`, run `npm run content -- build`. It writes `sfbay.json` and
   copies it into the apps. `npm run content -- check` fails when the index
   doesn't match its files.

The app pack:

1. For words, change them in `service/fixtures/strings/` and run
   `make fixtures`, so the next builds and the web board have them too. Then
   list their keys under `text` in `service/content/app.source.json`. For a
   setting every build should start from, add it under `settings`. To turn a
   feature off or on, [switch it](#switching-a-setting) instead.
2. Raise `revision`, and run `npm run content -- build` from `service/`.

For a rule, change it in every engine as usual, starting from the fixtures. Then
run `npm run rules` in `web/`, set `rules` to `true` in the source, raise
`revision` and build. The apps then bundle the script too: run
`make apple-project`. For a new rule, export it from `web/src/lib/rules` and give
its answers cases in `rules.json`. The apps ask only for rules they know.

A key can leave the list, and a setting the source, once no app without the
change is in use.

After the merge, publish them, the finer models before an app that asks for them is out:
[operations.md](../operations.md#publishing-a-content-pack).

<!-- files -->

## Code that follows this page

- **Apple:** [AppModel+Content.swift](../../apple/WhenBoat/App/AppModel+Content.swift), [AppPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AppPack.swift), [BayCity.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayCity.swift), [BayDetail.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayDetail.swift), [BayPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayPack.swift), [BayPiece.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayPiece.swift), [BayWalls.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayWalls.swift), [ContentStore.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ContentStore.swift), [RegionPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RegionPack.swift), [RuleScript.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RuleScript.swift)
- **Android:** [AppGraph.kt](../../android/app/src/main/kotlin/dev/whenboat/app/AppGraph.kt), [AppPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/AppPack.kt), [BayCity.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayCity.kt), [BayDetail.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayDetail.kt), [BayPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPack.kt), [BaySource.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BaySource.kt), [BayWalls.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayWalls.kt), [ContentStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/ContentStore.kt), [FeatureSettings.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/FeatureSettings.kt), [RegionPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/RegionPack.kt), [RuleScript.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/RuleScript.kt), [SandboxRules.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/SandboxRules.kt)
- **Web:** [FeaturesPage.tsx](../../web/admin/app/FeaturesPage.tsx), [bay-finer.ts](../../web/src/lib/client/bay-finer.ts), [bay-unpack.ts](../../web/src/lib/client/bay-unpack.ts), [bay-worker.ts](../../web/src/lib/client/bay-worker.ts), [index.ts](../../web/src/lib/rules/index.ts), [live-berths.ts](../../web/src/lib/client/live-berths.ts), [rules.mjs](../../web/scripts/rules.mjs)
- **Service:** [admin-flags.ts](../../service/src/push/admin-flags.ts), [app.ts](../../service/src/lib/content/app.ts), [bay.ts](../../service/src/lib/content/bay.ts), [content-files.ts](../../service/tools/lib/content-files.ts), [content.ts](../../service/tools/content.ts), [flags.ts](../../service/src/lib/content/flags.ts), [pack.ts](../../service/src/lib/content/pack.ts), [region.ts](../../service/src/lib/content/region.ts)

<!-- /files -->
