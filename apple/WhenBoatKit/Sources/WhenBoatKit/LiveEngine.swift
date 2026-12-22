import Foundation

// liveContent's working state: the followed boats' instants, and the pieces
// every layer shares (docs/domain/live-activity.md, "The engine: liveContent").
// Instants are worked in whole milliseconds, the fixtures' precision.

typealias LiveMillis = Int64
let liveMinute: LiveMillis = 60_000
func liveMs(_ d: Date) -> LiveMillis { WBTime.millis(d) }
func liveDate(_ m: LiveMillis) -> Date { Date(timeIntervalSince1970: Double(m) / 1000) }
func liveEarliest(_ a: LiveMillis?, _ b: LiveMillis?) -> LiveMillis? {
    guard let a else { return b }
    guard let b else { return a }
    return min(a, b)
}
func liveCapitalized(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

struct LiveSailing {
    var sailing: Sailing
    var e: Evaluated
    var scheduled: LiveMillis
    var leaveBy: LiveMillis
    /// P: the departure the activity plans for.
    var departure: LiveMillis
    var lastCall: LiveMillis
    var boardingFrom: LiveMillis?
    var beThereBy: LiveMillis
    var endAt: LiveMillis
    var arrivalAt: LiveMillis?
    /// A fresh later estimate: the timetable arrival would be early, and there is no boarding claim.
    var later: Bool
    var laterExpiry: LiveMillis?
    var id: String { sailing.id }
    var usable: Bool { e.usable }
}

struct LiveShown {
    var status: LiveStatus
    var content: LiveContent
}

final class LiveEngine {
    let board: DepartureBoard
    var follow: LiveFollow
    let now: LiveMillis
    let settings: LiveSettings
    let alert: LiveAlert?
    let here: LiveHere?
    let tz: String
    let today: String
    let t: Int
    let m: Int
    let n: String
    /// The vehicle the phrases are built on (`ferry`, Woodstock's `shuttle`).
    let noun: L10n.Noun
    let lang: String
    let style: ClockStyle
    let woodstock: Bool
    var instants = Set<LiveMillis>()
    var shown: [String: LiveMillis?] = [:]
    var shownOrder: [String] = []
    let plan: Plan
    let ordered: [Evaluated]

    init(board: DepartureBoard, follow: LiveFollow, now: LiveMillis, settings: LiveSettings, alert: LiveAlert?, here: LiveHere?) {
        self.board = board
        self.follow = follow
        self.now = now
        self.settings = settings
        self.alert = alert
        self.here = here
        tz = board.timeZone
        today = WBTime.localDate(liveDate(now), tz)
        t = settings.accessMinutes
        m = settings.marginMinutes
        n = settings.noun
        noun = L10n.noun(settings.noun)
        lang = settings.lang
        style = settings.style
        woodstock = settings.variant == .woodstock
        let plan = Plan(accessMinutes: t, marginMinutes: m, placeLabel: nil)
        self.plan = plan
        ordered = board.sailings.map { Engine.evaluate($0, now: liveDate(now), plan: plan) }
            .sorted { $0.scheduled != $1.scheduled ? $0.scheduled < $1.scheduled : $0.sailing.id < $1.sailing.id }
        instants.insert(midnight())
    }

    func midnight() -> LiveMillis { liveMs(WBTime.nextMidnight(after: liveDate(now), tz)) }
    func localDate(_ x: LiveMillis) -> String { WBTime.localDate(liveDate(x), tz) }

    // MARK: Boats

    func boat(_ s: Sailing) -> LiveSailing {
        let e = ordered.first { $0.sailing.id == s.id } ?? Engine.evaluate(s, now: liveDate(now), plan: plan)
        let planMs = LiveMillis(t + m) * liveMinute
        let saved = follow.boats[s.id]?.floor.map(liveMs)
        // An armed alert sets the floor only when it has the activity's own minutes and margin.
        let alertFloor = alert.flatMap { a in
            a.sailingId == s.id && a.accessMinutes == t && a.marginMinutes == m ? liveMs(a.leaveBy) : nil
        }
        let leaveBy = liveEarliest(liveMs(e.effectiveDeparture) - planMs, liveEarliest(saved, alertFloor))!
        let departure = leaveBy + planMs
        let lead = Engine.boardingLeadMinutes(s.routeId)
        let later = e.estimate == .fresh && (e.predicted.map { $0 > e.scheduled } ?? false)
        let b = LiveSailing(
            sailing: s, e: e, scheduled: liveMs(e.scheduled), leaveBy: leaveBy, departure: departure,
            lastCall: max(leaveBy, departure - LiveMillis(t + LiveConstants.lastCallMinutes) * liveMinute),
            boardingFrom: lead.map { departure - LiveMillis($0) * liveMinute }, beThereBy: departure - LiveMillis(m) * liveMinute,
            endAt: liveMs(e.retainUntil), arrivalAt: s.scheduledArrival.flatMap(WBTime.parse).map(liveMs), later: later,
            laterExpiry: later ? e.estimateExpiry.map(liveMs) : nil)
        for x in [b.leaveBy, b.lastCall, b.boardingFrom, b.beThereBy, b.departure, b.endAt].compactMap({ $0 }) { instants.insert(x) }
        instants.insert(b.departure - LiveMillis(LiveConstants.hereHorizonMinutes) * liveMinute)
        return b
    }

    func byId(_ id: String) -> LiveSailing? { board.sailings.first { $0.id == id }.map(boat) }

    /// The first usable sailing after `b` that departs on the same terminal-local date.
    func next(_ b: LiveSailing) -> LiveSailing? {
        let day = localDate(b.scheduled)
        guard let i = ordered.firstIndex(where: { $0.sailing.id == b.id }) else { return nil }
        return ordered[(i + 1)...].first { $0.usable && localDate(liveMs($0.scheduled)) == day }.map { boat($0.sailing) }
    }

    /// The first usable sailing on a later terminal-local date.
    func nextDay(_ b: LiveSailing) -> LiveSailing? {
        let day = localDate(b.scheduled)
        return ordered.first { $0.usable && localDate(liveMs($0.scheduled)) > day }.map { boat($0.sailing) }
    }

    func laterDate(_ b: LiveSailing) -> Bool { localDate(b.scheduled) > today }

    func record(_ b: LiveSailing, _ leaveBy: LiveMillis?) {
        if shown[b.id] == nil { shownOrder.append(b.id) }
        shown[b.id] = liveEarliest(shown[b.id].flatMap { $0 }, leaveBy)
    }

    // MARK: Shared pieces

    /// The arrival, when its date is today (a time with no day label never describes another day's boat).
    func arrivalToday(_ b: LiveSailing) -> LiveArrival? { arrivalOf(b).flatMap { localDate(liveMs($0.at)) == today ? $0 : nil } }

    func boarding(_ b: LiveSailing) -> LiveLine? {
        guard let from = b.boardingFrom, from <= now, now < b.departure, !b.later else { return nil }
        return boardingLine(b)
    }

    func countdownBar(_ b: LiveSailing) -> LiveProgress {
        let end = b.boardingFrom ?? b.departure
        let w = LiveMillis(Engine.trackWindowMinutes(t + m)) * liveMinute
        let start = end - w
        var marks: [(LiveMark.Kind, LiveMillis)] = []
        if start < b.leaveBy && b.leaveBy < end { marks.append((.leaveBy, b.leaveBy)) }
        if woodstock, let nx = next(b) {
            let delta = (nx.boardingFrom ?? nx.departure) - end
            let at = max(start, now - delta)
            if delta < w && start < at && at < end { marks.append((.next, at)) }
        }
        return LiveProgress(
            start: liveDate(start), end: liveDate(end), marks: marks.sorted { $0.1 < $1.1 }.map { LiveMark(kind: $0.0, at: liveDate($0.1)) }
        )
    }

    func tripBar(_ b: LiveSailing, startedAt: LiveMillis) -> LiveProgress {
        let marks =
            startedAt < b.beThereBy && b.beThereBy < b.departure ? [LiveMark(kind: .beThereBy, at: liveDate(b.beThereBy))] : []
        return LiveProgress(start: liveDate(startedAt), end: liveDate(b.departure), marks: marks)
    }

    /// On my way: WhenBoat, no trip, a usable boat departing today within the horizon and still ahead.
    func offer(_ b: LiveSailing) -> Bool {
        !woodstock && follow.trip == nil && b.usable && localDate(b.departure) == today && now < b.departure
            && b.departure - now <= LiveMillis(LiveConstants.hereHorizonMinutes) * liveMinute
    }

    /// The latest rolled-from boat still before its endAt, and why it was left.
    func rolledFrom() -> (from: LiveSailing, reason: LiveRollReason)? {
        for r in follow.rolls.reversed() {
            guard let from = byId(r.from) else { continue }
            if now < from.endAt { return (from, r.reason) }
        }
        return nil
    }

    /// The default staleAt: endAt, or while a fresh later estimate holds it past P, that estimate's expiry.
    func endStale(_ b: LiveSailing) -> LiveMillis { b.later && b.endAt > b.departure ? min(b.endAt, b.laterExpiry ?? b.endAt) : b.endAt }

    /// The spoken sentence (Pinned 7): headline, lines[0], the arrival after the first part naming the boat, lines[1], boarding, tags.
    func sentence(
        headline: LiveLine?, namesBoat: Bool, lines: [LiveLine?], arrival: LiveLine?, boarding: LiveLine?, tags: [LiveLine],
        skipFirst: Bool = false, arrivalInSecond: Bool = false
    ) -> String {
        let a = arrivalInSecond ? nil : arrival
        let named = headline != nil && namesBoat
        var parts: [String] = []
        if let headline { parts.append(headline.spoken) }
        if let a, named { parts.append(a.spoken) }
        if let first = lines[0], !skipFirst { parts.append(first.heard) }
        if let a, !named { parts.append(a.spoken) }
        if let second = lines[1] { parts.append(second.heard) }
        if let boarding { parts.append(boarding.spoken) }
        parts += tags.map(\.spoken)
        return parts.joined(separator: ". ") + "."
    }

    // swiftlint:disable:next function_parameter_count
    func face(
        _ layer: LiveLayer, _ phase: LivePhase, _ claim: LiveClaim, _ b: LiveSailing, ferry: LiveLine, big: LiveBig, arrival: LiveArrival?,
        lines: [LiveLine?], boarding: LiveLine?, compact: LiveCompact?, short: LiveLine?, tags: [LiveLine], onMyWay: Bool,
        spoken: String, progress: LiveProgress?, staleAt: LiveMillis?, dismissAt: LiveMillis? = nil
    ) -> LiveFace {
        LiveFace(
            layer: layer, phase: phase, claim: claim, sailingId: b.id, ferry: ferry, route: route(), big: big, arrival: arrival,
            lines: lines, boarding: boarding, compact: compact, short: short, tags: tags, demo: marksDemo(tags), onMyWay: onMyWay,
            spoken: spoken,
            leaveBy: liveDate(b.leaveBy), lastCall: liveDate(b.lastCall), boardingFrom: b.boardingFrom.map(liveDate),
            beThereBy: liveDate(b.beThereBy), departure: liveDate(b.departure), endAt: liveDate(b.endAt),
            arrivalAt: b.arrivalAt.map(liveDate),
            progress: progress, staleAt: staleAt.map(liveDate), nextChangeAt: nil, dismissAt: dismissAt.map(liveDate))
    }

    func dockTimer(_ b: LiveSailing) -> LiveCompact {
        LiveCompact(
            glyph: .dock, timer: now < b.departure ? LiveTimer(start: liveDate(now), target: liveDate(b.departure)) : nil, text: nil)
    }

    /// A fallback: no arrival, claim, note, boarding or day word, and no staleAt of its own (Pinned 8).
    func fallback(
        _ layer: LiveLayer, _ phase: LivePhase, _ b: LiveSailing, big: LiveBig, lines: [LiveLine?], progress: LiveProgress?, onMyWay: Bool,
        compact: LiveCompact? = nil
    ) -> LiveFace {
        let tags = tags(claimShown: false)
        return face(
            layer, phase, .none, b, ferry: plainFerry(b), big: big, arrival: nil, lines: lines, boarding: nil,
            compact: compact ?? dockTimer(b), short: nil, tags: tags, onMyWay: onMyWay,
            spoken: sentence(headline: big.headline, namesBoat: false, lines: lines, arrival: nil, boarding: nil, tags: tags),
            progress: progress, staleAt: nil)
    }

}
