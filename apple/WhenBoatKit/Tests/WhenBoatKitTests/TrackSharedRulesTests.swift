import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The view rules Apple and Android share (service/fixtures/track/cases.json
// `motion`, spec §10.6), and the review fixes of 2026-12-06 that keep the two
// builds moving the same way: a new width snaps, a route swap cross-fades the
// buoy, Reduce Motion ends what is in flight, and the cold launch's draw-on
// waits for the first track that counts down. Android's twin is
// TrackModelTest. The demo helpers are in TrackMotionTests.swift.

@Suite("Track: the rules both apps share")
struct TrackSharedRulesTests {
    nonisolated(unsafe) static let motion = Fixtures.json("track/cases.json")["motion"] as! [String: Any]

    static func number(_ key: String) -> Double { (motion[key] as! NSNumber).doubleValue }

    @Test func theSharedNumbersAreTheFixtures() {
        #expect(TrackScene.sailOffWindow == Self.number("SAIL_OFF_WINDOW_SECONDS"))
        #expect(TrackScene.sailFade == Self.number("SAIL_OFF_FADE_POINTS"))
        #expect(AmbientWave.bobAmplitude == Self.number("BOB_POINTS"))
        #expect(AmbientWave.bobPeriod == Self.number("BOB_PERIOD_SECONDS"))
        #expect(TrackScene.laterScale == Self.number("LATER_MARK_SCALE"))
        #expect(TrackDrawing.laterScale == Self.number("LATER_MARK_SCALE"))
        #expect(TrackScene.outlineSpeedDash == Self.motion["OUTLINE_SPEED_DASH"] as! Bool)
        let lag = Self.motion["BOB_LAG_SECONDS"] as! [String: NSNumber]
        let scale = Self.motion["BOB_SCALE"] as! [String: NSNumber]
        let roles: [BoatRole] = [.primary, .pastLeave, .next]
        #expect(Set(lag.keys) == Set(roles.map(\.rawValue)) && Set(scale.keys) == Set(lag.keys))
        for role in roles {
            #expect(TrackScene.bobLag(role) == lag[role.rawValue]?.doubleValue, "\(role)")
            // The glyph's look decides its bob: only the later-sailing mark is small.
            let (_, later) = TrackScene.look(role)
            #expect(abs(TrackScene.bobScale(later: later) - (scale[role.rawValue]?.doubleValue ?? -1)) < 1e-12, "\(role)")
        }
        #expect(TrackScene.drawOrder.map(\.rawValue) == Self.motion["drawOrder"] as! [String])
        #expect(TrackScene.boatOrder.map(\.rawValue) == Self.motion["boatOrder"] as! [String])
    }

    /// Woodstock's later-sailing mark bobs at 70 % of the solid boat's ±1.5 pt,
    /// half a period behind; the solid boat's bob is whole.
    @Test func theLaterSailingMarkBobsByItsScale() throws {
        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, style: .snap, shuttle: true)
        var ambient = AmbientWave()
        ambient.run(true, at: t0)
        // Well after the 1.2 s resume, a quarter period into the solid boat's bob.
        let t = t0 + 10
        let f = scene.frame(at: t, ambient: ambient)
        var still = f
        for (i, b) in f.boats.enumerated() {
            let y = TrackWave.y(x: b.x, width: width, phase: f.phase)
            let dockY = TrackWave.y(x: width - TrackConstants.dockInset, width: width, phase: 0)
            still.boats[i].top = -9 + (y - dockY)
        }
        let later = try #require(f.boats.firstIndex { $0.later == 1 })
        let solid = try #require(f.boats.firstIndex { $0.later == 0 })
        #expect(abs((f.boats[solid].top - still.boats[solid].top) - ambient.bob(at: t, lag: 0)) < 1e-9)
        #expect(abs((f.boats[later].top - still.boats[later].top) - 0.7 * ambient.bob(at: t, lag: 3)) < 1e-9)
        #expect(abs(ambient.bob(at: t, lag: 3)) > 0.1, "the instant shows a bob")
    }

    /// Reduce Motion turned on while the 5:20 sails off and the 6:05 would
    /// still be fading: the same track applied again (the foot re-applies
    /// when the motion style changes) ends everything where it was going.
    @Test func reduceMotionEndsWhatIsInFlight() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:00.001", at: t0)
        try apply(&scene, "07T17:20:00", at: t0 + 59)
        #expect(scene.busyUntil(after: t0 + 59.2) != nil, "the sail-off is running")
        try apply(&scene, "07T17:20:00", at: t0 + 59.2, style: .reduced(crossFade: false))
        #expect(scene.busyUntil(after: t0 + 59.2) == nil, "no more frames")
        #expect(glyph(scene, TrackDemo.sailing520) == nil, "the departing boat is simply gone")
        #expect(scene.frame(at: t0 + 59.2, ambient: AmbientWave()).boats.count == 1)

        // A minute step in flight lands at once.
        var stepping = TrackScene()
        try apply(&stepping, "07T16:48:00.001", at: t0)
        try apply(&stepping, "07T16:49:00.001", at: t0 + 60)
        let mid = try #require(glyph(stepping, TrackDemo.sailing520))
        #expect(mid.x.isActive(at: t0 + 60.3))
        try apply(&stepping, "07T16:49:00.001", at: t0 + 60.3, style: .reduced(crossFade: false))
        let landed = try #require(glyph(stepping, TrackDemo.sailing520))
        #expect(landed.x.duration == 0 && landed.x.value(at: t0 + 60.3) == mid.x.to)
        #expect(stepping.busyUntil(after: t0 + 60.3) == nil)

        // The cold launch's draw-on, cut short: the wave is whole and the markers are there.
        var launching = TrackScene()
        try apply(&launching, "07T16:48:00", at: t0, launch: true)
        try apply(&launching, "07T16:48:00", at: t0 + 0.2, style: .reduced(crossFade: true))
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
        #expect(glyph(scene, TrackDemo.sailing520)?.x.isActive(at: t0 + 60.3) == true, "a step is in flight")
        let (track, now) = try TrackDemo.track("07T16:49:00.001")
        let input = TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat)
        scene.apply(input, width: 448, style: .full, launch: false, at: t0 + 60.3)
        #expect(scene.busyUntil(after: t0 + 60.3) == nil, "nothing animates across the resized panel")
        #expect(scene.glyphs.count == 1 && scene.buoys.count == 1, "no ghost, one buoy")
        let layout = Engine.trackLayout(track, width: 448, variant: .whenboat)
        let f = scene.frame(at: t0 + 60.3, ambient: AmbientWave())
        #expect(f.width == 448 && f.pierOpacity == 1)
        #expect(f.boats.first?.x == layout.boats.first?.x && f.boats.first?.opacity == 1)
        #expect(f.buoys.first?.x == layout.buoyX && f.buoys.first?.opacity == 1)
    }

    /// Another route (a flip, the picker): the buoy cross-fades with the
    /// boats over 200 ms, the old one fading where it was. It never slides.
    @Test func aRouteSwapCrossFadesTheBuoy() throws {
        var scene = TrackScene()
        let (track, now) = try TrackDemo.track("07T16:48:00")
        func input(_ t: Track, _ key: String) -> TrackFootInput {
            TrackFootInput(track: t, now: now, validUntil: nil, routeKey: key, variant: .whenboat)
        }
        scene.apply(input(track, "a"), width: width, style: .full, launch: false, at: t0)
        // The other route's leave mark is elsewhere (25 of the 60 minutes).
        var other = track
        other.leaveMarkMinutes = 25
        other.leaveMark = 1 - 25.0 / 60
        scene.apply(input(other, "b"), width: width, style: .full, launch: false, at: t0 + 5)
        #expect(scene.buoys.count == 2)
        let old = try #require(scene.buoys.first)
        let new = try #require(scene.buoys.last)
        #expect(old.x.duration == 0 && abs(old.x.to - buoyX) < 0.001, "the old buoy stays where it was")
        #expect(old.gone == t0 + 5.2 && old.opacity.to == 0 && old.opacity.duration == 0.2)
        #expect(new.x.duration == 0 && abs(new.x.to - buoyX) > 10, "the new one is at its own place")
        #expect(new.opacity.value(at: t0 + 5) == 0 && new.opacity.value(at: t0 + 5.2) == 1)
        let mid = scene.frame(at: t0 + 5.1, ambient: AmbientWave())
        #expect(mid.buoys.count == 2 && mid.buoys.allSatisfy { $0.opacity > 0 && $0.opacity < 1 })
        #expect(scene.frame(at: t0 + 5.2, ambient: AmbientWave()).buoys.count == 1)
    }

    /// A first frame in `rest` (`Getting the timetable…`, expired) doesn't
    /// spend the cold launch: the first track that counts down still draws
    /// the wave on, the resting boat cross-fading out as the boats fade in.
    @Test func theDrawOnWaitsForTheFirstTrackThatCountsDown() throws {
        var scene = TrackScene()
        scene.apply(rest, width: width, style: .full, launch: true, at: t0)
        #expect(scene.busyUntil(after: t0) == nil && !scene.isTrack, "in rest everything simply appears")
        #expect(scene.frame(at: t0, ambient: AmbientWave()).reveal == 1)

        try apply(&scene, "07T16:48:00", at: t0 + 5, launch: true)
        #expect(scene.isTrack)
        #expect(scene.reveal.value(at: t0 + 5) == 0 && scene.reveal.value(at: t0 + 5.7) == 1, "the wave draws on (700 ms)")
        let boat = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(boat.x.duration == 0, "nothing glides in")
        #expect(boat.opacity.value(at: t0 + 5.3) == 0 && boat.opacity.value(at: t0 + 5.7) == 1)
        #expect(scene.pier.value(at: t0 + 5.3) == 0 && scene.pier.value(at: t0 + 5.7) == 1)
        #expect(scene.buoys.last?.opacity.value(at: t0 + 5.3) == 0 && scene.buoys.last?.opacity.value(at: t0 + 5.7) == 1)
        let resting = try #require(scene.glyphs.first { $0.id == TrackScene.restId })
        #expect(resting.gone == t0 + 5.2, "the resting boat cross-fades out (200 ms)")

        // Once a track has counted down, the foot passes `launch: false`: a later rest and return never replays it.
        scene.apply(rest, width: width, style: .full, launch: false, at: t0 + 20)
        try apply(&scene, "07T16:48:30", at: t0 + 30)
        #expect(scene.reveal.value(at: t0 + 30) == 1)
    }
}
