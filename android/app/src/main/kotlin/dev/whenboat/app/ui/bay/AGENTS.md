# The 3D Bay

The 3D map in Live boats, from the camera and the boats to reading the models.
What the boats are doing is the engine's and the feed's; the tab around the map and the 2D map are in [ui/](../AGENTS.md); the drawing itself is Filament code in `src/phone/.../ui/bay/`, and `src/quest` has a stub.
Start with [BayScene.kt](BayScene.kt), where each boat goes and what the view follows, then [BayTable.kt](BayTable.kt), the view and its gestures.
How the scene works is in [the 3D Bay](../../../../../../../../../../docs/design/studies/bay/README.md#on-iphone-ipad-mac-and-android), and what a rider can do with it is in [Live boats](../../../../../../../../../../docs/flows/live-boats.md).

## One set of rules, three copies

- Sizes, limits and rules match `BayScene.swift` and the web's `live-model.ts`. Change all three. `BaySceneTest` and `BayCameraTest` check the same numbers as Apple's tests.
- Where a boat lies at a dock and how it keeps clear of one are pinned by `service/fixtures/live-map/berths.json`.

## Models and materials

- `make assets` writes the models to `src/phone/assets/bay/`, which both phone apps ship. Newer ones arrive as a [content pack](../../../../../../../../../../docs/domain/content-packs.md).
- The materials are in `web/brand/bay/materials/`. `make materials` compiles them for both apps. A change to the web view's look belongs in them too.
- To add or fix a landmark, start with [Building models](../../../../../../../../../../docs/guides/building-models.md).

<!-- files -->

Up: [android/app/src/main/kotlin/dev/whenboat/app/ui](../AGENTS.md)

## Files, by the doc they follow

### [API reference: downloads](../../../../../../../../../../docs/api-downloads.md)

- [BayPieces.kt](BayPieces.kt): A file of packed meshes (web/brand/bay/city.mjs): how many, where each starts and where the last ends, then each mesh deflated

### [The shared boat card](../../../../../../../../../../docs/design/boat-card.md)

- [BayShot.kt](BayShot.kt): The camera behind a shared card's picture: a perspective view of one \[boat\] from close by

### [The 3D Bay](../../../../../../../../../../docs/design/studies/bay/README.md)

- [BayBerths.kt](BayBerths.kt): Which side of which float each boat at a dock lies along on the 3D Bay
- [BayCamera.kt](BayCamera.kt): The 3D Bay's camera, and how a pan, a pinch, a twist or a tilt moves it
- [BayCourse.kt](BayCourse.kt): Which way a boat on the tabletop Bay points
- [BayGround.kt](BayGround.kt): The height of the 3D Bay's ground, under what is built on it: the rules of web/src/lib/client/bay-shade.ts, which `BayGround` on Apple also has
- [BayLabels.kt](BayLabels.kt): Which names the 3D Bay shows at this zoom, and where each goes so that none covers another
- [BayMesh.kt](BayMesh.kt): One mesh of a miniature (`web/brand/bay/`): a position, a normal and a linear color for each vertex, nine floats in a row, and its triangles
- [BayPatience.kt](BayPatience.kt): When to draw a frame of the 3D Bay that the GPU isn't ready for: after half a second of refused frames, and once in each half second after that
- [BayPilot.kt](BayPilot.kt): How a boat with no berth keeps clear of the docks on the 3D Bay
- [BayRenderer.kt](BayRenderer.kt): What the 3D Bay asks of the code that draws it, and what one frame holds
- [BayTable.kt](BayTable.kt): The miniature Bay: the operator's boats as models where they last reported

### [Content packs](../../../../../../../../../../docs/domain/content-packs.md)

- [BayCity.kt](BayCity.kt): The laser-scanned city over the 3D Bay's own land: blocks of tiles, each block with a model of its own, one for each of its tiles, and finer ones, in the app…
- [BayDetail.kt](BayDetail.kt): The finer models of the city that the app doesn't come with, in files of one block of about 3 km each
- [BayPack.kt](BayPack.kt): The index of the 3D Bay's models and of the tables that match them
- [BaySource.kt](BaySource.kt): Where the 3D map's models come from: the app's assets and what it has downloaded
- [BayWalls.kt](BayWalls.kt): What the walls and roofs of a model are, for the shader that draws the buildings' fronts (web/brand/bay/materials/front.glsl): four numbers a vertex in each…

### [Live boats: where the boats are](../../../../../../../../../../docs/flows/live-boats.md)

- [BayLight.kt](BayLight.kt): The sun, sky, mist and lamps of the 3D map, for the hour or for the light the rider picked
- [BayScene.kt](BayScene.kt): The boats on the tabletop Bay and the view of them: the rules of the web board's 3D view (web/src/lib/client/live-model.ts, live-motion.ts)
- [BayStore.kt](BayStore.kt): A pack with its models read

### [Cars in the ferry lots](../../../../../../../../../../docs/flows/parked-cars.md)

- [BayLots.kt](BayLots.kt): The cars parked at the ferry terminals on the 3D Bay: scenery that fills through the morning and empties as the evening's boats land

<!-- /files -->
