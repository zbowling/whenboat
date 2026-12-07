import Foundation
import WhenBoatKit

// Playful touches on the track (motion spec §17,
// docs/design/studies/motion/spec-draft.md): a tap on a boat or the buoy makes
// it bob faster and rock for two seconds, with a light haptic and a quiet
// splash; a boat that has left lingers for `TrackConstants.lingerMinutes` as a
// dimmed, mirrored outline that pulls clear of the pier within seconds and
// then fades: it is on its way out the whole time, never a boat at the dock.
// Easter eggs: none
// carries information, none moves a boat along the track (x belongs to the
// timetable), and nothing here is an accessibility element. Pure values, like
// the rest of the motion model: the view supplies the frame time, the tap's
// point and the injected clock's instant.

/// The view numbers of spec §17, pinned in service/fixtures/track/cases.json
/// `motion.playful` (`TrackPlayTests`). Android's twin has the same ones.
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
    /// `TAP_TARGET_POINTS`: the hit target, a square centered on the glyph.
    public static let tapTarget = 44.0
    /// `SPLASH_MIN_INTERVAL_SECONDS`: at most one splash this often.
    public static let splashMinInterval: TimeInterval = 1
    /// `SPLASH_GAIN`: the splash plays at this much of the asset's level.
    public static let splashGain = 0.3
    /// `SPLASH_ALERT_QUIET_SECONDS`: no splash this soon after a leave alert sounded in the foreground.
    public static let splashAlertQuiet: TimeInterval = 3
    /// `LINGER_TURN_SECONDS`: at its departure the boat cross-fades into the mirrored outline, in place.
    public static let lingerTurn: TimeInterval = 0.6
    /// `LINGER_DRIFT_POINTS`: it pulls this far out from the berth, at most.
    public static let lingerDrift = 18.0
    /// `LINGER_DRIFT_SECONDS`: the pull-away, an ease-out (most of it in the first two seconds).
    public static let lingerDriftSeconds: TimeInterval = 4
    /// `LINGER_OPACITY`: the most it is ever drawn at. A boat that has left never looks like one in port.
    public static let lingerOpacity = 0.55
    /// `LINGER_FADE_SECONDS`: it fades out over the last of its window.
    public static let lingerFade: TimeInterval = 60
    /// `LINGER_HIDDEN_FADE_SECONDS`: a departed boat with no lingering outline drawn for it fades in place.
    public static let lingerHiddenFade: TimeInterval = 0.2

    /// The whole wobble: hold, then ease.
    public static let tapSeconds = tapHold + tapEase
    /// The lamp buoy's middle above its waterline (15.8 pt above, 2.4 below): its target's center.
    static let buoyCenter = 6.7
}

/// What a tap landed on.
public enum TrackTapTarget: Hashable, Sendable {
    /// A drawn boat of `track.boats`, by its sailing id.
    case boat(String)
    case buoy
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

/// A boat that has left, on the water for its linger window (spec §17.2): the
/// engine's `track.departing` entry the scene draws, at most one.
public struct TrackLinger: Hashable, Sendable {
    public var sailingId: String
    public var departedAt: Date
    public var lingerUntil: Date
    /// Where it left from: the berth.
    public var from: Double
    /// How far out it goes: 18 pt, less where the buoy is near (never nearer than `passGap` to it).
    public var maxDrift: Double
    /// Reduce Motion: it stands at its full drift, dimmed, with no turn and no fade, and is gone at once.
    public var standing: Bool
    /// 0 → 1 as it appears: the turn at its departure, or a fade in where the clock puts it.
    public var appear: Tween
    /// Set when it is leaving early (a route flip, a boat drawn beside it, a track at rest).
    public var gone: Date?
    /// Frame time its pull-away from the berth ends at: until then the foot draws every frame.
    public var pullUntil: Date?

    /// Its place and opacity at the injected clock's `now`; nil once its window is over.
    public func pose(now: Date) -> (x: Double, opacity: Double)? {
        // Leaving early under Reduce Motion's cross-fade, it holds its pose while it fades.
        guard now < lingerUntil || (standing && gone != nil) else { return nil }
        if standing { return (from - maxDrift, TrackPlayful.lingerOpacity) }
        return (from - maxDrift * Self.out(now.timeIntervalSince(departedAt)), Self.opacity(lingerUntil.timeIntervalSince(now)))
    }

    /// 0…1: how much of its drift it has made `seconds` after its departure.
    /// An ease-out over `lingerDriftSeconds`, so open water shows between it
    /// and the pier almost at once.
    public static func out(_ seconds: TimeInterval) -> Double {
        let p = max(0, min(1, seconds / TrackPlayful.lingerDriftSeconds))
        return 1 - pow(1 - p, 3)
    }

    /// Its opacity with `left` seconds of its window to go: never above
    /// `lingerOpacity`, and down to nothing over the last `lingerFade`.
    public static func opacity(_ left: TimeInterval) -> Double {
        TrackPlayful.lingerOpacity * max(0, min(1, left / TrackPlayful.lingerFade))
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
