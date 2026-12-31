import Foundation
import Testing

@testable import WhenBoatKit

/// Which models of the scanned city a view gets, with the cases `BayCityTest` (Android) also checks.
@Suite struct BayCityTests {
    typealias Piece = BayCity.Piece

    /// Two blocks: `west` of two tiles, the first with a near model, and `east` of one.
    static let city = BayCity(
        land: [
            .init(layer: "bay"), .init(layer: "bay", under: 0), .init(layer: "trees", under: 0), .init(layer: "bay", under: 1),
        ],
        bridge: [0, 0.5],
        blocks: [
            .init(
                file: "west", triangles: 100,
                tiles: [
                    .init(at: [0.01, 0.01], far: 1, near: 3, tall: 0.002, triangles: [400, 1000]),
                    .init(at: [0.03, 0.01], far: 2, tall: 0.002, triangles: [300]),
                ]),
            .init(file: "east", triangles: 50, tiles: [.init(at: [0.36, 0.01], far: 1, tall: 0.002, triangles: [200])]),
        ])

    /// Straight down on the first tile.
    func look(zoom: Double, x: Double = 0.01, tilt: Double = 0) -> BayCity.Look {
        var c = BayCamera()
        (c.width, c.height, c.target, c.zoom, c.turn, c.tilt) = (700, 700, BayPoint(x, 0, 0.01), zoom, 0, tilt)
        return BayCity.Look(c)
    }

    func plan(_ look: BayCity.Look, most: Int = 1_000_000, have: [Piece] = []) -> BayCity.Plan {
        Self.city.plan(look, most: most, ready: have.contains)
    }

    let west = (0...3).map { Piece(file: "west", part: $0) }
    let east = Piece(file: "east", part: 0)
    let bridge = (0...1).map { Piece(file: "bridge", part: $0) }

    @Test func farOutThereIsOnlyTheLand() {
        #expect(plan(look(zoom: 2)) == BayCity.Plan())
    }

    @Test func aBlockComesFirstAndTakesTheLandsPlace() {
        // The whole of both is in view, and the bridge still has the map's size.
        #expect(plan(look(zoom: 2.2)).load == [west[0], east])
        let here = plan(look(zoom: 2.2), have: [west[0]])
        #expect(here.show == [west[0]] && here.load == [east] && here.hide == ["bay 0", "trees 0"])
    }

    @Test func closerInTheTilesTakeTheBlocksPlaceOnceAllInViewAreHere() {
        let near = look(zoom: 40)
        #expect(plan(near).load == [bridge[0], west[0], west[1], west[2], west[3]])
        // One tile of two: the block stays.
        #expect(plan(near, have: [west[0], west[1]]).show == [west[0]])
        let both = plan(near, have: [west[0], west[1], west[2]])
        #expect(both.show == [west[1], west[2]] && both.keep == [west[0]] && both.load == [bridge[0], west[3]])
        #expect(plan(near, have: [west[0], west[2], west[3]]).show == [west[3], west[2]])
        // The near model stands in for its far one, which isn't read then.
        #expect(plan(near, have: [west[0], west[2], west[3]]).load == [bridge[0]])
        #expect(both.hide == ["bay 0", "trees 0"])
    }

    @Test func onlyTheTilesInViewAreAskedFor() {
        #expect(!plan(look(zoom: 400)).load.contains(west[2]))
        #expect(plan(look(zoom: 400), have: [west[0], west[1]]).show == [west[1]])
    }

    @Test func theTilesStayOnTheWayOutUntilTheBlockIsHere() {
        #expect(plan(look(zoom: 2.2), have: [west[1], west[2]]).show == [west[1], west[2]])
        #expect(plan(look(zoom: 2.2), have: [west[0], west[1], west[2]]).show == [west[0]])
    }

    @Test func theNearestGetTheDetailWhileItLasts() {
        // Room for the tiles in place of the block, and not for the near one.
        #expect(plan(look(zoom: 40), most: 700).load == [bridge[0], west[0], west[1], west[2]])
        #expect(plan(look(zoom: 40), most: 600).load == [bridge[0], west[0]])
    }

    /// `west`'s first tile has its near model in the app, and its second and `east`'s have theirs to download.
    static let files = [PackFile(sha256: "aa", bytes: 1), PackFile(sha256: "bb", bytes: 1)]
    static let wide: BayCity = {
        var city = Self.city
        // The first file has near models, and the second a finer one still, of the tile whose near model is in the app.
        city.blocks[0].tiles[0].more = [.init(file: 1, part: 0, error: 1, triangles: 5000)]
        city.blocks[0].tiles[1].more = [.init(file: 0, part: 0, error: 5, triangles: 900)]
        city.blocks[0].detail = files
        city.blocks[1].tiles[0].more = [.init(file: 0, part: 0, error: 5, triangles: 800)]
        city.blocks[1].detail = [PackFile(sha256: "cc", bytes: 1)]
        return city
    }()

    @Test func theNearModelsTheAppLacksAreFetchedWhenTheViewIsClose() {
        let near = Piece(file: "west", part: 0, detail: 0)
        let files = Self.files
        func plan(_ zoom: Double, most: Int = 1_000_000, has: Set<PackFile> = [], ready: Set<Piece> = []) -> BayCity.Plan {
            Self.wide.plan(look(zoom: zoom), most: most, ready: ready.contains, has: has.contains)
        }
        #expect(plan(2.2).fetch == [])
        // The ones here are read, and only the block in view is asked for.
        #expect(plan(40).fetch.contains(files[0]) && plan(40).load == [bridge[0], west[0], west[1], west[2], west[3]])
        #expect(!plan(40, has: [files[0]]).fetch.contains(files[0]) && plan(40, has: [files[0]]).load.last == near)
        // Triangles that a download would need are left for the ones here, and it isn't asked for without room.
        #expect(plan(40, most: 1500).fetch == [] && plan(40, most: 1500).load.last == west[3])
        #expect(plan(40, most: 1950).fetch == [files[0]])
    }

    @Test func eachFinerModelComesInOnceTheOneBeforeItIsTooCoarse() {
        let (near, close) = (west[3], Piece(file: "west", part: 0, detail: 1))
        let files = Self.files
        func plan(_ zoom: Double, most: Int = 1_000_000, has: Set<PackFile>, ready: Set<Piece> = []) -> BayCity.Plan {
            Self.wide.plan(look(zoom: zoom), most: most, ready: ready.contains, has: has.contains)
        }
        let (far, all) = (Set(west[0...2]), Set(files))
        // Close enough for the near one, and then for the one after it.
        let steps = [10.0, 14, 20, 28, 40, 56, 80, 112, 160].map { plan($0, has: []).fetch }
        #expect(steps.contains([files[0]]) && steps.last == [files[1]])
        // The finest that is on the device is read, and the one before it stays until it is here.
        #expect(plan(160, has: all).load.contains(close) && !plan(160, has: all).load.contains(near))
        #expect(plan(160, has: all, ready: far.union([near])).show.contains(near))
        #expect(plan(160, has: all, ready: far.union([near, close])).show.contains(close))
        // A device with less room has the coarser one.
        #expect(plan(160, most: 3000, has: all).load.contains(near) && !plan(160, most: 3000, has: all).load.contains(close))
    }

    @Test func aModelWithPlainWallsStaysUntilTheOneWithItsWallsIsHere() {
        var city = Self.wide
        city.blocks[0].tiles[0].fronts = 4
        city.blocks[0].tiles[1].more?[0].fronts = .init(file: 1, part: 0)
        let files = Self.files
        let far = Set(west[0...2])
        func plan(has: Set<PackFile>, ready: Set<Piece>) -> BayCity.Plan {
            city.plan(look(zoom: 40), most: 1_000_000, ready: ready.contains, has: has.contains)
        }
        // The app comes with the first tile's walls. Those of the second are fetched before its model.
        let (own, near) = (Piece(file: "west", part: 3, walled: true), Piece(file: "west", part: 0, detail: 0))
        let walled = Piece(file: "west", part: 0, detail: 0, walled: true)
        #expect(plan(has: [], ready: far).fetch == [files[1], files[0]] && plan(has: [], ready: far).load.contains(own))
        #expect(plan(has: [files[0]], ready: far).load.last == near && plan(has: [files[0]], ready: far).fetch == [files[1]])
        let both = plan(has: Set(files), ready: far.union([near]))
        #expect(both.show.contains(near) && both.load.last == walled)
        #expect(plan(has: Set(files), ready: far.union([near, walled])).show.contains(walled))
        #expect(city.fronts(of: own)?.part == 4 && city.fronts(of: own)?.file == nil && city.fronts(of: near) == nil)
        #expect(city.fronts(of: walled)?.part == 0 && city.fronts(of: walled)?.file == files[1])
    }

    @Test func theBridgeGrowsOnTheWayOut() {
        // A point is 3, 18 and 37 m wide.
        #expect(plan(look(zoom: 30)).load.first == bridge[0])
        #expect(plan(look(zoom: 4.6)).load.first == bridge[1])
        #expect(plan(look(zoom: 2.2), have: bridge).show == [])
        // Until the right one is here, the other.
        let other = plan(look(zoom: 4.6), have: [bridge[0]])
        #expect(other.show == [bridge[0]] && other.load.first == bridge[1] && other.hide == ["bridge"])
    }

    @Test func theShelfReadsAFewAtOnceAndLetsTheOldestGo() {
        var shelf = BayShelf(room: 1000)
        let first = shelf.take(.init(load: [west[0], west[1], west[2], west[3]]))
        #expect(first.read == [west[0], west[1], west[2]] && first.drop == [] && shelf.busy)
        // The rest once one has been read, and none twice.
        shelf.put(west[0], triangles: 600)
        #expect(shelf.take(.init(show: [west[0]], load: [west[1], west[2], west[3], east])).read == [west[3]])
        shelf.put(west[1], triangles: 300)
        shelf.put(west[2], triangles: nil)
        shelf.put(west[3], triangles: 300)
        #expect(!shelf.busy && shelf.holds(west[1]) && !shelf.holds(west[2]))
        let next = shelf.take(.init(show: [west[1]], load: [west[2]], keep: [west[3]]))
        #expect(next.read == [] && next.drop == [west[0]] && !shelf.holds(west[0]))
        // What a picture uses stays, however much it is.
        shelf.put(east, triangles: 5000)
        #expect(shelf.take(.init(show: [west[1], west[3], east])).drop == [])
    }

    @Test func aPackedMeshReads() throws {
        // Two triangles with a shared edge, 1/8 apart.
        let bytes = Self.packed()
        let mesh = try #require(BayMesh.unpack(bytes, name: "a"))
        #expect(mesh.indices == [0, 1, 2, 2, 1, 3])
        let at = stride(from: 0, to: 36, by: 9).map { Array(mesh.vertices[$0..<$0 + 3]) }
        #expect(at == [[-1, 0, 2], [-0.875, 0, 2], [-1, 0.125, 2.125], [-0.875, 0.125, 2.125]])
        #expect(mesh.vertices[3..<9] == [0, 1, 0, 1, 0, 0.2] && mesh.vertices[30..<36] == [0, -1, 0, 0, 1, 0])
        #expect(BayMesh.unpack(Array(bytes.dropLast()), name: "a") == nil)
        var wrong = bytes
        wrong[bytes.count - 18] = 9
        #expect(BayMesh.unpack(wrong, name: "a") == nil)
        #expect(BayPieces(Data([1, 0, 0, 0, 12, 0, 0, 0, 11, 0, 0, 0])) == nil)
    }

    /// The numbers are the same in `BayCityTest` on Android and web/test/bay-finer.test.ts.
    @Test func aModelLearnsWhatItsWallsAre() throws {
        // A wall that faces south, and a roof that shares two of its corners.
        let up: [Float] = [0, 1, 0, 0.5, 0.5, 0.5]
        let south: [Float] = [0, 0, 1, 0.5, 0.5, 0.5]
        let places: [[Float]] = [[0, 0, 0], [0.001, 0, 0], [0, 0.0005, 0], [0.001, 0.0005, -0.001]]
        let corners: [[Float]] = zip(places, [south, south, south, up]).map { $0 + $1 }
        let vertices: [Float] = Array(corners.joined())
        let mesh = BayMesh(name: "a", vertices: vertices, indices: [0, 1, 2, 2, 1, 3])
        let file: [UInt8] = [2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 40, 39, 0, 0, 12, 0, 1, 0, 2, 2, 4, 0, 3, 9, 7, 7]
        let walled = try #require(mesh.walled(file))
        #expect(walled.indices == [0, 1, 2, 3, 4, 5] && walled.vertices.count == 54)
        let moved: [Float] = [0, 1, 2, 2, 1, 3].flatMap { corners[$0] }
        #expect(walled.vertices == moved)
        let walls = try #require(walled.walls)
        #expect(
            walls.spots == [
                1800, -50, 1800, 670, 0, -50, 1800, 670, 1800, 670, 1800, 670, -18_000, -16_200, 0, 0, -16_200, -16_200, 0, 0, -16_200,
                -18_000, 0, 0,
            ])
        #expect(walls.facts == [2, 4, 3, 7, 2, 4, 3, 7, 2, 4, 3, 7, 2, 0, 9, 7, 2, 0, 9, 7, 2, 0, 9, 7])
        // Another model's, or a damaged one.
        #expect(mesh.walled(Array(file.dropLast())) == nil)
        #expect(BayMesh(name: "a", vertices: vertices, indices: [0, 1, 2]).walled(file) == nil)
    }

    static func packed() -> [UInt8] {
        var b: [UInt8] = []
        for v: UInt32 in [4, 6, 2, Float(0.125).bitPattern, UInt32(bitPattern: -8), 0, 16] {
            b += (0..<4).map { UInt8(truncatingIfNeeded: v >> (8 * $0)) }
        }
        for c: UInt16 in [65535, 0, 13107, 0, 65535, 0] { b += [UInt8(c & 255), UInt8(c >> 8)] }
        // x, y and z of each corner, as twice the difference, less one for a negative one.
        for row: [UInt8] in [[0, 2, 1, 2], [0, 0, 2, 0], [0, 0, 2, 0]] { b += row + [UInt8](repeating: 0, count: 8) }
        // The normals: 127 up, then 127 down for the last.
        for row: [UInt8] in [[0, 0, 0, 0], [254, 0, 0, 4], [0, 0, 0, 0]] { b += row }
        b += [0, 0, 0, 1, 0, 0, 0, 0]
        b += [0, 0, 0, 1, 2, 0] + [UInt8](repeating: 0, count: 12)
        return b
    }
}
