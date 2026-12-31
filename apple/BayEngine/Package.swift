// swift-tools-version: 6.0
// The 3D Live boats map's renderer: Filament behind a small Objective-C interface.
// `scripts/filament.sh` puts Filament.xcframework here; the materials are
// compiled from web/brand/bay/materials by `make materials`.
// Rules: docs/design/studies/bay/README.md "On iPhone, iPad, Mac and Android".
import PackageDescription

let package = Package(
    name: "BayEngine",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "BayEngine", targets: ["BayEngine"])],
    targets: [
        .binaryTarget(name: "Filament", path: "Filament.xcframework"),
        .target(
            name: "BayEngine", dependencies: ["Filament"], resources: [.copy("Materials")],
            linkerSettings: [
                .linkedFramework("Metal"), .linkedFramework("CoreVideo"), .linkedFramework("QuartzCore"),
                .linkedFramework("Cocoa", .when(platforms: [.macOS])), .linkedFramework("IOKit", .when(platforms: [.macOS])),
            ]),
    ],
    cxxLanguageStandard: .cxx20
)
