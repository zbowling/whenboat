# API reference: downloads

The endpoints the apps download content from: 3D models, travel times,
shuttle connections, words, settings and rules. They are part of the
[WhenBoat API](api.md), read-only, and need no key.

- How the parts fit together: [architecture-downloads.md](architecture-downloads.md)
- What each pack is for and the rules for changing one:
  [content-packs.md](domain/content-packs.md)
- Contract: the `content` tag in
  [`openapi.yaml`](../service/contracts/openapi.yaml). Implementation:
  [`files.ts`](../service/src/api/files.ts)

## Two kinds of request

An **index** says what the newest pack holds. A **file** is one of the things
it lists. A client reads the index, then fetches the files it doesn't have.

| Path | What | `Cache-Control` |
|---|---|---|
| `GET /v1/content/bay/2.json` | The [Bay pack's index](#bay-pack-index) | `public, max-age=300` |
| `GET /v1/content/regions/{region}/1.json` | A [region pack's index](#region-pack-index), such as `sfbay` | `public, max-age=300` |
| `GET /v1/content/app/1.json` | The [app pack's index](#app-pack-index) | `public, max-age=300` |
| `GET /v1/content/files/{sha256}.deflate` | One [file](#files) | `public, max-age=31536000, immutable` |

The `1` in an index's path is its `format`. A change that would break readers
of format 1 is published at `2.json`, beside it.

No endpoint takes a parameter, and any query string is a 400. `HEAD` and
`OPTIONS` work on all of them.

## Try it

```sh
API=http://localhost:8787        # or https://api.whenboat.com
curl -s $API/v1/content/regions/sfbay/1.json
# {"format":1,"revision":1,"files":{"travel":{"sha256":"644b37bc…","bytes":751550}},"region":"sfbay","connections":[…]}

# Fetch the file it lists, inflate it and check its hash
SHA=$(curl -s $API/v1/content/regions/sfbay/1.json | jq -r .files.travel.sha256)
curl -s $API/v1/content/files/$SHA.deflate \
  | python3 -c 'import sys,zlib; sys.stdout.buffer.write(zlib.decompress(sys.stdin.buffer.read(), -15))' \
  | shasum -a 256
```

To fill a local API, run `npm run content -- publish --env local` and then
`npm run dev` from `service/`.

## What every index has

| Field | Type | What |
|---|---|---|
| `format` | integer, `1` | The shape of the index. A reader refuses any other number |
| `revision` | integer, 1 or more | The higher revision replaces the lower |
| `files` | object | Each file by name: `{"sha256": "…", "bytes": 751550}` |

A file's name is lowercase letters, digits and hyphens. `sha256` is 64
lowercase hex digits. `bytes` is 1 to 33,554,432 (32 MiB). Both describe the
file **before** compression.

A reader ignores fields it doesn't know. Except where a table below says a
value is left out, one wrong value refuses the whole index, and the client
keeps the copy it has.

## Bay pack index

The 3D map's models and the tables that must match them.

| Field | Type | What |
|---|---|---|
| `land` | string, required | The file with the Bay's land and docks |
| `files` | object, required | The models. The `land` file, `ferry` and `selection` (the ring around the picked boat) must be there. The boats and the ring are binary glTF. The land and the city are [packed meshes](#packed-meshes) |
| `layers` | object of numbers | The zoom each of the land's details appears at. One not listed is always drawn |
| `boats` | object of strings | The model each boat is drawn with, by its name in lowercase without `mv`. A boat not listed is drawn as `ferry` |
| `hulls` | object | Each boat model's real size: `metres` long, and `beam` as a share of that. A model not listed is 41 m long |
| `docks` | array | Every float a boat can lie at |
| `headings` | object of numbers | How a boat lies at each terminal when no float fits, in degrees from north |
| `places` | array | Landings named on the map that the feed doesn't report: `id`, `name`, `lat`, `lon` |
| `city` | object | The laser-scanned city over the land: `land`, `bridge` and `blocks`. Without it, the `land` file is binary glTF |

In `city`:

| Field | Type | What |
|---|---|---|
| `land` | array, required | The parts of the `land` file, in order. Each is a `layer`, or what the layer has `under` a block: that part is left out while the block is drawn |
| `bridge` | array of numbers, required | How much of its size on the map the Bay Bridge has in each model of the file `bridge` |
| `blocks` | array, required | Each has a `file`, how many `triangles` its own model has, its `tiles`, and may have `detail`: the `sha256` and `bytes` of each file with [finer models](domain/content-packs.md#finer-models) that aren't in the pack. They are served like the pack's files, and have the same format |

Each tile has its middle `at` (east and south, in the map's metres), how `tall`
it is, the place of its model `far` in the block's file, and how many
`triangles` that has. Tiles near a dock have a finer model `near` too. The first
model in a file is the block's own. A tile may have `more`: models
in the block's `detail`, each finer than the one before. Each has its `file` there
and `part` in that file, both from 0, its `triangles`, and its `error`, how far it
is from the real thing in meters. `near` has 5.

Each dock has `at`, `lat`, `lon`, `way`, `half`, `length`, `sides` (one or both
of `-1` and `1`), `end` and `reach`, and may have `rows`: how many boats deep
each of `sides` can hold, 3 without it. Their types and limits are in the
contract's `BayPack`.

### Packed meshes

Numbers are little-endian. A file starts with how many meshes it has, where each
starts, and where the last ends, as 32-bit integers. Each mesh is raw DEFLATE.
Inflated, it has:

1. How many corners, indices and colors, as 32-bit integers.
2. The step that places are rounded to, in the map's metres, as a 32-bit float,
   and the start of x, y and z in steps, as 32-bit integers.
3. The colors: linear red, green and blue, 16 bits each.
4. For every corner, x, y and z in 24 bits, the normal's x, y and z in 8, and the
   color's number in 16. Each field is written for all corners before the next,
   and the lowest bytes of all of them come before the higher ones. A place or a
   normal is the difference from the last corner's, doubled, or doubled and less
   one when negative.
5. The triangles' indices in 24 bits, split the same way. Each counts back from
   the first corner that none before it used.

## Region pack index

What the apps know of a region besides its timetable.

| Field | Type | What |
|---|---|---|
| `region` | string, required | The region it is for. Another region's pack is refused |
| `files` | object, required | `travel` must be there: the [travel table](domain/travel-time.md), as JSON |
| `connections` | array | The [shuttle connection](domain/connections.md) rules |

A connection:

| Field | Type | What |
|---|---|---|
| `kind` | string | `toFerry` or `fromFerry`. A rule of another kind is left out |
| `shown` | `{from, to}` | The shuttle's terminals |
| `hub` | string | The ferry terminal it connects at |
| `ferryTerminals` | array of strings, not empty | The other ends of the ferries that count |
| `transferMinutes` | integer, 1 or more | The time to change boats. Not above `maxWaitMinutes` |
| `maxWaitMinutes` | integer, up to 180 | The longest wait that still counts as a connection |

## App pack index

Words and settings that replace the ones built into the apps, and rules.

| Field | Type | What |
|---|---|---|
| `files` | object | `rules`, if there is one: [the rules](domain/content-packs.md#the-rules) as JavaScript |
| `text` | object of objects | Templates by language, then by key, as in the [string catalogs](localization.md#engine-strings-one-catalog-three-engines). An empty template refuses the index. One the app can't fill is left out |
| `settings` | object | Switches and numbers by [name](domain/content-packs.md#the-app-pack). A name the app doesn't know, or a value it doesn't allow, is left out |

```json
{
  "format": 1,
  "revision": 2,
  "files": {},
  "text": { "en": { "tripCheck.made": "Made it" } },
  "settings": { "tripCheck": false, "ratingDays": 7 }
}
```

## Files

A file's address is the SHA-256 of its contents, so what an address serves
never changes. The body is raw DEFLATE ([RFC 1951](https://www.rfc-editor.org/rfc/rfc1951)),
with no zlib or gzip header, sent as `application/octet-stream`. There is no
`Content-Encoding`, so an HTTP client doesn't inflate it by itself.

A client:

1. Inflates the body.
2. Checks that the length is `bytes` and the SHA-256 is `sha256`.
3. Discards it if either differs.

A single `Range: bytes=a-b` gets a 206 with `Content-Range`. The apps fetch
whole files.

## Validators and errors

Every 200 has an `ETag`. `If-None-Match` with the same value gets a 304 with no
body. The apps don't send it for a pack: they compare revisions.

| Status | When | What a client does |
|---|---|---|
| 400 `bad_request` | The request has a query string | Send none |
| 404 `not_found` | No pack is published, the format or region is unknown, or no file has that hash | Keep its copy |
| 405 `bad_request` | A method other than `GET`, `HEAD` or `OPTIONS` | Use `GET` |
| 416 | A `Range` it can't read, or one past the end. No body | Ask for the whole file |
| 429 `rate_limited` | Too many [uncached requests](api.md#rate-limit) from one address. Has `Retry-After` | Keep its copy |
| 503 `unavailable` | Storage can't be reached. Has `Retry-After` | Keep its copy |

Errors are `{"error": {"code", "message"}}` with `Cache-Control: no-store`, as
[everywhere in the API](api.md#validation-and-errors). The apps treat anything but a
200 the same way: they keep the copy they have and look again another time.

<!-- files -->

## Code that follows this page

- **Android:** [BayPieces.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPieces.kt), [Json.kt](../android/app/src/main/kotlin/dev/whenboat/app/data/Json.kt)

<!-- /files -->
