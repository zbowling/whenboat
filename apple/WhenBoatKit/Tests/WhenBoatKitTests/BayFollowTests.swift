import Foundation
import Testing

@testable import WhenBoatKit

/// How the map follows a picked boat (docs/design/studies/bay/README.md). `BayFollowTest` (Android) has the same cases.
@Suite struct BayFollowTests {
    private let start = BayPoint(lat: 37.85, lon: -122.4)

    private func boat(_ id: String, lat: Double = 37.85, lon: Double = -122.4, at second: Int = 0) -> Vessel {
        Vessel(
            id: id, name: id, lat: lat, lon: lon, bearing: 0, state: "underway",
            observedAt: "2026-12-20T16:29:\(second < 10 ? "0" : "")\(second)-08:00")
    }

    private func scene() -> BayScene {
        var s = BayScene(pack: BayTests.pack)
        s.resize {
            $0.width = 400
            $0.height = 500
        }
        s.update(terminals: [], boats: [boat("Argo"), boat("Vela", lat: 37.8, lon: -122.3)], at: 0)
        return s
    }

    /// With the boat picked at `time`, and the map there.
    private func picked(_ id: String = "Argo") -> BayScene {
        var s = scene()
        s.pick(id, at: 0)
        s.focus(at: 0)
        s.tick(2)
        return s
    }

    private func close(_ a: BayPoint, _ b: BayPoint) -> Bool { hypot(a.x - b.x, a.z - b.z) < 1e-9 }

    @Test func aPickGlidesInAndTheBoatStaysInViewOnTheWay() {
        var s = scene()
        s.pick("Argo", at: 0)
        s.focus(at: 0)
        var last = Double.infinity
        for i in 0...12 {
            s.tick(Double(i) / 10)
            let p = s.camera.project(start)
            let off = hypot(p.x - 200, p.y - 250)
            #expect(off <= last + 1e-6)
            last = off
        }
        #expect(!s.moving && last < 1e-6 && s.camera.zoom > 24)
    }

    @Test func theMapStaysOnTheBoatAsItGlides() {
        var s = picked()
        s.update(terminals: [], boats: [boat("Argo", lat: 37.853, at: 15), boat("Vela", lat: 37.8, lon: -122.3)], at: 10)
        s.tick(17.5)
        #expect(close(s.camera.target, BayPoint(lat: 37.8515, lon: -122.4)))
        s.tick(25)
        #expect(close(s.camera.target, BayPoint(lat: 37.853, lon: -122.4)))
        // Placed at once when nothing glides.
        s.update(terminals: [], boats: [boat("Argo", lat: 37.856, at: 30)], at: nil)
        #expect(close(s.camera.target, BayPoint(lat: 37.856, lon: -122.4)))
    }

    @Test func zoomingTurningAndTiltingGoAroundTheBoat() {
        var s = picked()
        let from = s.camera
        s.zoom(by: 1.5, x: 20, y: 40, moved: (dx: 30, dy: 10))
        s.turn(by: 0.4, x: 390, y: 10)
        s.tilt(by: 0.2)
        #expect(s.following && close(s.camera.target, start))
        #expect(s.camera.zoom > from.zoom && s.camera.turn != from.turn && s.camera.tilt != from.tilt)
        // Without a boat they go around the fingers.
        s.drag(dx: 40, dy: 0)
        let under = s.camera.ground(x: 20, y: 40)
        s.zoom(by: 1.5, x: 20, y: 40)
        #expect(!s.following && close(s.camera.ground(x: 20, y: 40), under))
    }

    @Test func aHandOnTheWayInZoomsWhileTheMapStillGetsToTheBoat() {
        var s = scene()
        s.pick("Argo", at: 0)
        s.focus(at: 0)
        s.tick(0.4)
        s.zoom(by: 2)
        let zoom = s.camera.zoom
        s.tick(0.5)
        #expect(s.moving && s.camera.zoom == zoom)
        s.tick(2)
        #expect(!s.moving && s.camera.zoom == zoom && close(s.camera.target, start))
    }

    @Test func keptOnTheBoatADragTurnsTheMapAroundIt() {
        var s = picked()
        s.keep(true, at: 3)
        let from = s.camera
        s.drag(dx: 50, dy: 20)
        #expect(s.following && close(s.camera.target, start))
        #expect(s.camera.turn != from.turn && s.camera.tilt != from.tilt)
        // Off, a drag pans away; on again, the map comes back.
        s.keep(false, at: 3)
        s.drag(dx: 50, dy: 0)
        #expect(!s.following && !close(s.camera.target, start))
        s.keep(true, at: 4)
        s.tick(6)
        #expect(s.following && close(s.camera.target, start))
        // Another boat keeps it on.
        s.pick("Vela", at: 7)
        s.focus(at: 7)
        s.tick(9)
        #expect(s.pinned && close(s.camera.target, BayPoint(lat: 37.8, lon: -122.3)))
        s.pick(nil)
        #expect(!s.pinned && !s.following)
        s.keep(true, at: 10)
        #expect(!s.pinned)
    }

    @Test func unselectingGoesBackToTheViewFromBeforeThePick() {
        var s = scene()
        let home = s.camera
        s.pick("Argo", at: 0)
        s.focus(at: 0)
        s.tick(2)
        s.drag(dx: 90, dy: 20)
        s.pick("Vela", at: 3)
        s.focus(at: 3)
        s.tick(5)
        s.pick(nil, at: 6)
        s.tick(6.5)
        #expect(s.moving)
        s.tick(8)
        #expect(!s.moving && s.camera == home)
        // The opening view again: a new size frames it.
        s.resize { $0.height = 700 }
        #expect(s.camera == s.camera.home())

        // A view of the rider's own is kept as it was.
        s.zoom(by: 3)
        s.drag(dx: 40, dy: 40)
        let own = s.camera
        s.pick("Argo")
        s.focus(at: nil)
        s.pick(nil)
        #expect(s.camera == own)
    }

    @Test func aPanLetsGoOfTheBoatAndAPollLeavesTheMapAlone() {
        var s = scene()
        s.pick("Argo")
        s.focus(at: 0)
        s.tick(0.3)
        s.drag(dx: 30, dy: 0)
        #expect(!s.following)
        let held = s.camera
        s.tick(2)
        s.update(terminals: [], boats: [boat("Argo", lat: 37.852, at: 15)], at: 3)
        #expect(s.camera == held && s.picked == "Argo")
        s.update(terminals: [], boats: [], at: 4)
        #expect(s.picked == nil)
    }

    @Test func aViewOfItsOwnHasNoWayBack() {
        let moves: [(inout BayScene) -> Void] = [
            { $0.reset(at: nil) }, { $0.focus(on: BayPoint(lat: 37.8, lon: -122.3), at: nil) }, { $0.focus(on: ["Vela"], at: nil) },
        ]
        for go in moves {
            var s = picked()
            s.keep(true, at: 2)
            go(&s)
            #expect(!s.following && !s.pinned && s.picked == "Argo")
            let held = s.camera
            s.pick(nil)
            #expect(s.camera == held)
        }
    }

    @Test func aBoatThatLeavesTheReportLeavesTheMapWhereItIs() {
        var s = picked()
        s.keep(true, at: 2)
        let held = s.camera
        s.update(terminals: [], boats: [boat("Vela", lat: 37.8, lon: -122.3)], at: 3)
        s.tick(5)
        #expect(s.picked == nil && !s.pinned && s.camera == held)
    }

    @Test func aBoatThatComesBackIsPickedAgainWithTheMapWhereItIs() {
        var s = picked()
        let argo = s.boats
        s.update(terminals: [], boats: [boat("Vela", lat: 37.8, lon: -122.3)], at: 3)
        let held = s.camera
        s.update(terminals: [], boats: argo, at: 4)
        s.pick("Argo")
        s.tick(9)
        #expect(s.picked == "Argo" && !s.following && s.camera == held)
    }

    @Test func theNextVisitOpensNearTheRiderUnlessTheViewIsKeptOnTheBoat() {
        let docks = [LiveTerminal(id: "oakland", shortName: "Oakland", lat: 37.795, lon: -122.28)]
        let me = BayPoint(lat: 37.8044, lon: -122.2712)
        let oakland = LiveOpening(docks: ["oakland"], lat: 37.7949, lon: -122.2797, reachKm: 2)
        for kept in [false, true] {
            var s = picked()
            s.update(terminals: docks, boats: s.boats, at: 2)
            if kept { s.keep(true, at: 2) }
            let held = s.camera
            s.leave(closed: true)
            s.open(oakland, me: me, at: nil)
            #expect(s.following == kept && (s.camera == held) == kept)
            s.pick(nil)
            #expect(s.camera == s.camera.home(near: [BayPoint(lat: 37.795, lon: -122.28), me]))
        }
    }
}
