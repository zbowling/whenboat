import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The answer panel's track on Apple (DRAFT spec,
// docs/design/studies/motion/spec-draft.md §2–§9): the motion model that turns
// the engine's successive tracks into minute steps, fades in place and
// sail-offs, the ambient wave and bob, when the ambient may run, the label
// lane, and the drawing itself. Driven by the engine on the demo timetable
// (WhenBoat's evening commute, walk 15 + 5; Woodstock's shuttle, 8 + 2).

enum TrackDemo {
    /// The demo store at `instant`'s day, and the state for `settings`.
    static func state(_ local: String, shuttle: Bool = false, browse: (String, String)? = nil) throws -> ClockState {
        let now = try #require(WBTime.parse("2026-12-\(local)-08:00"))
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-track-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now, network: shuttle ? .waterShuttle : .bay)
        var s = UserSettings()
        if shuttle {
            s = DemoData.waterShuttleSettings(s)
            return try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone, only: .waterShuttle))
        }
        if let (from, to) = browse {
            s.browsing = true
            s.browseRoute = .init(from: from, to: to)
        } else {
            s.commutes = [DemoData.commute]
            s.defaultCommuteId = DemoData.commute.id
        }
        return try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone))
    }

    /// The track at `local` (the same day's demo timetable each time).
    static func track(_ local: String, shuttle: Bool = false, browse: (String, String)? = nil) throws -> (Track, Date) {
        let s = try state(local, shuttle: shuttle, browse: browse)
        let now = try #require(WBTime.parse("2026-12-\(local)-08:00"))
        return (s.track(now: now), now)
    }

    static let sailing520 = "SEA-sf--1720"
    static let sailing605 = "SEA-sf--1805"
}

/// A 358 pt panel (a 390 pt phone): xDock 286, xStart 42, 244 pt of track.
let width = 358.0
let t0 = Date(timeIntervalSinceReferenceDate: 1_000_000)

/// The buoy for the demo's 15 + 5 commute (the leave mark at 10 of 60): 286 − 244 / 6.
let buoyX = 286 - 244.0 / 6
/// The boat's center at Leave now: its bow at the buoy, 23 pt before it.
let leaveX = buoyX - 23
/// Where a boat past your leave time starts from: 27 pt past the buoy, side by side with it.
let passX = buoyX + 27

/// A boat's center at `minutes` from the pier: even steps from xStart to
/// `leaveX` (50 of them), then, hopping the buoy, from `passX` to the pier (10).
func x(_ minutes: Double) -> Double {
    minutes >= 10 ? 42 + (60 - minutes) / 50 * (leaveX - 42) : 286 - minutes / 10 * (286 - passX)
}

func glyph(_ scene: TrackScene, _ id: String) -> TrackGlyph? {
    scene.glyphs.first { $0.id.contains(id) && !$0.id.contains("#") }
}

func apply(
    _ scene: inout TrackScene, _ local: String, at t: Date, style: TrackMotionStyle = .full, launch: Bool = false, shuttle: Bool = false,
    browse: (String, String)? = nil
) throws {
    let (track, now) = try TrackDemo.track(local, shuttle: shuttle, browse: browse)
    let input = TrackFootInput(
        track: track, now: now, validUntil: nil, routeKey: browse.map { "\($0.0)>\($0.1)" } ?? "demo",
        variant: shuttle ? .woodstock : .whenboat)
    scene.apply(input, width: width, style: style, launch: launch, at: t)
}

/// A track in `rest` (expired, unverified, coverage unknown).
var rest: TrackFootInput {
    let track = Track(
        mode: .rest, windowMinutes: 60, leaveMarkMinutes: nil, leaveMark: nil, boats: [], boarding: nil, panelSpoken: "", nextChange: nil)
    return TrackFootInput(track: track, now: t0, validUntil: nil, routeKey: "demo", variant: .whenboat)
}

@Suite("Track motion: curves, wave and ambient")
struct TrackAmbientTests {
    @Test func curvesStartAndEndInPlaceAndTheStepIsSymmetric() {
        for c in [TrackCurve.linear, .step, .accelerate, .easeInOut, .easeOut, .easeIn] {
            #expect(c(0) == 0)
            #expect(c(1) == 1)
        }
        #expect(abs(TrackCurve.step(0.5) - 0.5) < 0.001)
        #expect(TrackCurve.accelerate(0.5) < 0.35, "the sail-off accelerates")
    }

    /// Phase 0 is the v3 wave: trough 22 at 0, crest 14 at 100, periodic every 200.
    @Test func theWaveIsTheV3PathAndDriftsTowardThePier() {
        #expect(abs(TrackWave.y(units: 0) - 22) < 0.001)
        #expect(abs(TrackWave.y(units: 100) - 14) < 0.001)
        #expect(abs(TrackWave.y(units: 37) - TrackWave.y(units: 237)) < 0.0001)
        for u in stride(from: -400.0, through: 600, by: 7) { #expect((14...22).contains(TrackWave.y(units: u))) }
        // A phase of 50 units moves every feature 50 units toward the pier (rightward).
        let w = 358.0
        let shift = 50 * w / 390
        #expect(abs(TrackWave.y(x: 100 + shift, width: w, phase: 50) - TrackWave.y(x: 100, width: w, phase: 0)) < 0.0001)
    }

    /// One wavelength a minute once running; a settle slows it to a stop
    /// where it is over 1.2 s; the bob stays within ±1.5 pt.
    @Test func theAmbientEasesInRunsAWavelengthAMinuteAndSettlesInPlace() {
        var a = AmbientWave()
        #expect(a.phase(at: t0) == 0)
        #expect(a.k(at: t0) == 0)
        a.run(true, at: t0)
        #expect(a.k(at: t0) == 0, "eases in from still")
        #expect(abs(a.k(at: t0 + 0.6) - 0.25) < 1e-9, "ease-in: k = p²")
        #expect(abs(a.k(at: t0 + 1.2) - 1) < 1e-6)
        let p1 = a.phase(at: t0 + 10)
        let p2 = a.phase(at: t0 + 16)
        #expect(abs((p2 - p1) - 20) < 1e-6, "200 units per 60 s")
        var maxBob = 0.0
        for i in 0..<600 { maxBob = max(maxBob, abs(a.bob(at: t0 + Double(i) * 0.05, lag: 0))) }
        #expect(maxBob <= 1.5 + 1e-9 && maxBob > 1.4)

        a.run(false, at: t0 + 20)
        #expect(abs(a.k(at: t0 + 20) - 1) < 1e-9, "a settle starts at full strength")
        #expect(a.settleEnd(at: t0 + 20.5) == t0 + 21.2)
        let settled = a.phase(at: t0 + 21.2)
        #expect(a.phase(at: t0 + 90) == settled, "it stays at whatever phase it stopped at")
        #expect(a.bob(at: t0 + 30, lag: 0) == 0)
        #expect(settled != 0)
        #expect(!a.isMoving(at: t0 + 21.3))

        a.reset()
        #expect(a.phase(at: t0 + 100) == 0, "the Reduce Motion pose is phase 0")
    }

    /// Spec §7: every condition must hold to run; motion preferences give
    /// the still phase-0 pose; anything else settles where it is.
    @Test func theAmbientRunsOnlyWhenEveryConditionHolds() {
        let running = AmbientConditions(countdown: true, current: true, visible: true)
        #expect(running.mode == .run)
        var c = running
        c.countdown = false
        #expect(c.mode == .still, "rest (expired, unverified, coverage unknown): still")
        c = running
        c.current = false
        #expect(c.mode == .still, "the shown answer stalled past validUntil + 2 s")
        c = running
        c.visible = false
        #expect(c.mode == .still, "off screen, a sheet over it, the popover closed")
        c = running
        c.lowPower = true
        #expect(c.mode == .still)
        c = running
        c.hot = true
        #expect(c.mode == .still)
        for off in [
            AmbientConditions(countdown: true, current: true, visible: true, reduceMotion: true),
            AmbientConditions(countdown: true, current: true, visible: true, playAnimatedImages: false),
            AmbientConditions(countdown: true, current: true, visible: true, waveMotion: false),
            AmbientConditions(countdown: true, current: true, visible: true, frozen: true),
            AmbientConditions(countdown: false, current: false, visible: false, reduceMotion: true),
        ] {
            #expect(off.mode == .off)
        }
    }

    /// The lane is reserved by width and text size alone: one 15 pt line at
    /// the default size (48 pt), two when the glyph and the label can't fit.
    @Test func theLabelLaneDependsOnlyOnWidthAndTextSize() {
        let measure = { (size: CGFloat) in { (s: String) in TrackText.width(s, size: size) } }
        for w in [288.0, 308, 358, 398, 448] {
            #expect(TrackLane.lines(width: w, size: 12, labelWidth: measure(12)) == 1, "\(w)")
        }
        #expect(TrackLane.height(lines: 1, lineHeight: 15) == 48)
        // `Likely boarding` has no time since 2026-12-07: one line on a 320 pt phone even at the AX2 cap (22 pt).
        #expect(TrackLane.lines(width: 288, size: 22, labelWidth: measure(22)) == 1)
        // Past the cap's width (a larger size, a narrower foot) it takes two lines, never truncates.
        #expect(TrackLane.lines(width: 288, size: 30, labelWidth: measure(30)) == 2)
        #expect(TrackLane.lines(width: 448, size: 30, labelWidth: measure(30)) == 1)
    }
}

@Suite("Track motion: the scene")
struct TrackSceneTests {
    /// 4:48 PM, `Leave in 12 min`: the 5:20 is 22 track-minutes from the
    /// pier, 12 steps before its Leave now place (its bow at the buoy), solid, with the pier.
    @Test func leaveSoonDrawsTheBoatTwelveStepsBeforeTheBuoy() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        #expect(f.boats.count == 1)
        let boat = try #require(f.boats.first)
        #expect(abs(boat.x - x(22)) < 0.001)
        #expect(abs(boat.x - (leaveX - 12 * (leaveX - 42) / 50)) < 0.001)
        #expect(boat.outline == 0 && boat.later == 0 && boat.opacity == 1)
        #expect(f.buoys.count == 1)
        #expect(abs((f.buoys.first?.x ?? 0) - buoyX) < 0.001)
        #expect(f.pierOpacity == 1)
        #expect(f.reveal == 1, "no draw-on without a cold launch")
        // At phase 0 a boat at the berth would sit exactly in the v3 pose.
        #expect(abs(f.xDock - 286) < 0.001)
    }

    /// A minute later the boat steps one minute in 1.2 s on the step curve:
    /// halfway at 0.6 s, there at 1.2 s, never faded.
    @Test func aMinuteStepGlidesOverOnePointTwoSeconds() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        // 16:48:00.001 is `Leave in 11 min`: one step on the headline's grid.
        try apply(&scene, "07T16:48:00.001", at: t0 + 10)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.x.duration == 1.2 && g.x.curve == .step)
        #expect(abs(g.x.value(at: t0 + 10.6) - (x(22) + x(21)) / 2) < 0.01)
        #expect(abs(g.x.value(at: t0 + 11.2) - x(21)) < 0.001)
        #expect(g.opacity.value(at: t0 + 10.3) == 1)
        #expect(abs((scene.busyUntil(after: t0 + 10) ?? t0).timeIntervalSince(t0 + 11.2)) < 1e-6)
    }

    /// 5:00:00.001: the 5:20 turns into an outline (600 ms) and carries on one
    /// step, past the buoy; the 6:05 fades in where the timetable puts it
    /// (300 ms), never gliding in.
    @Test func theSwitchTurnsTheBoatIntoAnOutlineAndFadesTheNextInPlace() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:59:30", at: t0)
        let before = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(abs(before.x.to - (buoyX - 23)) < 0.001, "at Leave now its bow is at the buoy: never on top of it")
        #expect(abs((scene.buoys.first?.x.to ?? 0) - buoyX) < 0.001)
        try apply(&scene, "07T17:00:00.001", at: t0 + 30)
        let past = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(past.role == .pastLeave)
        #expect(past.outline.duration == 0.6 && past.outline.to == 1)
        #expect(abs(past.outline.value(at: t0 + 30.3) - 0.5) < 0.01)
        #expect(abs(past.x.to - x(9)) < 0.001, "one step past the buoy")
        #expect(past.x.to - buoyX >= 27, "side by side with the buoy, never on top of it")
        let next = try #require(glyph(scene, TrackDemo.sailing605))
        #expect(next.role == .primary)
        #expect(next.x.duration == 0, "it never travels in")
        #expect(abs(next.x.to - x(54)) < 0.001)
        #expect(next.opacity.value(at: t0 + 30) == 0)
        #expect(next.opacity.value(at: t0 + 30.3) == 1)
        let f = scene.frame(at: t0 + 31, ambient: AmbientWave())
        #expect(f.boats.map(\.outline) == [1, 0], "the outline behind, the one solid boat in front")
    }

    /// The sail-off, for a departed boat the track gives no linger window
    /// (the engine gives every usable one `TrackConstants.lingerMinutes`,
    /// spec §17.2, so this is the fallback; `TrackPlayTests` has the linger):
    /// it pulls away on the 2.4 s accelerating curve and fades out over its
    /// first 12 pt past the berth, so it never passes behind the dock.
    @Test func atDepartureTheBoatFadesOutInItsFirstTwelvePoints() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:00.001", at: t0)
        var (track, now) = try TrackDemo.track("07T17:20:00")
        track.departing = []
        scene.apply(
            TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat), width: width, style: .full,
            launch: false, at: t0 + 59)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.sailFrom == 286)
        #expect(g.x.to == width + 24 && g.x.curve == .accelerate && g.x.duration == 2.4)
        let gone = try #require(g.gone)
        #expect(abs(g.x.value(at: gone) - 298) < 0.05, "gone 12 pt past the berth")
        #expect(gone > t0 + 59.5 && gone < t0 + 60, "after about 0.7 s")
        func boat(_ t: Date) -> TrackFrame.Boat? {
            scene.frame(at: t, ambient: AmbientWave()).boats.first { $0.id.contains(TrackDemo.sailing520) }
        }
        #expect(boat(t0 + 59)?.opacity == 1)
        // Opacity = 1 − (distance past the berth / 12 pt), at every frame.
        for dt in [0.2, 0.4, 0.6] {
            let b = try #require(boat(t0 + 59 + dt))
            #expect(abs(b.opacity - (1 - (b.x - 286) / 12)) < 1e-9)
            #expect(b.x < 298 && b.opacity > 0)
        }
        // The dock starts at the bow + 3 (x 308): the boat's center never gets that far.
        #expect(boat(gone) == nil)
        #expect(scene.frame(at: gone, ambient: AmbientWave()).boats.count == 1, "only the 6:05 is left")
        #expect(scene.busyUntil(after: t0 + 59) == gone, "no frames are drawn for a boat that has gone")
        scene.prune(at: gone)
        #expect(glyph(scene, TrackDemo.sailing520) == nil)
    }

    /// Back from the background five minutes later: no replays. The boat
    /// that moved five steps cross-fades to its place (200 ms); one that
    /// departed meanwhile is simply gone.
    @Test func backFromTheBackgroundCrossFadesAndDropsWhatDeparted() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:15:00.001", at: t0)
        try apply(&scene, "07T17:25:00.001", at: t0 + 3)
        let next = try #require(glyph(scene, TrackDemo.sailing605))
        #expect(next.x.duration == 0 && abs(next.x.to - x(29)) < 0.001, "no glide over ten minutes")
        #expect(next.opacity.duration == 0.2)
        #expect(scene.glyphs.contains { $0.id.contains(TrackDemo.sailing605) && $0.id.contains("#") }, "the old place fades out")
        let gone = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(gone.gone == t0 + 3, "departed while away: no sail-off")
        #expect(scene.frame(at: t0 + 3, ambient: AmbientWave()).boats.allSatisfy { !$0.id.contains(TrackDemo.sailing520) })
    }

    /// Spec §1: x changes only in whole-minute steps or at departure. When
    /// the leave mark moves (a location estimate arrives or changes band, a
    /// timing edit) every boat's place is remapped with the same minutes:
    /// the boat cross-fades in place (a 200 ms ghost), it never glides.
    @Test func theSameMinutesOnANewLeaveMarkNeverGlide() throws {
        var scene = TrackScene()
        // 4:59:30, `Leave now`: the 5:20 is 10 minutes from the pier, its bow at the buoy.
        let (track, now) = try TrackDemo.track("07T16:59:30")
        func input(_ t: Track, _ at: Date) -> TrackFootInput {
            TrackFootInput(track: t, now: at, validUntil: nil, routeKey: "demo", variant: .whenboat)
        }
        scene.apply(input(track, now), width: width, style: .full, launch: false, at: t0)
        // A drive band arrives: the leave mark moves from 10 to 25 of the 60 minutes; the boat is still 10 from the pier.
        var moved = track
        moved.leaveMarkMinutes = 25
        moved.leaveMark = 1 - 25.0 / 60
        scene.apply(input(moved, now + 5), width: width, style: .full, launch: false, at: t0 + 5)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.minutes == 10)
        #expect(abs(g.x.to - x(10)) > 10, "its place moved (about 14 pt)")
        #expect(g.x.duration == 0, "no x tween")
        #expect(g.x.value(at: t0 + 5) == g.x.to, "it is there at once")
        #expect(g.opacity.duration == 0.2 && g.opacity.value(at: t0 + 5) == 0, "fading in in place")
        #expect(scene.glyphs.contains { $0.id.contains(TrackDemo.sailing520) && $0.id.contains("#") }, "the old place fades out")
        #expect(scene.buoys.last?.x.duration == 0.6, "the buoy is what moves (600 ms)")
        // The next minute on the new scale is an ordinary step again.
        var stepped = moved
        stepped.boats[0].minutesToDock = 9
        scene.apply(input(stepped, now + 60), width: width, style: .full, launch: false, at: t0 + 65)
        #expect(glyph(scene, TrackDemo.sailing520)?.x.duration == 1.2)
        // The rule itself: exactly one minute, on an unchanged scale.
        #expect(TrackScene.glides(from: 22, to: 21, rescaled: false))
        #expect(!TrackScene.glides(from: 22, to: 20, rescaled: false))
        #expect(!TrackScene.glides(from: 22, to: 22, rescaled: false))
        #expect(!TrackScene.glides(from: 22, to: 21, rescaled: true))
    }

    /// Spec §7, "Settle and resume": once the shown answer is no longer
    /// current (`validUntil + 2 s` passed with no new one) the foot draws as
    /// `rest`. At 5:12 the outlined 5:20 is at the pier under `5:20 likely
    /// boarding`: stale, the boats cross-fade (200 ms) to the v3 resting
    /// boat and the pier and buoy fade out; a fresh answer brings the track back.
    @Test func aStaleAnswerRestsWithNoPierNoBuoyAndTheRestingBoat() throws {
        var scene = TrackScene()
        let (track, now) = try TrackDemo.track("07T17:12:00")
        #expect(track.boarding != nil)
        let input = TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat)
        scene.apply(input, width: width, style: .full, launch: false, at: t0)
        let live = scene.frame(at: t0, ambient: AmbientWave())
        #expect(live.pierOpacity == 1 && live.buoys.count == 1 && live.boats.count == 2)

        scene.apply(input, width: width, style: .full, launch: false, stale: true, at: t0 + 62)
        #expect(!scene.isTrack)
        let fading = scene.frame(at: t0 + 62.1, ambient: AmbientWave())
        #expect(fading.pierOpacity > 0 && fading.pierOpacity < 1, "a 200 ms cross-fade")
        let rested = scene.frame(at: t0 + 62.3, ambient: AmbientWave())
        #expect(rested.pierOpacity == 0, "no pier")
        #expect(rested.buoys.isEmpty, "no buoy")
        #expect(rested.boats.map(\.id) == [TrackScene.restId], "only the resting boat")
        let boat = try #require(rested.boats.first)
        #expect(boat.x == 286 && boat.outline == 0 && boat.later == 0 && boat.opacity == 1, "the v3 boat at the berth")

        // A fresh answer: the track is back, cross-faded in, with nothing sailing off or gliding.
        let (fresh, later) = try TrackDemo.track("07T17:13:10")
        scene.apply(
            TrackFootInput(track: fresh, now: later, validUntil: nil, routeKey: "demo", variant: .whenboat), width: width, style: .full,
            launch: false, at: t0 + 70)
        #expect(scene.isTrack)
        let back = scene.frame(at: t0 + 70.3, ambient: AmbientWave())
        #expect(back.pierOpacity == 1 && back.buoys.count == 1 && back.boats.count == 2)
        #expect(scene.glyphs.allSatisfy { !$0.x.isActive(at: t0 + 70.1) }, "nothing glides back")
    }

    /// Reduce Motion: positions jump, the look changes at once, a departing
    /// boat is simply gone; with Prefer Cross-Fade Transitions, 200 ms fades.
    @Test func reduceMotionJumps() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:59:30", at: t0, style: .reduced(crossFade: false))
        try apply(&scene, "07T17:00:00.001", at: t0 + 30, style: .reduced(crossFade: false))
        #expect(scene.busyUntil(after: t0 + 30) == nil, "nothing animates")
        let past = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(past.x.duration == 0 && past.outline.value(at: t0 + 30) == 1)
        try apply(&scene, "07T17:20:00", at: t0 + 40, style: .reduced(crossFade: false))
        #expect(scene.frame(at: t0 + 40, ambient: AmbientWave()).boats.count == 1)

        var faded = TrackScene()
        try apply(&faded, "07T16:59:30", at: t0, style: .reduced(crossFade: true))
        try apply(&faded, "07T17:00:00.001", at: t0 + 30, style: .reduced(crossFade: true))
        let next = try #require(glyph(faded, TrackDemo.sailing605))
        #expect(next.opacity.duration == 0.2 && next.x.duration == 0)
    }

    /// A cold launch: the wave draws on (700 ms) and the boats, buoy and pier
    /// fade in where they are (400 ms from 300 ms); nothing glides in.
    @Test func aColdLaunchDrawsTheWaveOnAndFadesEverythingInPlace() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0, launch: true)
        #expect(scene.reveal.value(at: t0) == 0 && scene.reveal.value(at: t0 + 0.7) == 1)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.x.duration == 0)
        #expect(g.opacity.value(at: t0 + 0.3) == 0 && g.opacity.value(at: t0 + 0.7) == 1)
        #expect(scene.pier.value(at: t0 + 0.3) == 0 && scene.pier.value(at: t0 + 0.7) == 1)
        #expect(abs((scene.busyUntil(after: t0) ?? t0).timeIntervalSince(t0 + 0.7)) < 1e-6)
    }

    /// `rest` (expired, unverified, coverage unknown): the v3 resting boat at
    /// the berth, no pier, no buoy, no draw-on; from countdown, a 200 ms swap.
    @Test func restShowsTheV3RestingBoatAndNoMarkers() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        scene.apply(rest, width: width, style: .full, launch: false, at: t0 + 5)
        let f = scene.frame(at: t0 + 6, ambient: AmbientWave())
        #expect(f.pierOpacity == 0 && f.buoys.isEmpty)
        #expect(f.boats.count == 1 && abs((f.boats.first?.x ?? 0) - 286) < 0.001 && f.boats.first?.outline == 0)
        #expect(abs((f.boats.first?.top ?? 0) + 9) < 0.001, "the v3 pose at phase 0")
        #expect(!scene.isTrack)

        var launched = TrackScene()
        launched.apply(rest, width: width, style: .full, launch: true, at: t0)
        #expect(launched.busyUntil(after: t0) == nil, "in rest everything simply appears")
    }

    /// Last boat in port under `No more boats today` (browsing 10 + 5): it
    /// waits at the pier, with no buoy; at 8:10 it turns away in place and
    /// lingers (spec §17.2), never sailing off toward the pier.
    @Test func theLastBoatInPortWaitsAtThePierAndTurnsAway() throws {
        let route = ("sf-ferry-building", "alameda-seaplane")
        var scene = TrackScene()
        try apply(&scene, "07T20:05:00", at: t0, browse: route)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        #expect(f.buoys.isEmpty && f.pierOpacity == 1)
        #expect(f.boats.count == 1 && abs((f.boats.first?.x ?? 0) - 286) < 0.001 && f.boats.first?.outline == 1)
        try apply(&scene, "07T20:10:00", at: t0 + 300, browse: route)
        #expect(scene.glyphs.first?.x.to == 286 && scene.glyphs.first?.sailFrom == nil, "no sail-off")
        #expect(scene.glyphs.first?.gone == t0 + 300 + TrackPlayful.lingerTurn)
        #expect(scene.lingers.count == 1 && scene.lingers.first?.appear.duration == TrackPlayful.lingerTurn)
    }

    /// Woodstock, Tue 5:04 PM: one solid boat (the 5:26) and the 5:48 as a
    /// later-sailing mark; at the switch the mark cross-fades (300 ms) into
    /// the solid boat in place.
    @Test func woodstockDrawsOneSolidBoatAndALaterSailingMark() throws {
        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, shuttle: true)
        var f = scene.frame(at: t0, ambient: AmbientWave())
        #expect(f.boats.count == 2)
        #expect(f.boats.map(\.later) == [1, 0], "the later-sailing mark at the back, the solid boat in front")
        #expect(f.boats.filter { $0.later == 0 && $0.outline == 0 }.count == 1, "exactly one solid boat")
        try apply(&scene, "08T17:15:30", at: t0 + 10, shuttle: true)
        try apply(&scene, "08T17:16:00.001", at: t0 + 40, shuttle: true)
        let switched = try #require(glyph(scene, "-1748:"))
        #expect(switched.role == .primary)
        #expect(switched.later.duration == 0.3 && switched.later.to == 0, "the mark cross-fades into the boat")
        #expect(switched.x.duration == 1.2, "and takes its one step")
        f = scene.frame(at: t0 + 41, ambient: AmbientWave())
        #expect(f.boats.filter { $0.later == 0 && $0.outline == 0 }.count == 1, "still one solid boat")
    }
}
