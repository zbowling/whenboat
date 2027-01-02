# The 3D Bay

This page has the rules of the 3D map in Live boats:
[the web view](#try-the-web-view), which the apps follow, and what differs
[on iPhone, iPad, Mac and Android](#on-iphone-ipad-mac-and-android).
The Quest study is the next paragraph,
[what counts as live](#what-counts-as-live),
[why Spatial SDK](#why-spatial-sdk-recommended) and
[build and inspect](#build-and-inspect). The measurements and the fleet are in
[how the scene works](#how-the-scene-works), and the models are built in
[rebuild the assets](#rebuild-the-assets), with a
[guide to landmarks](../../../guides/building-models.md). The parking lots and
their cars have [their own page](lots.md).

On Quest, the Live boats panel stays the entry point. The debug build can open
a fixed model of San Francisco Bay and return to the panel. The map shows
the latest reported positions from the same WhenBoat API as Live boats.
A separate model shows one vessel at a larger scale. Selecting it never
moves the viewer. The timetable and reminders stay unchanged.

## What counts as live

Use the live profile only. Poll while the immersive activity is resumed.
Place a boat at its reported coordinates. A missing bearing gives no heading.
Never infer a crossing from a timetable, the next sailing or elapsed time.
Drop boats absent from a refresh, older than 15 minutes or outside the map.
Clear all markers on a failed request, an off or unavailable feed or a newest
report older than five minutes. Show attribution with the positions.

## Why Spatial SDK (recommended)

Keep the launcher, Live boats tab, API client, clock and Compose controls in
the Android app. Open an immersive activity with an explicit intent. Back
sends a pending intent to Home for the panel, as in Meta's
[hybrid sample](https://github.com/meta-quest/Meta-Spatial-SDK-Samples/tree/main/HybridSample).
Only `questDebug` packages the Spatial SDK. It bundles the same Bay models
as the [phone and tablet apps](#on-iphone-ipad-mac-and-android), and `dot.glb`,
which those apps leave out. The scene uses
built-in components and local GLBs. It needs no scene editor, physics,
account, rider location or additional backend.

| Alternative | When it would be a better fit | Extra work for this app |
|---|---|---|
| [IWSDK](https://developers.meta.com/vr/documentation/web/webxr-overview/) | Sharing the Bay by URL and previewing on desktop | Host a WebXR experience, implement a browser client and handle the return to the panel |
| [Godot and OpenXR](https://docs.godotengine.org/en/stable/tutorials/xr/deploying_to_android.html) | A standalone world with custom water, terrain and a scene editor | Maintain the Godot project, Android export and client integration |
| [Unity](https://docs.unity3d.com/Manual/UnityasaLibrary.html) | A project with an existing Unity scene or interaction package | Maintain a second runtime, editor project and Android integration |

## Try the web view

Live boats opens in 3D when the board receives a live report. Choose 2D
for the geographic map. Links with coordinates open directly in 2D and
skip the Three.js and model downloads.
The views share a list, selection and poll. A lost WebGL context or a failed
model request returns the board to its original map.

Start with four place names. Select a boat on the map or in the floating
list. The closer view labels its reported stops first. Whole bay restores
the tabletop without changing the 2D map link. Drag to pan, Shift-drag to orbit and
turn the mouse wheel or use the + and − buttons to zoom up to 1536×. Two fingers
that slide on a trackpad pan too, and a pinch zooms by the square of what the
fingers do, so that four go from the closest view to the widest. Chrome on a Mac sends a finger
that slides on a touchscreen as the same scroll, so it pans as well
(`bay-flick.ts`); a twist isn't sent there. With the map
focused, arrow keys pan and Shift + arrow keys orbit. One finger
pans. Two fingers pinch to zoom, or tilt and turn as they slide together,
whichever they do first, and a twist turns the map with them. The camera has
perspective and really moves: a zoom goes toward the ground under the pointer,
and an orbit turns around it (`bay-camera.ts`; `bay-hands.ts`, on the controls of
[3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS)). A pan and
an orbit glide on at the speed the hand had over its last tenth of a second and
halve it every 0.23 seconds, except with reduced motion.
Shift + arrow keys turn around what is in the middle, and a followed boat is
always the middle. The overview keeps bridges, ridges and prominent
landmarks. City blocks appear at 3×, small buildings and streets at 5×
and trees at 8×. The fixed Quest table shows all three layers.

In 3D, a boat glides from one reported position to the next over 15
seconds, as long as a poll, so one under way keeps moving and is drawn up to
15 seconds behind its latest report. A newer report during a glide goes on
from where the boat is drawn. The ring follows it, and so does the map while the
boat is picked ([how](#following-a-picked-boat)).
Motion never passes the last report.
A first fix, a gap over a minute or a jump over 1.2 km places the boat
immediately. Reduced motion and Wave motion off also skip the glide.
The 2D maps and list always show the latest report directly.
Boats are drawn 1.35 times larger than the map, as the docks are, so the two
fit each other. Their lengths are `hulls` in `tables.json`: 13.7 m for the
water shuttle to 51.5 m for the largest. In open water a boat is never
shorter than 18 points, or 12 when others are close, so it can be seen and
tapped from afar. At a dock it is its own size at every zoom, so it never
reaches into the dock, the shore or the next boat. `boatLength` in
`live-motion.ts` has the rule, and `BayScene` in the apps. The ring around the
picked boat is at least 30 points across. It is drawn over the water, land and
docks and under every boat.

A pick from farther out than 24× goes in until the boat is about 64 points
long, or 110 at a dock or close beside another, and never less than 24×. A
rider already closer keeps their zoom.

A boat drawn under 30 points long has a callout: a blue label with its name and
a line to the boat. Boats at one dock that would share a spot have one callout
with their number. A dot marks a boat under 9 points. A callout that doesn't fit
beside the names, the buttons and the boats is left out, and its dot stays. A
tap on a name picks the boat, and a tap on a number zooms in on that dock. The
list names the same boats to screen readers.

The docks and boats are drawn larger than scale, so a boat at its reported place
would stand on the ramp. A boat at a dock lies beside its float instead, on
the water, and glides in and out of the berth. A boat still under way is
moved to the nearest clear water, and glides around the end of a float that is
in its way. Two
boats at one dock take a side each, and more lie outside them where there is
room (`rows`). `berths.json` in
`service/fixtures/live-map/` has the rules, and `live-berths.ts` and
`BayBerths` and `BayPilot` in the apps follow it. The floats are `docks` in
`web/brand/bay/tables.json`, which ships with the models
([content packs](../../../domain/content-packs.md)). After moving or
resizing a dock in `models.py`, measure its float again and update it there.
`web/test/live-docks.test.ts` puts every boat model in every berth, both ways
round, and fails if it touches the land model or a boat in another berth. A boat reported more than 150 m from
its terminal's berths stays where it reported.

A boat under way points along its reported bearing. At a dock it lies along the
float beside it, or along the terminal's berth, whatever bearing it reports: the long side of the terminal's
float in OpenStreetMap, in degrees from north (`headings` in
`tables.json`). Elsewhere it keeps the way it last moved. Turning
the map never turns a boat.

`Whole bay` frames the outermost terminals with room for the buttons, not
the whole table. Its button is a map icon beside the choice of map. On
iPhone, iPad, Android and the web board a pin beside it centers the map on
the rider while location is on (Woodstock too).
In 2D it centers them about 25 km across, since the map's tiles come from
a server: tiles that wide (60 km) tell only which part of the Bay they are
in. A view centered on the rider is never saved or put in the link. The
place stays in memory and goes when the tab does.

### Following a picked boat

![The whole Bay, the map on a picked boat, the map turned around it with the pushpin on, and the whole Bay again after unselecting](../../../screenshots/live-boats/follow-web.jpg)

- The way in takes 0.6 seconds, and 0.09 more for each doubling of the zoom, up
  to 1.2. The boat crosses the screen to the middle at a steady pace, so it
  stays in view. With Reduce Motion the map is there at once.
- The map then stays on the boat as it glides between reports. Turning,
  tilting and zooming go around the boat. A pan lets go of it.
- With the pushpin on (`Keep the view on this boat`), a one-finger or left
  drag and the arrow keys turn and tilt the map around the boat. Turned on after
  a pan, it comes back to the boat. It goes off when the boat is unselected, or
  when the map goes to a view of its own.
- Unselecting glides back to the view from before the first pick, also after a
  pan or a second boat. `Whole bay`, `My location` and a tap on a count of
  boats go to a view of their own, and there is no way back from those.
- A boat that leaves the report leaves the map where it is and lets go of the
  pushpin. If it comes back, it is marked again and the map doesn't move.
- A boat past the edge of the 3D map is shown on the 2D one.
- When the tab opens again near the rider, the map lets go of the boat, unless
  the pushpin is on.

The 2D map centres a picked boat once.

### Where the map opens

While location is on and already allowed, both maps open on the rider and
their closest dock by straight line (yards don't count), and in Woodstock on
the rider and both docks. The cases are in
[`service/fixtures/live-map`](../../../../service/fixtures/live-map/cases.json).

- **3D** fits the rider and the dock between the buttons, no closer than
  16× (24× in Woodstock). It loads finer
  models of what it shows closely, in blocks of about 3 km, never the rider's
  place ([rules](../../../domain/content-packs.md#finer-models)). A rider or dock off the edge of the table leaves the usual opening.
- **2D** is centered on the dock and reaches 2, 4, 8 or 16 km each way
  (Woodstock from 1 km), the first with the rider in its inner nine tenths.
  Its tiles tell which dock and roughly how far, never the rider's place.
  Farther than that, it opens on the whole bay.

The tab never asks for permission. It starts from the main screen's last fix
when that is at most two minutes old, else takes one, and tries again every
15 seconds. The dot then moves with each poll. The view moves again only
when the dock or the 2D size changes, and never after the rider has moved
the map, picked a boat or tapped `Whole bay`. Leaving the tab starts over;
turning location off and on again doesn't.
A 2D view the rider had left, or one from a link, wins over this opening.
A pick from the opening view zooms in as from the whole bay in 3D and keeps
its zoom in 2D.

### Light, water and clouds on the web

The web map is in daylight, or in the light picked in Settings, which fixes
where the sun stands or follows the hour over the Bay (`sunFor`).
`bay-light.ts` works out the sun's height from the board's clock, and
`service/fixtures/live-map/sun.json` checks it against published rise, set
and twilight times. `look.json` in `web/brand/bay/` has the colors at six
heights of the sun, the paints that shine after dark and the kinds of lamp.
`bay-look.ts` draws them:

- **Shadows** follow the sun, from one 2048-pixel shadow map around the ground
  in view, which `bay-shade.ts` finds. The camera's own target drifts off the
  ground as the map pans and zooms. The drawn sun stays higher than the real
  one so that low light still reaches the ground, and after sunset the light
  comes from one fixed side. A surface counts as lit until it is about a texel
  of the shadow map behind what the sun sees (`leeway`). That shrinks as the
  view comes closer, so houses and trees keep their shadows.
- **Water** reflects the sky and glints toward the sun. Its ripples are a
  small tile made in `bay-waves.ts`, drawn at three sizes that fade through
  each other with the zoom, flatter from afar and under a low sun. After a
  change, `node web/brand/bay/waves.mjs` writes the tile to `waves.bin` for
  the apps. The ripples move only while a boat glides or the view moves, so
  still water costs no drawing. Reduced motion and Wave motion off keep them
  still.
- **Clouds** drift with the clock over the whole bay, never over a boat, and
  are gone from 6×. How many there are, and how gray the light is, follows
  the cloud cover in `/vessels` where the rider turned real weather on
  ([flow](../../../flows/live-boats.md#show-the-sky-as-it-is)). Where each
  one floats is an illustration.
- **Mist** hides the edge of the table. A boat near the edge stays clear.
- **Lamps** are points placed by `models.py` and `boats.py`, which write
  `lamps.json` and `boat-lamps.json`. Windows and street lights are drawn
  by the paint they stand on, and come on after sunset. Close in, only the
  streets have lamps.
- **Buildings after dark** have whole floors lit, different ones on each, and
  about one in five has single windows. A small shift in the wall's paint tells
  one building from the next, so a wall paint must stay within 0.004 of its
  entry in `look.json`. `web/test/bay-walls.test.ts` checks that. The top of
  Salesforce Tower goes through five pictures, 20 seconds each, and moves
  when the ripples do. Both shaders find it and the Transamerica Pyramid by
  place and height, so a change to either model needs the same change there.

#### The towers trial

`/map/sf?look=towers,air` draws two things another way, on the web only.
Without `look` the shader is compiled without them.

- `towers`: where a wall has numbers of its own (`front.glsl`) and its eaves are
  24 m up or higher, `bay-towers.glsl` draws it as curtain wall, stone piers,
  ribbons or single windows, with bays and floors in threes, a louvered
  top and a lobby. Its panes mirror the sky and a made-up row of buildings.
- `air`: haze that grows with distance, measured in heights of the eye.

Parts are adapted from [OpenCities](https://github.com/william-wei-zhu/opencities).
The map's buildings and tiles are the same. The apps don't have the trial.

At 9× and closer, the web map labels the [Oracle Park landing](https://www.sfbayferry.com/terminal/oracle-park-ferry-terminal/)
and [Pier 48](https://www.sfbayferry.com/chase-center-ferry-service/) for special
events. The floats there follow aerial photographs. These labels give riders
their bearings. They add no trips or stops to the feed or the timetable.

[Original map](before.png) · [3D overview](after.png) · [Woodstock in the estuary](detail.png)

All three views show the same report from San Francisco Bay Ferry via Swiftly.

Compare the views by asking a rider to find their boat and tell which
side of the Bay it is on, then name its next reported stop. Check where
two boats share a dock and where several terminals share a waterfront.
A nearby marker alone says nothing about boarding, direction or time left.

## On iPhone, iPad, Mac and Android

On Apple platforms, the boat list has a solid background. A checkmark
and the selected accessibility trait mark the picked boat. On iOS,
iPadOS and macOS 26 and up, the controls over the map use Liquid Glass.
Earlier systems use the page background. Compare the iPhone controls
[before](../commute-screen/live-before.png) and
[after](../commute-screen/live-after.png), a
[picked boat](../commute-screen/live-picked.png) and the
[Mac sidebar](../commute-screen/live-mac-dark.png).

WhenBoat and Woodstock open Live boats in the same Bay once a live report arrives, with
the same framing, zoom steps, labels, glide and sizes as the web view. One
finger pans, a pinch zooms, a twist turns the table and two fingers up or
down tilt it. A pick glides in on the boat
([how long](#following-a-picked-boat)). 2D shows the
MapKit or MapLibre map, which also takes over when a model can't be read
or the device can't draw it. The Quest panel has the 2D map only. On the
Mac a drag or a two-finger scroll pans, a pinch or the mouse wheel zooms, a
twist turns the table, and a drag with the right button or Shift turns and
tilts it (`BayCanvas`); the app has no location there, so no pin. Woodstock opens on the Oakland Estuary at 24×, with the water
shuttle's two docks in view, and `Both docks` goes back there
(`BayHome`).

The land packs each vertex into 24 bytes: float positions, normals as bytes and
colors as 16-bit fractions (`compact` in `models.py`, glTF's
`KHR_mesh_quantization`). The boats use floats, and `BayMesh` reads both. App
builds up to 1.3 (20) read floats only: offered a pack with this land, they keep
the copy they came with. `make assets` writes Quest's copy in floats
(`floats.mjs`). The web build gzips every model, and `bay-file.ts` unpacks them,
because the host sends `.glb` files uncompressed.

The apps draw the models with [Filament](https://github.com/google/filament):
Metal on iPhone, iPad and Mac, OpenGL ES 3 on Android. It brings shadows, the
glow of the lamps, smooth edges, and skipping what is off screen. The materials
in `web/brand/bay/materials/` (land, water, lamps and what is behind) repeat the
web view's look and are compiled for both apps (`make materials`). The land is
compiled twice: `town` is the one that also draws
[building fronts](../../../domain/content-packs.md#building-fronts), from the same
`front.glsl` as the web. The land is
matte as on the web: no sky mirrored in it and no contact shading. What changes
in `bay-look.ts` changes in its material too: `web/test/bay-materials.test.ts`
compares the windows. The land is cut into 10 × 16 tiles when it loads, so only the
ones in view are drawn. `BayCamera` has the web camera's perspective: a pinch
goes toward the ground under the fingers, a twist turns around it, and the camera
stays 25 m over the ground, whose height `BayGround` reads from the land. The view draws when something changes and rests
otherwise: 60 frames a second under a hand or a moving camera, 30 while boats
glide. While the GPU is behind, frames are skipped. After half a second of that,
one is drawn anyway, at most twice a second: Filament waits for a fence from an
earlier frame, and one that never signals would stop the map for good. On iPhone
and iPad nothing is drawn while the app is off screen, and the frames under way
finish first (for a second at most). Shadows reach as far as the ground at the
top of the view, in steps, so they hold still on the ground while the map turns,
pans or zooms. Filament has no
library for Intel Macs, which have the 2D map only.

| Alternative | Why it isn't used |
|---|---|
| RealityKit, SceneKit | Neither reads GLB, so the apps would need a second, converted set of models |
| One hand-written shader for each platform | The hour's light, shadows and water took about twice the GPU's power on an iPhone 17 Pro Max |

| Part | iPhone and iPad | Android |
|---|---|---|
| Camera, boats, glide, labels | `BayCamera`, `BayGround`, `BayScene` and `BayLabels` in WhenBoatKit | the same names in `ui/bay/` |
| Models | `BayMesh` reads `WhenBoat/Resources/Bay/` | `BayMesh` reads `src/phone/assets/bay/` |
| Drawing | `BayRenderer`, and `BayEngine` in `apple/BayEngine/` | `BayRenderer`, and `FilamentBay` in `src/phone/` |
| Screen and gestures | `BayView` | `BayTable` |
| Skipped frames | `BayPatience` in WhenBoatKit | `BayPatience` in `ui/bay/` |
| Tests | `BayTests`, `BayCameraTests`, `BayPatienceTests`, `LiveBoatsTests` | `BaySceneTest`, `BayCameraTest`, `BayPatienceTest`, `BayHandsTest` |

`BayTests` and `BaySceneTest` check the same numbers, and so do
`BayCameraTests` and `BayCameraTest`. A change to a size,
limit or rule in `live-model.ts` belongs in both apps too.

## How the scene works

The table is 1.12 by 1.695 metres. Its origin is 37.89° N, 122.35° W.
It extends 0.8 m north and 0.895 m south to include SFO. The live
position limits stay at 0.8 m in both directions.
In metres, east is `2.44 × (longitude + 122.35)` and north is
`3.09 × (latitude − 37.89)`. Blender uses X east, Y north and Z up.
The exported glTF puts north along −Z. Three.js keeps that axis.
[Spatial SDK](https://developers.meta.com/vr/documentation/android-apps/spatial-sdk/spatial-sdk-3dobjects/)
converts the loaded model to its left-handed space, so north adds to Z
on Quest. Its boat symbols are enlarged.
On the Quest table an unreported bearing leaves the boat at a display
angle. The ring marks
the selected position.
The adjacent names step through all reporting boats, even at the same dock.
The larger model has a fixed display angle. Its orientation has no navigational
meaning. The panel gives the boat's name, reported route and speed when
available, and the observation time in San Francisco.

The [fleet gallery](https://www.sfbayferry.com/meet-our-fleet/) supplies
the class names, lengths, beams and paint references (checked 2026-12-24).
[`boats.py`](boats.py) holds each class in metres, one function a class. Decks,
windows and paint are estimated from photographs, to about a quarter of a metre.
Bay Breeze's length is an estimate too, as are the beams of Intintoli, Mare
Island, Bay Breeze and Woodstock. The GLBs are simplified illustrations of
1,100 to 2,100 triangles each. Sister ships share geometry. A boat that
differs from its class is an option on the class's function, such as
`dorado(enclosed=True)`, and gets a name of its own. Swift, Kotlin and
TypeScript check the same [fleet names and hulls](../../../../service/fixtures/fleet/cases.json).
The table includes vessels that may be out of service.

| Model | Names |
|---|---|
| Dorado | Dorado, Delphinus |
| Karl | Karl, Zalophus: Dorado class with the upper deck enclosed |
| Pyxis | Pyxis, Vela, Lyra |
| Hydrus | Hydrus, Cetus, Argo, Carina |
| Gemini | Gemini, Pisces, Scorpio, Taurus |
| Other catamarans | Peralta, Bay Breeze, Intintoli and Mare Island (the last two share a mesh) |
| Yellow pontoon | [Woodstock](https://www.alamedaca.gov/Shortcut-Content/News-Media/Oakland-Alameda-Water-Shuttle-to-Launch-July-17) |
| Generic ferry | Any other reported name |

Golden Gate Ferry's boats have models too, for when Live boats has their
positions. Lengths and beams are from its
[fleet page](https://www.goldengate.org/ferry/history-research/fleet/) (checked
2026-12-24). The rest is estimated from photographs.

| Model | Names | Length × beam |
|---|---|---|
| Spaulding | Marin, Sonoma, San Francisco | 51.5 × 10.4 m |
| Del Norte | Del Norte | 41.3 × 12 m |
| Napa | Napa, Golden Gate: Del Norte's shape with a longer saloon | 43.7 × 12 m |
| Mendocino | Mendocino | 43 × 10.4 m |

[WhenBoat](https://api.whenboat.com/v1/regions/sfbay/vessels) carries
San Francisco Bay Ferry positions via Swiftly. The terminal list covers
more operators than the vehicle feed. Golden Gate, Angel Island Tiburon
and Treasure Island timetables alone cannot place their boats on this map.

## Build and inspect

From `android/`, use `./gradlew :app:testQuestDebugUnitTest`. For a
side-by-side build with the public feed, run

```sh
./gradlew :app:assembleQuestDebug \
  -Pwhenboat.applicationId=com.whenboat.app.bay \
  -Pwhenboat.apiBase.debug=https://api.whenboat.com
```

Open Live boats in the live profile. Select a ferry and choose Live boats · 3D.
Check that the enlarged model matches the selection. Change to its neighbor,
choose Back and check keyboard focus on the 3D button.
Check the same fix against the panel map. Check the four compass directions,
two boats at one dock, the selected boat disappearing and a lost connection.
See [testing](../../../testing.md) for device coverage.

## Rebuild the assets

To add or fix a landmark, start with [Building models](../../../guides/building-models.md).

`land.json.gz` holds the shorelines, terrain, streets and building
footprints the model is made from. Run Blender 5.3.1 from the repository
root. It replaces the contents of its background scene.

```sh
study=docs/design/studies/bay
tmp=$(mktemp -d)
gunzip -c "$study/land.json.gz" > "$tmp/land.json"
blender -b --factory-startup --python-exit-code 1 -P "$study/models.py" -- \
  "$tmp/land.json" web/brand/bay
make assets
```

The boats build on their own in a few seconds and need no land. Name one or
more to build only those. The export stops if any part of a boat doesn't
touch the rest. Then render the [portraits](../../miniatures.md#live-boats-in-2d)
and run `make assets`.

```sh
blender -b --factory-startup --python-exit-code 1 -P "$study/boats.py" -- \
  web/brand/bay hydrus dorado
```

To change the land itself, make a new `land.json` with Python 3.12 and the
`pmtiles` CLI in a virtual environment. Protomaps deletes most daily
builds after a week, so pick a current date from
[its list](https://maps.protomaps.com/builds/). `land.json.gz` came from
the build of 2026-12-26. The extract covers the whole table.

```sh
python3 -m pip install pmtiles==3.8.2 mapbox-vector-tile==2.3.0 shapely==2.2.0 \
  numpy==2.5.5 scipy==1.18.1 triangle==20250106 rasterio==1.5.2
curl -fsSL https://api.whenboat.com/v1/basemap/sfbay-18dbdedd.pmtiles -o "$tmp/bay.pmtiles"
pmtiles extract https://build.protomaps.com/20261226.pmtiles "$tmp/shore.pmtiles" \
  --bbox=-122.585,37.595,-122.115,38.155 --minzoom=15 --maxzoom=15
for tile in n38w123 n39w123; do
  curl -fsSL "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/$tile/USGS_1_$tile.tif" -o "$tmp/$tile.tif"
done
curl -fsS https://overpass-api.de/api/interpreter -o "$tmp/buildings.json" --data-urlencode 'data=
  [out:json][timeout:250][bbox:37.595,-122.585,38.155,-122.115];
  (wr[building][~"^(building:colour|building:material|roof:shape|roof:colour)$"~"."];
   wr["building:part"][~"^(building:colour|building:material|roof:shape|roof:colour)$"~"."];);
  out tags;'
python3 "$study/coast.py" "$tmp/bay.pmtiles" "$tmp/shore.pmtiles" \
  "$tmp/n38w123.tif" "$tmp/n39w123.tif" web/brand/bay/tables.json "$tmp/buildings.json" > "$tmp/land.json" &&
  gzip -9n "$tmp/land.json" && mv "$tmp/land.json.gz" "$study/"
```

The model uses Protomaps land use at zoom 12, shorelines at zoom 13, and
roads, building footprints and piers at zoom 15. Every motorway and trunk road
around the Bay is drawn, on a deck where it crosses water. Streets and smaller
buildings fill in toward the ferry terminals, and more loosely in Berkeley,
Richmond, Marin and Vallejo. City ground is where mapped buildings stand close
together. Mapped heights shape the skyline. Buildings without heights get low
roofs. A tower mapped in parts is drawn as those parts, down to 30 square metres.
Where OpenStreetMap has a building's color, material or roof, read through the
Overpass API on 2026-12-26, the wall takes the nearest of 18 paints and the roof its shape. The export keeps roofs clear of the hand-built landmarks and
checks tree crowns against nearby buildings.

Marinas are the mapped piers, with small boats along them. The boats show
that a berth is there, not which boat lies in it. `coast.py` reads the ferry docks
from `tables.json` and keeps their berths clear. Where a mapped dock stops short of the
drawn shore, `landscape.py` adds a gangway. Loose pieces that can't be joined are
left out, and `web/test/bay-shore.test.ts` checks that every dock in the finished
model leads ashore. Trees stand in mapped woods and
parks. The landmarks built by hand in `models.py` include the South San
Francisco sign on Sign Hill, SS Red Oak Victory, SS Jeremiah O'Brien, the cutters and
bridge at Coast Guard Island, East
Brother light station, the Hunters Point gantry crane, the Marin Civic Center
and the Oakland Temple.

The [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services)
supplies the one arc-second elevation tiles. The model smooths the
terrain and exaggerates relief above 10 m by 1.65×. Yerba Buena Island,
Alcatraz, Angel Island, Belvedere, Tiburon and Sausalito are small, so they
take closer samples of the tiles and keep their relief down to the shore.
Alcatraz is exaggerated 2× and Yerba Buena 2.5×, which lets the hill hold
the bridge tunnel. Alcatraz's buildings follow its mapped footprints.

The bluffs at both ends of the Golden Gate Bridge and Telegraph Hill take
closer samples too. The bridge follows its mapped line and tower positions,
and its deck stands at the bluffs' height, so the approaches run onto the
land. Its towers are drawn larger than scale to be found from across the
table. Coit Tower, Sather Tower, the Palace of Fine Arts, the Painted Ladies
and the Conservatory of Flowers have their mapped place, width and height.
Like the skyline, their heights are drawn 1.25×.

The other large bridges keep the proportions of their real spans, with
thicker members and taller towers. The Bay Bridge's west span is two
suspension bridges that share an anchorage, with one road over the other.
Its east span has two roads side by side and one tower between them. The
Richmond–San Rafael Bridge is a double deck on trusses, with a cantilever
over each of its two channels. At Carquinez a suspension bridge stands west
of a cantilever truss. `truss()`, `suspended()` and `causeway()` in
`models.py` draw their parts.

Alameda's drawbridges are drawn closed, wider and taller than scale. Park
Street and High Street share `bascule()`, whose side trusses rise in an arc
at each shore and dip to the middle. At Fruitvale the railroad's lift span
is held up between two latticed towers, northwest of the low road bridge. At
Bay Farm Island the bicycle bridge runs beside the road over the drawbridge,
then turns away east to its own landing.

The port's cranes stand on the wharf at the berths where USGS aerial
photographs show them, about 2.4 times the map's scale. Their booms reach
out over the water, and a few stand raised. USS Hornet lies along the north
side of Pier 3 with its bow to the shore, at its real length. Its
flight deck follows the same photographs.

Level land lies 0.3 mm above the water, a low bank. `WATER` in `models.py`
sets the water's height. Floats, piles and marinas are built from it, and
the export moves it to 0, where the boats lie. The ring and label heights
on each platform assume that bank.

It levels the waterfronts and widens the estuary west of Main Street, where the
ferries turn. From that terminal to the end of the water shuttle's run the
shore is the real one. Around
its two docks the banks are lower, 0.12 mm above the water, so that the
gangways slope as gently as the real ones. `bohol_circle()` and
`jack_london_square()` in `models.py` draw both waterfronts, from
OpenStreetMap's outlines and USGS aerial photographs, in place of the mapped
docks and buildings there. In `tables.json` those two floats have next to no
`half`, and a place up to 2 m from the drawn float's middle: a hull lies against
a float with no pilings on that side. `fits` names the one boat that `coast.py`
keeps water open for. Every drawn road
keeps the ground it has on the map, so Main Street in Alameda follows its real
shore inside the wider channel. Where a road crosses open water and no bridge is
built by hand, it gets a low deck. The build stops if a road runs into the water,
and `web/test/bay-roads.test.ts` checks the finished model.
 Each dock grows 1.35× from its shore end, so its ramp isn't steep.

`ferry_building()` in `models.py` draws the San Francisco terminal: the hall
and its clock tower, the pier behind it, the five gates, the Agriculture
Building, Pier 14 and the blocks across the Embarcadero. Outlines and most
heights come from OpenStreetMap, and the gates' places from USGS aerial
photographs. The bank is 0.12 mm high here too. The floats of gates B, E, F
and G keep their real width at 1.35 times their length, so two boats fit
between them. Gates C and D each have a narrow float with one boat beside it.
`seaplane_lagoon()`, `harbor_bay()` and `estuary_docks()` draw Alameda's other
terminals, and `alameda_point()` the piers, barges and breakwaters south of
Seaplane Lagoon. `big_float()` is the float all three share. The bank is
0.12 mm high here as well, and small mapped buildings show: `ALAMEDA` in
`landscape.py` and `beside_alameda()` in `models.py` hold the same places.
`larkspur()` draws Golden Gate Ferry's Larkspur terminal: the triangular space
frame on its three legs, the deck on piles, the service building, the parking
lots and the marsh. Outlines come from OpenStreetMap, and the frame's design
from the Golden Gate District's report on the terminal. It has four berths: one
on each side of the shelter, and two in the basin for two boats each. The bank
is 0.12 mm high here too: `LARKSPUR` in `landscape.py`.
The 2D map keeps its original geography. The apps load the finished
model without fetching elevation or building tiles.

On the web, San Francisco, Alameda and Oakland are [tiles made from laser scans](tiles/README.md). After any
change to `bay.glb` or its `revision`, run `tiles/split.py` again.

## Waterfront views

[Oakland and Alameda](oakland.png) · [Treasure Island](treasure-island.png) ·
[Embarcadero](embarcadero.png) ([before](embarcadero-before.png)) ·
[Ferry Building](ferry-building.jpg), before and after · [Oracle Park](oracle-park.png) ·
[Event docks](event-docks.png), before and after ·
[Water shuttle docks](shuttle-docks.jpg), before and after ·
[Alameda's terminals](alameda-terminals.jpg), before and after ·
[Larkspur](larkspur-terminal.jpg), before and after ·
The land rebuilt from the map: [whole bay](land-whole.jpg) and
[six places](land-places.jpg), before and after

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
Elevation data from USGS 3DEP. See the [illustration guide](../../miniatures.md)
for lighting and small sizes.

<!-- files -->

## Code that follows this page

- **Apple:** [BayBerths.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayBerths.swift), [BayCamera.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayCamera.swift), [BayCanvas.swift](../../../../apple/WhenBoat/Views/BayCanvas.swift), [BayCourse.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayCourse.swift), [BayGround.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayGround.swift), [BayLabels.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayLabels.swift), [BayMesh.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayMesh.swift), [BayPatience.swift](../../../../apple/WhenBoatKit/Sources/WhenBoatKit/BayPatience.swift), [BayRenderer.swift](../../../../apple/WhenBoat/Views/BayRenderer.swift), [BayView.swift](../../../../apple/WhenBoat/Views/BayView.swift), [Package.swift](../../../../apple/BayEngine/Package.swift)
- **Android:** [Bay.kt](../../../../android/app/src/questDebug/kotlin/dev/whenboat/app/bay/Bay.kt), [BayAction.kt](../../../../android/app/src/noBay/kotlin/dev/whenboat/app/bay/BayAction.kt), [BayAction.kt](../../../../android/app/src/questDebug/kotlin/dev/whenboat/app/bay/BayAction.kt), [BayActivity.kt](../../../../android/app/src/questDebug/kotlin/dev/whenboat/app/bay/BayActivity.kt), [BayBerths.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayBerths.kt), [BayCamera.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayCamera.kt), [BayCourse.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayCourse.kt), [BayGround.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayGround.kt), [BayLabels.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayLabels.kt), [BayMesh.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayMesh.kt), [BayPatience.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPatience.kt), [BayPilot.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPilot.kt), [BayRenderer.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayRenderer.kt), [BayShape.kt](../../../../android/app/src/phone/kotlin/dev/whenboat/app/ui/bay/BayShape.kt), [BayTable.kt](../../../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayTable.kt), [FilamentBay.kt](../../../../android/app/src/phone/kotlin/dev/whenboat/app/ui/bay/FilamentBay.kt), [FilamentBay.kt](../../../../android/app/src/quest/kotlin/dev/whenboat/app/ui/bay/FilamentBay.kt)
- **Web:** [bay-camera.ts](../../../../web/src/lib/client/bay-camera.ts), [bay-file.ts](../../../../web/src/lib/client/bay-file.ts), [bay-flick.ts](../../../../web/src/lib/client/bay-flick.ts), [bay-hands.ts](../../../../web/src/lib/client/bay-hands.ts), [bay-look.ts](../../../../web/src/lib/client/bay-look.ts), [bay-shade.ts](../../../../web/src/lib/client/bay-shade.ts), [bay-waves.ts](../../../../web/src/lib/client/bay-waves.ts), [live-motion.ts](../../../../web/src/lib/client/live-motion.ts)

<!-- /files -->
