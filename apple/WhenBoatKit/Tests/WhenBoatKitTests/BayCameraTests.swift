import Foundation
import Testing

@testable import WhenBoatKit

/// The 3D Bay's camera and the ground under it, with the cases `BayCameraTest` (Android) and
/// web/test/bay-camera.test.ts also check.
@Suite struct BayCameraTests {
    static let places = [BayPoint(0.2, 0, -0.65), BayPoint(-0.07, 0, 0.7), BayPoint(-0.39, 0, -0.17)]

    func camera(_ width: Double = 390, _ height: Double = 700, list: Double = 0, sheet: Double = 0) -> BayCamera {
        var c = BayCamera()
        (c.width, c.height, c.sidebar, c.footer) = (width, height, list, sheet)
        (c.target, c.zoom, c.turn, c.tilt) = (BayPoint(0.1, 0, 0.2), 40, 0.3, 0.8)
        return c
    }

    /// A round hill 540 m high, its top at (0.1, 0.2) and its foot 1.8 km from there.
    static let hill = BayGround([
        BayMesh(
            name: "bay",
            vertices: (-20...40).flatMap { i in
                (-20...60).flatMap { j -> [Float] in
                    let (x, z) = ((Double(i) + 0.5) * 0.01, (Double(j) + 0.5) * 0.01)
                    let y = max(0, 0.015 * (1 - hypot(x - 0.1, z - 0.2) / 0.05))
                    return [Float(x), Float(y), Float(z), 0, 1, 0, 0, 0, 0]
                }
            }, indices: [])
    ])

    func close(_ a: Double, _ b: Double, _ within: Double = 1e-6) -> Bool { abs(a - b) <= within }
    func close(_ a: BayPoint, _ b: BayPoint, _ within: Double = 1e-9) -> Bool {
        close(a.x, b.x, within) && close(a.y, b.y, within) && close(a.z, b.z, within)
    }

    @Test(arguments: [(390.0, 700.0, 0.0, 300.0), (1400, 800, 380, 0)])
    func looksAtTheMiddleOfWhatIsLeft(width: Double, height: Double, list: Double, sheet: Double) {
        let c = camera(width, height, list: list, sheet: sheet)
        let middle = c.project(c.target)
        #expect(close(middle.x, list + (width - list) / 2) && close(middle.y, (height - sheet) / 2))
        // A step to the right there is as many points as it says.
        let right = c.project(c.target + c.right * 1e-4)
        #expect(close(right.x - middle.x, 1e-4 * c.scale, 1e-6) && close(c.scale(at: c.target), c.scale))
    }

    @Test func whatIsFarIsSmall() {
        let c = camera()
        let ahead = c.target + BayPoint(-sin(c.turn), 0, -cos(c.turn)) * 0.04
        #expect(c.scale(at: ahead) < c.scale * 0.8)
        #expect(c.project(ahead).y < c.project(c.target).y)
        // Behind the camera there is nothing to see.
        let behind = c.project(c.eye + c.back)
        #expect(behind.x < -1000 && behind.y < -1000)
    }

    @Test(arguments: [(390.0, 700.0, 0.0, 300.0), (390, 700, 0, 0), (1400, 800, 380, 0)])
    func framesEveryPlaceClearOfTheEdges(width: Double, height: Double, list: Double, sheet: Double) {
        let c = camera(width, height, list: list, sheet: sheet).home(near: Self.places)
        let spots = Self.places.map { c.project($0) }
        let (xs, ys) = (spots.map(\.x), spots.map(\.y))
        #expect(xs.min()! > list + 27 && xs.max()! < width - 79)
        #expect(ys.min()! > 71 && ys.max()! < height - sheet - 23)
        // One pair of edges is what keeps it from coming closer.
        let slack = min(width - list - 108 - xs.max()! + xs.min()!, height - sheet - 96 - ys.max()! + ys.min()!)
        #expect(slack < 1)
    }

    @Test func comesNoCloserToPlacesSideBySideThanItMay() {
        #expect(camera().home(near: [BayPoint(0.1, 0, 0.2), BayPoint(0.1001, 0, 0.2)]).zoom == 16)
    }

    @Test(arguments: [false, true])
    func aHandKeepsWhatIsUnderIt(hill: Bool) {
        var c = camera()
        if hill {
            c.land = Self.hill
            c.look(at: c.standing(c.target))
        }
        let held = c.ground(x: 120, y: 420)
        #expect(!hill || held.y > 0.001)
        c.zoom(by: 1.7, x: 120, y: 420)
        #expect(close(c.project(held).x, 120) && close(c.project(held).y, 420))
        c.turn(by: 0.4, x: 120, y: 420)
        #expect(close(c.project(held).x, 120) && close(c.project(held).y, 420))
        c.pan(dx: 30, dy: -50, x: 150, y: 370)
        #expect(close(c.project(held).x, 150) && close(c.project(held).y, 370))
        #expect(close(c.turn, 0.7) && close(c.tilt, 0.8))
        // It looks at the ground in the middle of the view.
        #expect(close(c.target, c.standing(c.target), 1e-6))
    }

    @Test func zoomingBesideAFollowedBoatKeepsTheTarget() {
        var c = camera()
        c.zoom(by: 2)
        #expect(c.target == BayPoint(0.1, 0, 0.2) && c.zoom == 80)
        c.turn(by: 0.5)
        #expect(c.target == BayPoint(0.1, 0, 0.2) && close(c.turn, 0.8))
    }

    @Test func towardTheHorizonAFingerStillMovesTheMapALittle() {
        var c = camera()
        c.tilt = BayCamera.maxTilt
        let from = c.target
        c.pan(dx: 0, dy: 10, x: 195, y: 20)
        let moved = c.target - from
        #expect(moved.dot(moved).squareRoot() < 5 * c.away)
    }

    @Test func staysOverTheGround() {
        var c = camera()
        c.land = Self.hill
        c.look(at: c.standing(c.target))
        c.zoom(by: 100)
        #expect(close(c.zoom, BayCamera.maxZoom, 1e-6))
        c.tilt(by: 1)
        #expect(c.eye.y > c.ground(under: c.eye) + BayCamera.over * 0.99)
        #expect(close(c.target, BayPoint(0.1, c.target.y, 0.2)))
        #expect(c.near > 0 && c.near < c.away && c.far > c.away)
    }

    @Test func aRayThatHardlyGoesDownMeetsTheFirstHill() throws {
        let land = BayGround([BayMesh(name: "bay", vertices: [0.005, 0.02, -0.005, 0, 1, 0, 0, 0, 0], indices: [])])
        let far = try #require(land.hit(from: BayPoint(0.005, 0.01, 0.02), way: BayPoint(0, -0.0001, -1)))
        #expect(close(far, 0.02, 1e-4))
    }

    @Test func theGroundStaysUnderTheFingerWhereTheZoomEnds() {
        var c = camera()
        (c.land, c.zoom, c.tilt) = (Self.hill, BayCamera.maxZoom, 0.6)
        c.look(at: c.standing(BayPoint(0.12, 0, 0.215)))
        for _ in 0..<8 {
            let held = c.ground(x: 200, y: 300)
            c.pan(dx: 30, dy: 40, x: 230, y: 340)
            let now = c.project(held)
            #expect(close(now.x, 230, 0.01) && close(now.y, 340, 0.01))
        }
    }

    @Test func aPlaceGoneToBeforeTheLandLoadsStaysInTheMiddle() {
        for time in [nil, 0.0] {
            var s = BayScene()
            s.resize { ($0.width, $0.height) = (390, 700) }
            s.focus(on: BayPoint(0.11, 0, 0.21), at: time)
            s.use(BayTests.pack, ground: Self.hill)
            if time != nil { s.tick(10) }
            #expect(close(s.camera.target, s.camera.standing(BayPoint(0.11, 0, 0.21))) && s.camera.target.y > 0.005)
        }
    }

    @Test func theGroundIsTheLowestPointUnderWhatIsBuilt() {
        let vertices = [(0.004, 0.002), (0.005, 0.009), (0.006, -0.01)].flatMap { x, y -> [Float] in
            [Float(x), Float(y), 0.005, 0, 1, 0, 0, 0, 0]
        }
        let ground = BayGround([BayMesh(name: "bay", vertices: vertices, indices: [])])
        #expect(close(ground.height(x: 0.005, z: 0.005), 0.002, 1e-8))
        #expect(close(ground.height(x: 0.01, z: 0.005), 0.001, 1e-8))
        #expect(ground.height(x: 0.3, z: 0.3) == 0)
    }
}
