import Foundation
import Testing

@testable import WhenBoatKit

/// The camera behind a shared card (docs/design/boat-card.md), with the cases `BayShotTest` (Android) also checks.
@Suite struct BayShotTests {
    static let models: URL = Fixtures.root.deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("web/brand/bay")
    static let pack = BayPack.read(try! Data(contentsOf: Self.models.appendingPathComponent("bay.json")))!
    static let land = BayMesh.read(try! Data(contentsOf: Self.models.appendingPathComponent("bay.glb")))!
    static let stands = BayShot.stands(lat: 37.8066, lon: -122.3874, bearing: 155)

    static func shot(lat: Double, lon: Double, bearing: Double?, at dock: String? = nil) -> BayShot? {
        var scene = BayScene(pack: pack)
        let terminals = [
            LiveTerminal(id: "sf-ferry-building", shortName: "", lat: 37.79476, lon: -122.3922),
            LiveTerminal(id: "vallejo", shortName: "", lat: 38.10005, lon: -122.26286),
        ]
        let boat = Vessel(
            id: "1", name: "Lyra", lat: lat, lon: lon, bearing: bearing, state: dock == nil ? "underway" : "docked", at: dock,
            observedAt: "2026-12-26T11:20:00-08:00")
        scene.update(terminals: terminals, boats: [boat], at: nil)
        return scene.shot(of: "1", land: land)
    }

    @Test func theCameraStandsLowFacingTheSkyline() throws {
        let best = try #require(BayShot.best(Self.stands) { _ in (0, 0) })
        #expect(best.tilt == 19)
        #expect(best.cost == Self.stands.map(\.cost).min())
    }

    @Test func itMovesWhenTheBoatIsHiddenOrTheWordsAreOnLand() throws {
        let first = try #require(BayShot.best(Self.stands) { _ in (0, 0) })
        for bad in [(1.0, 0.0), (0.0, 1.0)] {
            #expect(BayShot.best(Self.stands) { $0.look == first.look ? bad : (0, 0) }?.look != first.look)
        }
        #expect(BayShot.best(Self.stands) { _ in (1, 1) } != nil)
    }

    @Test func aBoatOnTheBayIsLargeAndAboveTheWords() throws {
        let shot = try #require(Self.shot(lat: 37.80665, lon: -122.38737, bearing: 155))
        #expect(shot.boat.scale > BayShot.underWay)
        let p = shot.project(shot.boat.position, aspect: 0.8)
        #expect(abs(p.x) < 0.01 && p.y > 0 && p.y < 0.2)
        #expect(abs(p.depth - shot.distance) < shot.boat.scale)
        // The skyline is behind the boat.
        let city = shot.project(BayPoint(lat: 37.7935, lon: -122.4), aspect: 0.8)
        #expect(city.depth > shot.distance && city.y > p.y)
    }

    /// Low from most sides, Vallejo's dock hides a boat there.
    @Test func aBoatAtVallejoIsSeenFromTheWater() throws {
        let shot = try #require(Self.shot(lat: 38.10005, lon: -122.26286, bearing: nil, at: "vallejo"))
        #expect(shot.boat.scale == Self.pack.hull(of: "Lyra").length / 1000)
        #expect(shot.back.y < 0.6)
    }

    @Test func aBoatOffTheTableHasNoPicture() {
        #expect(Self.shot(lat: 37, lon: -122.38737, bearing: 0) == nil)
    }
}
