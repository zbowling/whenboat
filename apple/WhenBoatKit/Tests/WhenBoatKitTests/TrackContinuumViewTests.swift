import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The stable rail on Apple (docs/design/track-continuum.md §4 to §6): a mode
// switch slides only the buoy, the looks change as it crosses them and the
// light hops in one beat; the view timings are the fixtures'
// (service/fixtures/track/continuum.json `motion`); a tap or a resting
// pointer finds the nearest glyph within 36 pt and ties the engine's caption
// to it; every drawn glyph is an element in the engine's order. Driven by
// the fixtures' four modes at 4:48 (`ContinuumFixture`) and the demo
// timetable (`TrackDemo`).

/// The foot's input for a continuum fixture case, as the app builds it.
func continuumInput(_ id: String, style: ClockStyle = .h12) throws -> TrackFootInput {
    let c = ContinuumFixture.byId(id)
    let (_, rail) = try ContinuumFixture.run(c, style)
    let plan = Fixtures.decode(Plan.self, c["plan"]!)
    return TrackFootInput(
        rail: rail, buoyCaptions: Engine.buoyCaptionWidest(plan: plan), now: try #require(Fixtures.date(c["now"])), validUntil: nil,
        routeKey: "fixture", variant: c["noun"] as? String == "shuttle" ? .woodstock : .whenboat)
}

@Suite("Track continuum: the view rules the three panels share")
struct TrackContinuumTimingTests {
    nonisolated(unsafe) static let motion = ContinuumFixture.doc["motion"] as! [String: Any]
    static func number(_ key: String) -> Double { (motion[key] as! NSNumber).doubleValue }

    @Test func theTimingsAreTheFixtures() {
        #expect(TrackTiming.buoySlide == Self.number("BUOY_SLIDE_SECONDS"))
        #expect(TrackTiming.lookFade == Self.number("LOOK_FADE_SECONDS"))
        #expect(TrackTiming.lookLead == Self.number("LOOK_LEAD_SECONDS"))
        #expect(ContinuumConstants.slideMinPoints == Self.number("SLIDE_MIN_POINTS"))
        #expect(TrackTiming.reducedFade == Self.number("REDUCED_FADE_SECONDS"))
        #expect(TrackTiming.roleFade == Self.number("ROLE_FADE_SECONDS"))
        #expect(TrackTiming.stepGlide == Self.number("STEP_GLIDE_SECONDS"))
        #expect(TrackTiming.departedDrift == Self.number("DEPARTED_DRIFT_POINTS"))
        #expect(TrackTiming.enterFade == Self.number("ENTER_FADE_SECONDS"))
        #expect(TrackTiming.planFade == Self.number("PLAN_FADE_SECONDS"))
        #expect(TrackTiming.caption == Self.number("CAPTION_SECONDS"))
        #expect(TrackTiming.captionFade == Self.number("CAPTION_FADE_SECONDS"))
        #expect(TrackTiming.captionReword == Self.number("CAPTION_REWORD_SECONDS"))
        #expect(TrackTiming.captionRewordFrom == Self.number("CAPTION_REWORD_FROM"))
        #expect(TrackTiming.hover == Self.number("HOVER_SECONDS"))
        #expect(TrackTiming.tapReach == Self.number("TAP_REACH_POINTS"))
        #expect(TrackLane.captionInset == Self.number("CAPTION_INSET_POINTS"))
        #expect(TrackTiming.buoyHalo == Self.number("BUOY_HALO_POINTS"))
        #expect(TrackTiming.rowEcho == Self.number("ROW_ECHO_OPACITY"))
        #expect(TrackScene.drawOrder.map(\.rawValue) == Self.motion["drawOrder"] as! [String])
    }

    /// The look delays and light hops the panels time their crossings with.
    @Test func theCrossingsAreTheFixtures() throws {
        for d in Self.motion["lookDelays"] as! [[String: Any]] {
            let got = Engine.continuumLookDelay(
                fromX: (d["fromX"] as! NSNumber).doubleValue, toX: (d["toX"] as! NSNumber).doubleValue,
                bow: (d["bow"] as! NSNumber).doubleValue)
            let want = (d["expect"] as? NSNumber)?.doubleValue
            #expect((got == nil) == (want == nil), "\(d["id"]!)")
            if let got, let want { #expect(abs(got - want) < 0.00005, "\(d["id"]!)") }
        }
    }
}

@Suite("Track continuum: a mode switch moves only the buoy")
struct TrackModeSwitchTests {
    static let modes = ["drive-0448", "walk-0448", "bike-0448", "bus-0448"]

    /// Every pair of the four ways of getting there at 4:48, at every panel
    /// width: no boat appears, vanishes or moves (its bow keeps its place and
    /// gets no tween, no ghost is made, its opacity is untouched); only the
    /// buoy slides (600 ms, sine) and the looks change.
    @Test(arguments: [288.0, 308, 358, 398, 448])
    func noBoatMovesOnAModeSwitch(panel: Double) throws {
        for a in Self.modes {
            for b in Self.modes where a != b {
                var scene = TrackScene()
                scene.apply(try continuumInput(a), width: panel, style: .full, launch: false, at: t0)
                let before = scene.glyphs
                let buoy = try #require(scene.buoys.first).x.to
                let next = try continuumInput(b)
                scene.apply(next, width: panel, style: .full, launch: false, at: t0 + 10)
                #expect(scene.glyphs.count == before.count, "\(a) → \(b) at \(panel): no glyph comes or goes")
                #expect(!scene.glyphs.contains { $0.id.contains("#") }, "no ghost")
                for g in before {
                    let now = try #require(scene.glyphs.first { $0.id == g.id }, "\(g.id)")
                    #expect(now.bow == g.bow, "\(a) → \(b) at \(panel): \(g.id) doesn't move")
                    #expect(now.opacity == g.opacity, "\(a) → \(b): \(g.id)'s opacity")
                    #expect(now.gone == nil)
                }
                let to = try #require(Engine.continuumLayout(next.rail, width: panel).buoyX)
                let slid = try #require(scene.buoys.last)
                #expect(scene.buoys.count == 1)
                if abs(to - buoy) > 0.01 {
                    #expect(slid.x.to == to && slid.x.duration == TrackTiming.buoySlide && slid.x.curve == .sine && slid.x.from == buoy)
                } else {
                    #expect(slid.x.duration == 0)
                }
                #expect(slid.opacity.duration == 0, "the buoy never blinks on a switch")
            }
        }
    }

    /// The fixtures' sweeps (`invariance.sweeps`): at many instants across the
    /// day, every ordered pair of plans, at three widths. A mode switch never
    /// moves a boat: no glyph gets a bow tween, a ghost, a fade or a new
    /// opacity, and none comes or goes, except the boat lit before or after
    /// the switch (its hull may stand where crowding draws a bead, on the
    /// same bow; or, parked, at the window's edge instead of the bead at the
    /// rail's start, which cross-fades). Zero tolerance.
    @Test(arguments: ((ContinuumFixture.doc["invariance"] as! [String: Any])["sweeps"] as! [[String: Any]]).map { $0["id"] as! String })
    func noBoatMovesOnAModeSwitchAtAnyInstant(_ id: String) throws {
        let sweeps = (ContinuumFixture.doc["invariance"] as! [String: Any])["sweeps"] as! [[String: Any]]
        let sw = try #require(sweeps.first { $0["id"] as! String == id })
        let board = Fixtures.decode(DepartureBoard.self, sw["board"]!)
        let plans = (sw["plans"] as! [Any]).map { Fixtures.decode(Plan.self, $0) }
        let zone = sw["deviceTimeZone"] as! String
        let noun = L10n.noun(sw["noun"] as! String)
        let slowest = sw["slowestMinutes"] as? Int
        let from = try #require(Fixtures.date(sw["from"]))
        let to = try #require(Fixtures.date(sw["to"]))
        // Every third instant of the engine sweep (still every second of the minute, 111 s apart).
        let step = 3 * (sw["stepSeconds"] as! NSNumber).doubleValue
        let variant: TrackVariant = noun == .shuttle ? .woodstock : .whenboat
        var failures: [String] = []
        var switches = 0
        var now = from
        while now < to {
            let inputs = plans.map { plan in
                TrackFootInput(
                    rail: Engine.continuum(
                        answer: Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: zone, style: .h12), board: board,
                        plan: plan, now: now, style: .h12, noun: noun, slowestMinutes: slowest),
                    buoyCaptions: Engine.buoyCaptionWidest(plan: plan), now: now, validUntil: nil, routeKey: "sweep", variant: variant)
            }
            for width in [288.0, 358, 448] {
                for a in inputs.indices {
                    for b in inputs.indices where b != a {
                        switches += 1
                        var scene = TrackScene()
                        scene.apply(inputs[a], width: width, style: .full, launch: false, at: t0)
                        let before = scene.glyphs
                        scene.apply(inputs[b], width: width, style: .full, launch: false, at: t0 + 10)
                        let lit = Set(
                            [inputs[a].rail, inputs[b].rail].compactMap { r in r.boats.first { $0.role == .primary }?.sailingId })
                        let place = "\(id) \(now) \(width) \(a) → \(b)"
                        for g in scene.glyphs where g.id.contains("#") {
                            if !lit.contains(String(g.id.prefix { $0 != "#" })) { failures.append("\(place): a ghost of \(g.id)") }
                        }
                        for g in before {
                            guard let sid = g.sailingId, !lit.contains(sid) else { continue }
                            guard let after = scene.glyphs.first(where: { $0.id == g.id }), after.gone == nil else {
                                failures.append("\(place): \(sid) went")
                                continue
                            }
                            if after.bow != g.bow || after.opacity != g.opacity { failures.append("\(place): \(sid) moved") }
                        }
                        let ids = Set(before.map(\.id))
                        for g in scene.glyphs where !ids.contains(g.id) && !g.id.contains("#") {
                            if let sid = g.sailingId, !lit.contains(sid) { failures.append("\(place): \(sid) came") }
                        }
                    }
                }
            }
            now = now.addingTimeInterval(step)
        }
        #expect(switches > 1000)
        #expect(failures.isEmpty, "\(failures.count) differences, first: \(failures.prefix(5))")
    }

    /// Drive → Walk at 358 pt (the fixtures' worked case): the buoy slides
    /// from 292.7 to 254.07 and crosses the 5:20, which goes dashed as it is
    /// crossed; the light hops to the 6:05 in the same beat (0.3176 s in),
    /// each look over 250 ms. Walk → Drive hops at 0.0324 s.
    @Test func theLightHopsInOneBeat() throws {
        let drive = try continuumInput("drive-0448")
        let walk = try continuumInput("walk-0448")
        let s520 = try #require(drive.rail.boats.first { $0.role == .primary }).sailingId
        let s605 = try #require(walk.rail.boats.first { $0.role == .primary }).sailingId
        for (from, to, hop, start) in [(drive, walk, 0.3176, 292.7), (walk, drive, 0.0324, 254.07)] {
            var scene = TrackScene()
            scene.apply(from, width: 358, style: .full, launch: false, at: t0)
            scene.apply(to, width: 358, style: .full, launch: false, at: t0 + 10)
            let slide = try #require(scene.slide)
            #expect(abs(slide.from - start) < 0.01)
            for id in [s520, s605] {
                let g = try #require(scene.glyphs.first { $0.sailingId == id })
                let changing = g.weights.filter { $0.duration > 0 }
                #expect(!changing.isEmpty, "\(id) changes its look")
                for w in changing {
                    #expect(abs(w.start.timeIntervalSince(t0 + 10) - hop) < 0.00005, "\(id): \(w.start.timeIntervalSince(t0 + 10))")
                    #expect(w.duration == TrackTiming.lookFade)
                }
            }
        }
    }

    /// Reduce Motion: the buoy fades in at its new place (200 ms) and the
    /// looks cross-fade together over 200 ms; still no boat moves.
    @Test func underReduceMotionTheBuoyFadesInAtItsNewPlace() throws {
        var scene = TrackScene()
        scene.apply(try continuumInput("drive-0448"), width: 358, style: .reduced, launch: false, at: t0)
        let before = scene.glyphs.map(\.bow.to)
        scene.apply(try continuumInput("walk-0448"), width: 358, style: .reduced, launch: false, at: t0 + 10)
        let buoy = try #require(scene.buoys.last)
        #expect(buoy.x.duration == 0 && abs(buoy.x.to - 254.07) < 0.01)
        #expect(buoy.opacity.from == 0 && buoy.opacity.duration == TrackTiming.reducedFade && buoy.opacity.start == t0 + 10)
        #expect(scene.glyphs.map(\.bow.to) == before)
        for g in scene.glyphs {
            for w in g.weights where w.duration > 0 { #expect(w.duration == TrackTiming.reducedFade && w.start == t0 + 10) }
        }
    }

    /// Editing the plan (a new window) is no mode switch: the whole rail
    /// cross-fades over 200 ms, as a route flip does.
    @Test func aPlanChangeCrossFadesTheWholeRail() throws {
        var scene = TrackScene()
        let drive = try continuumInput("drive-0448")
        scene.apply(drive, width: 358, style: .full, launch: false, at: t0)
        var wider = drive
        wider.rail.windowMinutes = 150
        scene.apply(wider, width: 358, style: .full, launch: false, at: t0 + 10)
        #expect(scene.buoys.count == 2 && scene.buoys[0].gone == t0 + 10.2)
        #expect(scene.glyphs.allSatisfy { $0.gone == t0 + 10.2 || $0.id.contains("#") || $0.opacity.duration == TrackTiming.planFade })
    }
}

@Suite("Track continuum: taps, captions and elements")
struct TrackCaptionTests {
    /// A tap goes to the nearest glyph along the rail within 36 pt, whatever
    /// its height; farther is open water. Every drawn glyph is a target:
    /// beads, the boat past your leave time under the buoy, the departed
    /// boat under the pier, and the buoy.
    @Test func aTapGoesToTheNearestGlyphWithin36Points() throws {
        var scene = TrackScene()
        scene.apply(try continuumInput("walk-0448"), width: 358, style: .full, launch: false, at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let targets = scene.targets(in: f)
        #expect(targets.contains { $0.target == .buoy })
        for (target, x) in targets {
            #expect(scene.nearest(x: x, in: f) == target, "\(target)")
            #expect(scene.place(of: target).map { abs($0 - x) < 0.01 } == true, "\(target) rests where it is drawn")
        }
        let xs = targets.map(\.x).sorted()
        // Open water: farther than 36 pt from every glyph.
        if let gap = zip(xs, xs.dropFirst()).first(where: { $1 - $0 > 80 }) {
            #expect(scene.nearest(x: (gap.0 + gap.1) / 2, in: f) == nil)
        }
        #expect(scene.nearest(x: xs[0] - 36.5, in: f) == nil)
        #expect(scene.nearest(x: xs[0] - 35.5, in: f) != nil)

        // The departed boat under the pier is a target too (no longer only a look).
        var departed = TrackScene()
        departed.apply(try continuumInput("drive-departed-0436"), width: 358, style: .full, launch: false, at: t0)
        let d = departed.frame(at: t0, ambient: AmbientWave())
        let gone = try #require(d.boats.first { $0.layer == .departed })
        #expect(departed.nearest(x: gone.x, in: d) == .boat(try #require(gone.sailingId)))
        let caption = try continuumInput("drive-departed-0436").rail.marks.first { $0.id == gone.sailingId }
        #expect(caption?.status == "departed")
    }

    /// The caption's tie hangs from its glyph to the lane, fades in and out
    /// over 200 ms, follows the glyph, and goes when the glyph leaves the rail.
    @Test func theTieFollowsItsGlyph() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00.001", at: t0)
        let target = TrackTapTarget.boat(try #require(glyph(scene, TrackDemo.sailing520)?.sailingId))
        scene.tie(target, at: t0, fade: TrackTiming.captionFade)
        #expect(scene.frame(at: t0, ambient: AmbientWave()).tie == nil, "it fades in")
        let f = scene.frame(at: t0 + 0.2, ambient: AmbientWave())
        let tie = try #require(f.tie)
        let boat = try #require(f.boats.first { $0.sailingId?.contains(TrackDemo.sailing520) == true })
        #expect(tie.opacity == 1 && tie.x == boat.x && tie.y < TrackLane.labelTop)
        try apply(&scene, "07T16:49:00.001", at: t0 + 60)
        let mid = scene.frame(at: t0 + 60.6, ambient: AmbientWave())
        #expect(mid.tie?.x == mid.boats.first { $0.sailingId?.contains(TrackDemo.sailing520) == true }?.x, "it rides the step")
        scene.tie(.buoy, at: t0 + 62, fade: TrackTiming.captionFade)
        #expect(scene.frame(at: t0 + 62, ambient: AmbientWave()).tie?.x == scene.frame(at: t0 + 62, ambient: AmbientWave()).buoys.first?.x)
        scene.tie(nil, at: t0 + 63, fade: TrackTiming.captionFade)
        #expect(scene.frame(at: t0 + 63.1, ambient: AmbientWave()).tie != nil)
        #expect(scene.frame(at: t0 + 63.2, ambient: AmbientWave()).tie == nil)
    }

    /// The engine's words for every element, in its order: departure order
    /// with the buoy right after the boat the number is for; a caption is
    /// the title in bold `ink` and ` · ` and the status in `ink2`.
    @Test func everyDrawnGlyphHasTheEnginesWordsInTheEnginesOrder() throws {
        let input = try continuumInput("drive-0448")
        var scene = TrackScene()
        scene.apply(input, width: 358, style: .snap, launch: false, at: t0)
        let shown = input.rail.marks.filter { scene.place(of: TrackTapTarget(markId: $0.id)) != nil }
        #expect(shown.map(\.id).firstIndex(of: "buoy") == 1, "the buoy after the 5:20")
        #expect(shown.first?.spoken == "5:20 PM ferry. Your boat. Leave by 5:01 PM.")
        #expect(input.rail.groupLabel == "Today's boats on the timetable. Their places aren't tracked.")
        let text = TrackText.attributed("5:20 ferry", "your boat · leave by 5:01", size: 13)
        #expect(String(text.characters) == "5:20 ferry · your boat · leave by 5:01")
    }

    /// A tap wobbles the glyph for 2 s (the §17.1 numbers) and never moves
    /// it along the rail.
    @Test func aTapWobblesButNeverMovesTheGlyph() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        let id = try #require(glyph(scene, TrackDemo.sailing520)?.sailingId)
        let before = scene.frame(at: t0 + 0.5, ambient: AmbientWave())
        scene.wobble(.boat(id), at: t0)
        let during = scene.frame(at: t0 + 0.5, ambient: AmbientWave())
        let a = try #require(before.boats.first { $0.sailingId == id })
        let b = try #require(during.boats.first { $0.sailingId == id })
        #expect(a.x == b.x && a.tilt != b.tilt)
        #expect(scene.busyUntil(after: t0) == t0 + TrackPlayful.tapSeconds)
        scene.wobble(.buoy, at: t0)
        #expect(scene.buoys[0].wobble != nil)
    }
}
