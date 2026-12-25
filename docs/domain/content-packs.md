# Content packs

A content pack is a set of files and tables the apps bundle and can also
download, so they can change without an app release. There are two:

- The **Bay pack**: the 3D map's models and the tables that must agree with
  them.
- The **region pack**: a region's travel times and shuttle connections.

Pinned by `service/fixtures/content/bay.json` and `region.json`. The contracts
are `BayPack` and `RegionPack` in `service/contracts/openapi.yaml`.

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

## When the apps look

The 3D map loads the newest Bay pack the device holds, then looks for a newer
one in the background. The apps look for a newer region pack after a timetable
sync, whatever the location settings are. A new pack is used the next time the
app starts, so nothing changes under a rider's finger. Only files whose
SHA-256 the device doesn't have are fetched. The files of the pack in use stay
until a later update has replaced it.

The apps don't look in Low Data Mode (iPhone, iPad, Mac), or on a metered
network with Data Saver on (Android). Downloads live in the system's cache
folder, which the system may empty; the bundled copy is then used until the
next look. The web board ships the same contents with each deploy and downloads
no pack.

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

After the merge, publish both:
[operations.md](../operations.md#publishing-a-content-pack).
