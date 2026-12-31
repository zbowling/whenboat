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
