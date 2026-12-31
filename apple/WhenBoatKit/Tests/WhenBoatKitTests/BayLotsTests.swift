import Foundation
import Testing

@testable import WhenBoatKit

// The cars parked at the ferry terminals on the 3D Bay (docs/flows/parked-cars.md), from the app's own copies of the lots.

@Suite("The ferry lots on the 3D Bay")
struct BayLotsTests {
    private static let folder = Fixtures.root.deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("apple/WhenBoat/Resources/Bay")
    static func data(_ name: String) -> Data { try! Data(contentsOf: folder.appendingPathComponent(name)) }
    static let lots = BayLots(lots: data("lots.json"), cars: data("cars.json"))!

    @Test(arguments: lots.lots.map(\.at))
    func aLotFillsButNeverQuite(_ at: String) {
        let lot = Self.lots.lots.first { $0.at == at }!
        let most = Lots.places(lot.spaces, most: lot.most, share: 1)
        #expect(most < lot.spaces * 9 / 10)
        let (empty, full) = (Self.lots.mesh(lot, taken: 0, day: 20_000), Self.lots.mesh(lot, taken: most, day: 20_000))
        #expect(full.indices.count > empty.indices.count + most * 300)
        #expect(full.vertices.count % BayMesh.floatsPerVertex == 0)
        #expect(full.indices.allSatisfy { Int($0) < full.vertices.count / BayMesh.floatsPerVertex })
        // Everything stands on the lot, no higher than a van.
        let heights = stride(from: 1, to: full.vertices.count, by: BayMesh.floatsPerVertex).map { Double(full.vertices[$0]) * 36000 }
        #expect(heights.min()! > lot.up - 0.5)
        #expect(heights.max()! < lot.up + 11)
    }

    @Test func theAsphaltFacesUp() {
        let lot = Self.lots.lots.first { $0.rise != nil }!
        let mesh = Self.lots.mesh(lot, taken: 0, day: 0)
        for t in stride(from: 0, to: mesh.indices.count, by: 3) {
            let p = (0..<3).map { k in (0..<3).map { mesh.vertices[Int(mesh.indices[t + k]) * 9 + $0] } }
            let up = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2])
            #expect(up >= 0)
        }
    }

    @Test func carsChangeBeforeDawn() {
        let night = Fixtures.date("2026-12-30T02:00:00-08:00")!
        #expect(BayLots.day(night) == BayLots.day(night - 12 * 3600))
        #expect(BayLots.day(night + 12 * 3600) == BayLots.day(night) + 1)
    }

    @Test func aDamagedFileIsNoLots() {
        #expect(BayLots(lots: Data("{}".utf8), cars: Self.data("cars.json")) == nil)
        #expect(BayLots(lots: Self.data("lots.json"), cars: Data("{}".utf8)) == nil)
    }
}
