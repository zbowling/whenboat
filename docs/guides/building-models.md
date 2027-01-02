# Building models for the 3D Bay

How to add or fix a building on the 3D Live boats map. It needs no
background beyond this page. The rest of the scene (camera, water, labels,
the apps' code) is in [the 3D Bay](../design/studies/bay/README.md).

Work in this order: find the real size, check what the map's height stretch
does to it, write the model, look at it beside a photo, then run the tests.

## From map data to the map on screen

| Step | Where | What it does |
|---|---|---|
| 1 | `docs/design/studies/bay/coast.py`, `landscape.py` | Turn map tiles and elevation into `land.json`: shores, streets, building footprints and heights. A packed copy is `land.json.gz`. |
| 2 | `docs/design/studies/bay/models.py` | Runs in Blender. Draws the land, the mapped buildings and every landmark, and writes `bay.glb` and `lamps.json` to `web/brand/bay/`. |
| 3 | `make assets` | Writes the pack's index, `bay.json`, and copies the models to the apps. |
| 4 | `web/src/lib/client/bay-look.ts` | Lights the model on the web, in GLSL for three.js. |
| 5 | `web/brand/bay/materials/land.mat` | Lights it in the apps, for Filament. The compiled `.filamat` files are checked in. |

Most landmark work touches only step 2. Go back to step 1 when mapped
buildings must make room for a landmark or come back around it.

On the web, tiles made from laser scans stand in for the buildings of San Francisco and
Alameda. Landmarks built by hand stay if their ground is in `KEEP`, and a test checks each one
([the tiles](../design/studies/bay/tiles/README.md#fixed-spots)).

## Commands

You need Blender 5.3.1 and `mise`, plus a Mac with Xcode for the preview.
From the repository root:

```sh
study=docs/design/studies/bay
tmp=$(mktemp -d)
gunzip -c "$study/land.json.gz" > "$tmp/land.json"
blender -b --factory-startup --python-exit-code 1 -P "$study/models.py" -- \
  "$tmp/land.json" web/brand/bay
git checkout web/brand/bay/dot.glb web/brand/bay/selection.glb
make assets
```

The Blender step takes a few seconds. It also rewrites `dot.glb` and
`selection.glb`, which don't change with the buildings, so the `git checkout`
line puts them back.

`make assets` stops, with the apps' models untouched, when the pack changed
but its revision didn't. Raise `revision` in `web/brand/bay/tables.json` by one
for each pull request.

To run step 1, follow [Rebuild the assets](../design/studies/bay/README.md#rebuild-the-assets),
then replace `land.json.gz`.

## Units and axes

- `models.py` works in **millimetres on a table**. X is east, Y is north and
  Z is up. The origin is 37.89° N, 122.35° W.
- **1 mm is 36 metres** on the ground.
- A longitude and latitude become `x = 2440 × (lon + 122.35)` and
  `y = 3090 × (lat − 37.89)`.
- Level land is at `z = 1.5` and the water is at `WATER`, 1.2. The export
  moves the water to 0, so everything is 1.2 mm lower in the finished model.
- The finished model is in metres with north along −Z. The shaders see that
  one: Salesforce Tower, at `(-114.5, -309.7)` in `models.py`, is
  `vec2(-0.1145, 0.3097)` there.
- Angles are in radians, counterclockwise from east.

### Heights are stretched 1.25 times

Mapped buildings are drawn at their real width and **1.25 times** their real
height. `TALL` in `models.py` holds the 1.25, and `METRE` is one metre of
building height in millimetres. Hills above 10 m are stretched 1.65 times, and
boats and docks are 1.35 times larger in every direction.

Draw a landmark 1.25 times its real size **in every direction**. It keeps its
shape, and its height fits the buildings around it. Then check that it covers no
street. More stretch turns a tall tower into a pole: at 2.35, Salesforce Tower
was 14 times as tall as it was wide. The real one is 5.9 times.

## Where each landmark is

All are functions in `models.py`. `table()` near the end calls them.

| Function | Landmarks |
|---|---|
| `san_francisco` | Salesforce Tower, Transamerica Pyramid |
| `coit_tower`, `ferry_building` | One each |
| `ballpark` | Oracle Park's docks. The park and Chase Center, which the tiles replace |
| `oakland_venues` | Oakland Arena, the Coliseum |
| `east_bay` | Tribune Tower; Alameda's terminals; Alameda Point with USS Hornet |
| `larkspur` | Larkspur's ferry terminal |
| `landmarks` | Sutro Tower, Sather Tower, Palace of Fine Arts, Painted Ladies, Conservatory of Flowers, Lakeside pergola |
| `airports` | Airport towers and terminals |
| `sights` | Oakland Temple, Marin Civic Center spire, East Brother light, Hunters Point crane |
| `streets_and_buildings` | Every mapped building, with no model of its own |

## Write a model in code

| Helper | Draws |
|---|---|
| `block(x, y, z, w, d, h, color)` | A box standing on `z` |
| `taper(x, y, z, w, d, topw, topd, h, color, n)` | An `n`-sided shape that narrows |
| `rod(a, b, r, color, n)` | A post between two points |
| `loft(ring_a, ring_b, color)` | Walls between two rings of points, **in metres** (mm × 0.001) |
| `lamp(kind, x, y, z)` | A light after dark, of a kind in `look.json`'s `lamps` |

Colors are six hex digits. Remember `start = len(verts)`, draw the model, then
place it:

- `turn(start, x, y, angle)` turns a model drawn at the origin and moves it.
- `shrink(start, x, y, z, k, angle)` scales a model about its base.
- `scale_tower(start, x, y, width, height, turn)` scales width and height
  separately. The base is level land.

On a hill, find the ground first: `ground.ray_cast((x*.001, y*.001, .1), (0, 0, -1))`.

`with detail("blocks"):` puts a model in a layer that shows from 3× zoom.
`"buildings"` shows from 5× and `"trees"` from 8×. Without it, the model always
shows. Use that only for what helps find the way from afar.

### Make room for it

`RESERVED` in `landscape.py` lists boxes, in metres, that mapped buildings stay
out of. Add one the size of the model's footprint and run step 1. A box that is
too large leaves an empty lot around the landmark.

## Use a model file

There is no importer yet. `models.py` runs in Blender, so a landmark function
can load one:

1. Load the file with `bpy.ops.import_scene.gltf(filepath=...)`.
2. For each face, call `poly(points, color)` with its corners in metres on the
   table and one flat color. Then delete the imported objects.
3. Place it with `turn` or `scale_tower`, as with any other model.

Textures, transparency and materials are lost: a vertex has a position, a
normal and a color. Pick colors from [the night paints](#light-after-dark) for
anything that should shine. Put the file's own
license notice in `THIRD_PARTY_NOTICES.md`.

## Light after dark

No model carries lights in its material. The shaders look at the **paint** of
each surface, and `glow` in `web/brand/bay/look.json` says what each paint
does. A paint must match its entry to within 0.004 in linear color.

| `kind` | Does | Example paint |
|---|---|---|
| 1 | Even warm glow: a glass band, a lit crown | `19455e` |
| 2 | A wall with lit floors and windows | `619aba` |
| 3, 7, 5 | City ground, streets, highways and bridge decks | `ccd3d5` (7) |
| 4 | Floodlit | `fffcf0`, `b2deea` |
| 6 | Water | `2e9fce` |

What a wall needs from the model:

- **Upright faces.** Windows are drawn where the surface is close to vertical,
  from the position alone. A wall needs no window shapes of its own.
- **Real floors.** `facade()` draws a floor every 0.138 mm, about 4 metres at
  the 1.25 stretch, and a window every 0.21 mm. A change to `TALL` needs the
  same change here.
- **A shade of its own.** Which floors are lit comes from the paint. Mapped
  walls add `+n`, from −3 to 3, to the color to tell neighbors apart.

### Salesforce Tower's crown

`crown()` shows five pictures in turn, 20 seconds each, that wrap around the
top. Both shaders find the tower by place and height, not by its model:

- `TOWER` is its middle. Surfaces within 0.0015 of it belong to the tower.
- The crown is paint of kind 4 (`b2deea`) above `at.y > 0.0101`.
- `(at.y - 0.0102) / 0.00136` runs from 0 to 1 up the crown.

Move or resize the tower and these numbers must follow. Heights in the shader
are the ones in `models.py` minus 1.2 mm, in metres. The Transamerica Pyramid has
the same arrangement, with `PYRAMID` and a spire that starts at 0.0064.

**Change both shaders together**, `bay-look.ts` and `land.mat`. Then compile
the apps' copy with `make materials MATC=<path to matc>`, using `matc` from the
Filament version in `apple/scripts/filament.sh`.

## Look at it beside a photo

The preview draws any place with the apps' own renderer, in about two seconds.
It runs on a Mac with Apple silicon. Run `make filament` once first.

```sh
cd docs/design/studies/bay/preview
swift build -c release -Xswiftc -enable-testing
.build/release/preview --at -114.5,-309.7 --look 330 --tilt 14 --far 55 --up 10 \
  --photo ~/Pictures/reference.jpg /tmp/tower.png
```

| Option | Means | Without it |
|---|---|---|
| `--at x,y` | The place, in `models.py`'s millimetres | Required |
| `--look` | Compass direction the camera faces | 0, north |
| `--tilt` | Degrees the camera looks down | 20 |
| `--far` | Distance from the camera, in mm | 40 |
| `--up` | Height of the point in the middle, in mm above the water | 6 |
| `--time` | Date and time in UTC, such as `2026-12-08T05:10:00Z` | Noon in December |
| `--light` | `dawn`, `day`, `dusk` or `night`, whatever the time | The light at `--time` |
| `--size w,h` | Pixels | 1000,1000 |
| `--photo` | A picture to put on the left | None |

It reads the apps' copy of the models, so run `make assets` before it.

Compare in this order:

1. **Outline.** Measure width against height on both sides.
2. **Where it narrows**, and how wide the top is next to the widest part.
3. **Size next to its neighbors**, and whether it covers a street.
4. **The usual view**: `--far 90 --tilt 18`, then `--far 300 --tilt 45`.
5. **Night and dusk**, for what should and shouldn't shine.

Look at the picture as well as the measurements. Keep other people's
photos out of the repository and out of pull requests.

For the web, run `make dev` and open Live boats.

## Limits and tests

- `bay.glb` is 28.9 MB, 6.2 MB gzipped. Its four layers have about 573,000
  triangles. Keep a landmark to a few thousand triangles.
- The apps draw a packed copy of it, 3.1 MB, which
  `node web/brand/bay/city.mjs` writes. Run it after every change to `bay.glb`.
- `web/test/bay-walls.test.ts` checks the wall paints, `bay-roads.test.ts` the
  roads and `bay-shore.test.ts` that every dock leads ashore.
- `bay.glb`, `bay.json` and the revision are never merged by hand. The branch
  that lands second rebases, rebuilds and takes a higher revision.

```sh
make test-contracts
(cd web && mise exec -- npx vitest run)
make test-apple
(cd android && mise exec -- ./gradlew :app:testWhenboatDebugUnitTest)
```

Run the first two one after the other. Both use `web/node_modules`.

## Worked example: Salesforce Tower

What it should look like:

- A **broad square with large round corners**, in line with the streets south
  of Market, 41° from north. Not a cylinder and not a cone.
- It keeps nearly its full width for the lower 60% of its height. Then it
  curves in gently, with no corner in the outline.
- The **flat top is 57% as wide** as the widest part.
- The top 12% is a pale metal lantern that continues the curve with no step.
- A narrow slot runs down the middle of each side, through the lantern and a
  little below it, between two pale fins.
- Blue glass, with pale sunshades around the floors.

Width at each height, as a share of the widest part, measured from photographs:

| Height | 0 | 15% | 35% | 50% | 60% | 70% | 79% | 88% | 94% | 100% |
|---|---|---|---|---|---|---|---|---|---|---|
| Width | .97 | .99 | 1 | .99 | .965 | .92 | .855 | .75 | .665 | .57 |

`salesforce_tower()` draws it: rings of 24 points with round corners, joined with
`loft`, in `619aba` for glass and `b2deea` for the lantern. It is drawn 60 metres
wide before the 1.25, a little over its mapped 55, and touches no street.

## What went wrong before

| Tried | Result | Lesson |
|---|---|---|
| The tower three times too wide | It stood over the streets | Check the ground around a model |
| Its real width, with stretched height | A thin pole | Check proportions, not only size |
| Its top as a separate cone | The lit part was 21% of the height, not 12% | Measure the parts on a photo |
| Fins in an unlit paint across the crown | Dark bands through the pictures | Every part of a lit area needs a lit paint |
| A few random windows | The city looked speckled | Real towers light whole floors |
| One plain color for all buildings | Shapes ran together at night | Vary walls, and keep roofs dark |

## Changing the height stretch

`TALL` covers the mapped buildings, their trees and Salesforce Tower. These hold
their own numbers and need the same change:

- the scale of every other landmark
- in both shaders, the floor height, the crown and spire heights, the height
  where a roof begins (0.0005) and how far street light climbs (0.0007)

## Landmarks that need work

Sizes are the real ones, from OpenStreetMap, read on 2026-12-26, unless marked.

| Landmark | Width | Height | State |
|---|---|---|---|
| Salesforce Tower | 55 m | 326 m | Done |
| Transamerica Pyramid | 55 m | 260 m | To scale. Its two wings could follow photos more closely |
| Ferry Building | 201 × 47 m, tower 11 m | 16 m, tower 83 m with its pole | Plaza, piers and nearby blocks to scale. The floats, ramps and boats of gates B, E, F and G are on the docks' 1.35 scale |
| Coit Tower | 22 m | 64 m | To scale |
| Sather Tower | 11 m | 94 m | To scale |
| Palace of Fine Arts, rotunda | 68 × 58 m | 48 m | To scale. The colonnade is only two short pieces |
| Painted Ladies | 16 × 7 m each | 12 m | To scale |
| Conservatory of Flowers | 75 × 36 m | 15 m | To scale |
| Oakland Arena | 131 m | 38 m | To scale |
| The water shuttle's two docks | Floats 60 m and 28.5 m long (from aerial photographs) | Low | Floats, gangways, tugs and boats on the docks' 1.35 scale; the wharf, park, hotel and other buildings to scale |
| Seaplane Lagoon, Harbor Bay and Main Street | Floats 41 × 13 m, 31 × 10 m and 34 × 9.5 m | Low | Floats, ramps and boats on the docks' 1.35 scale; the shelters, parking lots and buildings to scale |
| Larkspur's terminal | Frame 58 m a side, floats 30 × 9 m | Frame 12 m (estimate) | Floats, ramps and boats on the docks' 1.35 scale; the frame and buildings to scale |
| USS Hornet | 272 m long | 70 m with its mast (estimate) | Length and width to scale, with Piers 1 to 3 and the breakwaters |
| Tribune Tower | 32 × 28 m | 93 m | To scale |
| Sutro Tower | About 46 m (estimate) | 298 m (estimate) | Needs a source for its size |
| Airport control towers | About 20 m (estimate) | Not measured | Need a source for their size |

The Coliseum and the Oakland Temple are close to their mapped width. Oracle Park and Chase Center are
drawn in [the tiles](../design/studies/bay/tiles/README.md). Bridges and container cranes are larger than
scale on purpose. Most of downtown is plain mapped blocks: 555 California, 181
Fremont and the Millennium Tower are good next models.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
