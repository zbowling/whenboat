import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The view rules the apps share beyond the continuum's own (the bob of
// service/fixtures/track/cases.json `motion`), and the fixes that keep the
// builds moving the same way: a new width snaps, a route swap cross-fades the
// buoy, Reduce Motion ends what is in flight, and the cold launch's draw-on
// waits for the first rail that counts down. Android's twin is
// TrackModelTest. The demo helpers are in TrackMotionTests.swift.

@Suite("Track: the rules both apps share")
struct TrackSharedRulesTests {
    nonisolated(unsafe) static let motion = Fixtures.json("track/cases.json")["motion"] as! [String: Any]

    static func number(_ key: String) -> Double { (motion[key] as! NSNumber).doubleValue }

    @Test func theBobIsTheFixtures() {
        #expect(AmbientWave.bobAmplitude == Self.number("BOB_POINTS"))
        #expect(AmbientWave.bobPeriod == Self.number("BOB_PERIOD_SECONDS"))
        #expect(TrackScene.laterScale == Self.number("LATER_MARK_SCALE"))
        #expect(TrackDrawing.laterScale == Self.number("LATER_MARK_SCALE"))
        let lag = Self.motion["BOB_LAG_SECONDS"] as! [String: NSNumber]
        // The fixtures name the looks by the old roles: primary, pastLeave and the next (later) boat.
        #expect(TrackScene.bobLag(.primary) == lag["primary"]?.doubleValue)
        #expect(TrackScene.bobLag(.pastLeave) == lag["pastLeave"]?.doubleValue)
        #expect(TrackScene.bobLag(.departed) == lag["pastLeave"]?.doubleValue)
        #expect(TrackScene.bobLag(.later) == lag["next"]?.doubleValue && TrackScene.bobLag(.parked) == lag["next"]?.doubleValue)
        let scale = Self.motion["BOB_SCALE"] as! [String: NSNumber]
        #expect(abs(TrackScene.bobScale(later: 1) - (scale["next"]?.doubleValue ?? -1)) < 1e-12)
        #expect(TrackScene.bobScale(later: 0) == scale["primary"]?.doubleValue)
    }

    /// Woodstock's later-sailing mark bobs at 70 % of the solid boat's ±1.5 pt, 3 s behind.
    @Test func theLaterSailingMarkBobsByItsScale() throws {
        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, style: .snap, shuttle: true)
        var ambient = AmbientWave()
        ambient.run(true, at: t0)
        let t = t0 + 10
        let f = scene.frame(at: t, ambient: ambient)
        // The pose without a bob: the box's top on the wave at this phase.
        let dockY = TrackWave.y(x: f.width - 72, width: f.width, phase: 0)
        func unbobbed(_ b: TrackFrame.Boat) -> Double { -9 + (f.waveY(b.x) - dockY) }
        let later = try #require(f.boats.first { $0.weight(.later) == 1 })
        let solid = try #require(f.boats.first { $0.weight(.solid) == 1 })
        #expect(abs((solid.top - unbobbed(solid)) - ambient.bob(at: t, lag: 0)) < 1e-9)
        #expect(abs((later.top - unbobbed(later)) - 0.7 * ambient.bob(at: t, lag: 3)) < 1e-9)
        #expect(abs(ambient.bob(at: t, lag: 3)) > 0.1, "the instant shows a bob")
    }

    /// Reduce Motion turned on while the 5:20 glides under the pier: the same
    /// rail applied again ends everything where it was going.
    @Test func reduceMotionEndsWhatIsInFlight() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:59", at: t0)
        try apply(&scene, "07T17:20:00", at: t0 + 1)
        #expect(scene.busyUntil(after: t0 + 1.2) != nil, "the glide is running")
        try apply(&scene, "07T17:20:00", at: t0 + 1.2, style: .reduced)
        #expect(scene.busyUntil(after: t0 + 1.2) == nil, "no more frames")
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.bow.duration == 0 && g.bow.value(at: t0 + 1.2) == width - 53 + 42)

        // The cold launch's draw-on, cut short: the wave is whole and the markers are there.
        var launching = TrackScene()
        try apply(&launching, "07T16:48:00", at: t0, launch: true)
        try apply(&launching, "07T16:48:00", at: t0 + 0.2, style: .reduced)
        let f = launching.frame(at: t0 + 0.2, ambient: AmbientWave())
        #expect(f.reveal == 1 && f.pierOpacity == 1 && f.buoys.first?.opacity == 1 && f.boats.allSatisfy { $0.opacity == 1 })
        #expect(launching.busyUntil(after: t0 + 0.2) == nil)
    }

    /// A new panel width (rotation, split screen, a resized window) with a
    /// step in flight: everything is in its new place at once, no ghost.
    @Test func aNewWidthPutsEverythingInItsPlaceAtOnce() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00.001", at: t0)
        try apply(&scene, "07T16:49:00.001", at: t0 + 60)
        #expect(glyph(scene, TrackDemo.sailing520)?.bow.isActive(at: t0 + 60.3) == true, "a step is in flight")
        let input = try TrackDemo.input("07T16:49:00.001")
        scene.apply(input, width: 448, style: .full, launch: false, at: t0 + 60.3)
        #expect(scene.busyUntil(after: t0 + 60.3) == nil, "nothing animates across the resized panel")
        #expect(!scene.glyphs.contains { $0.id.contains("#") } && scene.buoys.count == 1, "no ghost, one buoy")
        let layout = Engine.continuumLayout(input.rail, width: 448)
        let f = scene.frame(at: t0 + 60.3, ambient: AmbientWave())
        #expect(f.width == 448 && f.pierOpacity == 1 && f.buoys.first?.x == layout.buoyX)
    }

    /// Another route (a flip, the picker): the buoy cross-fades with the
    /// boats over 200 ms, the old one fading where it was. It never slides.
    @Test func aRouteSwapCrossFadesTheBuoy() throws {
        var scene = TrackScene()
        var input = try TrackDemo.input("07T16:48:00")
        scene.apply(input, width: width, style: .full, launch: false, at: t0)
        let at = try #require(scene.buoys.first).x.to
        input.routeKey = "other"
        input.rail.buoyMinutes = 40
        scene.apply(input, width: width, style: .full, launch: false, at: t0 + 5)
        #expect(scene.buoys.count == 2)
        let old = try #require(scene.buoys.first)
        let new = try #require(scene.buoys.last)
        #expect(old.x.duration == 0 && old.x.to == at && old.gone == t0 + 5.2 && old.opacity.to == 0)
        #expect(new.x.duration == 0 && abs(new.x.to - at) > 10)
        #expect(new.opacity.value(at: t0 + 5) == 0 && new.opacity.value(at: t0 + 5.2) == 1)
    }

    /// A first frame in `rest` doesn't spend the cold launch: the first rail
    /// that counts down still draws the wave on, the resting boat
    /// cross-fading out as the boats fade in.
    @Test func theDrawOnWaitsForTheFirstRailThatCountsDown() throws {
        var scene = TrackScene()
        scene.apply(rest, width: width, style: .full, launch: true, at: t0)
        #expect(scene.busyUntil(after: t0) == nil && !scene.isTrack, "in rest everything simply appears")
        try apply(&scene, "07T16:48:00", at: t0 + 5, launch: true)
        #expect(scene.isTrack)
        #expect(scene.reveal.value(at: t0 + 5) == 0 && scene.reveal.value(at: t0 + 5.7) == 1)
        let boat = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(boat.bow.duration == 0 && boat.opacity.value(at: t0 + 5.3) == 0 && boat.opacity.value(at: t0 + 5.7) == 1)
        let resting = try #require(scene.glyphs.first { $0.id == TrackScene.restId })
        #expect(resting.gone == t0 + 5.2, "the resting boat cross-fades out (200 ms)")
    }
}
