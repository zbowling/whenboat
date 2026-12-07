import Foundation
import WhenBoatKit

// The track scene's values (DRAFT spec, docs/design/studies/motion/spec-draft.md):
// how a change is shown, a glyph and the buoy as `TrackScene` keeps them, the
// drawing's layers, and one frame as `TrackDrawing` draws it.

/// How a change is shown (spec §9's "Reduce Motion" column).
public enum TrackMotionStyle: Sendable, Hashable {
    case full
    /// Reduce Motion: positions jump and changes are immediate, or 200 ms
    /// cross-fades with Prefer Cross-Fade Transitions.
    case reduced(crossFade: Bool)
    /// Debug screenshots and relayouts: everything in its place at once.
    case snap

    var isFull: Bool { self == .full }
    /// The fade for what spec §9 calls "immediate", "appears" or "disappears".
    var reducedFade: TimeInterval { self == .reduced(crossFade: true) ? 0.2 : 0 }
}

/// One glyph on the water: a sailing's mark (solid, outline, or Woodstock's
/// later-sailing mark), or the v3 resting boat.
public struct TrackGlyph: Sendable, Hashable {
    public var id: String
    /// The sailing it draws; nil for the resting boat and a cross-fade's ghost.
    public var sailingId: String?
    public var role: BoatRole?
    public var minutes: Int
    public var x: Tween
    public var opacity: Tween
    /// 0 the solid mark, 1 the outline.
    public var outline: Tween
    /// 1 Woodstock's later-sailing mark (the whole mark, small, as an outline).
    public var later: Tween
    /// A confident `cannot`: the outline is dashed.
    public var dashed: Bool
    public var departsAt: Date
    /// Seconds behind the primary's bob, so two boats never bob in lockstep.
    public var bobLag: TimeInterval
    /// Set when it is going: it's removed after this frame time.
    public var gone: Date?
    /// Set when it is sailing off: the x it left from. It fades with the
    /// distance from there and is gone `TrackScene.sailFade` points on.
    public var sailFrom: Double?
    /// The rider tapped it (spec §17.1): its bob runs faster and it rocks for 2 s.
    public var wobble: TapWobble?

    /// Drawing order among the boats (`TrackScene.boatOrder`): later-sailing
    /// marks at the back, the boat the number is about in front.
    var z: Int {
        // A boat that is going, the resting boat and a ghost have no listed role.
        let leaving = TrackScene.boatOrder.firstIndex(of: .pastLeave) ?? 1
        if gone != nil { return leaving }
        return role.flatMap { TrackScene.boatOrder.firstIndex(of: $0) } ?? TrackScene.boatOrder.count - 1
    }
}

/// What the foot draws, as layers (`TrackScene.drawOrder`).
public enum TrackLayer: String, Sendable, Hashable {
    /// The wave up to the docked boat's bow.
    case wave
    case buoy
    case boats
    case pier
    /// The wave again from the bow on: the water runs over the pilings' feet.
    case waveOverPilings
}

/// The leave-by buoy.
public struct TrackBuoy: Sendable, Hashable {
    public var x: Tween
    public var opacity: Tween
    public var gone: Date?
    /// The rider tapped it (spec §17.1): it borrows the boat's bob and rocks for 2 s.
    public var wobble: TapWobble?
}

/// What the foot draws at one frame time.
public struct TrackFrame: Sendable, Hashable {
    public struct Boat: Sendable, Hashable {
        public var id: String
        /// The center of the mark's 40 × 20 box.
        public var x: Double
        /// The top of the mark's box, in the wave box (0 at its top; −9 is the v3 pose).
        public var top: Double
        /// Degrees, positive is clockwise (bow down on a falling slope).
        public var tilt: Double
        public var opacity: Double
        public var outline: Double
        public var later: Double
        public var dashed: Bool
    }

    public struct Buoy: Sendable, Hashable {
        public var x: Double
        /// The wave line at its x: the lamp buoy's waterline.
        public var y: Double
        public var opacity: Double
        /// Degrees added to its lean while it wobbles from a tap.
        public var rock = 0.0
    }

    /// The boat that has left (spec §17.2): a mirrored outline, its bow away
    /// from the pier, with no label. Never solid, never dashed, never tappable.
    public struct Linger: Sendable, Hashable {
        public var id: String
        public var x: Double
        public var top: Double
        public var tilt: Double
        public var opacity: Double
    }

    public var width: Double
    public var phase: Double
    /// The wave draws on left to right on a cold launch: the visible fraction.
    public var reveal: Double
    public var pierOpacity: Double
    public var buoys: [Buoy]
    public var boats: [Boat]
    /// Drawn behind every listed boat.
    public var lingers: [Linger] = []

    public var xDock: Double { width - TrackConstants.dockInset }
    /// The docked boat's bow: the dock is drawn ahead of it and the label ends at it.
    public var bow: Double { xDock + 19 }
    /// The wave line (wave-box y) at x, at this frame's phase: the pilings stand in it.
    public func waveY(_ x: Double) -> Double { TrackWave.y(x: x, width: width, phase: phase) }
}
