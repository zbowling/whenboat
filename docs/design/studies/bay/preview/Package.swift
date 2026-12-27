// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "preview", platforms: [.macOS(.v15)],
    dependencies: [.package(path: "../../../../../apple/BayEngine"), .package(path: "../../../../../apple/WhenBoatKit")],
    targets: [.executableTarget(name: "preview", dependencies: ["BayEngine", "WhenBoatKit"])])
