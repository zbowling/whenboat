# The 3D map's renderer

A Swift package that puts Filament behind a small Objective-C interface, for the 3D Live boats map on iPhone, iPad and the Mac.

What to draw is not decided here: `BayScene` in
[WhenBoatKit](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md) holds the boats, camera
and labels, and
[BayRenderer.swift](../WhenBoat/Views/BayRenderer.swift) hands them over.

Start with [BayEngine.h](Sources/BayEngine/include/BayEngine.h), the whole
interface, then [Package.swift](Package.swift). The look, the models and the
numbers: [the miniature Bay](../../docs/design/studies/bay/README.md#on-iphone-ipad-mac-and-android).

- **Filament isn't in git.** `make filament` gets
  [the library](https://github.com/google/filament) once after a clone, and
  Xcode Cloud gets it in `ci_scripts/ci_post_clone.sh`. The version is in
  `apple/scripts/filament.sh`.
- **Materials are compiled.** Their source is `web/brand/bay/materials/`, and
  `make materials` compiles them for both apps. Never edit `Materials/` by hand.
- **Intel Macs have the 2D map only.** Filament has no library for them, so the
  engine is never made there.

<!-- files -->

Up: [apple](../AGENTS.md)

## Files, by the doc they follow

### [The 3D Bay](../../docs/design/studies/bay/README.md)

- [Package.swift](Package.swift): The 3D Live boats map's renderer: Filament behind a small Objective-C interface

<!-- /files -->
