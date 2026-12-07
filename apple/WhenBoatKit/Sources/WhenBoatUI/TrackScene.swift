import CoreGraphics
import Foundation
import WhenBoatKit

// The track's scene (DRAFT spec, docs/design/studies/motion/spec-draft.md §2,
// §6, §8 and §9): the engine's successive tracks turned into glyphs and
// tweens. x belongs to the timetable: a boat moves only by a whole-minute
// step (1.2 s) or by sailing off at its departure (fading out over its first
// 12 pt past the berth, never passing behind the dock); everything else fades
// in place. `frame` evaluates it all, with the ambient, at a frame time.

/// Successive tracks turned into tweens. `apply` is called with each new
/// track (the engine's minute grid, a departure, new data, a flip); `frame`
/// evaluates everything at a frame time.
public struct TrackScene: Sendable, Hashable {
    public private(set) var glyphs: [TrackGlyph] = []
    public private(set) var buoys: [TrackBuoy] = []
    /// The boat that has left, while it lingers (and one fading out early).
    public private(set) var lingers: [TrackLinger] = []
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
    /// `SAIL_OFF_WINDOW_SECONDS`. With the lingering boat (spec §17.2) it is
    /// also how long after a departure the turn still plays: later than that,
    /// the mirrored outline is simply where the clock puts it.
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
    struct Change {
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
        /// Sailings the timetable says have just left (`track.departing`).
        var departing: Set<String> = []
        /// The one of them drawn as the lingering boat, if any.
        var lingering: String?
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
        var change = Change(
            t: t, now: input.now, full: motion.isFull, fade: motion.reducedFade, launching: launching,
            swapAll: motion.isFull && !first && (input.routeKey != routeKey || track.mode != mode || layout.still == isTrack),
            backward: lastNow.map { input.now < $0 } ?? false, rescaled: scale.map { $0 != next } ?? false)
        if relayout {
            // A new width: nothing glides or ghosts across the resized panel, and what was in flight ends.
            finish(at: t)
            glyphs.removeAll()
            buoys.removeAll()
            lingers.removeAll()
        }
        let lingering = Self.lingering(track, layout: layout)
        change.departing = Set(layout.still ? [] : track.departing.map(\.sailingId))
        change.lingering = lingering?.sailingId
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
        applyLinger(lingering, reduced: !style.isFull && style != .snap, change)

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
        } else if !c.swapAll && !c.backward && c.now >= g.departsAt, let id = g.sailingId, c.departing.contains(id) {
            // It has left and the timetable keeps it on the water for its linger window (spec
            // §17.2): no sail-off toward the pier. At its departure it cross-fades in place into
            // the mirrored outline (0.6 s); found later, or with no lingering boat drawn for it
            // (another boat is beside the berth), it fades where it is.
            let turning = c.lingering == id && c.now.timeIntervalSince(g.departsAt) <= Self.sailOffWindow
            let d = turning ? TrackPlayful.lingerTurn : TrackPlayful.lingerHiddenFade
            g.opacity.move(to: 0, at: c.t, duration: d, curve: .easeInOut)
            g.gone = c.t.addingTimeInterval(d)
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
        lingers.removeAll { $0.gone != nil }
        for i in lingers.indices { lingers[i].appear.set(lingers[i].appear.to) }
        for i in glyphs.indices {
            // A wobble ends with everything else: the time its bob gained goes with it.
            glyphs[i].wobble = nil
            glyphs[i].x.set(glyphs[i].x.to)
            glyphs[i].opacity.set(glyphs[i].opacity.to)
            glyphs[i].outline.set(glyphs[i].outline.to)
            glyphs[i].later.set(glyphs[i].later.to)
        }
        for i in buoys.indices {
            buoys[i].wobble = nil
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
        lingers.removeAll { $0.gone.map { $0 <= t } ?? false }
    }

    /// The latest instant a transition (a step, a fade, a sail-off, the draw-on) is still running; nil when none is.
    public func busyUntil(after t: Date) -> Date? {
        var ends: [Date] = [pier.end, reveal.end]
        for g in glyphs {
            // A glyph that is going is done when it's gone (a sail-off's x tween runs on past that).
            if let gone = g.gone {
                ends.append(gone)
            } else {
                ends += [g.x.end, g.opacity.end, g.outline.end, g.later.end]
                if let wobble = g.wobble { ends.append(wobble.end) }
            }
        }
        for b in buoys {
            ends += [b.x.end, b.opacity.end]
            if let gone = b.gone { ends.append(gone) } else if let wobble = b.wobble { ends.append(wobble.end) }
        }
        for l in lingers {
            ends.append(l.gone ?? l.appear.end)
            if l.gone == nil, let pull = l.pullUntil { ends.append(pull) }
        }
        return ends.filter { $0 > t }.max()
    }

    /// Everything at frame time `t`, riding `ambient`. `pixel` snaps the buoy's
    /// y to whole device pixels. `now` is the injected clock's instant, which
    /// alone places and fades the lingering boat (spec §17.2); nil is the
    /// instant the last track was computed at.
    public func frame(at t: Date, ambient: AmbientWave, pixel: Double = 0.5, now: Date? = nil) -> TrackFrame {
        let w = width
        let phase = ambient.phase(at: t)
        let dockY = TrackWave.y(x: w - TrackConstants.dockInset, width: w, phase: 0)
        func slope(_ x: Double) -> Double {
            (TrackWave.y(x: x + 1, width: w, phase: phase) - TrackWave.y(x: x - 1, width: w, phase: phase)) / 2
        }
        let clock = now ?? lastNow ?? .distantPast
        let lingers: [TrackFrame.Linger] = lingers.compactMap { l in
            if let gone = l.gone, gone <= t { return nil }
            guard let pose = l.pose(now: clock) else { return nil }
            let y = TrackWave.y(x: pose.x, width: w, phase: phase)
            // It rides the wave and bobs like any outline boat.
            let bob = ambient.bob(at: t, lag: Self.bobLag(.pastLeave))
            return TrackFrame.Linger(
                id: l.sailingId, x: pose.x, top: -9 + (y - dockY) + bob, tilt: 0.25 * atan(slope(pose.x)) * 180 / .pi,
                opacity: pose.opacity * l.appear.value(at: t))
        }
        let boats: [TrackFrame.Boat] = glyphs.compactMap { g in
            if let gone = g.gone, gone <= t { return nil }
            let x = g.x.value(at: t)
            let later = g.later.value(at: t)
            let y = TrackWave.y(x: x, width: w, phase: phase)
            let wobbling = g.wobble?.strength(at: t) ?? 0
            let bob =
                ambient.bob(at: t, lag: g.bobLag, ahead: g.wobble?.gained(at: t) ?? 0, strength: wobbling) * Self.bobScale(later: later)
            // Sailing off: opacity = 1 − (distance past the berth / 12 pt).
            let sail = g.sailFrom.map { max(0, min(1, 1 - (x - $0) / Self.sailFade)) } ?? 1
            return TrackFrame.Boat(
                id: g.id, x: x, top: -9 + (y - dockY) + bob, tilt: 0.25 * atan(slope(x)) * 180 / .pi + (g.wobble?.rock(at: t) ?? 0),
                opacity: g.opacity.value(at: t) * sail,
                outline: g.outline.value(at: t), later: later, dashed: g.dashed)
        }
        let buoys: [TrackFrame.Buoy] = buoys.compactMap { b in
            if let gone = b.gone, gone <= t { return nil }
            let x = b.x.value(at: t)
            let y = TrackWave.y(x: x, width: w, phase: phase)
            let snapped = pixel > 0 ? (y / pixel).rounded() * pixel : y
            // Tapped, it borrows the boat's bob and rocks; it settles back onto its pixel row.
            guard let wobble = b.wobble, wobble.isActive(at: t) else {
                return TrackFrame.Buoy(x: x, y: snapped, opacity: b.opacity.value(at: t))
            }
            return TrackFrame.Buoy(x: x, y: snapped + wobble.borrowedBob(at: t), opacity: b.opacity.value(at: t), rock: wobble.rock(at: t))
        }
        return TrackFrame(
            width: w, phase: phase, reveal: reveal.value(at: t), pierOpacity: pier.value(at: t), buoys: buoys, boats: boats,
            lingers: lingers)
    }
}

// MARK: Playful touches (spec §17)

extension TrackScene {
    /// The lingering boat this track draws, if any (spec §17.2): the latest
    /// departure only, heading out from the berth by up to 18 pt but never
    /// nearer than `passGap` to the buoy, and not at all when a drawn boat is
    /// within `overlap` of anywhere on its way (it has the lowest priority).
    static func lingering(_ track: Track, layout: TrackLayout) -> TrackLinger? {
        guard !layout.still, let d = track.departing.last else { return nil }
        let room = layout.buoyX.map { max(0, layout.xDock - ($0 + TrackConstants.passGap)) } ?? TrackPlayful.lingerDrift
        let drift = min(TrackPlayful.lingerDrift, room)
        if layout.boats.contains(where: { $0.drawn && $0.x > layout.xDock - drift - TrackConstants.overlap }) { return nil }
        return TrackLinger(
            sailingId: d.sailingId, departedAt: d.departedAt, lingerUntil: d.lingerUntil, from: layout.xDock, maxDrift: drift,
            standing: false, appear: Tween(1), gone: nil)
    }

    /// Brings the lingering boat on, keeps it, or takes it off. It appears with
    /// the turn (0.6 s) only at its departure; found later (back from the
    /// background, a route flip) it fades in where the clock puts it. Its end
    /// needs no transition: by `lingerUntil` the clock has faded it out.
    mutating func applyLinger(_ want: TrackLinger?, reduced: Bool, _ c: Change) {
        for i in lingers.indices where lingers[i].gone == nil && lingers[i].sailingId != want?.sailingId {
            let over = c.now >= lingers[i].lingerUntil
            let d = c.full ? (over ? 0 : 0.2) : c.fade
            lingers[i].gone = c.t.addingTimeInterval(d)
            if d > 0 { lingers[i].appear.move(to: 0, at: c.t, duration: d, curve: .easeInOut) } else { lingers[i].appear.set(0) }
        }
        guard var l = want else { return }
        l.standing = reduced
        if let i = lingers.firstIndex(where: { $0.gone == nil && $0.sailingId == l.sailingId }) {
            l.appear = lingers[i].appear
            l.pullUntil = reduced ? nil : lingers[i].pullUntil
            lingers[i] = l
            return
        }
        if c.launching {
            l.appear.set(0)
            l.appear.move(to: 1, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
        } else if c.full {
            let turning = !c.swapAll && !c.backward && c.now.timeIntervalSince(l.departedAt) <= Self.sailOffWindow
            l.appear.set(0)
            l.appear.move(to: 1, at: c.t, duration: turning ? TrackPlayful.lingerTurn : 0.2, curve: .easeInOut)
        } else if c.fade > 0 {
            l.appear.set(0)
            l.appear.move(to: 1, at: c.t, duration: c.fade, curve: .easeInOut)
        }
        // The injected clock places it; these are only the frames its first seconds need.
        let pulling = TrackPlayful.lingerDriftSeconds - c.now.timeIntervalSince(l.departedAt)
        if !reduced, c.full, pulling > 0 { l.pullUntil = c.t.addingTimeInterval(pulling) }
        lingers.append(l)
    }

    /// True while a lingering boat is drifting or fading on the injected
    /// clock, so the foot keeps drawing frames for it.
    public func isLingering(now: Date) -> Bool {
        lingers.contains { !$0.standing && $0.gone == nil && now < $0.lingerUntil }
    }

    /// A tap at `p` (the foot's points: y 0 is the top of the wave box) at
    /// frame time `t` (spec §17.1). Returns what it landed on: a drawn boat of
    /// `track.boats` or the buoy, within a 44 pt square centered on the glyph,
    /// the nearer center where two overlap. Never the pier, the lingering
    /// boat, the resting boat, a glyph on its way out, or anything while the
    /// foot rests or is frozen. With full motion the target wobbles for 2 s (a
    /// repeat tap restarts it); under Reduce Motion it is returned, for the
    /// haptic and the splash, and nothing moves.
    public mutating func tap(at p: CGPoint, at t: Date, ambient: AmbientWave, style: TrackMotionStyle) -> TrackTapTarget? {
        guard isTrack, style != .snap else { return nil }
        let f = frame(at: t, ambient: ambient, pixel: 0)
        let half = TrackPlayful.tapTarget / 2
        var best: (target: TrackTapTarget, distance: Double)?
        func offer(_ target: TrackTapTarget, x: Double, y: Double) {
            guard abs(p.x - x) <= half, abs(p.y - y) <= half else { return }
            let d = hypot(p.x - x, p.y - y)
            if d < (best?.distance ?? .infinity) { best = (target, d) }
        }
        for b in f.boats {
            guard let g = glyphs.first(where: { $0.id == b.id }), g.gone == nil, g.role != nil, let id = g.sailingId else { continue }
            // The mark's 40 × 20 box, by its middle.
            offer(.boat(id), x: b.x, y: b.top + 10)
        }
        if buoys.last?.gone == nil, let b = f.buoys.last { offer(.buoy, x: b.x, y: b.y - TrackPlayful.buoyCenter) }
        guard let target = best?.target else { return nil }
        if style.isFull { wobble(target, at: t) }
        return target
    }

    /// Starts the target's wobble at `t`, or restarts it from its current pose.
    mutating func wobble(_ target: TrackTapTarget, at t: Date) {
        func tapped(_ w: TapWobble?) -> TapWobble {
            guard var w else { return TapWobble(at: t) }
            w.tap(at: t)
            return w
        }
        switch target {
        case .boat(let id):
            guard let i = glyphs.firstIndex(where: { $0.sailingId == id && $0.gone == nil }) else { return }
            glyphs[i].wobble = tapped(glyphs[i].wobble)
        case .buoy:
            guard let i = buoys.lastIndex(where: { $0.gone == nil }) else { return }
            buoys[i].wobble = tapped(buoys[i].wobble)
        }
    }
}
