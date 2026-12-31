// swift-tools-version: 6.0
// WhenBoatKit: domain, data and shared SwiftUI for every Apple target.
// Deployment targets are chosen in docs/platforms/apple.md.
import PackageDescription

let package = Package(
    name: "WhenBoatKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v18), .macOS(.v15), .watchOS(.v11)],
    products: [
        .library(name: "WhenBoatKit", targets: ["WhenBoatKit"]),
        .library(name: "WhenBoatUI", targets: ["WhenBoatUI"]),
    ],
    targets: [
        // Pure domain + data: no UI, no global clock. Tested against service/fixtures.
        .target(name: "WhenBoatKit", exclude: ["AGENTS.md"], swiftSettings: [.enableUpcomingFeature("ExistentialAny")]),
        // Design tokens and views shared by the app, widgets, menu bar and watch.
        // Its chrome strings (route labels, row fallbacks) are in Resources/Localizable.xcstrings,
        // looked up with `bundle: .module` (docs/localization.md).
        .target(name: "WhenBoatUI", dependencies: ["WhenBoatKit"], exclude: ["AGENTS.md"], resources: [.process("Resources")]),
        .testTarget(name: "WhenBoatKitTests", dependencies: ["WhenBoatKit", "WhenBoatUI"]),
    ]
)
