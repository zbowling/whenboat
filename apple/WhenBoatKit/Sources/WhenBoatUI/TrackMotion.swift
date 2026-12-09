import Foundation
import WhenBoatKit

// Boat progress on the answer panel's foot, the track continuum (the stable
// rail, docs/design/track-continuum.md §4): the motion model's values. Pure:
// the engine's `Rail` says which sailings are on the rail, where, and how
// each looks; `TrackScene` turns successive rails into tweens (a minute step,
// the buoy's slide on a mode switch, looks changing as it crosses them, a
// departure under the pier, a fade in place), and this file holds the tweens,
// their curves, the wave and the ambient they ride. Every position is a pure
// function of the frame time, so previews and tests are deterministic. x
// belongs to the timetable; y and tilt belong to the water. Nothing here
// decides anything: frame times come from the platform's animation clock
// (`FrameClock`), never the injected clock.

/// The animation clock: the frame timestamps motion runs on. It only ever
/// times a tween or the ambient; no answer, phase or position comes from it.
enum FrameClock {
    static func now() -> Date { WBClock.system.now() }
}

/// The curves in spec §9.
public enum TrackCurve: Sendable, Hashable {
    case linear
    /// A minute step: `cubic-bezier(.45, 0, .55, 1)`.
    case step
    /// The sail-off: `cubic-bezier(.4, 0, 1, 1)`.
    case accelerate
    case easeInOut
    case easeOut
    case easeIn
    /// The buoy's slide on a mode switch: a sine ease-in-out, `(1 − cos πp) / 2`
    /// (the engine's `continuumLookDelay` inverts it to time the crossings).
    case sine

    private var points: (Double, Double, Double, Double) {
        switch self {
        case .linear: (0, 0, 1, 1)
        case .step: (0.45, 0, 0.55, 1)
        case .accelerate: (0.4, 0, 1, 1)
        case .easeInOut: (0.42, 0, 0.58, 1)
        case .easeOut: (0, 0, 0.58, 1)
        case .easeIn: (0.42, 0, 1, 1)
        case .sine: (0.37, 0, 0.63, 1)
        }
    }

    /// The eased progress for a linear progress `p` in 0…1.
    public func callAsFunction(_ p: Double) -> Double {
        if p <= 0 { return 0 }
        if p >= 1 { return 1 }
        if self == .linear { return p }
        if self == .sine { return (1 - cos(.pi * p)) / 2 }
        let (x1, y1, x2, y2) = points
        func bez(_ t: Double, _ a: Double, _ b: Double) -> Double {
            let m = 1 - t
            return 3 * m * m * t * a + 3 * m * t * t * b + t * t * t
        }
        var lo = 0.0
        var hi = 1.0
        var t = p
        for _ in 0..<28 {
            let x = bez(t, x1, x2)
            if abs(x - p) < 1e-6 { break }
            if x < p { lo = t } else { hi = t }
            t = (lo + hi) / 2
        }
        return bez(t, y1, y2)
    }
}

/// A number moving from `from` to `to` over `duration`, starting at `start`.
public struct Tween: Hashable, Sendable {
    public var from: Double
    public var to: Double
    public var start: Date
    public var duration: TimeInterval
    public var curve: TrackCurve

    public init(_ value: Double) {
        from = value
        to = value
        start = .distantPast
        duration = 0
        curve = .linear
    }

    public func value(at t: Date) -> Double {
        guard duration > 0 else { return to }
        let p = t.timeIntervalSince(start) / duration
        if p >= 1 { return to }
        if p <= 0 { return from }
        return from + (to - from) * curve(p)
    }

    public var end: Date { start.addingTimeInterval(duration) }
    public func isActive(at t: Date) -> Bool { duration > 0 && t < end }

    /// Holds `value` from now on.
    public mutating func set(_ value: Double) { self = Self(value) }

    /// Moves from wherever it is at `t` to `value`.
    public mutating func move(to value: Double, at t: Date, duration: TimeInterval, curve: TrackCurve, delay: TimeInterval = 0) {
        let current = self.value(at: t)
        from = current
        to = value
        start = t.addingTimeInterval(delay)
        self.duration = duration
        self.curve = curve
    }
}

// MARK: The wave

/// The v3 wave (tokens.md): `M0 22 C40 22 60 14 100 14 S160 22 200 22 …` in a
/// 390 × 34 box, read as periodic every 200 units (trough y 22 at 0, crest
/// y 14 at 100). Phase 0 is the v3 wave; the phase grows toward the pier.
public enum TrackWave {
    public static let boxWidth = 390.0
    public static let period = 200.0
    /// The box's height in points; one unit of y is one point.
    public static let boxHeight = 34.0

    /// y (units, 14…22) at x (units) of the phase-0 wave.
    public static func y(units u: Double) -> Double {
        let m = (u.truncatingRemainder(dividingBy: period) + period).truncatingRemainder(dividingBy: period)
        let rising = m < 100
        let local = rising ? m : m - 100
        // x(t) of the segment's Bézier (control x 40 and 60 of 100), solved for t.
        func bx(_ t: Double) -> Double {
            let mt = 1 - t
            return 3 * mt * mt * t * 40 + 3 * mt * t * t * 60 + t * t * t * 100
        }
        var lo = 0.0
        var hi = 1.0
        for _ in 0..<20 {
            let mid = (lo + hi) / 2
            if bx(mid) < local { lo = mid } else { hi = mid }
        }
        let t = (lo + hi) / 2
        let mt = 1 - t
        let y0 = rising ? 22.0 : 14.0
        let y1 = rising ? 14.0 : 22.0
        return y0 * mt * mt * mt + 3 * y0 * mt * mt * t + 3 * y1 * mt * t * t + y1 * t * t * t
    }

    /// y (points from the top of the wave box) at `x` points on a panel `width` wide.
    public static func y(x: Double, width: Double, phase: Double) -> Double {
        y(units: x * boxWidth / max(1, width) - phase)
    }
}

// MARK: Ambient motion (spec §7)

/// Whether the ambient runs: the clock is running and the screen shows it.
public enum AmbientMode: Sendable, Hashable {
    /// Drifting and bobbing.
    case run
    /// Settles over 1.2 s and stays at whatever phase it stopped at.
    case still
    /// The Reduce Motion pose: phase 0, no bob, never animated.
    case off
}

/// Everything that decides whether the ambient runs (spec §7, "When it runs").
public struct AmbientConditions: Sendable, Hashable {
    /// The track counts down (not `rest`) and is wide enough to be a track.
    public var countdown: Bool
    /// The shown answer is still valid: the clock provider's now is before `validUntil + 2 s`.
    public var current: Bool
    /// The foot itself shows: scene active or window/popover on screen, no sheet over it, not scrolled away.
    public var visible: Bool
    public var lowPower: Bool
    /// Thermal state `.serious` or worse.
    public var hot: Bool
    public var reduceMotion: Bool
    /// Accessibility → Motion → Auto-Play Animated Images.
    public var playAnimatedImages: Bool
    /// The rider's Wave motion switch.
    public var waveMotion: Bool
    /// Debug screenshots (`-WBTrackStill YES`): phase 0, no entrances.
    public var frozen: Bool

    public init(
        countdown: Bool, current: Bool, visible: Bool, lowPower: Bool = false, hot: Bool = false, reduceMotion: Bool = false,
        playAnimatedImages: Bool = true, waveMotion: Bool = true, frozen: Bool = false
    ) {
        self.countdown = countdown
        self.current = current
        self.visible = visible
        self.lowPower = lowPower
        self.hot = hot
        self.reduceMotion = reduceMotion
        self.playAnimatedImages = playAnimatedImages
        self.waveMotion = waveMotion
        self.frozen = frozen
    }

    public var mode: AmbientMode {
        if frozen || reduceMotion || !waveMotion || !playAnimatedImages { return .off }
        return countdown && current && visible && !lowPower && !hot ? .run : .still
    }
}

/// The ambient's state: the wave's phase and how strongly it runs (k, 0…1),
/// eased in over 1.2 s on resume and out over 1.2 s on settle. The phase is
/// the integral of k, so a settle slows the drift to a stop where it is.
public struct AmbientWave: Sendable, Hashable {
    /// One wavelength (200 units) a minute.
    public static let speed = TrackWave.period / 60
    public static let ease: TimeInterval = 1.2
    /// ±1.5 pt over a 6 s sine.
    public static let bobAmplitude = 1.5
    public static let bobPeriod: TimeInterval = 6

    var base = 0.0
    var kFrom = 0.0
    var kTo = 0.0
    var t0 = Date.distantPast

    public init() {}

    /// How strongly the ambient runs at `t`: 0 still, 1 running.
    public func k(at t: Date) -> Double {
        let p = min(1, max(0, t.timeIntervalSince(t0) / Self.ease))
        if kTo >= kFrom { return kFrom + (kTo - kFrom) * p * p }  // resume: ease-in
        return kTo + (kFrom - kTo) * (1 - p) * (1 - p)  // settle: ease-out
    }

    /// The wave's phase in units at `t` (0 is the v3 wave).
    public func phase(at t: Date) -> Double {
        let elapsed = t.timeIntervalSince(t0)
        guard elapsed > 0 else { return base }
        let p = min(1, elapsed / Self.ease)
        let eased: Double
        if kTo >= kFrom {
            eased = kFrom * p + (kTo - kFrom) * p * p * p / 3
        } else {
            eased = kTo * p + (kFrom - kTo) * (1 - pow(1 - p, 3)) / 3
        }
        let integral = eased * Self.ease + kTo * max(0, elapsed - Self.ease)
        return (base + Self.speed * integral).truncatingRemainder(dividingBy: TrackWave.period)
    }

    /// The bob in points at `t`, `lag` seconds behind. A tapped glyph (spec
    /// §17.1) is `ahead` by the seconds its wobble has gained, and bobs at
    /// least at its wobble's `strength` even while the ambient is still.
    public func bob(at t: Date, lag: TimeInterval, ahead: TimeInterval = 0, strength: Double = 0) -> Double {
        let ambient = k(at: t)
        let k = ambient + (1 - ambient) * max(0, min(1, strength))
        guard k > 0 else { return 0 }
        let s = (t.timeIntervalSinceReferenceDate - lag + ahead).truncatingRemainder(dividingBy: Self.bobPeriod)
        return Self.bobAmplitude * k * sin(2 * .pi * s / Self.bobPeriod)
    }

    public var isRunning: Bool { kTo > 0 }

    /// True while it moves at all: running, resuming or settling.
    public func isMoving(at t: Date) -> Bool { kTo > 0 || k(at: t) > 0.0005 }

    /// When a settle in progress ends (nil when it runs or is already still).
    public func settleEnd(at t: Date) -> Date? {
        guard kTo == 0, k(at: t) > 0.0005 else { return nil }
        return t0.addingTimeInterval(Self.ease)
    }

    /// Starts easing in (true) or settling (false) at `t`.
    public mutating func run(_ on: Bool, at t: Date) {
        let target = on ? 1.0 : 0
        guard target != kTo else { return }
        base = phase(at: t)
        kFrom = k(at: t)
        kTo = target
        t0 = t
    }

    /// The Reduce Motion pose: phase 0, no bob.
    public mutating func reset() { self = Self() }
}

// MARK: The caption lane (spec §5)

/// The lane under the wave: the tap caption (centred under its glyph) and,
/// while no caption shows, `Likely boarding` at the berth. Always reserved,
/// at the widest caption this plan can show at this width, text size and
/// language, never for whether one shows: a tap, a mode switch or a minute
/// step never moves the rows.
public enum TrackLane {
    /// The lane's top in the foot (6 pt below the lowest point the wave reaches).
    public static let labelTop = 28.0
    public static let bottom = 5.0
    /// `Likely boarding` never crosses the panel's text inset.
    public static let inset = 22.0
    /// A caption is clamped this far from either edge (fixtures `CAPTION_INSET_POINTS`).
    public static let captionInset = 16.0
    /// The boarding label's words in English: the render tests' widest label.
    public static let widestLabel = "Likely boarding"
    /// The label in `lang` (`track.likelyBoarding`): what the foot makes room for on a device.
    public static func label(_ lang: String) -> String { L10n.tr(lang, "track.likelyBoarding") }
    /// The warning glyph before the words and the space after it, in ems of
    /// the label's size, with a little to spare: rendered, they add about
    /// 1.5 em to the words (a render test pins it).
    public static let glyphEms = 1.6

    /// 2 when the glyph and the label can't fit between the text inset and
    /// the berth's bow at this width, else 1. `labelWidth` measures a string
    /// at `size`, the label's font size; `label` is the localized label (`label(_:)`).
    public static func labelLines(width: Double, size: Double, label: String = widestLabel, labelWidth: (String) -> Double) -> Int {
        let room = width - ContinuumConstants.berthInset - inset
        return (labelWidth(label) + glyphEms * size) * 1.03 > room ? 2 : 1
    }

    /// The lines the lane holds: the most any of `captions` needs at the
    /// lane's width (`width − 2 × 16`), and the boarding label's. `lines`
    /// measures one caption at a given width.
    public static func lines(
        width: Double, captions: [RailCaption], labelLines: Int, lines: (RailCaption, Double) -> Int
    ) -> Int {
        let room = max(1, width - 2 * captionInset)
        return captions.reduce(max(1, labelLines)) { max($0, lines($1, room)) }
    }

    /// The foot's height: `28 + lines × line height + 5` (50 pt at the default size).
    public static func height(lines: Int, lineHeight: Double) -> Double {
        labelTop + Double(lines) * lineHeight + bottom
    }

    /// Where a caption `captionWidth` wide starts: centred under `x`, clamped
    /// to the 16 pt inset at either edge of a foot `width` wide.
    public static func captionX(centre x: Double, captionWidth: Double, width: Double) -> Double {
        max(captionInset, min(width - captionInset - captionWidth, x - captionWidth / 2))
    }
}
