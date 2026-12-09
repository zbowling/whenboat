import Foundation
import WhenBoatKit

// The track scene's values (the stable rail, docs/design/track-continuum.md
// §4): how a change is shown, a glyph and the buoy as `TrackScene` keeps
// them, the drawing's layers, and one frame as `TrackDrawing` draws it.

/// How a change is shown (spec §4's "Reduce Motion" column).
public enum TrackMotionStyle: Sendable, Hashable {
    case full
    /// Reduce Motion: nothing moves along the rail; looks and the buoy's new
    /// place cross-fade over 200 ms, positions jump.
    case reduced
    /// Debug screenshots and relayouts: everything in its place at once.
    case snap

    var isFull: Bool { self == .full }
    /// The cross-fade for a change under Reduce Motion (fixtures `REDUCED_FADE_SECONDS`).
    var reducedFade: TimeInterval { self == .reduced ? TrackTiming.reducedFade : 0 }
}

/// The view timings the three panels share, pinned in
/// service/fixtures/track/continuum.json `motion` (`TrackContinuumViewTests`).
public enum TrackTiming {
    /// `BUOY_SLIDE_SECONDS`: the buoy's slide on a mode switch (sine ease-in-out).
    public static let buoySlide = ContinuumConstants.buoySlideSeconds
    /// `LOOK_FADE_SECONDS`: a crossed boat changes its look over this.
    public static let lookFade: TimeInterval = 0.25
    /// `LOOK_LEAD_SECONDS`: starting this long before the buoy reaches its bow.
    public static let lookLead = ContinuumConstants.lookLeadSeconds
    /// `REDUCED_FADE_SECONDS`: every change under Reduce Motion.
    public static let reducedFade: TimeInterval = 0.2
    /// `ROLE_FADE_SECONDS`: a leave-by passing (solid ↔ dashed, outline ↔ solid).
    public static let roleFade: TimeInterval = 0.6
    /// `STEP_GLIDE_SECONDS`: a minute step, and the glide under the pier at a departure.
    public static let stepGlide: TimeInterval = 1.2
    /// `DEPARTED_DRIFT_POINTS`: a departed boat drifts this far over its 2 minutes.
    public static let departedDrift = 10.0
    /// `ENTER_FADE_SECONDS`: a sailing entering the window fades in at the parked place.
    public static let enterFade: TimeInterval = 0.3
    /// `PLAN_FADE_SECONDS`: a plan, route or window change cross-fades the whole rail.
    public static let planFade: TimeInterval = 0.2
    /// `CAPTION_SECONDS`: a tap's caption shows this long.
    public static let caption: TimeInterval = 4
    /// `CAPTION_FADE_SECONDS`: it (and its tie) fades in and out over this.
    public static let captionFade: TimeInterval = 0.2
    /// `CAPTION_REWORD_SECONDS` and `CAPTION_REWORD_FROM`: re-worded on a mode switch, it fades up from 25 %.
    public static let captionReword: TimeInterval = 0.25
    public static let captionRewordFrom = 0.25
    /// `HOVER_SECONDS`: a pointer resting this long on a glyph shows its caption.
    public static let hover: TimeInterval = 0.3
    /// `TAP_REACH_POINTS`: a tap goes to the nearest glyph along the rail within this.
    public static let tapReach = 36.0
    /// `BUOY_HALO_POINTS`: the buoy's `panel` halo, drawn in front of missed and departed boats.
    public static let buoyHalo = 3.0
    /// `ROW_ECHO_OPACITY`: the captioned sailing's row gets this much `blue`.
    public static let rowEcho = 0.08
    /// A departed boat (and a boat leaving the rail) fades out over this.
    public static let goneFade: TimeInterval = 0.3
    /// Back from the background: a departure longer ago than this is simply placed, not glided.
    public static let departureGlideWindow: TimeInterval = 10
}

/// The shapes a sailing's glyph can take (spec §4): the boat the number is
/// for, an outline (WhenBoat's later boats), Woodstock's later-sailing mark,
/// the dashed outline (not for you any more, and a departed boat), and the
/// crowded bead and ring. A glyph cross-fades between them.
public enum GlyphShape: Int, CaseIterable, Sendable, Hashable {
    case solid, outline, later, dashed, bead, ring

    /// A bead or ring sits in its own time place on the waterline; the others are hulls.
    public var isBead: Bool { self == .bead || self == .ring }

    /// The engine's look on this product: Woodstock's later boats are the 70 % later-sailing mark.
    public static func of(_ look: GlyphLook, variant: TrackVariant) -> Self {
        switch look {
        case .solid: .solid
        case .outline: variant == .woodstock ? .later : .outline
        case .dashed, .gone: .dashed
        case .bead: .bead
        case .ring: .ring
        }
    }
}

/// What the foot draws, back to front (fixtures `motion.drawOrder`): the wave
/// up to the berth, boats past your leave time and the departed one, the
/// buoy in front of them, later boats, the boat the number is for, the pier
/// (over the departed boat), then the wave again over the pilings.
public enum TrackLayer: String, CaseIterable, Sendable, Hashable {
    case wave
    case pastLeave
    case departed
    case buoy
    case later
    case primary
    case pier
    case waveOverPilings

    /// The layer a role draws in; the resting boat is the primary.
    static func of(_ role: RailRole?) -> Self {
        switch role {
        case .pastLeave?: .pastLeave
        case .departed?: .departed
        case .later?, .parked?: .later
        case .primary?, nil: .primary
        }
    }
}

/// One glyph on the water: a sailing on the rail (keyed by its sailing id,
/// its identity across every mode switch), the v3 resting boat, or a
/// cross-fade's ghost.
public struct TrackGlyph: Sendable, Hashable {
    public var id: String
    /// The sailing it draws; nil for the resting boat and a ghost.
    public var sailingId: String?
    public var role: RailRole?
    public var minutes: Int
    /// The glyph's bow (its pier-side edge): a hull's center is 19 pt behind it, a bead's 3.
    public var bow: Tween
    public var opacity: Tween
    /// 0…1 per `GlyphShape`, cross-fading.
    public var weights: [Tween]
    /// The shape it is going to.
    public var shape: GlyphShape
    public var layer: TrackLayer
    /// A departed boat drifts from its departure on the injected clock.
    public var departedAt: Date?
    public var departsAt: Date
    /// Seconds behind the primary's bob, so two boats never bob in lockstep.
    public var bobLag: TimeInterval
    /// Set when it is going: it's removed after this frame time.
    public var gone: Date?
    /// The rider tapped it: its bob runs faster and it rocks for 2 s.
    public var wobble: TapWobble?

    init(
        id: String, sailingId: String?, role: RailRole?, minutes: Int, bow: Double, shape: GlyphShape, departedAt: Date?,
        departsAt: Date
    ) {
        self.id = id
        self.sailingId = sailingId
        self.role = role
        self.minutes = minutes
        self.bow = Tween(bow)
        opacity = Tween(1)
        weights = GlyphShape.allCases.map { Tween($0 == shape ? 1 : 0) }
        self.shape = shape
        layer = TrackLayer.of(role)
        self.departedAt = departedAt
        self.departsAt = departsAt
        bobLag = TrackScene.bobLag(role)
    }

    /// The shape it shows most at `t`: where its caption's tie and its tap target are.
    func dominant(at t: Date) -> GlyphShape {
        GlyphShape.allCases.max { weights[$0.rawValue].value(at: t) < weights[$1.rawValue].value(at: t) } ?? shape
    }
}

/// The leave-by buoy.
public struct TrackBuoy: Sendable, Hashable {
    public var x: Tween
    public var opacity: Tween
    public var gone: Date?
    /// The rider tapped it: it borrows the boat's bob and rocks for 2 s.
    public var wobble: TapWobble?
}

/// What the foot draws at one frame time.
public struct TrackFrame: Sendable, Hashable {
    public struct Boat: Sendable, Hashable {
        public var id: String
        public var sailingId: String?
        public var layer: TrackLayer
        /// The hull's center (the mark's 40 × 20 box), its bow 19 pt ahead.
        public var x: Double
        /// The top of the mark's box, in the wave box (0 at its top; −9 is the v3 pose).
        public var top: Double
        /// Degrees, positive is clockwise (bow down on a falling slope).
        public var tilt: Double
        /// A bead's or ring's center (3 pt behind the bow) and its waterline.
        public var beadX: Double
        public var beadY: Double
        public var opacity: Double
        /// 0…1 per `GlyphShape`.
        public var weights: [Double]

        public func weight(_ shape: GlyphShape) -> Double { weights[shape.rawValue] }
        /// Mostly a bead or ring: its tie and tap target are the bead's.
        public var isBead: Bool { weight(.bead) + weight(.ring) > 0.5 }
        /// Where a tap lands and a caption is centred.
        public var targetX: Double { isBead ? beadX : x }
    }

    public struct Buoy: Sendable, Hashable {
        public var x: Double
        /// The wave line at its x: the lamp buoy's waterline.
        public var y: Double
        public var opacity: Double
        /// Degrees added to its lean while it wobbles from a tap.
        public var rock = 0.0
    }

    /// The caption's tie: a 1 pt hairline from just under its glyph down to
    /// the caption lane, with a 1.5 pt dot at the glyph end.
    public struct Tie: Sendable, Hashable {
        public var x: Double
        /// The dot, in the wave box.
        public var y: Double
        public var opacity: Double
    }

    public var width: Double
    public var phase: Double
    /// The wave draws on left to right on a cold launch: the visible fraction.
    public var reveal: Double
    public var pierOpacity: Double
    public var buoys: [Buoy]
    public var boats: [Boat]
    public var tie: Tie?

    /// The berth: the docked boat's bow, where the pier begins.
    public var bow: Double { width - ContinuumConstants.berthInset }
    /// The wave line (wave-box y) at x, at this frame's phase: the pilings stand in it.
    public func waveY(_ x: Double) -> Double { TrackWave.y(x: x, width: width, phase: phase) }
}
