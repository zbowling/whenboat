import Foundation

// Boat progress: the answer panel's track. Pure: (answer, board, plan, here,
// now, style) → Track. Each boat on the track is a sailing in the timetable,
// never a vessel's position: its place is the timetable counting down, one
// step a minute on the headline's own minute grid. Spec (DRAFT, revision 2):
// docs/design/studies/motion/spec-draft.md §2–§5 and §10. Pinned by
// service/fixtures/track/cases.json. TypeScript and Kotlin implement the same rules.

public enum TrackMode: String, Hashable, Sendable { case countdown, rest }
public enum BoatRole: String, Hashable, Sendable { case pastLeave, primary, next }
public enum BoatPhase: String, Hashable, Sendable { case approaching, boarding, atDock, departed }
public enum BoatReach: String, Hashable, Sendable { case tight, cannot }

public struct TrackBoat: Hashable, Sendable {
    /// The view identity: a boat that changes role is the same boat changing its look.
    public var sailingId: String
    public var role: BoatRole
    /// pastLeave only: the sailing rule 2's note names (`answer.missed`).
    public var noted: Bool
    /// pastLeave only: its row's reach class.
    public var reach: BoatReach?
    /// Never `.departed`: a departed boat isn't listed.
    public var phase: BoatPhase
    /// Whole minutes to the pier on the headline's grid, 0…windowMinutes.
    public var minutesToDock: Int
    /// 1 − minutesToDock / windowMinutes: 0 parked at the start, 1 at the pier.
    public var progress: Double
    /// When it reaches the pier: effectiveDeparture − (B ?? 0) min.
    public var dockAt: Date
    /// The effective departure; nil when the route has no boarding phase.
    public var boardingEnd: Date?
    /// When it sails off: retainUntil, as the rows use it.
    public var departsAt: Date
}

/// A boat that has left, on its way out: drawn turned away as an outline, with no label, then gone.
public struct TrackDeparting: Hashable, Sendable {
    public var sailingId: String
    /// Its departsAt (retainUntil): the instant it left the boats.
    public var departedAt: Date
    /// departedAt + `TrackConstants.lingerMinutes`; exclusive.
    public var lingerUntil: Date
}

/// The glyph drawn just before the boarding label, in the label's own color and size; decorative, never heard.
public enum TrackBoardingGlyph: String, Hashable, Sendable { case warning }

public struct TrackBoarding: Hashable, Sendable {
    public var sailingId: String
    /// A small warning sign before the label (owner, 2026-12-07: no time in the caption).
    public var glyph: TrackBoardingGlyph
    /// `Likely boarding` in both clocks: the boat at the pier and the spoken sentence name the sailing.
    public var label: String
    /// `The 5:20 PM ferry is likely boarding`.
    public var spoken: String
}

public struct Track: Hashable, Sendable {
    public var mode: TrackMode
    public var windowMinutes: Int
    /// Where the buoy (your leave-by) sits, in minutes to the pier; nil when it is W or more, or outside leave and leaveNow.
    public var leaveMarkMinutes: Int?
    public var leaveMark: Double?
    /// pastLeave (departure order), primary, next; empty in rest.
    public var boats: [TrackBoat]
    /// Usable sailings with departsAt ≤ now < lingerUntil, in departure order; empty in rest. Never in boats, labelled or spoken.
    public var departing: [TrackDeparting] = []
    public var boarding: TrackBoarding?
    /// The panel's accessibility label: `answer.spoken`, with the boarding sentence before the zone note.
    public var panelSpoken: String
    /// The earliest instant after now at which the track changes; nil in rest or when nothing will.
    public var nextChange: Date?
}

public enum TrackVariant: String, Hashable, Sendable { case whenboat, woodstock }

public struct TrackLayout: Hashable, Sendable {
    public struct Boat: Hashable, Sendable {
        public var sailingId: String
        public var x: Double
        public var drawn: Bool
    }
    /// The foot is the v3 static wave and boat: no track at this width, or the track rests.
    public var still: Bool
    public var xDock: Double
    public var xStart: Double
    /// The buoy's center, or nil when it isn't drawn.
    public var buoyX: Double?
    /// In the track's order.
    public var boats: [Boat]
}

public enum TrackConstants {
    /// Boarding usually starts this long before departure. OWNER-STATED
    /// 2026-12-06, UNVERIFIED: "Boats usually start boarding ten minutes before
    /// departure (not always)". Every word built on it is hedged (`likely`).
    public static let boardingLeadMinutes = 10
    /// Routes that differ. 77075 (the water shuttle) has no boarding phase until the owner answers spec question 3.
    public static let boardingLeadMinutesByRoute: [String: Int?] = ["77075": nil]
    public static let minWindowMinutes = 60
    /// At least this many track-minutes before the buoy: W = max(60, ceil10(T + 20)).
    public static let leadRoomMinutes = 20
    /// A departed boat lingers on the track this long after its departsAt (spec
    /// §17.2). PROPOSED 2026-12-06 from the owner's "there for a minute or 3
    /// after departure time"; not yet confirmed. It is a look only: a lingering
    /// boat has left and can't be caught.
    public static let lingerMinutes = 2
    /// The Wave motion setting's label (Settings → Display).
    public static let waveMotionLabel = "Wave motion"
    /// The Wave motion setting's footer: the one sentence that says what the boat is.
    public static let waveMotionFooter =
        "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked."
    /// The Wave motion setting's label and footer in `lang`.
    public static func waveMotionWords(_ lang: String) -> (label: String, footer: String) {
        (L10n.tr(lang, "track.waveMotion"), L10n.tr(lang, "track.waveMotionFooter"))
    }
    /// The resting boat's center is this far from the panel's trailing edge, on every platform.
    public static let dockInset = 72.0
    /// The parked boat's center: its leading edge on the panel's 22 pt text inset.
    public static let xStart = 42.0
    /// A lower-priority glyph whose center is closer than this to a drawn one isn't drawn.
    public static let overlap = 44.0
    /// The buoy is hidden this close to the berth, where the pier is the mark.
    public static let buoyClearance = 24.0
    /// The buoy is never nearer than this to the docked boat's center (owner decision 2026-12-06).
    public static let buoyMinGap = 34.0
    /// At Leave now the boat's center is this far before the buoy: its bow at
    /// the buoy, never on top of it (owner decision 2026-12-06).
    public static let leaveGap = 23.0
    /// A boat past the leave mark is never nearer than this past the buoy:
    /// side by side with it, its stern clear of the lamp, never on top of it.
    public static let passGap = 27.0
    /// Below this panel width the foot stays the v3 static wave and boat.
    public static let minWidth = 240.0
}

private let minuteMillis: Int64 = 60_000

private func floorDiv(_ a: Int64, _ b: Int64) -> Int64 {
    let q = a / b
    return (a % b != 0 && (a < 0) != (b < 0)) ? q - 1 : q
}

private func instant(_ millis: Int64) -> Date { Date(timeIntervalSince1970: Double(millis) / 1000) }

/// The headline's minute grid, rounded toward the pier: `leaveBy − 60 s ×
/// floor((leaveBy − now) / 60 s)` with a countdown, else now. Every boat's
/// minutes count on it, so all steps land on the frame the number changes.
private struct TrackGrid {
    let leaveBy: Int64?
    let gridNow: Int64
    let window: Int64

    init(leaveBy: Date?, now: Date, window: Int) {
        let n = WBTime.millis(now)
        let l = leaveBy.map(WBTime.millis)
        self.leaveBy = l
        self.gridNow = l.map { $0 - minuteMillis * floorDiv($0 - n, minuteMillis) } ?? n
        self.window = Int64(window)
    }

    func raw(_ dockAt: Date) -> Int64 { floorDiv(WBTime.millis(dockAt) - gridNow, minuteMillis) }

    func minutes(_ dockAt: Date) -> Int { Int(min(window, max(0, raw(dockAt)))) }

    /// The next instant this dockAt's minutes change: a step on the grid, or entering the window.
    func stepAt(_ dockAt: Date) -> Date? {
        let r = raw(dockAt)
        let dock = WBTime.millis(dockAt)
        let edge = dock - window * minuteMillis
        guard r >= 1 else { return nil }
        if r <= window { return instant(leaveBy == nil ? dock - r * minuteMillis + 1 : gridNow + 1) }
        // The last grid instant at or before the window's edge, plus 1 ms.
        guard let l = leaveBy else { return instant(edge + 1) }
        return instant(l - minuteMillis * -floorDiv(-(l - edge), minuteMillis) + 1)
    }
}

extension Engine {
    /// B for a route: 10, or nil for a route with no boarding phase (77075).
    public static func boardingLeadMinutes(_ routeId: String) -> Int? {
        if let lead = TrackConstants.boardingLeadMinutesByRoute[routeId] { return lead }
        return TrackConstants.boardingLeadMinutes
    }

    /// W for a typed T (access + margin): max(60, ceil10(T + 20)).
    public static func trackWindowMinutes(_ typedMinutes: Int) -> Int {
        let room = Int64(typedMinutes + TrackConstants.leadRoomMinutes)
        return max(TrackConstants.minWindowMinutes, Int(-floorDiv(-room, 10)) * 10)
    }

    struct TrackTiming {
        let dockAt: Date
        let boardingEnd: Date?
        let departsAt: Date
    }

    static func trackTiming(_ e: Evaluated) -> TrackTiming {
        let lead = boardingLeadMinutes(e.sailing.routeId)
        return TrackTiming(
            dockAt: e.effectiveDeparture.addingTimeInterval(-Double((lead ?? 0) * 60)),
            boardingEnd: lead == nil ? nil : e.effectiveDeparture, departsAt: e.retainUntil)
    }

    static func phase(_ e: Evaluated, now: Date) -> BoatPhase? {
        guard e.usable else { return nil }
        let t = trackTiming(e)
        let n = WBTime.millis(now)
        if n >= WBTime.millis(t.departsAt) { return .departed }
        if n < WBTime.millis(t.dockAt) { return .approaching }
        // A fresh later estimate: the boat may not be there yet, so no boarding claim (spec §4.1, owner question 10).
        let later = e.estimate == .fresh && (e.predicted.map { $0 > e.scheduled } ?? false)
        if let end = t.boardingEnd, n < WBTime.millis(end), !later { return .boarding }
        return .atDock
    }

    /// A sailing's phase at `now`; nil when it isn't usable (cancelled, skips the stop, no boarding or drop-off).
    public static func boatPhase(_ s: Sailing, plan: Plan, now: Date) -> BoatPhase? {
        phase(evaluate(s, now: now, plan: plan), now: now)
    }

    /// The track under `answer`: which sailings are on it, how many whole
    /// minutes each is from the pier, which is likely boarding, and when it
    /// next changes. `here` is the same location state the answer was computed with.
    public static func track(
        answer: Answer, board: DepartureBoard, plan: Plan, here: Here? = nil, now: Date, style: ClockStyle, lang: String = "en"
    ) -> Track {
        let window = trackWindowMinutes(plan.accessMinutes + plan.marginMinutes)
        let leaving = answer.state == .leave || answer.state == .leaveNow
        if answer.state == .expired || answer.state == .unverified || (leaving && board.schedule.coverage == nil) {
            return Track(
                mode: .rest, windowMinutes: window, leaveMarkMinutes: nil, leaveMark: nil, boats: [], boarding: nil,
                panelSpoken: answer.spoken, nextChange: nil)
        }
        let ctx = Context(board: board, now: now, plan: plan, here: here, style: style)
        let primary = leaving ? answer.primary : nil
        let grid = TrackGrid(leaveBy: primary?.leaveBy, now: now, window: window)
        func find(_ id: String) -> Evaluated? { ctx.all.first { $0.sailing.id == id } }
        func boat(_ e: Evaluated, _ role: BoatRole, noted: Bool = false, reach: BoatReach? = nil) -> TrackBoat {
            let t = trackTiming(e)
            let m = grid.minutes(t.dockAt)
            return TrackBoat(
                sailingId: e.sailing.id, role: role, noted: noted, reach: reach, phase: phase(e, now: now) ?? .approaching,
                minutesToDock: m, progress: 1 - Double(m) / Double(window), dockAt: t.dockAt, boardingEnd: t.boardingEnd,
                departsAt: t.departsAt)
        }

        var boats = ctx.all.filter { $0.usable && $0.leaveBy < now && now < $0.retainUntil }
            .sorted(by: departsBefore)
            .map { e in
                boat(e, .pastLeave, noted: e.sailing.id == answer.missed?.id, reach: ctx.reach(e).map { $0 == .tight ? .tight : .cannot })
            }
        // The answer's next, when it shares the primary's service date: another day's boat is never listed.
        let next = primary.flatMap { p in
            answer.next.flatMap { $0.sailing.serviceDate == p.sailing.serviceDate ? find($0.sailing.id) : nil }
        }
        var nextEntry: Date?
        var leaveMarkMinutes: Int?
        if let p = primary, let e = find(p.sailing.id) {
            let b = boat(e, .primary)
            boats.append(b)
            let mark = max(0, floorDiv(WBTime.millis(b.dockAt) - WBTime.millis(p.leaveBy), minuteMillis))
            leaveMarkMinutes = mark < window ? Int(mark) : nil
        }
        if let n = next {
            let dockAt = trackTiming(n).dockAt
            if grid.minutes(dockAt) < window { boats.append(boat(n, .next)) } else { nextEntry = grid.stepAt(dockAt) }
        }

        // The lingering departed boats: a timetable fact, and never part of the answer.
        let linger = Int64(TrackConstants.lingerMinutes) * minuteMillis
        let n = WBTime.millis(now)
        let departing = ctx.all
            .filter { $0.usable && WBTime.millis($0.retainUntil) <= n && n < WBTime.millis($0.retainUntil) + linger }
            .sorted(by: departsBefore)
            .map {
                TrackDeparting(
                    sailingId: $0.sailing.id, departedAt: $0.retainUntil, lingerUntil: instant(WBTime.millis($0.retainUntil) + linger))
            }

        let boarding = trackBoarding(boats, leaving: leaving, find: find, zone: board.timeZone, style: style, lang: lang)
        let candidates =
            boats.flatMap { [grid.stepAt($0.dockAt), $0.dockAt, $0.boardingEnd, $0.departsAt].compactMap { $0 } }
            + [nextEntry].compactMap { $0 } + departing.map(\.lingerUntil)
        return Track(
            mode: .countdown, windowMinutes: window, leaveMarkMinutes: leaveMarkMinutes,
            leaveMark: leaveMarkMinutes.map { 1 - Double($0) / Double(window) }, boats: boats, departing: departing,
            boarding: boarding,
            panelSpoken: boarding.map { withSentence(answer, $0.spoken, lang: lang) } ?? answer.spoken,
            nextChange: candidates.filter { WBTime.millis($0) > WBTime.millis(now) }.min())
    }

    /// Departure order: effective departure, then timetable time, then id.
    private static func departsBefore(_ a: Evaluated, _ b: Evaluated) -> Bool {
        if a.effectiveDeparture != b.effectiveDeparture { return a.effectiveDeparture < b.effectiveDeparture }
        if a.scheduled != b.scheduled { return a.scheduled < b.scheduled }
        return a.sailing.id < b.sailing.id
    }

    /// At most one label: the primary, the noted boat, other pastLeave boats
    /// (latest first), the next. Under No more boats today and No boats today,
    /// only a boat with a reach class gets it.
    private static func trackBoarding(
        _ boats: [TrackBoat], leaving: Bool, find: (String) -> Evaluated?, zone: String, style: ClockStyle, lang: String
    ) -> TrackBoarding? {
        let order =
            boats.filter { $0.role == .primary } + boats.filter(\.noted)
            + boats.filter { $0.role == .pastLeave && !$0.noted }.reversed() + boats.filter { $0.role == .next }
        guard let b = order.first(where: { $0.phase == .boarding && (leaving || $0.reach != nil) }),
            let dep = find(b.sailingId)?.scheduled
        else { return nil }
        return TrackBoarding(
            sailingId: b.sailingId, glyph: .warning, label: L10n.tr(lang, "track.likelyBoarding"),
            spoken: L10n.tr(
                lang, "track.spoken.likelyBoarding",
                ["ferry": L10n.vehicle(lang, .ferry, .theTimeStart, time: WBTime.full(dep, zone, style, lang: lang))]))
    }

    /// `answer.spoken` with `sentence` after the notes and before the zone note.
    private static func withSentence(_ answer: Answer, _ sentence: String, lang: String) -> String {
        let join = L10n.tr(lang, "punct.sentenceJoin")
        let end = L10n.tr(lang, "punct.sentenceEnd")
        let tail = answer.text.zoneNote.map { "\(join)\($0)\(end)" } ?? ""
        let body = !tail.isEmpty && U16.ends(answer.spoken, tail) ? U16.dropLast(answer.spoken, tail) : answer.spoken
        let head = U16.ends(body, end) ? U16.dropLast(body, end) : body
        return "\(head)\(join)\(sentence)\(tail.isEmpty ? end : tail)"
    }

    /// Positions at a panel width (points). Without a buoy, x = xDock −
    /// (minutes / W) × (xDock − xStart). With one, the buoy is never nearer
    /// than 34 pt to the docked boat, the boat at the leave mark stops 23 pt
    /// before the buoy (its bow at it), and the boats step evenly from xStart
    /// to there and from there to the pier. A pastLeave boat still more
    /// minutes out than the mark (its own leave-by carried a boarding line)
    /// waits just past the buoy, never before it. Drawing priority: the primary, boarding boats, the noted
    /// boat, other pastLeave boats, the next (ties: latest departure first); a
    /// boat within 44 pt of one already drawn isn't. WhenBoat never draws the
    /// next boat; Woodstock draws it as a later-sailing mark. The label never
    /// depends on this.
    public static func trackLayout(_ track: Track, width: Double, variant: TrackVariant) -> TrackLayout {
        let xDock = width - TrackConstants.dockInset
        let xStart = TrackConstants.xStart
        let still = track.mode == .rest || width < TrackConstants.minWidth
        let window = Double(track.windowMinutes)
        func lin(_ minutes: Int) -> Double { xDock - Double(minutes) / window * (xDock - xStart) }
        let mark = track.leaveMarkMinutes
        let buoyX = mark.map(lin).flatMap {
            still || xDock - $0 < TrackConstants.buoyClearance
                ? nil : max(xStart + TrackConstants.leaveGap, min($0, xDock - TrackConstants.buoyMinGap))
        }
        func x(_ boat: TrackBoat) -> Double {
            let minutes = boat.minutesToDock
            guard let buoyX, let mark else { return lin(minutes) }
            let leaveX = buoyX - TrackConstants.leaveGap
            // Past the mark a boat hops the buoy in its one step: it is never on it.
            let passX = buoyX + TrackConstants.passGap
            // A boat past its own leave time is never short of the buoy (a line can put its leave-by before the primary's mark).
            if boat.role == .pastLeave && minutes >= mark { return passX }
            return minutes >= mark
                ? xStart + (window - Double(minutes)) / (window - Double(mark)) * (leaveX - xStart)
                : xDock - Double(minutes) / Double(mark) * (xDock - passX)
        }
        func rank(_ b: TrackBoat) -> Int {
            if b.role == .primary { return 0 }
            if b.phase == .boarding { return 1 }
            if b.noted { return 2 }
            return b.role == .pastLeave ? 3 : 4
        }
        let candidates = still ? [] : track.boats.filter { $0.role != .next || variant == .woodstock }
        var drawnAt: [Double] = []
        var drawn: Set<String> = []
        for b in candidates.sorted(by: { rank($0) != rank($1) ? rank($0) < rank($1) : $0.departsAt > $1.departsAt }) {
            let bx = x(b)
            if drawnAt.allSatisfy({ abs($0 - bx) >= TrackConstants.overlap }) {
                drawnAt.append(bx)
                drawn.insert(b.sailingId)
            }
        }
        return TrackLayout(
            still: still, xDock: xDock, xStart: xStart, buoyX: buoyX,
            boats: track.boats.map { .init(sailingId: $0.sailingId, x: x($0), drawn: drawn.contains($0.sailingId)) })
    }
}
