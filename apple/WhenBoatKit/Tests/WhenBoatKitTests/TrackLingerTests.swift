import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The lingering departed boat (motion spec §17.2): a boat that has left stays
// on the water for `TrackConstants.lingerMinutes` as a dimmed, mirrored outline
// that pulls clear of the pier within seconds, placed and faded by the injected
// clock alone, then is gone. It must never look like a boat still in port.
// The demo helpers are in TrackMotionTests.swift; `playAmbient`, `playInstant` and `Tapped` are in
// TrackPlayTests.swift.

/// How far out the demo's lingering boat goes at 358 pt: the buoy is at
/// 245.33, so 286 − (245.33 + 27) = 13.67 of the 18 pt.
let demoDrift = 286 - (286 - 244.0 / 6 + 27)

@Suite("Track play: the lingering boat")
struct TrackLingerTests {
    /// 5:20:00: the 5:20 has left. It cross-fades in place (0.6 s) into the
    /// lingering boat, never drawn above 55 %: no sail-off toward the pier.
    /// The injected clock pulls it out from the berth within 4 s (most of it
    /// in the first two), fades it over the last minute, and at 5:22:00 it is
    /// gone.
    @Test func atDepartureTheBoatTurnsAwayDriftsOutAndFades() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:00.001", at: t0)
        #expect(scene.lingers.isEmpty)
        try apply(&scene, "07T17:20:00", at: t0 + 59)
        let left = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(left.sailFrom == nil && left.x.to == 286 && left.x.duration == 0, "it stays at the berth while it fades")
        #expect(left.opacity.to == 0 && left.opacity.duration == 0.6 && left.gone == t0 + 59.6)
        let l = try #require(scene.lingers.first)
        #expect(scene.lingers.count == 1 && l.sailingId.contains(TrackDemo.sailing520))
        #expect(try l.departedAt == playInstant("07T17:20:00") && l.lingerUntil == playInstant("07T17:22:00"))
        #expect(l.from == 286 && abs(l.maxDrift - demoDrift) < 1e-9 && abs(demoDrift - 13.6667) < 0.0001 && !l.standing)
        #expect(l.appear.from == 0 && l.appear.to == 1 && l.appear.duration == 0.6 && l.appear.start == t0 + 59)
        #expect(scene.busyUntil(after: t0 + 59) == t0 + 63, "every frame while it pulls away")
        func linger(_ local: String, at t: Date = t0 + 100) throws -> TrackFrame.Linger? {
            scene.frame(at: t, ambient: AmbientWave(), now: try playInstant(local)).lingers.first
        }
        // Half way through the turn both are part drawn, in the same place.
        let mid = scene.frame(at: t0 + 59.3, ambient: AmbientWave(), now: try playInstant("07T17:20:00.300"))
        // 0.3 s out: 1 − (1 − 0.075)³ = 0.2085 of its drift, and half of 55 %.
        #expect(mid.lingers.count == 1 && abs(mid.lingers[0].opacity - 0.275) < 0.01)
        #expect(abs(mid.lingers[0].x - (286 - demoDrift * 0.208546875)) < 0.001)
        #expect(mid.boats.contains { $0.id.contains(TrackDemo.sailing520) && abs($0.opacity - 0.5) < 0.01 && $0.x == 286 })
        // The clock alone moves it, away from the pier: open water at once, then it holds.
        func out(_ local: String) throws -> Double { 286 - (try linger(local)?.x ?? .nan) }
        #expect(try abs(out("07T17:20:01") - demoDrift * 0.578125) < 1e-6, "1 s: 1 − 0.75³")
        #expect(try abs(out("07T17:20:02") - demoDrift * 0.875) < 1e-6, "2 s: seven eighths of the way")
        #expect(try abs(out("07T17:20:04") - demoDrift) < 1e-9 && abs(out("07T17:21:59") - demoDrift) < 1e-9)
        // Never a boat in port: at most 55 %, and fading from 5:21.
        #expect(try linger("07T17:20:30")?.opacity == 0.55 && linger("07T17:21:00")?.opacity == 0.55, "the fade starts at 5:21")
        #expect(try abs((linger("07T17:21:30")?.opacity ?? 0) - 0.275) < 1e-9)
        #expect(try abs((linger("07T17:21:45")?.opacity ?? 0) - 0.1375) < 1e-9)
        #expect(try abs(linger("07T17:21:59.999")?.opacity ?? 1) < 0.001)
        var last = 286.0
        for s in stride(from: 0.0, to: 120, by: 0.5) {
            let pose = try #require(l.pose(now: l.departedAt.addingTimeInterval(s)))
            #expect(pose.opacity <= 0.55 && pose.x <= last && pose.x >= 286 - demoDrift - 1e-9, "\(s) s")
            last = pose.x
        }
        #expect(try linger("07T17:22:00") == nil && linger("07T17:25:00") == nil, "gone at lingerUntil, whatever the frame time")
        // The same frame time, a later clock: frame times never place it.
        #expect(try linger("07T17:21:00", at: t0 + 60)?.x == linger("07T17:21:00", at: t0 + 5000)?.x)
        // It is a boat of its own: never one of the frame's listed boats once the turn is over.
        scene.prune(at: t0 + 60)
        #expect(scene.frame(at: t0 + 60, ambient: AmbientWave()).boats.map { $0.id.contains(TrackDemo.sailing605) } == [true])
        // The minute steps carry on under it, and at 5:22 the engine's track drops it.
        try apply(&scene, "07T17:21:00", at: t0 + 119)
        #expect(scene.lingers.count == 1 && scene.lingers.first?.appear.to == 1 && scene.lingers.first?.gone == nil)
        try apply(&scene, "07T17:22:00", at: t0 + 179)
        scene.prune(at: t0 + 179)
        #expect(try scene.lingers.isEmpty && !scene.isLingering(now: playInstant("07T17:22:00")))
    }

    /// It never delays the next boat, has no words, and can't be tapped.
    @Test func itHasNoLabelNoTapAndNeverDelaysTheNextBoat() throws {
        let (track, _) = try TrackDemo.track("07T17:20:30")
        #expect(track.departing.map { $0.sailingId.contains(TrackDemo.sailing520) } == [true])
        #expect(!track.boats.contains { $0.sailingId.contains(TrackDemo.sailing520) })
        #expect(track.boarding == nil && !track.panelSpoken.contains("5:20"), "nothing shown or spoken for it")
        #expect(track.boats.contains { $0.sailingId.contains(TrackDemo.sailing605) && $0.role == .primary })
        var scene = TrackScene()
        try apply(&scene, "07T17:20:30", at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave(), pixel: 0)
        let l = try #require(f.lingers.first)
        #expect(Tapped(scene).tap(CGPoint(x: l.x, y: l.top + 10)) == nil)
        #expect(scene.busyUntil(after: t0) == nil)
        // Under a stale answer or at rest there is none.
        var stale = scene
        let (same, now) = try TrackDemo.track("07T17:20:30")
        stale.apply(
            TrackFootInput(track: same, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat), width: width, style: .full,
            launch: false, stale: true, at: t0 + 1)
        #expect(stale.frame(at: t0 + 2, ambient: AmbientWave()).lingers.isEmpty)
    }

    /// Back from the background a minute after the departure: no replay of
    /// the turn. The old boat fades where it was (200 ms) and the lingering
    /// one is where the clock puts it; back after the window, there is none.
    @Test func backFromTheBackgroundItIsWhereTheClockPutsIt() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:15:00.001", at: t0)
        try apply(&scene, "07T17:21:00.001", at: t0 + 3)
        let left = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(left.gone == t0 + 3.2 && left.sailFrom == nil && left.x.to == 286)
        let l = try #require(scene.lingers.first)
        #expect(l.appear.duration == 0.2, "a fade in place, not the 0.6 s turn")
        let f = scene.frame(at: t0 + 4, ambient: AmbientWave(), now: try playInstant("07T17:21:00.001"))
        #expect(abs((f.lingers.first?.x ?? 0) - (286 - demoDrift)) < 1e-9 && abs((f.lingers.first?.opacity ?? 0) - 0.55) < 0.0001)
        #expect(l.pullUntil == nil && scene.busyUntil(after: t0 + 3) == t0 + 3.2, "no pull-away to watch a minute on")
        var late = TrackScene()
        try apply(&late, "07T17:15:00.001", at: t0)
        try apply(&late, "07T17:25:00.001", at: t0 + 3)
        #expect(late.lingers.isEmpty)
        // A first frame inside the window (a launch from a widget tap): it is simply there.
        var cold = TrackScene()
        try apply(&cold, "07T17:21:00", at: t0)
        #expect(cold.lingers.first?.appear.duration == 0)
        #expect(abs((cold.frame(at: t0, ambient: AmbientWave()).lingers.first?.x ?? 0) - (286 - demoDrift)) < 1e-9)
        // And at the very instant of departure, with no boat to cross-fade from: there, already turned.
        var instant = TrackScene()
        try apply(&instant, "07T17:20:00", at: t0)
        let first = try #require(instant.frame(at: t0, ambient: AmbientWave()).lingers.first)
        #expect(instant.lingers.first?.appear.duration == 0 && first.opacity == 0.55 && first.x == 286)
    }

    /// Reduce Motion: no turn, no drift, no fade. The mirrored outline stands
    /// at its full drift, at 55 % the whole time, and is gone at once at `lingerUntil` (a 200 ms
    /// cross-fade with Prefer Cross-Fade Transitions).
    @Test func reduceMotionStandsItStillThenItIsGone() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:00.001", at: t0, style: .reduced(crossFade: false))
        try apply(&scene, "07T17:20:00", at: t0 + 59, style: .reduced(crossFade: false))
        #expect(glyph(scene, TrackDemo.sailing520) == nil || glyph(scene, TrackDemo.sailing520)?.gone == t0 + 59)
        let l = try #require(scene.lingers.first)
        #expect(l.standing && l.appear.duration == 0 && l.appear.to == 1)
        #expect(try scene.busyUntil(after: t0 + 59) == nil && !scene.isLingering(now: playInstant("07T17:20:30")), "no frames are needed")
        for local in ["07T17:20:00", "07T17:20:45", "07T17:21:30", "07T17:21:59.999"] {
            let f = scene.frame(at: t0 + 59, ambient: AmbientWave(), now: try playInstant(local))
            #expect(f.lingers.count == 1 && abs(f.lingers[0].x - (286 - demoDrift)) < 1e-9 && f.lingers[0].opacity == 0.55, "\(local)")
        }
        #expect(try scene.frame(at: t0 + 59, ambient: AmbientWave(), now: playInstant("07T17:22:00")).lingers.isEmpty)
        try apply(&scene, "07T17:22:00", at: t0 + 179, style: .reduced(crossFade: false))
        #expect(scene.frame(at: t0 + 179, ambient: AmbientWave()).lingers.isEmpty && scene.busyUntil(after: t0 + 179) == nil)
        // Prefer Cross-Fade Transitions: 200 ms in, 200 ms out.
        var fading = TrackScene()
        try apply(&fading, "07T17:19:00.001", at: t0, style: .reduced(crossFade: true))
        try apply(&fading, "07T17:20:00", at: t0 + 59, style: .reduced(crossFade: true))
        #expect(fading.lingers.first?.appear.duration == 0.2 && fading.lingers.first?.standing == true)
        try apply(&fading, "07T17:22:00", at: t0 + 179, style: .reduced(crossFade: true))
        #expect(fading.lingers.first?.gone == t0 + 179.2)
        #expect(abs((fading.frame(at: t0 + 179.1, ambient: AmbientWave()).lingers.first?.opacity ?? 0) - 0.275) < 0.01)
        #expect(fading.frame(at: t0 + 179.2, ambient: AmbientWave()).lingers.isEmpty)
    }

    /// Wave motion off or Low Power Mode: the linger stays (it follows the
    /// timetable, like a step); only its bob stops. Running, it bobs like any
    /// outline boat.
    @Test func withTheAmbientStillItStillDriftsButDoesNotBob() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:20:30", at: t0)
        #expect(try scene.isLingering(now: playInstant("07T17:20:30")) && !scene.isLingering(now: playInstant("07T17:22:00")))
        let still = (0..<40).map { scene.frame(at: t0 + Double($0) * 0.25, ambient: AmbientWave(), pixel: 0).lingers[0] }
        let x = 286 - demoDrift
        #expect(Set(still.map(\.top)).count == 1 && abs(still[0].x - x) < 1e-9)
        #expect(abs(still[0].top - (-9 + TrackWave.y(x: x, width: width, phase: 0) - TrackWave.y(x: 286, width: width, phase: 0))) < 1e-9)
        let bobbing = (0..<40).map { scene.frame(at: t0 + Double($0) * 0.25, ambient: playAmbient, pixel: 0).lingers[0].top }
        #expect((bobbing.max() ?? 0) - (bobbing.min() ?? 0) > 2)
    }

    /// The buoy is never crowded: on the narrowest panels (288 and 308 pt)
    /// it is held 34 pt from the berth, so the drift stops at 7 pt, 27 pt
    /// (`passGap`) clear of it; at 358 pt it gets 13.67; a wide panel (iPad,
    /// the Mac window) gives it the whole 18.
    @Test(arguments: [288.0, 308.0, 358.0, 700.0])
    func itNeverComesNearerThanThePassGapToTheBuoy(panel: Double) throws {
        var scene = TrackScene()
        let (track, now) = try TrackDemo.track("07T17:20:00")
        scene.apply(
            TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat), width: panel, style: .snap,
            launch: false, at: t0)
        let l = try #require(scene.lingers.first)
        #expect(abs(l.maxDrift - (panel < 320 ? 7 : panel < 400 ? demoDrift : 18)) < 1e-9)
        let end = scene.frame(at: t0, ambient: AmbientWave(), now: try playInstant("07T17:21:59"))
        let (boat, buoy) = (try #require(end.lingers.first), try #require(end.buoys.first))
        #expect(boat.x - buoy.x >= TrackConstants.passGap - 1e-9 && end.xDock - boat.x <= l.maxDrift + 1e-9)
    }

    /// The lowest priority: at most one (the latest departure), and none at
    /// all while a drawn boat is within 44 pt of its way out. Its boat then
    /// simply fades where it is.
    @Test func itGivesWayToADrawnBoatBesideTheBerth() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:00.001", at: t0)
        var (track, now) = try TrackDemo.track("07T17:20:00")
        let i = try #require(track.boats.firstIndex { $0.sailingId.contains(TrackDemo.sailing605) })
        // The next boat already five minutes from the pier, past its leave mark.
        track.boats[i].minutesToDock = 5
        track.boats[i].role = .pastLeave
        let input = TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat)
        #expect(TrackScene.lingering(track, layout: Engine.trackLayout(track, width: width, variant: .whenboat)) == nil)
        scene.apply(input, width: width, style: .full, launch: false, at: t0 + 59)
        #expect(scene.lingers.isEmpty)
        let left = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(left.gone == t0 + 59.2 && left.sailFrom == nil, "it fades in place: no sail-off the other way")
        // Two in the window: only the latest departure is drawn.
        var (two, at) = try TrackDemo.track("07T17:20:30")
        let latest = TrackDeparting(sailingId: "later", departedAt: at.addingTimeInterval(-10), lingerUntil: at.addingTimeInterval(110))
        two.departing.append(latest)
        var both = TrackScene()
        both.apply(
            TrackFootInput(track: two, now: at, validUntil: nil, routeKey: "demo", variant: .whenboat), width: width, style: .full,
            launch: false, at: t0)
        #expect(both.lingers.map(\.sailingId) == ["later"])
    }

    /// The fixtures' `linger-beside-the-next-boat-in` (a 15 minute headway):
    /// at 5:20:00 the 5:35 is already beside the berth, so no outline is drawn
    /// for the 5:20. Its boat fades in place over 200 ms; it never sails off
    /// toward the pier (Android's `Leaving.Departed` is the same rule).
    @Test func besideTheNextBoatInTheDepartedBoatFadesInPlace() throws {
        var sc = try #require(TrackFixture.cases.first { $0["id"] as! String == "linger-beside-the-next-boat-in" })
        func input(_ now: String) throws -> (TrackFootInput, Track) {
            sc["now"] = now
            let (_, t, at) = try TrackFixture.run(sc, .h12)
            return (TrackFootInput(track: t, now: at, validUntil: nil, routeKey: "headway", variant: .whenboat), t)
        }
        let id = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        var scene = TrackScene()
        scene.apply(try input("2026-12-07T17:19:30-08:00").0, width: width, style: .full, launch: false, at: t0)
        #expect(scene.glyphs.contains { $0.sailingId == id && $0.gone == nil }, "the 5:20 is at the berth, boarding")
        let (left, track) = try input("2026-12-07T17:20:00-08:00")
        #expect(track.departing.map(\.sailingId) == [id])
        #expect(TrackScene.lingering(track, layout: Engine.trackLayout(track, width: width, variant: .whenboat)) == nil)
        scene.apply(left, width: width, style: .full, launch: false, at: t0 + 30)
        let g = try #require(scene.glyphs.first { $0.sailingId == id })
        #expect(scene.lingers.isEmpty && g.sailFrom == nil && g.x.to == 286 && g.x.duration == 0)
        #expect(g.opacity.to == 0 && g.opacity.duration == TrackPlayful.lingerHiddenFade && g.gone == t0 + 30.2)
        // The same at the fixture's own instant, 5:21: still none drawn.
        let (_, later) = try input("2026-12-07T17:21:00-08:00")
        #expect(TrackScene.lingering(later, layout: Engine.trackLayout(later, width: width, variant: .whenboat)) == nil)
    }

    /// A route flip takes it off with everything else (200 ms), and it never survives a new width's snap.
    @Test func aFlipFadesItWithTheRest() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:20:30", at: t0)
        // The other direction's track at the same instant (nothing has just left there).
        var (other, now) = try TrackDemo.track("07T17:20:31")
        other.departing = []
        scene.apply(
            TrackFootInput(track: other, now: now, validUntil: nil, routeKey: "back", variant: .whenboat), width: width, style: .full,
            launch: false, at: t0 + 1)
        let old = try #require(scene.lingers.first { $0.sailingId.contains(TrackDemo.sailing520) })
        #expect(old.gone == t0 + 1.2 && old.appear.to == 0)
        scene.prune(at: t0 + 1.2)
        #expect(!scene.lingers.contains { $0.sailingId.contains(TrackDemo.sailing520) })
    }

    /// Woodstock: the shuttle that left lingers the same way (never the yellow boat).
    @Test func woodstockLingersTheSameWay() throws {
        var scene = TrackScene()
        try apply(&scene, "08T17:25:00.001", at: t0, shuttle: true)
        try apply(&scene, "08T17:26:00", at: t0 + 59, shuttle: true)
        let l = try #require(scene.lingers.first)
        #expect(try l.lingerUntil == playInstant("08T17:28:00") && l.appear.duration == 0.6)
        let f = scene.frame(at: t0 + 100, ambient: AmbientWave(), now: try playInstant("08T17:27:00"))
        #expect(f.lingers.count == 1 && abs(f.lingers[0].x - (l.from - l.maxDrift)) < 1e-9 && f.lingers[0].opacity == 0.55)
        #expect(f.boats.allSatisfy { $0.id != l.sailingId })
    }
}

@Suite("Track play: the lingering boat's drawing")
struct TrackLingerDrawingTests {
    /// A frame with nothing but one glyph (no wave, no pier), 2× on a clear background.
    @MainActor
    static func render(_ frame: TrackFrame, scheme: ColorScheme = .light) throws -> (image: CGImage, pixels: [UInt8]) {
        let r = ImageRenderer(
            content: TrackDrawing(frame: frame, above: 26).frame(width: frame.width, height: 74).environment(\.colorScheme, scheme))
        r.scale = 2
        let image = try #require(r.cgImage)
        return (image, try #require(TrackDrawingTests.rgba(image)))
    }

    static func empty(boats: [TrackFrame.Boat] = [], lingers: [TrackFrame.Linger] = []) -> TrackFrame {
        TrackFrame(width: 200, phase: 0, reveal: 0, pierOpacity: 0, buoys: [], boats: boats, lingers: lingers)
    }

    /// It is the outline boat, mirrored: its bow points away from the pier.
    /// Pixel for pixel it is the flipped image of an outline boat at the same
    /// place; it is never solid (its inside is the panel's color, its edge
    /// `ink2`), and it has no speed dash.
    @MainActor
    @Test func itIsTheOutlineFacingAway() throws {
        let outline = TrackFrame.Boat(id: "a", x: 100, top: -9, tilt: 0, opacity: 1, outline: 1, later: 0, dashed: false)
        let solid = TrackFrame.Boat(id: "a", x: 100, top: -9, tilt: 0, opacity: 1, outline: 0, later: 0, dashed: false)
        let away = TrackFrame.Linger(id: "a", x: 100, top: -9, tilt: 0, opacity: 1)
        let (image, facing) = try Self.render(Self.empty(boats: [outline]))
        let (_, turned) = try Self.render(Self.empty(lingers: [away]))
        let (_, filled) = try Self.render(Self.empty(boats: [solid]))
        let (w, h) = (image.width, image.height)
        #expect(w == 400)
        var same = 0
        var mirrored = 0
        var inked = 0
        for y in 0..<h {
            for x in 0..<w {
                let a = (y * w + x) * 4
                let b = (y * w + (w - 1 - x)) * 4  // the mirror about x = 100 pt
                if turned[a + 3] > 0 { inked += 1 }
                if (0..<4).allSatisfy({ abs(Int(turned[a + $0]) - Int(facing[b + $0])) <= 2 }) { mirrored += 1 }
                if (0..<4).allSatisfy({ abs(Int(turned[a + $0]) - Int(facing[a + $0])) <= 2 }) { same += 1 }
            }
        }
        #expect(inked > 800, "it is drawn")
        // (All but a handful of antialiased edge pixels: the rasterizer isn't mirror-symmetric to the last bit.)
        #expect(mirrored >= w * h - 20, "the outline boat, flipped")
        #expect(same < w * h - 200, "and not the boat that faces the pier")
        // The mark's funnel sits aft of the middle: on the pier side once it has turned.
        func ink(_ px: [UInt8], _ xs: Range<Int>) -> Int {
            (0..<h).reduce(0) { n, y in n + xs.filter { px[(y * w + $0) * 4 + 3] > 0 }.count }
        }
        #expect(abs(ink(facing, 160..<200) - ink(facing, 200..<240)) > 30, "the mark isn't symmetric")
        #expect(abs(ink(turned, 160..<200) - ink(facing, 200..<240)) <= 4 && abs(ink(turned, 200..<240) - ink(facing, 160..<200)) <= 4)
        // Never solid: where the solid boat is its own color, the lingering one is the panel's fill.
        let panel = try Self.color(of: WB.panel)
        let ink2 = try Self.color(of: WB.ink2)
        let boat = try Self.color(of: WB.boat)
        var fill = 0
        var edge = 0
        for i in stride(from: 0, to: w * h * 4, by: 4) where turned[i + 3] == 255 {
            let px = Array(turned[i..<i + 4])
            #expect(px != boat || boat == panel || boat == ink2, "never the boat's color")
            if px == panel { fill += 1 }
            if px == ink2 { edge += 1 }
        }
        #expect(fill > 300 && edge > 150, "a panel fill inside an ink2 edge")
        #expect(filled.indices.contains { $0 % 4 == 0 && filled[$0 + 3] == 255 && Array(filled[$0..<$0 + 4]) == boat }, "the solid boat is")
        // No speed dash under it: nothing is drawn below the hull's waterline.
        let dash = MarkShape(part: .dash).path(in: TrackDrawing.box).boundingRect
        let hull = MarkShape(part: .boat).path(in: TrackDrawing.box).boundingRect
        if dash.minY >= hull.maxY {
            let row = Int((26 - 9 + dash.midY) * 2)
            #expect((0..<w).allSatisfy { turned[(row * w + $0) * 4 + 3] == 0 })
        }
    }

    /// A color as an opaque RGBA pixel, as the renderer draws it.
    @MainActor
    static func color(of color: Color) throws -> [UInt8] {
        let r = ImageRenderer(content: color.frame(width: 4, height: 4).environment(\.colorScheme, .light))
        r.scale = 1
        let image = try #require(r.cgImage)
        return Array(try #require(TrackDrawingTests.rgba(image))[0..<4])
    }

    /// Its fade is an exit: opacity scales the whole glyph, and at zero nothing is drawn.
    @MainActor
    @Test func itFadesAsOneAndIsGone() throws {
        func alpha(_ opacity: Double) throws -> Int {
            let (_, px) = try Self.render(Self.empty(lingers: [.init(id: "a", x: 100, top: -9, tilt: 0, opacity: opacity)]))
            return stride(from: 3, to: px.count, by: 4).reduce(0) { $0 + Int(px[$1]) }
        }
        let (full, half, none) = (try alpha(1), try alpha(0.5), try alpha(0))
        #expect(none == 0 && abs(Double(half) / Double(full) - 0.5) < 0.02)
    }

    /// It is drawn behind every listed boat and under the pier, in the boats' layer.
    @MainActor
    @Test func itIsBehindEveryListedBoat() throws {
        let solid = TrackFrame.Boat(id: "b", x: 100, top: -9, tilt: 0, opacity: 1, outline: 0, later: 0, dashed: false)
        let away = TrackFrame.Linger(id: "a", x: 100, top: -9, tilt: 0, opacity: 1)
        // The solid boat's silhouette covers a lingering one at the same place except where the mirrored shape sticks out.
        let (_, both) = try Self.render(Self.empty(boats: [solid], lingers: [away]))
        let (_, alone) = try Self.render(Self.empty(boats: [solid]))
        let (image, _) = try Self.render(Self.empty())
        var covered = 0
        for i in stride(from: 0, to: image.width * image.height * 4, by: 4) where alone[i + 3] == 255 {
            #expect(both[i..<i + 4].elementsEqual(alone[i..<i + 4]), "the listed boat is on top")
            covered += 1
        }
        #expect(covered > 300)
    }

    /// The goldens for a look: `WB_TRACK_RENDERS=<dir>` writes
    /// `track-linger-<state>[-dark].png`, the foot at 5:20:00 (just turned,
    /// still at the berth, already dimmed), 5:20:02 (pulled away: open water
    /// to the pier), 5:21:00 (a minute out), 5:21:45 (fading) and under
    /// Reduce Motion, at 3×. The render is the same every time.
    @MainActor
    @Test(arguments: [ColorScheme.light, .dark])
    func theLingerRendersTheSameEveryTime(scheme: ColorScheme) throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:20:00", at: t0, style: .snap)
        var standing = TrackScene()
        try apply(&standing, "07T17:20:00", at: t0, style: .reduced(crossFade: false))
        let states: [(String, TrackScene, String)] = [
            ("departed", scene, "07T17:20:00"), ("pulled-away", scene, "07T17:20:02"), ("one-minute", scene, "07T17:21:00"),
            ("fading", scene, "07T17:21:45"), ("reduce-motion", standing, "07T17:21:00"),
        ]
        for (name, s, local) in states {
            let f = s.frame(at: t0 + 1, ambient: AmbientWave(), now: try playInstant(local))
            #expect(f.lingers.count == 1)
            func image() throws -> CGImage {
                let foot = TrackFootStill(frame: f, boarding: nil).padding(.top, 26).background(WB.panel).environment(\.colorScheme, scheme)
                let r = ImageRenderer(content: foot)
                r.scale = 3
                return try #require(r.cgImage)
            }
            let (a, b) = (try image(), try image())
            #expect(TrackDrawingTests.rgba(a) == TrackDrawingTests.rgba(b))
            if let dir = ProcessInfo.processInfo.environment["WB_TRACK_RENDERS"] {
                let url = URL(fileURLWithPath: dir).appendingPathComponent("track-linger-\(name)\(scheme == .dark ? "-dark" : "").png")
                if let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) {
                    CGImageDestinationAddImage(dest, a, nil)
                    CGImageDestinationFinalize(dest)
                }
            }
        }
    }
}
