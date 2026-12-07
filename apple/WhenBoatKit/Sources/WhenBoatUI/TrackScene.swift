import Foundation
import WhenBoatKit

// The track's scene (DRAFT spec, docs/design/studies/motion/spec-draft.md §2,
// §6, §8 and §9): the engine's successive tracks turned into glyphs and
// tweens. x belongs to the timetable: a boat moves only by a whole-minute
// step (1.2 s) or by sailing off at its departure (fading out over its first
// 12 pt past the berth, never passing behind the dock); everything else fades
// in place. `frame` evaluates it all, with the ambient, at a frame time.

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
    }

    public var width: Double
    public var phase: Double
    /// The wave draws on left to right on a cold launch: the visible fraction.
    public var reveal: Double
    public var pierOpacity: Double
    public var buoys: [Buoy]
    public var boats: [Boat]

    public var xDock: Double { width - TrackConstants.dockInset }
    /// The docked boat's bow: the dock is drawn ahead of it and the label ends at it.
    public var bow: Double { xDock + 19 }
    /// The wave line (wave-box y) at x, at this frame's phase: the pilings stand in it.
    public func waveY(_ x: Double) -> Double { TrackWave.y(x: x, width: width, phase: phase) }
}

/// Successive tracks turned into tweens. `apply` is called with each new
/// track (the engine's minute grid, a departure, new data, a flip); `frame`
/// evaluates everything at a frame time.
public struct TrackScene: Sendable, Hashable {
    public private(set) var glyphs: [TrackGlyph] = []
    public private(set) var buoys: [TrackBuoy] = []
    public private(set) var pier = Tween(0)
    public private(set) var reveal = Tween(1)
    public private(set) var width = 0.0
    public private(set) var mode: TrackMode?
    /// Whether the last track drew as a track (countdown and wide enough).
    public private(set) var isTrack = false
    private var routeKey: String?
    private var lastNow: Date?
    /// The minutes-to-x mapping the last track was laid out with.
    private var scale: Scale?
    private var serial = 0

    public init() {}

    // The numbers and orders below marked "fixtures" are the two apps' shared view
    // rules, pinned in service/fixtures/track/cases.json `motion` (spec §10.6):
    // Android's TrackModel.kt has the same ones, and both test them against it.

    /// Back to front (fixtures `drawOrder`, the glyph board's rule): the wave
    /// up to the bow, the buoy, the boats, the pier, then the wave over the
    /// pilings. A boat past your leave time is drawn after the buoy, but the
    /// layout never puts one on it (`TrackConstants.passGap`).
    public static let drawOrder: [TrackLayer] = [.wave, .buoy, .boats, .pier, .waveOverPilings]
    /// Back to front among the boats (fixtures `boatOrder`); a boat that is
    /// leaving draws with the `pastLeave` ones.
    public static let boatOrder: [BoatRole] = [.next, .pastLeave, .primary]
    /// An outline boat has no speed dash (fixtures `OUTLINE_SPEED_DASH`, spec
    /// §2.4): the dash belongs to the one solid boat.
    public static let outlineSpeedDash = false
    /// Woodstock's later-sailing mark is the whole mark at 70 % (fixtures `LATER_MARK_SCALE`).
    public static let laterScale = 0.7

    /// Spec §8, "Back to the foreground": a departure this long ago is
    /// "departed while away", gone with no sail-off. (A boat that moved more
    /// than one minute meanwhile cross-fades to its place.) Fixtures
    /// `SAIL_OFF_WINDOW_SECONDS`.
    public static let sailOffWindow: TimeInterval = 10

    /// What maps minutes to x, as far as the engine sets it: when either
    /// changes (a location estimate arrives or changes band, a timing edit),
    /// every boat's place is remapped with the same minutes.
    struct Scale: Sendable, Hashable {
        var windowMinutes: Int
        var leaveMarkMinutes: Int?
    }

    /// Whether a boat whose place changed glides there (the 1.2 s minute
    /// step): only when its minutes changed by exactly one on an unchanged
    /// scale. More than a minute at once (back from the background, new
    /// data), or the same minutes on a new scale (the buoy moved),
    /// cross-fades in place instead: x changes only in whole-minute steps or
    /// at departure, and nothing crosses the track faster than the timetable
    /// does (spec §1). The same rule as Android's `glides`.
    static func glides(from: Int, to: Int, rescaled: Bool) -> Bool { !rescaled && abs(to - from) == 1 }
    /// Off-stage: where a departing boat heads, past the panel's trailing edge.
    static let offStage = 24.0
    /// A departing boat fades out over this many points past the berth, so it
    /// never passes behind the dock (owner decision 2026-12-06). Fixtures `SAIL_OFF_FADE_POINTS`.
    public static let sailFade = 12.0
    static let restId = "rest"

    /// The look for a role: (outline, later).
    static func look(_ role: BoatRole?) -> (Double, Double) {
        switch role {
        case .pastLeave?: (1, 0)
        case .next?: (1, 1)
        default: (0, 0)
        }
    }

    /// Seconds behind the primary's bob (fixtures `BOB_LAG_SECONDS`).
    public static func bobLag(_ role: BoatRole?) -> TimeInterval {
        switch role {
        case .pastLeave?: 1.5
        case .next?: 3
        default: 0
        }
    }

    /// How much of the ±1.5 pt bob a glyph takes (fixtures `BOB_SCALE`): the
    /// later-sailing mark bobs by its own scale, 70 %, and by more as it
    /// cross-fades into the boat (`later` 1 → 0).
    public static func bobScale(later: Double) -> Double { 1 - (1 - laterScale) * max(0, min(1, later)) }

    /// One `apply`: when it starts, and how.
    private struct Change {
        let t: Date
        let now: Date
        /// Full motion (not Reduce Motion, not a snap).
        let full: Bool
        /// Reduce Motion with Prefer Cross-Fade Transitions: 0.2; else 0.
        let fade: TimeInterval
        /// A cold launch: the wave draws on, everything fades in where it is.
        let launching: Bool
        /// A route flip or a mode change: the boats and markers cross-fade (200 ms).
        let swapAll: Bool
        /// The clock went back (new data with an earlier instant): nothing sails off.
        let backward: Bool
        /// The window or the leave mark changed: no boat glides to its remapped place.
        let rescaled: Bool
    }

    /// A glyph the track wants on the water.
    private struct Wanted {
        let id: String
        let boat: TrackBoat?
        let x: Double
    }

    /// Takes in a new track (`input.now` is the injected instant it was
    /// computed at). `t` is the frame time the change starts; `launch` draws
    /// the wave on and fades everything in where it is (a cold launch).
    /// `stale`: the shown answer is no longer current (`validUntil + 2 s`
    /// passed with no new one), so the foot draws as `rest`: the boats
    /// cross-fade (200 ms) to the v3 resting boat and the pier and buoy fade
    /// out (spec §7, "Settle and resume"). A fresh answer brings the track back.
    public mutating func apply(
        _ input: TrackFootInput, width: Double, style: TrackMotionStyle, launch: Bool, stale: Bool = false, at t: Date
    ) {
        // Reduce Motion (or a snap) ends whatever is in flight: nothing keeps moving under it.
        if !style.isFull { finish(at: t) }
        prune(at: t)
        let track = input.track
        var layout = Engine.trackLayout(track, width: width, variant: input.variant)
        if stale {
            layout.still = true
            layout.buoyX = nil
        }
        let next = Scale(windowMinutes: track.windowMinutes, leaveMarkMinutes: track.leaveMarkMinutes)
        let first = lastNow == nil
        let relayout = !first && abs(width - self.width) > 0.5
        // A cold launch draws on only while the track counts down; in rest everything simply appears.
        let launching = launch && style.isFull && !layout.still
        // A foot's first track without a launch, and a new width, put everything in its place at once.
        let motion: TrackMotionStyle = (first && !launching) || relayout ? .snap : style
        let change = Change(
            t: t, now: input.now, full: motion.isFull, fade: motion.reducedFade, launching: launching,
            swapAll: motion.isFull && !first && (input.routeKey != routeKey || track.mode != mode || layout.still == isTrack),
            backward: lastNow.map { input.now < $0 } ?? false, rescaled: scale.map { $0 != next } ?? false)
        if relayout {
            // A new width: nothing glides or ghosts across the resized panel, and what was in flight ends.
            finish(at: t)
            glyphs.removeAll()
            buoys.removeAll()
        }
        applyPier(still: layout.still, launch: launch, change)
        applyBuoy(layout.buoyX, change)

        // The boats on the water: the engine's, as the layout draws them; the resting boat in rest.
        let wanted: [Wanted] =
            layout.still
            ? [Wanted(id: Self.restId, boat: nil, x: layout.xDock)]
            : zip(track.boats, layout.boats).filter { $0.1.drawn }.map { Wanted(id: $0.0.sailingId, boat: $0.0, x: $0.1.x) }
        for w in wanted {
            if let i = glyphs.firstIndex(where: { $0.id == w.id }) {
                var g = glyphs[i]
                update(&g, to: w, change)
                glyphs[i] = g
            } else {
                glyphs.append(added(w, change))
            }
        }
        let ids = Set(wanted.map(\.id))
        for i in glyphs.indices where !ids.contains(glyphs[i].id) && glyphs[i].gone == nil {
            leave(&glyphs[i], change)
        }
        // Stable: within a layer, the order they came in.
        glyphs = glyphs.enumerated().sorted { ($0.element.z, $0.offset) < ($1.element.z, $1.offset) }.map(\.element)

        mode = track.mode
        isTrack = !layout.still
        routeKey = input.routeKey
        self.width = width
        lastNow = input.now
        scale = next
    }

    /// The pier and the wave's draw-on: only while the answer counts down.
    private mutating func applyPier(still: Bool, launch: Bool, _ c: Change) {
        let target = still ? 0.0 : 1
        if c.launching {
            pier.set(0)
            pier.move(to: target, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
            reveal.set(0)
            reveal.move(to: 1, at: c.t, duration: 0.7, curve: .easeOut)
            return
        }
        if launch || !c.full { reveal.set(1) }
        guard pier.to != target else { return }
        let d = c.full ? 0.2 : c.fade
        if d > 0 { pier.move(to: target, at: c.t, duration: d, curve: .easeInOut) } else { pier.set(target) }
    }

    private mutating func applyBuoy(_ x: Double?, _ c: Change) {
        let live = buoys.lastIndex { $0.gone == nil }
        if let i = live {
            if let x, !c.swapAll {
                // A location estimate or a timing change moves it (600 ms).
                if abs(buoys[i].x.to - x) > 0.01 {
                    if c.full { buoys[i].x.move(to: x, at: c.t, duration: 0.6, curve: .easeInOut) } else { buoys[i].x.set(x) }
                }
                return
            }
            let d = c.full ? 0.2 : c.fade
            buoys[i].gone = c.t.addingTimeInterval(d)
            if d > 0 { buoys[i].opacity.move(to: 0, at: c.t, duration: d, curve: .easeInOut) } else { buoys[i].opacity.set(0) }
        }
        guard let x else { return }
        var b = TrackBuoy(x: Tween(x), opacity: Tween(1), gone: nil)
        if c.launching {
            b.opacity.set(0)
            b.opacity.move(to: 1, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
        } else if c.full || c.fade > 0 {
            b.opacity.set(0)
            b.opacity.move(to: 1, at: c.t, duration: c.full ? 0.2 : c.fade, curve: .easeInOut)
        }
        buoys.append(b)
    }

    /// A boat already on the water: a minute step, a cross-fade to a farther
    /// place, or a new look for the same sailing.
    private mutating func update(_ g: inout TrackGlyph, to w: Wanted, _ c: Change) {
        let role = w.boat?.role
        let (outline, later) = Self.look(role)
        let minutes = w.boat?.minutesToDock ?? 0
        if g.gone != nil {
            // It was going (a route came back, a dropped glyph drawn again): back in place.
            g.gone = nil
            g.sailFrom = nil
            g.x.set(w.x)
            g.outline.set(outline)
            g.later.set(later)
            if c.full { g.opacity.move(to: 1, at: c.t, duration: 0.2, curve: .easeInOut) } else { g.opacity.set(1) }
        } else {
            if abs(g.x.to - w.x) > 0.01 {
                if !c.full {
                    g.x.set(w.x)
                } else if !Self.glides(from: g.minutes, to: minutes, rescaled: c.rescaled) {
                    // More than one minute (back from the background, new data), or the same
                    // minutes on a new scale (the buoy moved): a 200 ms cross-fade, never a glide.
                    glyphs.append(ghost(of: g, at: c.t))
                    g.x.set(w.x)
                    g.opacity.set(0)
                    g.opacity.move(to: 1, at: c.t, duration: 0.2, curve: .easeInOut)
                } else {
                    g.x.move(to: w.x, at: c.t, duration: 1.2, curve: .step)
                }
            }
            if g.role != role {
                // The same sailing, a new look: solid ↔ outline (600 ms), a later-sailing mark into the boat (300 ms).
                let d = c.full ? (g.role == .next ? 0.3 : 0.6) : c.fade
                if d > 0 {
                    g.outline.move(to: outline, at: c.t, duration: d, curve: .easeInOut)
                    g.later.move(to: later, at: c.t, duration: d, curve: .easeInOut)
                } else {
                    g.outline.set(outline)
                    g.later.set(later)
                }
            }
        }
        g.role = role
        g.minutes = minutes
        g.dashed = role == .pastLeave && w.boat?.reach == .cannot
        g.bobLag = Self.bobLag(role)
        g.departsAt = w.boat?.departsAt ?? .distantFuture
    }

    /// A boat that appears fades in where the timetable puts it: it never glides in.
    private func added(_ w: Wanted, _ c: Change) -> TrackGlyph {
        let role = w.boat?.role
        let (outline, later) = Self.look(role)
        var g = TrackGlyph(
            id: w.id, sailingId: w.boat?.sailingId, role: role, minutes: w.boat?.minutesToDock ?? 0, x: Tween(w.x), opacity: Tween(1),
            outline: Tween(outline), later: Tween(later), dashed: role == .pastLeave && w.boat?.reach == .cannot,
            departsAt: w.boat?.departsAt ?? .distantFuture, bobLag: Self.bobLag(role), gone: nil, sailFrom: nil)
        if c.launching {
            g.opacity.set(0)
            g.opacity.move(to: 1, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
        } else if c.full || c.fade > 0 {
            g.opacity.set(0)
            g.opacity.move(
                to: 1, at: c.t, duration: c.full ? (c.swapAll ? 0.2 : 0.3) : c.fade, curve: c.full && !c.swapAll ? .easeOut : .easeInOut)
        }
        return g
    }

    /// A boat no longer listed: it sails off at its departure, or fades where it is.
    private func leave(_ g: inout TrackGlyph, _ c: Change) {
        if !c.full {
            g.gone = c.t.addingTimeInterval(c.fade)
            if c.fade > 0 { g.opacity.move(to: 0, at: c.t, duration: c.fade, curve: .easeInOut) } else { g.opacity.set(0) }
        } else if !c.swapAll && !c.backward && c.now >= g.departsAt {
            if c.now.timeIntervalSince(g.departsAt) > Self.sailOffWindow {
                // It departed while the rider was away (the model wakes at
                // each departure, so only a return finds it this late): simply gone.
                g.opacity.set(0)
                g.gone = c.t
            } else {
                // The sail-off: it pulls away on the 2.4 s accelerating curve and
                // fades with the distance, gone 12 pt past the berth (about 0.7 s):
                // it never passes behind the dock.
                let from = g.x.value(at: c.t)
                g.sailFrom = from
                g.x.move(to: width + Self.offStage, at: c.t, duration: 2.4, curve: .accelerate)
                g.gone = Self.reaches(g.x, from + Self.sailFade, after: c.t)
            }
        } else {
            // It left the board (cancelled, a route switch, a mode change) or the overlap rule dropped it.
            g.opacity.move(to: 0, at: c.t, duration: 0.2, curve: .easeInOut)
            g.gone = c.t.addingTimeInterval(0.2)
        }
    }

    /// When a rising tween reaches `x` (within a millisecond); its end if it never does.
    static func reaches(_ tween: Tween, _ x: Double, after t: Date) -> Date {
        guard tween.to > x, tween.end > t else { return max(t, tween.end) }
        var lo = t
        var hi = tween.end
        while hi.timeIntervalSince(lo) > 0.001 {
            let mid = lo.addingTimeInterval(hi.timeIntervalSince(lo) / 2)
            if tween.value(at: mid) < x { lo = mid } else { hi = mid }
        }
        return hi
    }

    private mutating func ghost(of g: TrackGlyph, at t: Date) -> TrackGlyph {
        serial += 1
        var ghost = g
        ghost.id = "\(g.id)#\(serial)"
        ghost.sailingId = nil
        ghost.x.set(g.x.value(at: t))
        ghost.opacity.move(to: 0, at: t, duration: 0.2, curve: .easeInOut)
        ghost.gone = t.addingTimeInterval(0.2)
        return ghost
    }

    /// Ends every transition in flight at `t`, in its end state: a step lands,
    /// a fade completes, a sail-off or a boat fading out is gone, the wave is
    /// drawn. Reduce Motion turned on mid-transition calls it through `apply`
    /// (spec §8), so no frame is needed after it.
    public mutating func finish(at t: Date) {
        glyphs.removeAll { $0.gone != nil }
        buoys.removeAll { $0.gone != nil }
        for i in glyphs.indices {
            glyphs[i].x.set(glyphs[i].x.to)
            glyphs[i].opacity.set(glyphs[i].opacity.to)
            glyphs[i].outline.set(glyphs[i].outline.to)
            glyphs[i].later.set(glyphs[i].later.to)
        }
        for i in buoys.indices {
            buoys[i].x.set(buoys[i].x.to)
            buoys[i].opacity.set(buoys[i].opacity.to)
        }
        pier.set(pier.to)
        reveal.set(1)
    }

    /// Drops what has finished going.
    public mutating func prune(at t: Date) {
        glyphs.removeAll { $0.gone.map { $0 <= t } ?? false }
        buoys.removeAll { $0.gone.map { $0 <= t } ?? false }
    }

    /// The latest instant a transition (a step, a fade, a sail-off, the draw-on) is still running; nil when none is.
    public func busyUntil(after t: Date) -> Date? {
        var ends: [Date] = [pier.end, reveal.end]
        for g in glyphs {
            // A glyph that is going is done when it's gone (a sail-off's x tween runs on past that).
            if let gone = g.gone { ends.append(gone) } else { ends += [g.x.end, g.opacity.end, g.outline.end, g.later.end] }
        }
        for b in buoys {
            ends += [b.x.end, b.opacity.end]
            if let gone = b.gone { ends.append(gone) }
        }
        return ends.filter { $0 > t }.max()
    }

    /// Everything at frame time `t`, riding `ambient`. `pixel` snaps the buoy's y to whole device pixels.
    public func frame(at t: Date, ambient: AmbientWave, pixel: Double = 0.5) -> TrackFrame {
        let w = width
        let phase = ambient.phase(at: t)
        let dockY = TrackWave.y(x: w - TrackConstants.dockInset, width: w, phase: 0)
        let boats: [TrackFrame.Boat] = glyphs.compactMap { g in
            if let gone = g.gone, gone <= t { return nil }
            let x = g.x.value(at: t)
            let later = g.later.value(at: t)
            let y = TrackWave.y(x: x, width: w, phase: phase)
            let slope = (TrackWave.y(x: x + 1, width: w, phase: phase) - TrackWave.y(x: x - 1, width: w, phase: phase)) / 2
            let bob = ambient.bob(at: t, lag: g.bobLag) * Self.bobScale(later: later)
            // Sailing off: opacity = 1 − (distance past the berth / 12 pt).
            let sail = g.sailFrom.map { max(0, min(1, 1 - (x - $0) / Self.sailFade)) } ?? 1
            return TrackFrame.Boat(
                id: g.id, x: x, top: -9 + (y - dockY) + bob, tilt: 0.25 * atan(slope) * 180 / .pi, opacity: g.opacity.value(at: t) * sail,
                outline: g.outline.value(at: t), later: later, dashed: g.dashed)
        }
        let buoys: [TrackFrame.Buoy] = buoys.compactMap { b in
            if let gone = b.gone, gone <= t { return nil }
            let x = b.x.value(at: t)
            let y = TrackWave.y(x: x, width: w, phase: phase)
            return TrackFrame.Buoy(x: x, y: pixel > 0 ? (y / pixel).rounded() * pixel : y, opacity: b.opacity.value(at: t))
        }
        return TrackFrame(width: w, phase: phase, reveal: reveal.value(at: t), pierOpacity: pier.value(at: t), buoys: buoys, boats: boats)
    }
}
