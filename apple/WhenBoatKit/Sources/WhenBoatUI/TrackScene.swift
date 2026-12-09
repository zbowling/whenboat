import CoreGraphics
import Foundation
import WhenBoatKit

// The track's scene, the stable rail (docs/design/track-continuum.md §4): the
// engine's successive rails turned into glyphs and tweens. Every sailing keeps
// its place by time alone. A boat moves only by a whole-minute step (1.2 s),
// by gliding on under the pier at its departure, or by the catchable hold's
// few points while the buoy slides; a mode switch slides only the buoy (600
// ms, sine), and each boat it crosses changes its look as it is crossed, the
// light hopping in one beat. Everything else fades in place. `frame`
// evaluates it all, with the ambient, at a frame time.

/// Successive rails turned into tweens. `apply` is called with each new rail
/// (the engine's minute grid, a departure, new data, a mode switch); `frame`
/// evaluates everything at a frame time.
public struct TrackScene: Sendable, Hashable {
    public private(set) var glyphs: [TrackGlyph] = []
    public private(set) var buoys: [TrackBuoy] = []
    public private(set) var pier = Tween(0)
    public private(set) var reveal = Tween(1)
    public private(set) var width = 0.0
    public private(set) var mode: TrackMode?
    /// Whether the last rail drew as a track (countdown and wide enough).
    public private(set) var isTrack = false
    /// The buoy's last slide on a mode switch.
    public private(set) var slide: Slide?
    /// The glyph the caption is tied to, and the tie's opacity.
    public private(set) var tieTarget: TrackTapTarget?
    public private(set) var tieOpacity = Tween(0)
    private var routeKey: String?
    private var windowMinutes: Int?
    private var buoyMinutes: Int?
    private var lastNow: Date?
    private var primaryId: String?
    private var variant = TrackVariant.whenboat
    /// A departed boat drifts on the injected clock (not under Reduce Motion: it is placed, then fades).
    private var drifts = true
    private var serial = 0

    public init() {}

    /// A slide of the buoy: from, to, and when it started.
    public struct Slide: Sendable, Hashable {
        public var from: Double
        public var to: Double
        public var start: Date
    }

    /// Woodstock's later-sailing mark is the whole mark at 70 % (fixtures `LATER_MARK_SCALE`).
    public static let laterScale = 0.7
    static let restId = "rest"

    /// Back to front (fixtures `motion.drawOrder` in continuum.json).
    public static let drawOrder = TrackLayer.allCases

    /// Seconds behind the primary's bob (fixtures `BOB_LAG_SECONDS`, by look:
    /// the boat the number is for, past your leave time, later).
    public static func bobLag(_ role: RailRole?) -> TimeInterval {
        switch role {
        case .pastLeave?, .departed?: 1.5
        case .later?, .parked?: 3
        case .primary?, nil: 0
        }
    }

    /// How much of the ±1.5 pt bob a glyph takes (fixtures `BOB_SCALE`): the
    /// later-sailing mark bobs by its own scale, 70 %.
    public static func bobScale(later: Double) -> Double { 1 - (1 - laterScale) * max(0, min(1, later)) }

    /// One `apply`: when it starts, and how.
    struct Change {
        let t: Date
        let now: Date
        /// Full motion (not Reduce Motion, not a snap).
        let full: Bool
        /// Reduce Motion's cross-fade (0.2), else 0.
        let fade: TimeInterval
        /// A cold launch: the wave draws on, everything fades in where it is.
        let launching: Bool
        /// A route flip, a plan change (a new window), rest ↔ countdown: the whole rail cross-fades (200 ms).
        let swapAll: Bool
        /// The buoy moved for the way of getting there (a mode switch, a location estimate): no boat moves.
        let modeSwitch: Bool
        /// The clock went back (new data with an earlier instant): nothing glides.
        let backward: Bool
    }

    /// A glyph the rail wants on the water.
    struct Wanted {
        let id: String
        let boat: RailBoat?
        let bow: Double
        let shape: GlyphShape
        let opacity: Double
    }

    /// Takes in a new rail (`input.now` is the injected instant it was
    /// computed at). `t` is the frame time the change starts; `launch` draws
    /// the wave on and fades everything in where it is (a cold launch).
    /// `stale`: the shown answer is no longer current (`validUntil + 2 s`
    /// passed with no new one), so the foot draws as rest: the boats
    /// cross-fade to the v3 resting boat and the pier and buoy fade out.
    public mutating func apply(
        _ input: TrackFootInput, width: Double, style: TrackMotionStyle, launch: Bool, stale: Bool = false, at t: Date
    ) {
        // Reduce Motion (or a snap) ends whatever is in flight: nothing keeps moving under it.
        if !style.isFull { finish(at: t) }
        prune(at: t)
        let rail = input.rail
        var layout = Engine.continuumLayout(rail, width: width)
        if stale {
            layout.still = true
            layout.buoyX = nil
            layout.glyphs = []
        }
        let first = lastNow == nil
        let relayout = !first && abs(width - self.width) > 0.5
        let launching = launch && style.isFull && !layout.still
        // A foot's first rail without a launch, and a new width, put everything in its place at once.
        let motion: TrackMotionStyle = (first && !launching) || relayout ? .snap : style
        let replan =
            !first
            && (input.routeKey != routeKey || rail.mode != mode || layout.still == isTrack || rail.windowMinutes != windowMinutes
                || input.variant != variant)
        let c = Change(
            t: t, now: input.now, full: motion.isFull, fade: motion.reducedFade, launching: launching,
            swapAll: replan && motion != .snap, modeSwitch: !first && !replan && rail.buoyMinutes != buoyMinutes,
            backward: lastNow.map { input.now < $0 } ?? false)
        if relayout {
            // A new width: nothing glides or ghosts across the resized panel, and what was in flight ends.
            finish(at: t)
            glyphs.removeAll()
            buoys.removeAll()
        }
        applyPier(still: layout.still, launch: launch, c)
        let slid = applyBuoy(layout.buoyX, c)
        if let slid { slide = slid }

        let wanted: [Wanted] =
            layout.still
            ? [Wanted(id: Self.restId, boat: nil, bow: layout.xBerth, shape: .solid, opacity: 1)]
            : zip(rail.boats, layout.glyphs).filter { $0.1.drawn }.map {
                Wanted(
                    id: $0.0.sailingId, boat: $0.0, bow: $0.1.bow, shape: GlyphShape.of($0.1.look, variant: input.variant),
                    opacity: $0.1.opacity)
            }
        // The light hops in one beat (spec §4): the old and the new lit boat change together.
        let newPrimary = rail.boats.first { $0.role == .primary }?.sailingId
        func bowOf(_ id: String?) -> Double {
            guard let id else { return -.greatestFiniteMagnitude }
            return wanted.first { $0.id == id }?.bow ?? glyphs.first { $0.sailingId == id }?.bow.to ?? -.greatestFiniteMagnitude
        }
        let hop =
            slid.map { Engine.continuumLightHop(fromX: $0.from, toX: $0.to, oldBow: bowOf(primaryId), newBow: bowOf(newPrimary)) } ?? 0
        let lit: Set<String> = Set([primaryId, newPrimary].compactMap { $0 })
        for w in wanted {
            let delay =
                lit.contains(w.id) ? hop : slid.flatMap { Engine.continuumLookDelay(fromX: $0.from, toX: $0.to, bow: w.bow) } ?? hop
            if let i = glyphs.firstIndex(where: { $0.id == w.id }) {
                var g = glyphs[i]
                update(&g, to: w, c, sliding: slid != nil, lookDelay: delay)
                glyphs[i] = g
            } else {
                glyphs.append(added(w, c))
            }
        }
        let ids = Set(wanted.map(\.id))
        for i in glyphs.indices where !ids.contains(glyphs[i].id) && glyphs[i].gone == nil {
            let d = c.full ? (c.swapAll ? TrackTiming.planFade : TrackTiming.goneFade) : c.fade
            glyphs[i].opacity.move(to: 0, at: t, duration: d, curve: .easeInOut)
            if d == 0 { glyphs[i].opacity.set(0) }
            glyphs[i].gone = t.addingTimeInterval(d)
        }
        if tieTarget.map({ target in !targetIds(rail: rail, layout: layout).contains(target.markId) }) ?? false {
            // Its glyph left the rail: the tie goes with it.
            tie(nil, at: t, fade: c.full ? TrackTiming.captionFade : c.fade)
        }

        mode = rail.mode
        isTrack = !layout.still
        routeKey = input.routeKey
        windowMinutes = rail.windowMinutes
        buoyMinutes = rail.buoyMinutes
        primaryId = newPrimary
        variant = input.variant
        drifts = style != .reduced
        self.width = width
        lastNow = input.now
    }

    /// The ids a caption can follow on this rail: its drawn glyphs and the buoy.
    private func targetIds(rail: Rail, layout: RailLayout) -> Set<String> {
        var ids = Set(zip(rail.boats, layout.glyphs).filter { $0.1.drawn && !layout.still }.map(\.0.sailingId))
        if layout.buoyX != nil { ids.insert("buoy") }
        return ids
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
        let d = c.full ? TrackTiming.planFade : c.fade
        if d > 0 { pier.move(to: target, at: c.t, duration: d, curve: .easeInOut) } else { pier.set(target) }
    }

    /// The buoy: it slides to a new place for a new way of getting there
    /// (600 ms, sine), fades in at it under Reduce Motion, and cross-fades
    /// with the rest of the rail on a route or plan change. Returns the slide.
    private mutating func applyBuoy(_ x: Double?, _ c: Change) -> Slide? {
        if let i = buoys.lastIndex(where: { $0.gone == nil }) {
            if let x, !c.swapAll {
                guard abs(buoys[i].x.to - x) > 0.01 else { return nil }
                let from = buoys[i].x.value(at: c.t)
                if c.full {
                    buoys[i].x.move(to: x, at: c.t, duration: TrackTiming.buoySlide, curve: .sine)
                    return abs(x - from) > ContinuumConstants.slideMinPoints ? Slide(from: from, to: x, start: c.t) : nil
                }
                buoys[i].x.set(x)
                if c.fade > 0 {
                    // Reduce Motion: it fades in at its new place.
                    buoys[i].opacity.set(0)
                    buoys[i].opacity.move(to: 1, at: c.t, duration: c.fade, curve: .easeInOut)
                }
                return nil
            }
            let d = c.full ? TrackTiming.planFade : c.fade
            buoys[i].gone = c.t.addingTimeInterval(d)
            if d > 0 { buoys[i].opacity.move(to: 0, at: c.t, duration: d, curve: .easeInOut) } else { buoys[i].opacity.set(0) }
        }
        guard let x else { return nil }
        var b = TrackBuoy(x: Tween(x), opacity: Tween(1), gone: nil)
        if c.launching {
            b.opacity.set(0)
            b.opacity.move(to: 1, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
        } else if c.full || c.fade > 0 {
            b.opacity.set(0)
            b.opacity.move(
                to: 1, at: c.t, duration: c.full ? (c.swapAll ? TrackTiming.planFade : TrackTiming.enterFade) : c.fade, curve: .easeInOut)
        }
        buoys.append(b)
        return nil
    }

    /// A glyph already on the water: a minute step, the glide under the pier,
    /// a cross-fade to a farther place, or a new look for the same sailing.
    private mutating func update(_ g: inout TrackGlyph, to w: Wanted, _ c: Change, sliding: Bool, lookDelay: TimeInterval) {
        let role = w.boat?.role
        let minutes = w.boat?.minutesToDock ?? 0
        if g.gone != nil {
            // It was going (a route came back, a crowded glyph drawn again): back in place.
            g.gone = nil
            g.bow.set(w.bow)
            for s in GlyphShape.allCases { g.weights[s.rawValue].set(s == w.shape ? 1 : 0) }
            g.shape = w.shape
            let d = c.full ? TrackTiming.planFade : c.fade
            if d > 0 { g.opacity.move(to: w.opacity, at: c.t, duration: d, curve: .easeInOut) } else { g.opacity.set(w.opacity) }
        } else {
            let departing = role == .departed && g.role != .departed
            if c.swapAll && c.full {
                // A plan change or a route flip: the whole rail cross-fades (200 ms), nothing glides.
                glyphs.append(ghost(of: g, at: c.t))
                g.bow.set(w.bow)
                for s in GlyphShape.allCases { g.weights[s.rawValue].set(s == w.shape ? 1 : 0) }
                g.shape = w.shape
                g.opacity.set(0)
                g.opacity.move(to: w.opacity, at: c.t, duration: TrackTiming.planFade, curve: .easeInOut)
            } else if abs(g.bow.to - w.bow) > 0.01 {
                if !c.full {
                    g.bow.set(w.bow)
                } else if departing, !c.backward, let at = w.boat?.departsAt,
                    c.now.timeIntervalSince(at) <= TrackTiming.departureGlideWindow
                {
                    // It glides on past the berth, under the pier (1.2 s): it never sails back across the water.
                    g.bow.move(to: w.bow, at: c.t, duration: TrackTiming.stepGlide, curve: .step)
                } else if !departing, !c.backward, !c.swapAll, abs(g.minutes - minutes) == 1 {
                    g.bow.move(to: w.bow, at: c.t, duration: TrackTiming.stepGlide, curve: .step)
                } else if sliding, abs(g.bow.to - w.bow) < 8 {
                    // The catchable hold, while the buoy slides near the pier: a few points, with the buoy.
                    g.bow.move(to: w.bow, at: c.t, duration: TrackTiming.buoySlide, curve: .sine)
                } else {
                    // More than one minute (back from the background, new data), a crowded boat
                    // waiting at the rail's start: a cross-fade in place, never a glide.
                    glyphs.append(ghost(of: g, at: c.t))
                    g.bow.set(w.bow)
                    g.opacity.set(0)
                    g.opacity.move(to: w.opacity, at: c.t, duration: TrackTiming.planFade, curve: .easeInOut)
                }
            }
            if w.shape != g.shape, !(c.swapAll && c.full) {
                // Crossed by the buoy: 250 ms from just before the crossing; the leave-by passing: 600 ms.
                let d = c.full ? (c.modeSwitch ? TrackTiming.lookFade : TrackTiming.roleFade) : c.fade
                let delay = c.full && c.modeSwitch ? lookDelay : 0
                for s in GlyphShape.allCases {
                    let to = s == w.shape ? 1.0 : 0
                    if d > 0 {
                        g.weights[s.rawValue].move(to: to, at: c.t, duration: d, curve: .easeInOut, delay: delay)
                    } else {
                        g.weights[s.rawValue].set(to)
                    }
                }
                g.shape = w.shape
            }
            if abs(g.opacity.to - w.opacity) > 0.001, !(c.swapAll && c.full) {
                // A departure dims over its glide; the minute after, a quiet fade.
                let d = c.full ? (departing ? TrackTiming.stepGlide : TrackTiming.enterFade) : c.fade
                if d > 0 { g.opacity.move(to: w.opacity, at: c.t, duration: d, curve: .easeInOut) } else { g.opacity.set(w.opacity) }
            }
        }
        g.role = role
        g.minutes = minutes
        g.layer = TrackLayer.of(role)
        g.bobLag = Self.bobLag(role)
        g.departsAt = w.boat?.departsAt ?? .distantFuture
        g.departedAt = role == .departed ? w.boat?.departsAt : nil
    }

    /// A glyph that appears fades in where the timetable puts it: it never glides in.
    private func added(_ w: Wanted, _ c: Change) -> TrackGlyph {
        let role = w.boat?.role
        var g = TrackGlyph(
            id: w.id, sailingId: w.boat?.sailingId, role: role, minutes: w.boat?.minutesToDock ?? 0, bow: w.bow, shape: w.shape,
            departedAt: role == .departed ? w.boat?.departsAt : nil, departsAt: w.boat?.departsAt ?? .distantFuture)
        g.opacity.set(w.opacity)
        if c.launching {
            g.opacity.set(0)
            g.opacity.move(to: w.opacity, at: c.t, duration: 0.4, curve: .easeOut, delay: 0.3)
        } else if c.full || c.fade > 0 {
            g.opacity.set(0)
            let d = c.full ? (c.swapAll ? TrackTiming.planFade : TrackTiming.enterFade) : c.fade
            g.opacity.move(to: w.opacity, at: c.t, duration: d, curve: c.full && !c.swapAll ? .easeOut : .easeInOut)
        }
        return g
    }

    private mutating func ghost(of g: TrackGlyph, at t: Date) -> TrackGlyph {
        serial += 1
        var ghost = g
        ghost.id = "\(g.id)#\(serial)"
        ghost.sailingId = nil
        ghost.bow.set(g.bow.value(at: t))
        ghost.opacity.move(to: 0, at: t, duration: TrackTiming.planFade, curve: .easeInOut)
        ghost.gone = t.addingTimeInterval(TrackTiming.planFade)
        ghost.wobble = nil
        return ghost
    }

    /// Ends every transition in flight at `t`, in its end state: a step lands,
    /// a slide arrives, a fade completes, a glyph fading out is gone, the wave
    /// is drawn. Reduce Motion turned on mid-transition calls it through
    /// `apply`, so no frame is needed after it.
    public mutating func finish(at t: Date) {
        glyphs.removeAll { $0.gone != nil }
        buoys.removeAll { $0.gone != nil }
        for i in glyphs.indices {
            // A wobble ends with everything else: the time its bob gained goes with it.
            glyphs[i].wobble = nil
            glyphs[i].bow.set(glyphs[i].bow.to)
            glyphs[i].opacity.set(glyphs[i].opacity.to)
            for s in glyphs[i].weights.indices { glyphs[i].weights[s].set(glyphs[i].weights[s].to) }
        }
        for i in buoys.indices {
            buoys[i].wobble = nil
            buoys[i].x.set(buoys[i].x.to)
            buoys[i].opacity.set(buoys[i].opacity.to)
        }
        tieOpacity.set(tieOpacity.to)
        if tieOpacity.to == 0 { tieTarget = nil }
        slide = nil
        pier.set(pier.to)
        reveal.set(1)
    }

    /// Drops what has finished going.
    public mutating func prune(at t: Date) {
        glyphs.removeAll { $0.gone.map { $0 <= t } ?? false }
        buoys.removeAll { $0.gone.map { $0 <= t } ?? false }
        if tieOpacity.to == 0, !tieOpacity.isActive(at: t) { tieTarget = nil }
    }

    /// The latest instant a transition (a step, a slide, a fade, the draw-on,
    /// a wobble, the tie) is still running; nil when none is.
    public func busyUntil(after t: Date) -> Date? {
        var ends: [Date] = [pier.end, reveal.end, tieOpacity.end]
        for g in glyphs {
            if let gone = g.gone {
                ends.append(gone)
            } else {
                ends += [g.bow.end, g.opacity.end] + g.weights.map(\.end)
                if let wobble = g.wobble { ends.append(wobble.end) }
            }
        }
        for b in buoys {
            ends += [b.x.end, b.opacity.end]
            if let gone = b.gone { ends.append(gone) } else if let wobble = b.wobble { ends.append(wobble.end) }
        }
        return ends.filter { $0 > t }.max()
    }

    /// True while a departed boat drifts on the injected clock: the foot keeps drawing a few frames a second for it.
    public func isDrifting(now: Date) -> Bool {
        drifts && glyphs.contains { g in g.gone == nil && g.departedAt.map { now.timeIntervalSince($0) < 120 } ?? false }
    }

    /// Everything at frame time `t`, riding `ambient`. `pixel` snaps the buoy's
    /// y to whole device pixels. `now` is the injected clock's instant, which
    /// alone moves a departed boat's drift (nil: the instant the last rail
    /// was computed at).
    public func frame(at t: Date, ambient: AmbientWave, pixel: Double = 0.5, now: Date? = nil) -> TrackFrame {
        let w = width
        let phase = ambient.phase(at: t)
        let dockY = TrackWave.y(x: w - ContinuumConstants.berthInset - ContinuumConstants.bowToCenter, width: w, phase: 0)
        func waveY(_ x: Double) -> Double { TrackWave.y(x: x, width: w, phase: phase) }
        func slope(_ x: Double) -> Double { (waveY(x + 1) - waveY(x - 1)) / 2 }
        let clock = now ?? lastNow ?? .distantPast
        let boats: [TrackFrame.Boat] = glyphs.compactMap { g in
            if let gone = g.gone, gone <= t { return nil }
            var bow = g.bow.value(at: t)
            if drifts, let at = g.departedAt {
                bow += TrackTiming.departedDrift * max(0, min(1, clock.timeIntervalSince(at) / 120))
            }
            let x = bow - ContinuumConstants.bowToCenter
            let weights = g.weights.map { $0.value(at: t) }
            let wobbling = g.wobble?.strength(at: t) ?? 0
            let bob =
                ambient.bob(at: t, lag: g.bobLag, ahead: g.wobble?.gained(at: t) ?? 0, strength: wobbling)
                * Self.bobScale(later: weights[GlyphShape.later.rawValue])
            let beadX = bow - ContinuumConstants.beadToCenter
            return TrackFrame.Boat(
                id: g.id, sailingId: g.gone == nil ? g.sailingId : nil, layer: g.layer, x: x, top: -9 + (waveY(x) - dockY) + bob,
                tilt: 0.25 * atan(slope(x)) * 180 / .pi + (g.wobble?.rock(at: t) ?? 0), beadX: beadX, beadY: waveY(beadX),
                opacity: g.opacity.value(at: t), weights: weights)
        }
        let buoys: [TrackFrame.Buoy] = buoys.compactMap { b in
            if let gone = b.gone, gone <= t { return nil }
            let x = b.x.value(at: t)
            let y = waveY(x)
            let snapped = pixel > 0 ? (y / pixel).rounded() * pixel : y
            // Tapped, it borrows the boat's bob and rocks; it settles back onto its pixel row.
            guard let wobble = b.wobble, wobble.isActive(at: t) else {
                return TrackFrame.Buoy(x: x, y: snapped, opacity: b.opacity.value(at: t))
            }
            return TrackFrame.Buoy(x: x, y: snapped + wobble.borrowedBob(at: t), opacity: b.opacity.value(at: t), rock: wobble.rock(at: t))
        }
        var tie: TrackFrame.Tie?
        let tieAlpha = tieOpacity.value(at: t)
        if let target = tieTarget, tieAlpha > 0.001 {
            switch target {
            case .buoy:
                if let b = buoys.last { tie = .init(x: b.x, y: b.y + 4.5, opacity: tieAlpha) }
            case .boat(let id):
                if let b = boats.first(where: { $0.sailingId == id }) {
                    tie = b.isBead ? .init(x: b.beadX, y: b.beadY + 5, opacity: tieAlpha) : .init(x: b.x, y: b.top + 22, opacity: tieAlpha)
                }
            }
        }
        return TrackFrame(
            width: w, phase: phase, reveal: reveal.value(at: t), pierOpacity: pier.value(at: t), buoys: buoys, boats: boats, tie: tie)
    }
}

// MARK: Taps, captions and their elements (spec §5, §6)

extension TrackScene {
    /// Every glyph a caption can name at frame `f`, with where it is along
    /// the rail: the drawn boats (beads and the departed boat included) and
    /// the buoy. Never the resting boat, a ghost or a glyph on its way out.
    public func targets(in f: TrackFrame) -> [(target: TrackTapTarget, x: Double)] {
        guard isTrack else { return [] }
        var list: [(TrackTapTarget, Double)] = f.boats.compactMap { b in b.sailingId.map { (.boat($0), b.targetX) } }
        if buoys.last?.gone == nil, let b = f.buoys.last { list.append((.buoy, b.x)) }
        return list
    }

    /// A tap at `x` along the rail (the foot's points, left to right) goes to
    /// the nearest glyph within 36 pt, whatever its height in the foot; nil
    /// is open water.
    public func nearest(x: Double, in f: TrackFrame) -> TrackTapTarget? {
        targets(in: f).filter { abs($0.x - x) <= TrackTiming.tapReach }.min { abs($0.x - x) < abs($1.x - x) }?.target
    }

    /// Starts the target's wobble at `t`, or restarts it from its current pose.
    public mutating func wobble(_ target: TrackTapTarget, at t: Date) {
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

    /// Ties the caption to `target` (nil: unties it), fading the tie over `fade`.
    public mutating func tie(_ target: TrackTapTarget?, at t: Date, fade: TimeInterval) {
        if let target {
            let fresh = tieTarget != target || tieOpacity.to == 0
            tieTarget = target
            guard fresh else { return }
            if tieOpacity.value(at: t) > 0.999 || fade == 0 {
                tieOpacity.set(1)
            } else {
                tieOpacity.move(to: 1, at: t, duration: fade, curve: .easeInOut)
            }
        } else if tieOpacity.to != 0 {
            if fade > 0 { tieOpacity.move(to: 0, at: t, duration: fade, curve: .easeInOut) } else { tieOpacity.set(0) }
        }
    }
}

extension TrackScene {
    /// Where a target rests along the rail once what is in flight lands: a
    /// caption is centred there and its element placed there. Nil when it
    /// isn't drawn.
    public func place(of target: TrackTapTarget) -> Double? {
        guard isTrack else { return nil }
        switch target {
        case .buoy:
            return buoys.last { $0.gone == nil }?.x.to
        case .boat(let id):
            guard let g = glyphs.first(where: { $0.sailingId == id && $0.gone == nil }) else { return nil }
            return g.bow.to - (g.shape.isBead ? ContinuumConstants.beadToCenter : ContinuumConstants.bowToCenter)
        }
    }
}
