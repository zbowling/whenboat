# Content packs

A content pack is a set of files and tables the apps bundle and can also
download, so they can change without an app release. There are three:

- The **Bay pack**: the 3D map's models and the tables that must agree with
  them.
- The **region pack**: a region's travel times and shuttle connections.
- The **app pack**: words and settings that replace the ones built into the
  apps, and rules as a script.

Pinned by `service/fixtures/content/bay.json`, `region.json`, `app.json` and
`rules.json`. The
contracts are `BayPack`, `RegionPack` and `AppPack` in
`service/contracts/openapi.yaml`.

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
6. **A download says nothing about the rider.** Every rider asks for the same
   files, with no parameters.

## The Bay pack

The index, `bay.json`:

| Field | What |
|---|---|
| `format` | `1` |
| `revision` | A whole number, raised with every change |
| `land` | The model of the Bay's land and docks |
| `files` | Each model's name, with its `sha256` and `bytes` |
| `layers` | The zoom each of the land's details appears at |
| `boats` | The model each boat is drawn with, by lowercase name. A boat not listed is drawn as `ferry` |
| `docks` | Every float a boat can lie at: place, direction, size, and the sides boats use |
| `headings` | How a boat lies at each terminal when no float fits |
| `places` | Landings named on the map that the feed doesn't report |

`land`, `ferry` and `selection` (the ring around the picked boat) must be in
`files`.

## The region pack

The index, `sfbay.json`:

| Field | What |
|---|---|
| `format` | `1` |
| `revision` | A whole number, raised with every change |
| `region` | The region it is for. Another region's pack is refused |
| `files` | `travel`: the [travel table](travel-time.md), with its `sha256` and `bytes` |
| `connections` | The [shuttle connection](connections.md) rules, as in the fixtures' `config` |

A rule of a `kind` the reader doesn't know is left out, and the rest are used.
A travel table that is synthetic, for another region or in another
`apiVersion` refuses the pack.

Steps and code:
[timetable-data.md](../flows/timetable-data.md#use-the-newest-region-pack).

## The app pack

The index, `app.json`:

| Field | What |
|---|---|
| `format` | `1` |
| `revision` | A whole number, raised with every change |
| `files` | `rules`, if there is one: the [rules](#the-rules) as a script |
| `text` | Templates by language, then by key, as in the [string catalogs](../localization.md#engine-strings-one-catalog-three-engines) |
| `settings` | Switches and numbers by name |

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
timetable sync, whatever the location settings are. A new pack is used the next time the
app starts, so nothing changes under a rider's finger. Only files whose
SHA-256 the device doesn't have are fetched. The files of the pack in use stay
until a later update has replaced it.

The apps don't look in Low Data Mode (iPhone, iPad, Mac), or on a metered
network with Data Saver on (Android). Downloads live in the system's cache
folder, which the system may empty; the bundled copy is then used until the
next look. The web board ships the same contents with each deploy and downloads
no pack. Demo mode on iPhone, iPad and Mac always uses the bundled copies.

Steps and code: [live-boats.md](../flows/live-boats.md#use-the-newest-3d-models).

## Changing them

The Bay pack:

1. Edit the models or `tables.json` in `web/brand/bay`, and raise `revision`.
2. Run `make assets`. It writes `bay.json` and copies the pack into the apps,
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
   setting, add it under `settings`.
2. Raise `revision`, and run `npm run content -- build` from `service/`.

For a rule, change it in every engine as usual, starting from the fixtures. Then
run `npm run rules` in `web/`, set `rules` to `true` in the source, raise
`revision` and build. The apps then bundle the script too: run
`make apple-project`. For a new rule, export it from `web/src/lib/rules` and give
its answers cases in `rules.json`. The apps ask only for rules they know.

A key can leave the list, and a setting the source, once no app without the
change is in use.

After the merge, publish them:
[operations.md](../operations.md#publishing-a-content-pack).
