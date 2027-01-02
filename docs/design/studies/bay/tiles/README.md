# The Bay from laser scans

San Francisco, the Peninsula from Daly City to San Bruno, Treasure Island, Yerba Buena, Alameda, Oakland from its port to the ridge, its airport, San Leandro
to I-580, Emeryville and Berkeley to Richmond and San Pablo, Marin from Sausalito to Larkspur, Angel Island, Alcatraz and the small islands, Vallejo and Mare Island on the web's 3D map are built from public data, as tiles 720 m on a side. Each has a far model, with every building by itself on simpler ground, and a near one with every
roof, street and tree. Four close models, a quarter tile each, add what shows from the street. The apps come with the blocks, the far tiles and the near ones beside the ferry docks, and download the other near ones by view.

[Webster Street](webster/) in Alameda has four blocks of shops drawn from street photos.
Each drawing faces the sidewalk. The near model fits it to the building outline and uses the
aerial roof color. The seed and center must both match, or the ordinary building stays.
Run `python3 webster_test.py` here to check the drawings without the scans.

## Wall textures

[signs.json](../../../../../web/brand/bay/signs.json) places each board by its four corners in metres east, north and up.
Start at the bottom left and run around to the top left as seen from the street.
[lettering.py](lettering.py) draws the masks with Pillow and the macOS supplemental fonts.
Keep the first 28 slots for lettering and the last four for boards, stucco, shingles and brick.
Run it after an artwork change, then run `make materials` at the repository root to copy the atlas to both apps.

After building the near models and their fronts, run `python3 siding.py --write TILE ...` here
and run `city.mjs` again. Without `--write` it lists matches. Only blank vertical faces
with matching survey paint and position take a mask. Landmark colors come from named
materials in their drawings. [Wall records](../../../../domain/content-packs.md#building-fronts)
carry the slots.

## Where the shapes come from

| Part | Source |
|---|---|
| Building outlines and the heights of newer ones, shores | [Overture Maps](https://docs.overturemaps.org/), release 2026-12-16 |
| Ground, roofs, building heights, trees, bridge decks | [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) laser scans: San Francisco 2023, Alameda County 2021, and the coast in 2010 where that one has holes |
| Roof colors, and the woods and grass of open ground | [USGS aerial photos](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) |
| Roads, highways, railways, crossings, parks, piers | [OpenStreetMap](https://www.openstreetmap.org/copyright), by [county](https://download.openstreetmap.fr/extracts/north-america/us-west/california/) |
| Lots, and what they are used for, checked 2026-12-30 | [San Francisco lots](https://data.sfgov.org/d/acdm-wktn) and [assessor's roll](https://data.sfgov.org/d/wv5m-vpq2), and the parcel layers of Alameda, Contra Costa, Solano and Marin counties |
| Building styles | The table of the South Mission Historic Resource Survey, [San Francisco Planning](https://sfplanning.org) |

## Build them

Needs Python 3.13 and [gltfpack](https://github.com/zeux/meshoptimizer) 1.x.

```bash
pip install duckdb==2.0.1 laspy[lazrs]==2.7.0 mapbox_earcut==2.1.0 numpy==2.5.3 osmium==4.4.0 pillow==13.0.0 \
  rasterio==1.5.2 requests==2.34.2 scipy==1.18.1 shapely==2.2.0
python3 docs/design/studies/bay/tiles/make.py WORK             # everything, into web/brand/bay/tiles
python3 docs/design/studies/bay/tiles/make.py WORK sf--6-16    # one tile
```

`WORK` is any folder outside the repository. The maps and scans are downloaded into it once. With them
there, every tile takes about a minute and a half.

After a change to `bay.glb` or its `revision`, run only the last step:

```bash
python3 docs/design/studies/bay/tiles/split.py web/brand/bay/bay.glb WORK/out web/brand/bay/tiles
```

Then pack the tiles for the apps ([how](../../../../domain/content-packs.md#changing-them)).

| File | What it does |
|---|---|
| `frame.py` | The areas, the tile grid, the way from degrees to the table, and `KEEP` |
| `maps.py`, `fetch.py` | Download the maps, and one tile's scan and photo |
| `ground.py` | Woods, grass, dry grass, asphalt, dirt and concrete beside the streets, from the photo |
| `airport.py` | An airport's runways with their markings, taxiways, aprons, jet bridges and Oakland's control tower, from the map |
| `airfield.py` | Alameda Point's closed airfield, traced from the photo |
| `yerba.py` | Yerba Buena's woods and yards, and the ramps to the Bay Bridge |
| `containers.py` | The stacks of containers in the port, from the scan |
| `cranes.py` | The container cranes on the quays, at the places in `CRANES` of `frame.py` |
| `portals.py` | The parts of the Posey and Webster Street tubes' entrances, which five files in `landmarks/` place |
| `simple.py` | Round tanks, silos and open canopies, which are not buildings with windows |
| `buildings.py` | One building: its outline straightened, its roof flat, stepped or pitched, its paint. Homes become rectangles in line with their street |
| `streets.py` | Joins the mapped pieces of each street, straightens them and gives them one width |
| `corners.py` | Where streets meet: signals, stop signs, stop lines, crosswalks, and where lane lines end ([how](#corners)) |
| [`landmarks/`](landmarks/README.md) | Buildings people know, drawn by hand in place of the generated ones |
| [`photos/`](photos/README.md) | Buildings from photos, by many agents at once: photos out of a 360 drive, a job folder for each building, and a test for a group of them |
| `review/` | `start.py` begins a landmark, `check.py` measures it against the scan and takes its pictures, and `serve.py` has the browser that takes them |
| `facts.py` | What people mapped about each building, plus shops, parking lots, traffic signals, stop signs and crossings |
| `fronts.py` | The fronts of a building: what it is, its windows, shopfronts, awnings, cornices and rooftop units |
| `close.py` | A tile's four close models: the fronts, lamps, parking lines and fuller trees |
| [`review/squares.py`](review/squares.md) | Pictures of whole squares beside the aerial photo, to look for mistakes |
| [`homefronts.py`](homefronts.py) | The real fronts of the homes in [`seen/homes.json`](photos/README.md#onto-the-map) |
| [`openings.py`](openings.py) | Checks the doors, garage doors and steps of such a front against each other |
| [`daylight.py`](daylight.py) | Bakes shade into the near models of drawn home fronts and [these landmarks](seen/shaded.txt). Samples 16 directions over each model. Glass keeps the window colors in [look.json](../../../../../web/brand/bay/look.json) so it lights up at night |
| [`dress.py`](dress.py) | Draws such a front: windows, bays, porches, entrances, steps and small gables |
| `highways.py` | Raised roads, on the deck heights of the scan |
| `bridge.py` | The Bay Bridge |
| `crossings.py` | The Park Street, Fruitvale, High Street, Dennison Street and Bay Farm bridges, at the real road's width, height and bends |
| `shapes.py` | Meshes, paint and the GLB writer |
| `build.py` | One tile, near, far and close |
| `split.py` | Which triangles of `bay.glb` each tile replaces |
| `blocks.py` | The tiles merged by fours each way and simplified, with low buildings joined into masses, for the view from farthest out |

## Scans and maps

The scans and the maps count their degrees from slightly different zeros (NAD 83 and WGS 84), so a scan lies about 1 m east of the
map. `SCAN` in `frame.py` moves it back, and every reader of a scan starts from `frame.scanned`. Landmarks are drawn from the
scan, so `landmarks/__init__.py` moves them by the same amount: give their place as the scan has it.

## Landmarks stay

`KEEP` in `frame.py` lists the ground of the models built by hand: the Ferry Building and its gates,
Salesforce Tower, the Transamerica Pyramid, Oracle Park's docks, the road of the Golden Gate Bridge onto the bluff,
and the terminals in Alameda, Marin and Vallejo. No tile
builds there, so each shape holds the model and no more: the streets around it come from the tiles. To replace a generated building with a better one, add its ground to `KEEP` and build
the model in [models.py](../../../../guides/building-models.md).

`HILL` is Yerba Buena, whose ground keeps the shape the bridge's tunnel needs. Streets, homes and trees are laid
on it, and the bridge stays as it is. The hill was a building site when the photo was taken, so `yerba.py` takes its
woods from the scan and draws the rest as grass and paved yards. The model of the bridge lies up to 33 m south of the
real one, so the ramps move with it and end at its edge. `LEVEL` is land drawn flat, such as Treasure Island, where
heaps of earth stood on the day of the scan.

Oakland's tiles reach about three tiles in from the water. South of them the tiles end at a highway (`highway` in
`frame.py`), so that no street of homes is cut in two. Where land goes on without tiles, the ground eases to the
height `bay.glb` has there over 350 m. `make.py` writes these sides to `inland.wkt`.

Where a highway runs along the end of an area, the tiles draw all of its lanes, and each bridge over it with the start of the road beyond
(`beyond` in `build.py`). There, and beside bridges over water, `split.py` also takes away the roads of `bay.glb`, which are up to 50 m wider.

Some areas end at an outline drawn in degrees (`INSIDE`, `EAST`, `NORTH` and `VALLEJO` in `frame.py`) along highways and parks. The Peninsula's follows I-380, I-280 and Highway 1 to the ocean. The ocean's beaches are OpenStreetMap's (`SANDS`). The East Bay's follows Atlas Road,
Richmond Parkway and I-80 past San Pablo, the ridge past Oakland's hills to Lake Chabot, then I-580, I-238 and I-880. Marin's follows Highway 101 and I-580, and Vallejo's I-80 and Highway 37. Richmond's
and Marin's scans are from 2018, and Richmond's is thinner than the others.

In a place in `KEEP`, the ground is still `bay.glb`'s, and `tint` in `build.py` lays the streets, lots, parks and colors of the land around over it.
After a change, look at every place in `KEEP`: a model missing from the list disappears under the tiles.

### Fixed spots

[`web/brand/bay/spots.json`](../../../../../web/brand/bay/spots.json) lists places that have to come out right every time the
tiles are built. [`bay-spots.test.ts`](../../../../../web/test/bay-spots.test.ts) looks at each one in the web's tiles and in the
files packed for the apps. It also checks the dock at every ferry terminal.

| Field | What has to be there |
|---|---|
| `at`, `across` | A longitude and latitude, and how many metres around it count |
| `by` | `map` for a model of `bay.glb` that no tile may replace, `tiles` for what the tiles draw |
| `count` | At least this many triangles, about half of a good build's |
| `top` | The highest corner, from the lowest to the highest it may be, in metres as drawn (buildings are 1.25 times as tall). A taller neighbor within `across` counts too |
| `water` | Open water, with nothing over it |
| `clear` | The top of `bay.glb`'s own model, with nothing of a tile over it |
| `homes` | At least this many buildings that stand by themselves, in the far tiles too |

Add a spot with each fix that a new build could undo, in the same pull request. A new file in `landmarks/` needs one under its
name (`landmark`), and so does each new place in `KEEP`: the test fails without them. When a spot fails, look at the place on
the map first. Change its numbers only if the new look is meant.

A mapped pier that `bay.glb` already draws is left out, and a pier that the shore holds is paved. In a place in `MARINAS`, tiles draw each mapped
dock and `split.py` takes the old ones away.

Level ground lies about 4 m over the water (`FLAT`), and a web test keeps the shores that low. Only within 70 m of a place in `KEEP`
does it rise to the height `bay.glb` has.

A county's scan comes in deliveries that meet along straight lines. `fetch.py` reads every delivery an area names, since a
tile with one of the two loses half of the buildings on the line. Where they all have a hole, it takes the `older` scans,
one after the other. A tile whose cached scan was read before an area got another one keeps the hole until its file is deleted.
An area with no `scans` (Brooks Island, Red Rock) is bare ground from the elevation map. When more than a fifth of a
building was not scanned, or most of its roof is missing, `buildings.py` draws its whole mapped outline with a flat roof.

A building that went up after the scan gets the height people mapped for it, when there is one (`newer` in `build.py`).
Without one, OpenStreetMap's own number for an outline tells its age: where the scan has bare ground and the number is from after the scan
(`DRAWN` in `frame.py`), the building is new. Its height comes from `NEW`, which holds floors counted in aerial photos, or from its kind and
size (`guess`). `facts.py` writes the numbers, so run it again after changing areas. `LIGHT` names whole new neighborhoods, which get light
walls and white or gray roofs.

Marina docks, the boats at them and the ship at Pier 35 (`SHIPS`) also stay as `bay.glb` has them.

Heights follow the rest of the map: buildings 1.25 times as tall as they are, hills 1.65 times. Ground
under 8 m is level, but for banks and ramps less than 100 m wide, which lead up to the overpasses.
Lagoons and ponds are holes down to the sea. Those on a hill, and the creeks that the tide reaches, are painted on the ground.
A mapped lake whose photo shows mostly grass is left out, and one that is part marsh keeps its open water (`full` in
`build.py`). Tidal marshes are land. A lagoon mapped as mud that the tide covers is water if it is small.
A dry dock is water, since its floor is far below the ground. A breakwater is at least 5 m wide and may stand alone.

## The Bay Bridge

`bridge.py` builds both spans, from the hill in San Francisco to the shore in Oakland, as one model with two sizes: its
real one, and that of `bay.glb`'s bridge, which is six times as wide so that it shows from afar. The web
([`bay-bridge.ts`](../../../../../web/src/lib/client/bay-bridge.ts)) moves it from one to the other as the map zooms:
real while a CSS pixel is under 6 m, and never thinner than about three pixels beyond that. It takes the place of
`bay.glb`'s bridge and tunnel mouths, and moves that bridge's lamps along.

The west span's towers, trusses and middle anchorage have the sizes of the 1930s drawings in the
[Historic American Engineering Record](https://www.loc.gov/pictures/item/ca1352/). The highway's two roads end at the
concrete block on the hill (`BLOCK` in `frame.py`), where the model begins. In Oakland the model follows
the mapped roads at the scan's heights (`LOW` in `bridge.py`) down to the highway on the ground, and `highways.py` leaves
those two roads out. The scan reads the deck over a building as
its roof, so a roof under a bridge or raised highway goes on from the part the scan does see. It reads a tall tree over a home the same way.
A roof is straight and a treetop is not, so where the high part of a small building is rough, `under_trees` in
`buildings.py` takes the mapped height, or that of the roof that shows between the leaves, or two floors when too
little shows. A mapped height close to the scan's keeps a tower.

## From close by

A close model is drawn over the near one, so it holds only what that lacks. No one looked at the buildings one by one:
`facts` in `fronts.py` makes each a shop, a house, flats, an office, a store, a tower or a shed, from its map tags, the shops
inside it, its size and its height. The rules for that kind draw every wall. A shop has glass, a door and an awning or a
sign band on its street side, and a house has a porch. Walls that touch a neighbour stay blank, and so do shop signs.
The choice of colors and parts comes from the building's position, so it is the same in every build.

Windows, lamps, rooftop units and leaves are parts placed many times, which `gltfpack -mi` turns into instances.

Parking lots are painted from the map, with rows of spaces along their longest side. No cars are drawn. `WORK/out/spaces` has
the middle and direction of each space, and of those along the streets.

Yards and beaches come from the aerial photo (`seen` in `build.py`). A beach slopes from the street down into the water, over 55 m or as
much as there is (`beaches`), with its path, dry grass beside it and wet sand at the edge.

A close model's name ends in the start of its SHA-256, and `close.json` lists those the map has. The web takes one from this
folder if it is here, and from `/tiles/` if not.

## Corners

`corners.py` finds where three or more streets meet in the map, and the arms of each corner with their curbs. Crossings a
few meters apart are one corner, and so are both halves of a divided street.

- **Signals** stand on the far right corner for each street that traffic comes in on, with a light on the pole and one on an
  arm over the road, facing the driver.
- **Stop signs** stand at the near right curb. The map has each sign as a point on its street, with a direction. A sign mapped
  on the corner itself is for every street if it says `stop=all`, and otherwise for all but the biggest one.
- **Lines to stop at** cross the half of the street that comes in, behind the crosswalk.
- **Crosswalks** go from curb to curb. One the map calls unmarked gets no paint, and a corner with signals gets those the map
  lacks.
- **Lane lines** follow the mapped number of lanes each way, and end before the corner. Residential streets have none.

A pole that would stand in the road goes to the nearest curb, or is left out if that is over 12 m away.

`seen/corners.json` holds what street photos show. It adds to the map, and its `control` replaces the map's answer:

```json
{"at": [-122.2377, 37.7432], "control": "signals", "stops": [], "crossings": [46, 316], "photo": "KartaView", "date": "2017-02-11"}
```

`control` is `signals`, `all-way stop`, `stop` or `none`. `stops` and `crossings` are the compass directions, from the middle
of the corner, of the streets with a stop sign or a crosswalk. `python3 corners_test.py` checks the rules on made-up streets.

## Building fronts

`facades.py` tells the shader what each wall is
([how it is drawn and stored](../../../../domain/content-packs.md#building-fronts)).
It reads the packed near models, and never changes them:

```bash
python3 lots.py LOTS                 # once: one list of lots from the counties' files
python3 facades.py look LOTS WORK    # measure every building, about 2 minutes
python3 facades.py learn LOTS WORK   # learn the styles
python3 facades.py write LOTS WORK   # write web/brand/bay/tiles/fronts/, about 3 minutes
```

`lots.py` names the files in LOTS and the fields it uses: a lot's shape, use, year
and floors. WORK is a scratch folder. Add tile names to do only those.

After a change to a few buildings of a tile, the lots aren't needed. Run `city.mjs`, copy `city`, `detail` and `tiles` of `web/brand/bay` to OLD, pack
the new tile, run `city.mjs` again, and then:

```bash
python3 facades.py keep OLD al-12--19   # each wall with the place and color it had keeps its entry
python3 facades.py keep OLD --repainted al-13--19   # where paint changed, keep walls with identical corners
```

Run `city.mjs` once more to pack it. Walls with a paint of their own, as on landmarks and the homes of `seen/homes.json`, have their windows in the model and get none from the shader. In a square without `close` models a home of `seen/homes.json` has only its front in the model, so `keep` leaves its other walls the windows that they had.

- **Walls.** Triangles in one plane that touch or overlap are one wall, with its gable.
  A side that a neighbor covers by more than half is blank. The door is on the narrower
  of a lot's street sides, at the height of the pavement or lawn in front.
- **Styles.** A lot in the survey has the survey's style. Shops, warehouses, offices
  and schools go by their use, and what is over 32 m or newer than 1955 is modern.
  A warehouse over 24 m gets an office's front. The other homes in San Francisco get the best guess of a random forest trained on
  the 2,010 surveyed lots. Tried on blocks it hadn't seen, it names the style right
  for 55% of them and its family (Victorian, Edwardian, stucco and so on) for 75%.
- **Elsewhere** a few rules pick the style by year, roof and height. Nothing has
  been measured there. Alameda and Marin counties list no years, and Contra Costa few.
- **Year 1900** in San Francisco's roll stands for an unknown year, and is left out.

## What gets evened out

- **Homes** (under 520 m² and 16 m): the outline becomes up to four rectangles with even roofs, and turns to its
  street when it is within 6 degrees of it. An outline that would change by more than 14% of its area, or that has
  too many slanted sides, stays as mapped.
- **Streets**: pieces with one name join into one line, which may move 1.8 m to be straight. Its width is the one
  most of its length has. Bends are rounded.
- **Marshes**: OpenStreetMap's wetland is green, and its mudflats are not. **Raised tracks** (BART's) stand on
  piers like a highway, 4.8 m wide for each track, and so does its cable-drawn line to the airport.
- **Under a raised road** the scan often has the bank on both sides as one piece of ground, so the ground is opened
  where a street goes through. Decks at one height with a gap of up to 6 m between them are drawn as one.
- **Hangars** have one roof. A building **under construction** has its mapped height, not that of what stood there.

## On the web

[`bay-land.ts`](../../../../../web/src/lib/client/bay-land.ts) loads nothing until the map is zoomed
to 2.1. From there [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS) picks the models, arranged as a
tree in [`bay-tree.ts`](../../../../../web/src/lib/client/bay-tree.ts): a block for up to 16 tiles with a fifth of their
triangles, its far tiles, four quarters cut from each finer model as it loads, and the close models. The finer models are
the files that the apps read ([`bay-finer.ts`](../../../../../web/src/lib/client/bay-finer.ts),
unpacked in a worker by [`bay-unpack.ts`](../../../../../web/src/lib/client/bay-unpack.ts), [how](../../../../domain/content-packs.md#finer-models)): the `.near.glb` files here are what `city.mjs` packs them from.
Where one doesn't come, the quarters are cut from the far tile. Each level has an error
in metres, and a finer one comes in where that error is larger than 4 pixels on the screen, so what is near the camera is
sharper than what is far. A coarser one stays until all that replace it have loaded, and the map's own land shows
wherever no tile is here. `split.bin` says which of the map's triangles each tile replaces, with those that cross an edge
cut in two. Up to 400 MB of models stay in memory.

Tiles are packed with meshopt, and the trees are four shapes drawn many times over. The blocks are 11 MB in all, the far tiles
90 MB, sent only as they come into view. Positions are kept to 4.5 cm.
gltfpack has one step for all the meshes of a file, a share of the largest, so a tree's shape has to stay
smaller than the tile.

A phone or tablet (a coarse primary pointer) gets less: a finer level at an error of 6 pixels, at most 140 MB of models, and a
shadow map half as wide. Its shadows wait until the fingers lift, and it is drawn at most once per screen frame.

The camera ([`bay-camera.ts`](../../../../../web/src/lib/client/bay-camera.ts)) draws only as deep as its height over the
ground needs, so that a lane line and the street under it don't flicker. `whenboat.app/map/sf?at=x,z,metres,tilt,turn`
opens the map on a place, in the table's coordinates.

`web/test/bay-tiles.test.ts` checks that the split fits `bay.glb`.
