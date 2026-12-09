import Foundation
import WhenBoatKit

// The tap on the track (the stable rail, docs/design/track-continuum.md §4
// and §5, keeping the motion spec's §17.1 numbers): a tap on a boat or the
// buoy shows its caption, and the glyph bobs faster and rocks for two
// seconds, with a light haptic and, where the gate allows, a quiet splash.
// The caption carries the information; the wobble, the haptic and the splash
// are only the answer to the touch. None moves a boat along the rail (x
// belongs to the timetable). Pure values, like the rest of the motion model:
// the view supplies the frame time and the tap's point.

/// The tap's numbers (motion spec §17.1, kept by the track continuum), pinned
/// in service/fixtures/track/cases.json `motion.playful` (`TrackPlayTests`).
/// Android's twin has the same ones.
public enum TrackPlayful {
    /// `TAP_BOB_RATE`: a tapped glyph's bob runs this many times faster (a 2.4 s period).
    public static let tapBobRate = 2.5
    /// `TAP_ROCK_DEGREES`: it rocks this far each way about its waterline.
    public static let tapRockDegrees = 3.0
    /// `TAP_ROCK_PERIOD_SECONDS`: the rock's sine.
    public static let tapRockPeriod: TimeInterval = 0.8
    /// `TAP_ATTACK_SECONDS`: a wobble comes up to full strength over this (a
    /// repeat tap rises from wherever it had eased to), so nothing jumps.
    public static let tapAttack: TimeInterval = 0.15
    /// `TAP_HOLD_SECONDS`: the wobble at full strength until this long after the tap.
    public static let tapHold: TimeInterval = 1.4
    /// `TAP_EASE_SECONDS`: then it eases back (ease-out); 2 s in all.
    public static let tapEase: TimeInterval = 0.6
    /// The accessibility element's frame along the rail (spec §6: 44 × 56 pt).
    public static let elementWidth = 44.0
    public static let elementHeight = 56.0
    /// `SPLASH_MIN_INTERVAL_SECONDS`: at most one splash this often.
    public static let splashMinInterval: TimeInterval = 1
    /// `SPLASH_GAIN`: the splash plays at this much of the asset's level.
    public static let splashGain = 0.3
    /// `SPLASH_ALERT_QUIET_SECONDS`: no splash this soon after a leave alert sounded in the foreground.
    public static let splashAlertQuiet: TimeInterval = 3
    /// The whole wobble: hold, then ease.
    public static let tapSeconds = tapHold + tapEase
    /// The lamp buoy's middle above its waterline (15.8 pt above, 2.4 below): its target's center.
    static let buoyCenter = 6.7
}

/// What a tap landed on: a drawn glyph of the rail or the buoy, by the id
/// its caption and spoken sentence carry (`RailMark.id`).
public enum TrackTapTarget: Hashable, Sendable {
    /// A drawn boat of `rail.boats` (a bead and the departed boat included), by its sailing id.
    case boat(String)
    case buoy

    /// `RailMark.id`: the sailing id, or `buoy`.
    public var markId: String {
        switch self {
        case .boat(let id): id
        case .buoy: "buoy"
        }
    }

    public init(markId: String) { self = markId == "buoy" ? .buoy : .boat(markId) }

    /// The sailing whose row echoes the caption; nil for the buoy.
    public var sailingId: String? {
        if case .boat(let id) = self { return id }
        return nil
    }
}

/// One glyph's wobble: for 1.4 s its bob runs 2.5× faster and it rocks ±3°,
/// then both ease back over 0.6 s. The bob's phase is the integral of the
/// rate, so it is continuous; the time gained stays with the glyph afterward.
public struct TapWobble: Hashable, Sendable {
    /// The latest tap.
    public private(set) var start: Date
    /// The rock's zero: the first tap of a run of taps, so a repeat tap carries on from the current pose.
    private var origin: Date
    /// The strength it had at the latest tap (0 for a first tap).
    private var from: Double
    /// Seconds of bob gained before the latest tap.
    private var carried: TimeInterval

    public init(at t: Date) {
        start = t
        origin = t
        from = 0
        carried = 0
    }

    public var end: Date { start.addingTimeInterval(TrackPlayful.tapSeconds) }
    public func isActive(at t: Date) -> Bool { t >= start && t < end }

    /// Another tap restarts the two seconds from the current pose. Nothing
    /// queues and nothing grows: ten taps look like one long wobble.
    public mutating func tap(at t: Date) {
        let level = strength(at: t)
        carried = gained(at: t)
        if !isActive(at: t) { origin = t }
        from = level
        start = t
    }

    /// 0…1: up to 1 over the attack, 1 through the hold, then (1 − p)² over the ease.
    public func strength(at t: Date) -> Double {
        let s = t.timeIntervalSince(start)
        if s < 0 || s >= TrackPlayful.tapSeconds { return 0 }
        if s < TrackPlayful.tapAttack { return from + (1 - from) * s / TrackPlayful.tapAttack }
        if s <= TrackPlayful.tapHold { return 1 }
        let p = (s - TrackPlayful.tapHold) / TrackPlayful.tapEase
        return (1 - p) * (1 - p)
    }

    /// The seconds of bob gained so far: (rate − 1) × the integral of the
    /// strength. The bob is evaluated this far ahead, for good.
    public func gained(at t: Date) -> TimeInterval {
        let s = min(max(0, t.timeIntervalSince(start)), TrackPlayful.tapSeconds)
        let a = TrackPlayful.tapAttack
        var area = 0.0
        let rise = min(s, a)
        area += from * rise + (1 - from) * rise * rise / (2 * a)
        if s > a { area += min(s, TrackPlayful.tapHold) - a }
        if s > TrackPlayful.tapHold {
            let p = (s - TrackPlayful.tapHold) / TrackPlayful.tapEase
            area += TrackPlayful.tapEase * (1 - pow(1 - p, 3)) / 3
        }
        return carried + (TrackPlayful.tapBobRate - 1) * area
    }

    /// Degrees added to the glyph's tilt: a 0.8 s sine, ±3° at full strength.
    public func rock(at t: Date) -> Double {
        TrackPlayful.tapRockDegrees * strength(at: t) * sin(2 * .pi * t.timeIntervalSince(origin) / TrackPlayful.tapRockPeriod)
    }

    /// The buoy has no bob of its own: for the wobble it borrows the boat's
    /// (±1.5 pt at the tapped rate, a 2.4 s sine), in points.
    public func borrowedBob(at t: Date) -> Double {
        let period = AmbientWave.bobPeriod / TrackPlayful.tapBobRate
        return AmbientWave.bobAmplitude * strength(at: t) * sin(2 * .pi * t.timeIntervalSince(origin) / period)
    }
}

/// Whether a tap may splash (spec §17.1). The sound follows the rider's
/// existing sound setting (Quiet: none), plays at most once a second, never
/// within 3 s of a leave alert that sounded in the foreground, and never in
/// the Mac's menu-bar popover. Elapsed time is measured on a `ContinuousClock`,
/// as the stopwatch is: it times a sound, never an answer.
public struct SplashGate: Sendable {
    public enum Surface: Sendable, Hashable {
        /// The app's main screen: iPhone, iPad, the Mac window.
        case screen
        /// The Mac's menu-bar popover: silent.
        case menuBarPopover
    }

    private var lastSplash: ContinuousClock.Instant?
    private var lastAlert: ContinuousClock.Instant?

    public init() {}

    /// A leave alert sounded while the app was in front.
    public mutating func alertSounded(at t: ContinuousClock.Instant) { lastAlert = t }

    /// True when this tap's splash plays; it then counts as the latest one.
    public mutating func play(at t: ContinuousClock.Instant, sound: ReminderSound, surface: Surface = .screen) -> Bool {
        guard sound != .quiet, surface == .screen else { return false }
        if let lastAlert, t - lastAlert < .seconds(TrackPlayful.splashAlertQuiet) { return false }
        if let lastSplash, t - lastSplash < .seconds(TrackPlayful.splashMinInterval) { return false }
        lastSplash = t
        return true
    }
}
