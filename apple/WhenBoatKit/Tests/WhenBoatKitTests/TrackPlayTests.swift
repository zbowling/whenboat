import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// Playful touches on the track (motion spec §17,
// docs/design/studies/motion/spec-draft.md): a tap on a boat or the buoy
// wobbles it for two seconds, the splash follows the rider's sound setting,
// and a boat that has left lingers as a mirrored outline, then is gone. The
// demo helpers (`TrackDemo`, `apply`, `width`, `t0`, `rest`) are in
// TrackMotionTests.swift.

/// The ambient at full strength (well past its 1.2 s ease-in at `t0`).
var playAmbient: AmbientWave {
    var a = AmbientWave()
    a.run(true, at: t0 - 100)
    return a
}

func playInstant(_ local: String) throws -> Date { try #require(WBTime.parse("2026-12-\(local)-08:00")) }

/// A scene the tests tap (a reference, so a tap can sit inside `#expect`).
final class Tapped {
    var scene: TrackScene
    init(_ scene: TrackScene) { self.scene = scene }
    func tap(_ p: CGPoint, at t: Date = t0, ambient: AmbientWave = AmbientWave(), style: TrackMotionStyle = .full) -> TrackTapTarget? {
        scene.tap(at: p, at: t, ambient: ambient, style: style)
    }
}

/// True when a tap landed on the boat whose sailing id holds `id` (the demo's ids carry their day).
func onBoat(_ target: TrackTapTarget?, _ id: String) -> Bool {
    if case .boat(let sailing)? = target { return sailing.contains(id) }
    return false
}

/// The app's gate, likewise.
final class Gate {
    var gate = SplashGate()
    func play(at t: ContinuousClock.Instant, sound: ReminderSound, surface: SplashGate.Surface = .screen) -> Bool {
        gate.play(at: t, sound: sound, surface: surface)
    }
}

@Suite("Track play: the tap")
struct TrackTapTests {
    nonisolated(unsafe) static let playful =
        (Fixtures.json("track/cases.json")["motion"] as! [String: Any])["playful"] as! [String: Any]

    static func number(_ key: String) -> Double { (playful[key] as! NSNumber).doubleValue }

    @Test func theNumbersAreTheFixtures() {
        #expect(TrackPlayful.tapBobRate == Self.number("TAP_BOB_RATE"))
        #expect(TrackPlayful.tapRockDegrees == Self.number("TAP_ROCK_DEGREES"))
        #expect(TrackPlayful.tapRockPeriod == Self.number("TAP_ROCK_PERIOD_SECONDS"))
        #expect(TrackPlayful.tapHold == Self.number("TAP_HOLD_SECONDS"))
        #expect(TrackPlayful.tapEase == Self.number("TAP_EASE_SECONDS"))
        #expect(TrackPlayful.tapTarget == Self.number("TAP_TARGET_POINTS"))
        #expect(TrackPlayful.splashMinInterval == Self.number("SPLASH_MIN_INTERVAL_SECONDS"))
        #expect(TrackPlayful.splashGain == Self.number("SPLASH_GAIN"))
        #expect(TrackPlayful.splashAlertQuiet == Self.number("SPLASH_ALERT_QUIET_SECONDS"))
        #expect(TrackPlayful.lingerTurn == Self.number("LINGER_TURN_SECONDS"))
        #expect(TrackPlayful.lingerDrift == Self.number("LINGER_DRIFT_POINTS"))
        #expect(TrackPlayful.lingerFade == Self.number("LINGER_FADE_SECONDS"))
        #expect(TrackPlayful.tapAttack == Self.number("TAP_ATTACK_SECONDS"))
        #expect(TrackPlayful.lingerDriftSeconds == Self.number("LINGER_DRIFT_SECONDS"))
        #expect(TrackPlayful.lingerOpacity == Self.number("LINGER_OPACITY"))
        #expect(TrackPlayful.lingerHiddenFade == Self.number("LINGER_HIDDEN_FADE_SECONDS"))
        #expect(TrackPlayful.tapSeconds == 2)
        let constants = Fixtures.json("track/cases.json")["constants"] as! [String: Any]
        #expect(TrackConstants.lingerMinutes == (constants["TRACK_LINGER_MINUTES"] as! NSNumber).intValue)
    }

    /// The fixtures' hand-worked poses: how far out and how dim, by the seconds since it left.
    @Test func theLingerPosesAreTheFixtures() throws {
        let poses = try #require(Self.playful["lingerPoses"] as? [[String: Any]])
        #expect(poses.count >= 7)
        let departed = Date(timeIntervalSince1970: 1_800_000_000)
        let l = TrackLinger(
            sailingId: "a", departedAt: departed, lingerUntil: departed.addingTimeInterval(Double(TrackConstants.lingerMinutes) * 60),
            from: 286, maxDrift: TrackPlayful.lingerDrift, standing: false, appear: Tween(1), gone: nil)
        for p in poses {
            let s = (p["seconds"] as! NSNumber).doubleValue
            let pose = try #require(l.pose(now: departed.addingTimeInterval(s)))
            #expect(abs((286 - pose.x) - (p["out"] as! NSNumber).doubleValue) < 0.005, "\(s) s")
            #expect(abs(pose.opacity - (p["opacity"] as! NSNumber).doubleValue) < 1e-9, "\(s) s")
        }
    }

    /// The wobble rises over `TAP_ATTACK_SECONDS` from whatever strength it has: a repeat tap never jumps.
    @Test func aWobbleRisesFromItsCurrentStrength() {
        let t = Date(timeIntervalSince1970: 1_800_000_000)
        var w = TapWobble(at: t)
        #expect(w.strength(at: t) == 0 && abs(w.strength(at: t + 0.075) - 0.5) < 1e-5 && abs(w.strength(at: t + 0.15) - 1) < 1e-5)
        // Half way through the ease it is at 0.25; a tap there carries on from 0.25, never from 1 or 0.
        let again = t + TrackPlayful.tapHold + TrackPlayful.tapEase / 2
        #expect(abs(w.strength(at: again) - 0.25) < 1e-5)
        let rock = w.rock(at: again)
        w.tap(at: again)
        #expect(abs(w.strength(at: again) - 0.25) < 1e-5 && abs(w.rock(at: again) - rock) < 1e-5)
        #expect(abs(w.strength(at: again + 0.075) - 0.625) < 1e-5 && abs(w.strength(at: again + 0.15) - 1) < 1e-5)
    }

    /// The scene at 4:48 PM (`Leave in 12 min`): the solid 5:20 and the buoy.
    static func scene() throws -> (TrackScene, boat: CGPoint, buoy: CGPoint) {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave(), pixel: 0)
        let b = try #require(f.boats.first)
        let buoy = try #require(f.buoys.first)
        return (scene, CGPoint(x: b.x, y: b.top + 10), CGPoint(x: buoy.x, y: buoy.y - 6.7))
    }

    /// A tap on the boat: for 1.4 s its bob runs 2.5× faster and it rocks ±3°
    /// on a 0.8 s sine, then both ease back over 0.6 s. Its x never changes,
    /// nothing jumps at either end, and the buoy isn't touched.
    @Test func aTapWobblesTheBoatForTwoSeconds() throws {
        let (before, boat, _) = try Self.scene()
        let ambient = playAmbient
        let tapped = Tapped(before)
        #expect(onBoat(tapped.tap(boat, ambient: ambient), TrackDemo.sailing520))
        let scene = tapped.scene
        let w = try #require(glyph(scene, TrackDemo.sailing520)?.wobble)
        #expect(w.end == t0 + 2 && scene.busyUntil(after: t0) == t0 + 2, "frames are drawn for its 2 s, then none")
        #expect(scene.buoys.allSatisfy { $0.wobble == nil }, "only the tapped glyph")
        func pose(_ s: TrackScene, _ dt: Double) throws -> TrackFrame.Boat {
            try #require(s.frame(at: t0 + dt, ambient: ambient, pixel: 0).boats.first)
        }
        // The rock: a quarter period in it is at its full 3°, added to the wave's tilt.
        #expect(try abs(pose(scene, 0.2).tilt - (pose(before, 0.2).tilt + 3)) < 1e-9)
        #expect(try abs(pose(scene, 0.6).tilt - (pose(before, 0.6).tilt - 3)) < 1e-9)
        // The bob runs 2.5× faster through the hold: a second of it is 2.5 s of the 6 s sine.
        #expect(abs((w.gained(at: t0 + 1.2) - w.gained(at: t0 + 0.2)) - 1.5) < 1e-9)
        // The same ±1.5 pt, never more; x belongs to the timetable.
        var last = try pose(scene, -0.001)
        for i in 0...2100 {
            let dt = Double(i) / 1000
            let (p, calm) = (try pose(scene, dt), try pose(before, dt))
            #expect(p.x == calm.x)
            #expect(abs(p.tilt - calm.tilt) <= 3 + 1e-9)
            #expect(abs(p.top - (calm.top - AmbientWave().bob(at: t0, lag: 0))) <= 3 + 1e-9)
            // Continuous: a millisecond never moves it more than a hair.
            #expect(abs(p.top - last.top) < 0.02 && abs(p.tilt - last.tilt) < 0.1, "a jump at \(dt)")
            last = p
        }
        // Afterward it is level again and bobs at the usual rate, 2.2875 s ahead for good.
        #expect(try pose(scene, 2).tilt == pose(before, 2).tilt)
        #expect(abs(w.gained(at: t0 + 2) - 1.5 * (0.075 + 1.25 + 0.2)) < 1e-9 && w.gained(at: t0 + 60) == w.gained(at: t0 + 2))
        #expect(!w.isActive(at: t0 + 2) && w.strength(at: t0 + 2) == 0)
    }

    /// Another tap restarts the 2 s from the current pose. Nothing queues and
    /// nothing grows: ten taps look like one long wobble.
    @Test func aRepeatTapRestartsTheWobble() throws {
        let (start, boat, _) = try Self.scene()
        let ambient = playAmbient
        let tapped = Tapped(start)
        _ = tapped.tap(boat, ambient: ambient)
        let first = try #require(glyph(tapped.scene, TrackDemo.sailing520)?.wobble)
        // 1.7 s in, half way through the ease, the wobble is at a quarter strength.
        #expect(abs(first.strength(at: t0 + 1.7) - 0.25) < 1e-9)
        #expect(onBoat(tapped.tap(boat, at: t0 + 1.7, ambient: ambient), TrackDemo.sailing520))
        let again = try #require(glyph(tapped.scene, TrackDemo.sailing520)?.wobble)
        #expect(again.start == t0 + 1.7 && again.end == t0 + 3.7, "the 2 s start over")
        #expect(tapped.scene.busyUntil(after: t0 + 1.7) == t0 + 3.7)
        // From the current pose: the same strength, rock and bob at the instant of the tap.
        #expect(abs(again.strength(at: t0 + 1.7) - 0.25) < 1e-9)
        #expect(abs(again.rock(at: t0 + 1.7) - first.rock(at: t0 + 1.7)) < 1e-9)
        #expect(abs(again.gained(at: t0 + 1.7) - first.gained(at: t0 + 1.7)) < 1e-9)
        #expect(again.strength(at: t0 + 1.86) == 1 && again.strength(at: t0 + 3) == 1)
        // Ten quick taps: never stronger than one, and over 2 s after the last.
        var w = TapWobble(at: t0)
        for i in 1..<10 { w.tap(at: t0 + Double(i) * 0.2) }
        #expect(w.end == t0 + 1.8 + 2)
        for i in 0...4000 {
            let t = t0 + Double(i) / 1000
            #expect(w.strength(at: t) <= 1 && abs(w.rock(at: t)) <= 3 && abs(w.borrowedBob(at: t)) <= 1.5)
        }
        // A tap after it has ended is a fresh wobble that keeps the time already gained.
        var later = first
        later.tap(at: t0 + 10)
        #expect(later.strength(at: t0 + 10) == 0 && later.rock(at: t0 + 10) == 0)
        #expect(later.gained(at: t0 + 10) == first.gained(at: t0 + 2))
    }

    /// Reduce Motion: the tap is still answered (the haptic and the splash
    /// aren't motion), and nothing moves.
    @Test(arguments: [TrackMotionStyle.reduced(crossFade: false), .reduced(crossFade: true)])
    func noWobbleUnderReduceMotion(style: TrackMotionStyle) throws {
        let (before, boat, buoy) = try Self.scene()
        let tapped = Tapped(before)
        #expect(onBoat(tapped.tap(boat, style: style), TrackDemo.sailing520))
        #expect(tapped.tap(buoy, style: style) == .buoy)
        let scene = tapped.scene
        #expect(scene == before, "no wobble is started")
        #expect(scene.glyphs.allSatisfy { $0.wobble == nil } && scene.buoys.allSatisfy { $0.wobble == nil })
        #expect(scene.busyUntil(after: t0) == nil, "no frames")
        for dt in [0.0, 0.2, 0.7, 1.5, 2.5] {
            #expect(scene.frame(at: t0 + dt, ambient: AmbientWave()) == before.frame(at: t0, ambient: AmbientWave()))
        }
        // Turned on in the middle of a wobble, it ends at once (the next track is applied with the new style).
        var wobbling = before
        _ = wobbling.tap(at: boat, at: t0, ambient: AmbientWave(), style: .full)
        try apply(&wobbling, "07T16:48:00", at: t0 + 0.5, style: style)
        #expect(wobbling.glyphs.allSatisfy { $0.wobble == nil } && wobbling.busyUntil(after: t0 + 0.5) == nil)
    }

    /// With the ambient still (Wave motion off, Low Power Mode) the tap still
    /// gets its 2 s: the bob fades in and out with the wobble, and the boat
    /// ends exactly where it rested.
    @Test func withTheAmbientStillTheTapStillBobs() throws {
        var (scene, boat, _) = try Self.scene()
        let still = AmbientWave()
        let rest = try #require(scene.frame(at: t0, ambient: still, pixel: 0).boats.first)
        _ = scene.tap(at: boat, at: t0, ambient: still, style: .full)
        let tops = stride(from: 0.0, through: 2.0, by: 0.01).map {
            scene.frame(at: t0 + $0, ambient: still, pixel: 0).boats[0].top - rest.top
        }
        #expect(tops.first == 0 && (tops.map(abs).max() ?? 0) > 1.2 && (tops.map(abs).max() ?? 9) <= 1.5)
        #expect(scene.frame(at: t0 + 2, ambient: still, pixel: 0).boats.first == rest)
    }

    /// The buoy has no bob of its own: tapped, it borrows the boat's (±1.5 pt
    /// on the 2.4 s sine) and rocks, then sits back on its pixel row.
    @Test func theBuoyBorrowsTheBoatsBob() throws {
        let (start, _, buoy) = try Self.scene()
        let calm = try #require(start.frame(at: t0, ambient: playAmbient).buoys.first)
        let tapped = Tapped(start)
        #expect(tapped.tap(buoy, ambient: playAmbient) == .buoy)
        let scene = tapped.scene
        #expect(glyph(scene, TrackDemo.sailing520)?.wobble == nil, "only the tapped glyph")
        func at(_ dt: Double) throws -> TrackFrame.Buoy { try #require(scene.frame(at: t0 + dt, ambient: playAmbient).buoys.first) }
        // A quarter of 2.4 s in: the bob's crest; a quarter of 0.8 s in: the rock's.
        #expect(try abs(at(0.6).y - (TrackWave.y(x: calm.x, width: width, phase: playAmbient.phase(at: t0 + 0.6)) + 1.5)) < 0.26)
        #expect(try abs(at(0.2).rock - 3) < 1e-9)
        for dt in stride(from: 0.0, through: 2.0, by: 0.05) { #expect(try at(dt).x == calm.x) }
        let after = try at(2)
        #expect(
            after.rock == 0 && after.y == (TrackWave.y(x: calm.x, width: width, phase: playAmbient.phase(at: t0 + 2)) / 0.5).rounded() * 0.5
        )
    }

    /// The target is a 44 pt square centered on the glyph; the nearer center
    /// wins; the pier, the water and a foot at rest answer nothing.
    @Test func tapsLandOnDrawnBoatsAndTheBuoyOnly() throws {
        let (scene, boat, buoy) = try Self.scene()
        func hit(_ p: CGPoint, _ s: TrackScene = scene, style: TrackMotionStyle = .full) -> TrackTapTarget? {
            var s = s
            return s.tap(at: p, at: t0, ambient: AmbientWave(), style: style)
        }
        #expect(onBoat(hit(CGPoint(x: boat.x - 21.9, y: boat.y + 21.9)), TrackDemo.sailing520), "the square's corner")
        #expect(hit(CGPoint(x: boat.x - 22.5, y: boat.y)) == nil && hit(CGPoint(x: boat.x, y: boat.y + 22.5)) == nil)
        #expect(hit(buoy) == .buoy && hit(CGPoint(x: buoy.x + 21.9, y: buoy.y)) == .buoy)
        // The pier (ahead of the berth's bow) and open water.
        let f = scene.frame(at: t0, ambient: AmbientWave())
        #expect(hit(CGPoint(x: f.bow + 30, y: 10)) == nil)
        #expect(hit(CGPoint(x: (boat.x + buoy.x) / 2 - 60, y: 60)) == nil)
        // 4:59:30, `Leave now`: the boat's bow is at the buoy, 23 pt apart, so their squares overlap.
        var close = TrackScene()
        try apply(&close, "07T16:59:30", at: t0)
        let c = close.frame(at: t0, ambient: AmbientWave(), pixel: 0)
        let (b, m) = (try #require(c.boats.first), try #require(c.buoys.first))
        #expect(abs(m.x - b.x - 23) < 0.001)
        #expect(onBoat(hit(CGPoint(x: b.x + 5, y: b.top + 10), close), TrackDemo.sailing520), "nearer the boat")
        #expect(hit(CGPoint(x: m.x - 5, y: m.y - 6.7), close) == .buoy, "nearer the buoy")
        // A frozen foot (screenshots) and a foot at rest: where nothing may move, nothing does.
        #expect(hit(boat, style: .snap) == nil)
        var resting = TrackScene()
        resting.apply(rest, width: width, style: .full, launch: false, at: t0)
        #expect(hit(CGPoint(x: 286, y: 1), resting) == nil, "the v3 resting boat")
        var stale = scene
        try apply(&stale, "07T16:48:00", at: t0)
        let (track, now) = try TrackDemo.track("07T16:48:00")
        stale.apply(
            TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat), width: width, style: .snap,
            launch: false, stale: true, at: t0)
        #expect(hit(boat, stale) == nil && hit(CGPoint(x: 286, y: 1), stale) == nil)
    }
}

@Suite("Track play: the splash")
struct TrackSplashTests {
    typealias Src = HereSourceChecks
    let start = ContinuousClock.now

    /// The splash follows the rider's existing sound setting: Quiet means none.
    @Test func theSoundSettingGatesTheSplash() {
        let gate = Gate()
        for i in 0..<5 { #expect(!gate.play(at: start + .seconds(i * 10), sound: .quiet), "Quiet: never") }
        #expect(gate.play(at: start + .seconds(60), sound: .horn), "and Quiet taps never counted as a splash")
        let fresh = Gate()
        #expect(fresh.play(at: start, sound: .horn))
        #expect(UserSettings().reminderSound == .horn, "on unless the rider chose Quiet")
    }

    /// At most one a second; a faster tap is silent and doesn't push the next one back.
    @Test func atMostOneSplashASecond() {
        let gate = Gate()
        #expect(gate.play(at: start, sound: .horn))
        #expect(!gate.play(at: start + .milliseconds(300), sound: .horn))
        #expect(!gate.play(at: start + .milliseconds(999), sound: .horn))
        #expect(gate.play(at: start + .milliseconds(1000), sound: .horn))
        #expect(!gate.play(at: start + .milliseconds(1900), sound: .horn))
    }

    /// Never within 3 s of a leave alert that sounded in the foreground, and never in the Mac's menu-bar popover.
    @Test func neverOverALeaveAlertOrInThePopover() {
        let gate = Gate()
        gate.gate.alertSounded(at: start)
        #expect(!gate.play(at: start + .milliseconds(10), sound: .horn))
        #expect(!gate.play(at: start + .milliseconds(2999), sound: .horn))
        #expect(gate.play(at: start + .seconds(3), sound: .horn))
        #expect(!gate.play(at: start + .seconds(10), sound: .horn, surface: .menuBarPopover))
        #expect(gate.play(at: start + .seconds(10), sound: .horn, surface: .screen), "the popover's tap didn't count")
    }

    /// Read from the sources: the app plays it through the gate at the spec's
    /// gain on an ambient session (the silent switch, under the rider's
    /// music); the panel passes the rider's sound setting and whether it is
    /// the popover; a leave alert that sounds in front quiets it; the asset is
    /// the brand folder's, in both apps; no other surface has any of it.
    @Test func theAppPlaysItThroughTheGate() throws {
        let feedback = Src.code(try Src.read("WhenBoat/Services/TapFeedback.swift"))
        #expect(
            feedback.contains(
                "if gate.play(at: .now, sound: sound, surface: popover ? .menuBarPopover : .screen) { SplashPlayer.shared.play() }"))
        #expect(feedback.contains("UIImpactFeedbackGenerator(style: .light).impactOccurred()"))
        #expect(feedback.contains("player?.volume = Float(TrackPlayful.splashGain)"))
        // One holder of the audio session, shared with the horn preview: the splash never plays
        // over a preview, and only the latest clip of either kind ends the session.
        let horn = Src.code(try Src.read("WhenBoat/Services/HornPreview.swift"))
        #expect(horn.contains("setCategory(.ambient)") && !horn.contains(".playback"))
        #expect(feedback.contains("guard !audio.isHornPlaying else { return }") && !feedback.contains("AVAudioSession"))
        #expect(feedback.contains("AppAudio.shared") && horn.contains("audio.hornPlaying(for: next.duration)"))
        #expect(horn.components(separatedBy: "DispatchQueue(").count == 2 && !feedback.contains("DispatchQueue("))
        #expect(!feedback.contains(".playback") && !feedback.contains("Date()"))
        let screen = Src.code(try Src.read("WhenBoat/Views/ClockScreen.swift"))
        #expect(screen.contains("TapFeedback.tapped(sound: model.settings.reminderSound, popover: inPopover)"))
        let router = Src.code(try Src.read("WhenBoat/App/AppModel+Support.swift"))
        #expect(
            router.contains(
                "if options.contains(.sound), notification.request.content.sound != nil { await MainActor.run { TapFeedback.alertSounded() } }"
            ))
        // The asset: the synthesized master's CAF, copied by `make assets`, in both apps' bundles.
        let brand = try Data(contentsOf: Src.apple.appendingPathComponent("../web/brand/splash/splash.caf"))
        let bundled = try Data(contentsOf: Src.apple.appendingPathComponent("WhenBoat/Resources/splash.caf"))
        #expect(bundled == brand)
        let project = try Src.read("project.yml")
        #expect(
            project.contains("- path: WhenBoat/Resources/splash.caf") && project.contains("- path: WhenBoat/Services/TapFeedback.swift"))
        // No new setting, and nothing on any other surface.
        var checked = 0
        for dir in [
            "Shared", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets", "WoodstockWidgets", "WhenBoat/Intents",
            "Woodstock/Intents", "WhenBoat/Mac",
        ] {
            for f in Src.swiftFiles(under: dir) {
                let text = Src.code(try Src.read(f))
                for w in ["TapFeedback", "SplashPlayer", "trackTaps", "TrackTaps", "splash"] { #expect(!text.contains(w), "\(f): \(w)") }
                checked += 1
            }
        }
        #expect(checked >= 15)
        #expect(!Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatKit/Settings.swift")).lowercased().contains("splash"))
    }

    /// The tap is no element: the foot stays hidden from assistive tech, with
    /// no label, hint, action, trait or focus of its own.
    @Test func theTapIsDecorative() throws {
        let foot = Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackFoot.swift"))
        #expect(foot.contains(".accessibilityHidden(true)"))
        #expect(foot.contains(".gesture(SpatialTapGesture(coordinateSpace: .local).onEnded { tap($0.location) })"))
        for word in [
            "accessibilityLabel", "accessibilityHint", "accessibilityAction", "accessibilityAddTraits", "accessibilityElement", "focusable",
            "Button(", "onTapGesture", "accessibilityIdentifier",
        ] { #expect(!foot.contains(word), "\(word)") }
        // The target never reaches past the gap above the foot: the panel passes its own.
        #expect(foot.contains("TrackFootBody(input: input, tapReach: min(tapReach, TrackFootBody.above))"))
        let panel = Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/Components.swift"))
        #expect(panel.contains("TrackFoot(track, tapReach: footSpacing).padding(.top, footSpacing)"))
    }
}
