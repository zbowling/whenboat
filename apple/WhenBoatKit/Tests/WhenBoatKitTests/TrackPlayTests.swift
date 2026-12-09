import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The tap on the track (docs/design/track-continuum.md §4 and §5, keeping the
// motion spec's §17.1 numbers): the glyph wobbles for two seconds, the app
// answers with a light haptic and, where the gate allows, a quiet splash, and
// the caption carries the information. The demo helpers (`TrackDemo`,
// `apply`, `width`, `t0`, `rest`) are in TrackMotionTests.swift.

func playInstant(_ local: String) throws -> Date { try #require(WBTime.parse("2026-12-\(local)-08:00")) }

/// The app's gate, a reference so a call can sit inside `#expect`.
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
        #expect(TrackPlayful.tapAttack == Self.number("TAP_ATTACK_SECONDS"))
        #expect(TrackPlayful.splashMinInterval == Self.number("SPLASH_MIN_INTERVAL_SECONDS"))
        #expect(TrackPlayful.splashGain == Self.number("SPLASH_GAIN"))
        #expect(TrackPlayful.splashAlertQuiet == Self.number("SPLASH_ALERT_QUIET_SECONDS"))
        #expect(TrackPlayful.tapSeconds == 2)
        #expect(TrackPlayful.elementWidth == 44 && TrackPlayful.elementHeight == 56, "spec §6: 44 × 56 pt")
    }

    /// The wobble rises over `TAP_ATTACK_SECONDS` from whatever strength it has: a repeat tap never jumps.
    @Test func aWobbleRisesFromItsCurrentStrength() {
        let t = Date(timeIntervalSince1970: 1_800_000_000)
        var w = TapWobble(at: t)
        #expect(w.strength(at: t) == 0 && abs(w.strength(at: t + 0.075) - 0.5) < 1e-5 && abs(w.strength(at: t + 0.15) - 1) < 1e-5)
        let again = t + TrackPlayful.tapHold + TrackPlayful.tapEase / 2
        #expect(abs(w.strength(at: again) - 0.25) < 1e-5)
        let rock = w.rock(at: again)
        w.tap(at: again)
        #expect(abs(w.strength(at: again) - 0.25) < 1e-5 && abs(w.rock(at: again) - rock) < 1e-5)
        #expect(abs(w.strength(at: again + 0.075) - 0.625) < 1e-5 && abs(w.strength(at: again + 0.15) - 1) < 1e-5)
    }

    /// With the ambient still (Wave motion off, Low Power Mode), a tapped boat still bobs for its wobble.
    @Test func withTheAmbientStillTheTapStillBobs() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        let id = try #require(glyph(scene, TrackDemo.sailing520)?.sailingId)
        let still = scene.frame(at: t0 + 0.9, ambient: AmbientWave()).boats.first { $0.sailingId == id }
        scene.wobble(.boat(id), at: t0)
        let wobbling = scene.frame(at: t0 + 0.9, ambient: AmbientWave()).boats.first { $0.sailingId == id }
        #expect(still?.top != wobbling?.top)
        #expect(scene.frame(at: t0 + 2.5, ambient: AmbientWave()).boats.first { $0.sailingId == id }?.top == still?.top)
    }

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
        // The caption's row echo: the main screen's rows only, never the popover.
        #expect(screen.contains("taps.echo = { [model, inPopover] id in if !inPopover { model.trackEcho = id } }"))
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

    /// The tap carries information now (spec §5, §6): the rail is a group
    /// labelled with the engine's words, one button element per drawn glyph
    /// speaking its sentence, activation shows the caption; a tap and a
    /// resting pointer find the nearest glyph; the target never reaches past
    /// the gap above the foot.
    @Test func theTrackIsAGroupOfTheEnginesElements() throws {
        let foot =
            Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackFoot.swift"))
            + Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackCaption.swift"))
        #expect(foot.contains(".gesture(SpatialTapGesture(coordinateSpace: .local).onEnded { tap($0.location) })"))
        #expect(
            foot.contains(".modifier(TrackHover(onHover: hover))") && foot.contains("content.onContinuousHover(coordinateSpace: .local)"))
        #expect(foot.contains(".accessibilityElement(children: .contain)"))
        #expect(foot.contains(".accessibilityLabel(input.rail.groupLabel)"))
        #expect(foot.contains(".accessibilityLabel(mark.spoken)") && foot.contains(".accessibilityAddTraits(.isButton)"))
        #expect(foot.contains(".accessibilityAction { show(TrackTapTarget(markId: mark.id), hover: false) }"))
        for word in ["accessibilityHint", "accessibilityValue", "accessibilityAdjustableAction", "ProgressView", "Button("] {
            #expect(!foot.contains(word), "\(word)")
        }
        #expect(foot.contains("TrackFootBody(input: input, tapReach: min(tapReach, TrackFootBody.above))"))
        let panel = Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/Components.swift"))
        #expect(panel.contains("TrackFoot(track, tapReach: footSpacing).padding(.top, footSpacing)"))
    }
}
