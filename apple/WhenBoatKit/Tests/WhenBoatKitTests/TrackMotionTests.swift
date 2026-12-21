import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The answer panel's track on Apple, the stable rail
// (docs/design/track-continuum.md §4): the motion model that turns the
// engine's successive rails into minute steps, glides under the pier and
// fades in place, the ambient wave and bob, when the ambient may run, and the
// caption lane. Driven by the engine on the demo timetable (WhenBoat's
// evening commute, walk 15 + 5; Woodstock's shuttle, 8 + 2). The mode switch,
// the taps and the captions are in TrackContinuumViewTests.swift.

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

    /// The foot's input at `local` (the same day's demo timetable each time), as the app builds it.
    static func input(_ local: String, shuttle: Bool = false, browse: (String, String)? = nil) throws -> TrackFootInput {
        let s = try state(local, shuttle: shuttle, browse: browse)
        let now = try #require(WBTime.parse("2026-12-\(local)-08:00"))
        let track = s.track(now: now)
        let rail = s.rail(now: now, noun: shuttle ? .shuttle : .ferry)
        return TrackFootInput(
            rail: rail, boarding: track.boarding, panelSpoken: track.panelSpoken, buoyCaptions: Engine.buoyCaptionWidest(plan: s.plan),
            now: now, validUntil: nil, routeKey: browse.map { "\($0.0)>\($0.1)" } ?? "demo", variant: shuttle ? .woodstock : .whenboat)
    }

    static let sailing520 = "SEA-sf--1720"
    static let sailing605 = "SEA-sf--1805"
}

/// A 358 pt panel (a 390 pt phone): the berth at 305, the rail's start at 61.
let width = 358.0
let t0 = Date(timeIntervalSinceReferenceDate: 1_000_000)

func glyph(_ scene: TrackScene, _ id: String) -> TrackGlyph? {
    scene.glyphs.first { $0.id.contains(id) && !$0.id.contains("#") }
}

func apply(
    _ scene: inout TrackScene, _ local: String, at t: Date, style: TrackMotionStyle = .full, launch: Bool = false, shuttle: Bool = false,
    browse: (String, String)? = nil, width w: Double = width
) throws {
    scene.apply(try TrackDemo.input(local, shuttle: shuttle, browse: browse), width: w, style: style, launch: launch, at: t)
}

/// A rail in `rest` (expired, unverified, coverage unknown).
var rest: TrackFootInput {
    let rail = Rail(
        mode: .rest, windowMinutes: 60, typicalHeadwayMinutes: nil, buoyMinutes: nil, boats: [], marks: [], groupLabel: "",
        captionWidest: [], nextChange: nil)
    return TrackFootInput(rail: rail, now: t0, validUntil: nil, routeKey: "demo", variant: .whenboat)
}

@Suite("Track motion: curves, wave and ambient")
struct TrackAmbientTests {
    @Test func curvesStartAndEndInPlaceAndTheStepIsSymmetric() {
        for c in [TrackCurve.linear, .step, .accelerate, .easeInOut, .easeOut, .easeIn, .sine] {
            #expect(c(0) == 0)
            #expect(c(1) == 1)
        }
        #expect(abs(TrackCurve.step(0.5) - 0.5) < 0.001)
        #expect(TrackCurve.accelerate(0.5) < 0.35)
        // The buoy's slide is the sine the engine's crossing times invert (`continuumLookDelay`).
        for p in stride(from: 0.05, through: 0.95, by: 0.05) {
            #expect(abs(TrackCurve.sine(p) - (1 - cos(.pi * p)) / 2) < 1e-12)
            let y = TrackCurve.sine(p)
            let delay = try! #require(Engine.continuumLookDelay(fromX: 0, toX: 100, bow: 100 * y))
            #expect(abs(delay - max(0, 0.6 * p - 0.125)) < 1e-9, "\(p)")
        }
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

    /// The lane is reserved by width, text size and language alone, at the
    /// widest caption the plan can show: one 17 pt line at the default size
    /// at 358 pt (50 pt), more where a caption wraps; `Likely boarding`'s
    /// own rule still holds.
    @Test func theLaneIsReservedForTheWidestCaption() throws {
        let measure = { (size: CGFloat) in { (s: String) in TrackText.width(s, size: size) } }
        for w in [288.0, 308, 358, 398, 448] {
            #expect(TrackLane.labelLines(width: w, size: 12, labelWidth: measure(12)) == 1, "\(w)")
        }
        #expect(TrackLane.labelLines(width: 288, size: 22, labelWidth: measure(22)) == 1)
        #expect(TrackLane.labelLines(width: 288, size: 30, labelWidth: measure(30)) == 2)
        #expect(TrackLane.height(lines: 1, lineHeight: 17) == 50)
        let input = try TrackDemo.input("07T16:48:00")
        func lines(_ w: Double, _ size: CGFloat) -> Int {
            TrackLane.lines(width: w, captions: input.laneCaptions, labelLines: 1) { TrackText.lines($0, size: size, width: $1) }
        }
        #expect(lines(358, 13) == 1, "every English caption fits one line on a 390 pt phone")
        #expect(lines(288, 13) == 2, "the bus buoy caption wraps at 320 pt")
        #expect(lines(288, 24) >= 3, "and more at the AX2 cap")
        // The lane never depends on which caption shows, or on the clock: the same lines at every instant of the day.
        for stamp in ["07T16:30:00", "07T17:12:00", "07T17:21:00"] {
            let other = try TrackDemo.input(stamp)
            #expect(
                TrackLane.lines(width: 358, captions: other.laneCaptions, labelLines: 1) { TrackText.lines($0, size: 13, width: $1) }
                    == lines(358, 13), "\(stamp)")
        }
        // Centred under its glyph, clamped to the 16 pt inset.
        #expect(TrackLane.captionX(centre: 200, captionWidth: 100, width: 358) == 150)
        #expect(TrackLane.captionX(centre: 20, captionWidth: 100, width: 358) == 16)
        #expect(TrackLane.captionX(centre: 350, captionWidth: 100, width: 358) == 242)
    }
}

@Suite("Track motion: the scene")
struct TrackSceneTests {
    /// 4:48 PM, `Leave here in 12 min`: every boat where the engine's layout puts
    /// it, the 5:20 solid, the later ones outlined, the buoy and the pier.
    @Test func everyBoatIsWhereTheLayoutPutsIt() throws {
        let input = try TrackDemo.input("07T16:48:00")
        var scene = TrackScene()
        scene.apply(input, width: width, style: .full, launch: false, at: t0)
        let layout = Engine.continuumLayout(input.rail, width: width)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let drawn = zip(input.rail.boats, layout.glyphs).filter { $0.1.drawn }
        #expect(drawn.count >= 2)
        #expect(f.boats.count == drawn.count)
        for (boat, g) in drawn {
            let b = try #require(f.boats.first { $0.sailingId == boat.sailingId })
            #expect(abs(b.x - g.x) < 1e-9 || abs(b.beadX - g.x) < 1e-9, "\(boat.sailingId)")
            #expect(b.weight(GlyphShape.of(g.look, variant: .whenboat)) == 1)
            #expect(b.layer == TrackLayer.of(boat.role))
        }
        #expect(f.buoys.first?.x == layout.buoyX)
        #expect(f.pierOpacity == 1 && f.bow == width - 53)
        let primary = try #require(f.boats.first { $0.sailingId?.contains(TrackDemo.sailing520) == true })
        #expect(primary.weight(.solid) == 1 && primary.layer == .primary)
    }

    /// A minute step: the boats glide one minute's rail toward the pier over
    /// 1.2 s; the buoy stays still.
    @Test func aMinuteStepGlidesOverOnePointTwoSeconds() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00.001", at: t0)
        let from = try #require(glyph(scene, TrackDemo.sailing520)).bow.to
        let buoy = try #require(scene.buoys.first).x.to
        try apply(&scene, "07T16:49:00.001", at: t0 + 60)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.bow.duration == TrackTiming.stepGlide && g.bow.curve == .step && g.bow.start == t0 + 60)
        #expect(abs(g.bow.from - from) < 1e-9 && g.bow.to > from)
        let window = Double(try TrackDemo.input("07T16:49:00.001").rail.windowMinutes)
        #expect(abs((g.bow.to - from) - 244.0 / window) < 1e-9, "one minute of the rail at 358 pt")
        #expect(scene.buoys.count == 1 && scene.buoys[0].x.to == buoy && scene.buoys[0].x.duration == 0)
        #expect(scene.busyUntil(after: t0 + 60) == t0 + 61.2)
    }

    /// 5:00:01, the leave-by passes: the 5:20 turns dashed and the 6:05 solid
    /// together, a 600 ms cross-fade in place. Nothing moves for it.
    @Test func theLeaveByPassingCrossFadesTheLooksInPlace() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:59:59", at: t0)
        let before = scene.glyphs.map { ($0.id, $0.bow.to) }
        try apply(&scene, "07T17:00:00.001", at: t0 + 1.1)
        let old = try #require(glyph(scene, TrackDemo.sailing520))
        let new = try #require(glyph(scene, TrackDemo.sailing605))
        #expect(old.shape == .dashed && old.layer == .pastLeave)
        #expect(new.shape == .solid && new.layer == .primary)
        for g in [old, new] {
            for w in g.weights where w.duration > 0 {
                #expect(w.duration == TrackTiming.roleFade && w.start == t0 + 1.1)
            }
        }
        for (id, bow) in before {
            let g = try #require(scene.glyphs.first { $0.id == id })
            #expect(abs(g.bow.to - bow) < 3, "\(id): at most a minute's step, never a jump")
        }
    }

    /// The 5:20 departs at 5:20:00: it glides on past the berth, under the
    /// pier (1.2 s), dimming to 55 %; a minute on it is at 32 %; it drifts
    /// 10 pt over its 2 minutes on the injected clock; then it fades out.
    /// It never sails back across the water.
    @Test func aDepartedBoatGlidesUnderThePierThenFades() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:19:59", at: t0)
        let berth = width - 53
        try apply(&scene, "07T17:20:00", at: t0 + 1)
        var g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.role == .departed && g.layer == .departed && g.shape == .dashed)
        #expect(g.bow.to == berth + 42 && g.bow.duration == TrackTiming.stepGlide && g.bow.from <= berth + 0.001)
        #expect(g.opacity.to == 0.55 && g.opacity.duration == TrackTiming.stepGlide)
        let now = try playInstant("07T17:21:00")
        let f = scene.frame(at: t0 + 30, ambient: AmbientWave(), now: now)
        let b = try #require(f.boats.first { $0.sailingId?.contains(TrackDemo.sailing520) == true })
        #expect(abs(b.x - (berth + 42 + 5 - 19)) < 1e-9, "half its 10 pt drift a minute in")
        #expect(scene.isDrifting(now: now))

        try apply(&scene, "07T17:21:00", at: t0 + 61)
        g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.opacity.to == 0.32)
        try apply(&scene, "07T17:22:00", at: t0 + 121)
        g = try #require(scene.glyphs.first { $0.id.contains(TrackDemo.sailing520) })
        #expect(g.gone == t0 + 121 + TrackTiming.goneFade && g.opacity.to == 0)
        #expect(scene.frame(at: t0 + 122, ambient: AmbientWave()).boats.allSatisfy { $0.sailingId?.contains(TrackDemo.sailing520) != true })
    }

    /// Back from the background, minutes later: everything cross-fades to its
    /// place (200 ms ghosts); nothing glides across the rail.
    @Test func backFromTheBackgroundCrossFadesInPlace() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:30:00", at: t0)
        try apply(&scene, "07T16:48:00", at: t0 + 5)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.bow.duration == 0, "no glide")
        #expect(g.opacity.from == 0 && g.opacity.duration == TrackTiming.planFade)
        #expect(scene.glyphs.contains { $0.id.hasPrefix(g.id + "#") && $0.gone == t0 + 5.2 }, "the old place fades out")
    }

    /// The shown answer stalled (`validUntil + 2 s` passed with no new one):
    /// the foot rests, no pier and no buoy, the v3 resting boat at the berth.
    @Test func aStaleAnswerRestsWithTheRestingBoat() throws {
        var scene = TrackScene()
        let input = try TrackDemo.input("07T16:48:00")
        scene.apply(input, width: width, style: .full, launch: false, at: t0)
        scene.apply(input, width: width, style: .full, launch: false, stale: true, at: t0 + 10)
        #expect(!scene.isTrack)
        let f = scene.frame(at: t0 + 11, ambient: AmbientWave())
        #expect(f.pierOpacity == 0 && f.buoys.isEmpty)
        #expect(f.boats.count == 1 && f.boats[0].sailingId == nil && f.boats[0].weight(.solid) == 1)
        #expect(abs(f.boats[0].x - (width - 72)) < 1e-9)
        #expect(scene.targets(in: f).isEmpty, "nothing to tap")
    }

    /// Reduce Motion: a minute step jumps; the leave-by's looks cross-fade over 200 ms.
    @Test func reduceMotionJumpsAndCrossFades() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:59:00.001", at: t0, style: .reduced)
        try apply(&scene, "07T17:00:00.001", at: t0 + 60, style: .reduced)
        let g = try #require(glyph(scene, TrackDemo.sailing520))
        #expect(g.bow.duration == 0)
        #expect(g.weights.allSatisfy { $0.duration == 0 || $0.duration == TrackTiming.reducedFade })
        #expect(g.weights[GlyphShape.dashed.rawValue].to == 1)
    }

    /// A cold launch draws the wave on (700 ms) and fades everything in where it is.
    @Test func aColdLaunchDrawsTheWaveOnAndFadesEverythingInPlace() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0, launch: true)
        #expect(scene.reveal.value(at: t0) == 0 && scene.reveal.value(at: t0 + 0.7) == 1)
        for g in scene.glyphs { #expect(g.bow.duration == 0 && g.opacity.value(at: t0 + 0.3) == 0 && g.opacity.value(at: t0 + 0.7) == 1) }
        #expect(scene.buoys.first?.opacity.value(at: t0 + 0.7) == 1)
    }

    /// Woodstock: the lit boat is the one solid (yellow) boat, later ones the
    /// 70 % later-sailing mark, and its captions name the shuttle.
    @Test func woodstockDrawsOneSolidBoatAndLaterSailingMarks() throws {
        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, style: .snap, shuttle: true)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        #expect(f.boats.filter { $0.weight(.solid) == 1 }.count == 1)
        #expect(f.boats.contains { $0.weight(.later) == 1 })
        #expect(!f.boats.contains { $0.weight(.outline) > 0 }, "never WhenBoat's outline")
        let input = try TrackDemo.input("08T17:04:00", shuttle: true)
        #expect(input.rail.marks.first?.title.hasSuffix("shuttle") == true)
    }
}
