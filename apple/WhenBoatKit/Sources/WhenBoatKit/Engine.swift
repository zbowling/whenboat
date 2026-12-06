import Foundation

// The leave-time engine: (board, now, plan) → Answer. Pure and deterministic.
// Rules: docs/domain/leave-time.md. Pinned by service/fixtures/scenarios.

public struct Plan: Codable, Hashable, Sendable {
    public var accessMinutes: Int
    public var marginMinutes: Int
    /// "work", "home", or nil while browsing.
    public var placeLabel: String?

    public init(accessMinutes: Int, marginMinutes: Int, placeLabel: String?) {
        self.accessMinutes = accessMinutes
        self.marginMinutes = marginMinutes
        self.placeLabel = placeLabel
    }

    var leadSeconds: TimeInterval { TimeInterval((accessMinutes + marginMinutes) * 60) }
}

public enum EstimateKind: String, Codable, Sendable { case none, fresh, stale }

public enum AnswerState: String, Codable, Sendable {
    case leave, leaveNow, noMoreToday, noServiceToday, expired, unverified
}

public struct AnswerText: Hashable, Sendable {
    public var headline: String
    public var detail: String
    public var next: String?
    public var notes: [String]
    public var zoneNote: String?
}

public struct Answer: Sendable {
    public struct Pick: Sendable {
        public var sailing: Sailing
        public var leaveBy: Date
        public var departure: Date
        public var secondsRemaining: Int
    }
    public var state: AnswerState
    public var primary: Pick?
    public var next: Pick?
    public var missed: Sailing?
    public var estimate: EstimateKind
    public var text: AnswerText
    public var timeZone: String
}

/// A sailing evaluated against the rider's plan at one instant.
public struct Evaluated: Sendable {
    public var sailing: Sailing
    public var scheduled: Date
    public var predicted: Date?
    public var estimate: EstimateKind
    public var effectiveDeparture: Date
    public var leaveBy: Date
    public var retainUntil: Date
    public var usable: Bool
}

public enum Engine {
    /// An estimate observed at most this long ago is fresh (inclusive).
    public static let freshEstimateSeconds = 600

    public static func evaluate(_ s: Sailing, now: Date, plan: Plan) -> Evaluated {
        let scheduled = WBTime.parse(s.scheduledDeparture) ?? .distantPast
        let predicted = s.predictedDeparture.flatMap(WBTime.parse)
        var estimate = EstimateKind.none
        if predicted != nil {
            let observed = s.predictionObservedAt.flatMap(WBTime.parse) ?? .distantPast
            let age = max(0, Int((now.timeIntervalSince1970 - observed.timeIntervalSince1970).rounded(.down)))
            estimate = age <= freshEstimateSeconds ? .fresh : .stale
        }
        let effective = (estimate == .fresh && predicted! < scheduled) ? predicted! : scheduled
        let retain = estimate == .fresh ? max(scheduled, predicted!) : scheduled
        let usable = s.status == .scheduled && s.boarding != .none && s.alighting != .none
        return Evaluated(
            sailing: s, scheduled: scheduled, predicted: predicted, estimate: estimate,
            effectiveDeparture: effective, leaveBy: effective.addingTimeInterval(-plan.leadSeconds),
            retainUntil: retain, usable: usable)
    }

    /// Whole seconds until `leaveBy`, rounded down (toward "leave now").
    public static func secondsUntil(_ leaveBy: Date, now: Date) -> Int {
        Int((leaveBy.timeIntervalSince1970 - now.timeIntervalSince1970).rounded(.down))
    }

    /// Usable sailings whose deadline has not passed, in departure order.
    public static func catchable(_ board: DepartureBoard, now: Date, plan: Plan) -> [Evaluated] {
        board.sailings
            .map { evaluate($0, now: now, plan: plan) }
            .filter { $0.usable && $0.leaveBy >= now }
            .sorted {
                if $0.effectiveDeparture != $1.effectiveDeparture { return $0.effectiveDeparture < $1.effectiveDeparture }
                if $0.scheduled != $1.scheduled { return $0.scheduled < $1.scheduled }
                return $0.sailing.id < $1.sailing.id
            }
    }

    static func headline(seconds: Int, leaveBy: Date, zone: String, style: ClockStyle) -> String {
        if seconds < 60 { return "Leave now" }
        let minutes = seconds / 60
        if minutes < 60 { return "Leave in \(minutes) min" }
        if minutes < 180 {
            let h = minutes / 60, m = minutes % 60
            return m == 0 ? "Leave in \(h) hr" : "Leave in \(h) hr \(m) min"
        }
        return "Leave at \(WBTime.clock(leaveBy, zone, style))"
    }

    public static func answer(board: DepartureBoard, now: Date, plan: Plan, deviceTimeZone: String, style: ClockStyle) -> Answer {
        let tz = board.timeZone
        let ctx = Context(
            board: board, now: now, plan: plan, style: style, today: WBTime.localDate(now, tz),
            all: board.sailings.map { evaluate($0, now: now, plan: plan) })
        let options = catchable(board, now: now, plan: plan)
        let primary = options.first
        let second = options.count > 1 ? options[1] : nil
        let state = decideState(ctx, primary: primary)

        var missed: Evaluated?
        let text: (headline: String, detail: String, next: String?, notes: [String])
        switch state {
        case .leave, .leaveNow:
            missed = ctx.all.filter { $0.usable && $0.leaveBy < now && $0.retainUntil > now }.max { $0.leaveBy < $1.leaveBy }
            text = leaveText(ctx, primary: primary!, second: second, missed: missed)
        case .noMoreToday, .noServiceToday:
            text = noBoatsText(ctx, state: state, primary: primary)
        case .expired:
            let end = WBTime.addDays(board.schedule.coverage!.end, -1)
            text = ("Timetable expired", "Verified timetable ended \(WBTime.absoluteDate(end))", "Check the operator for current times", [])
        case .unverified:
            text = ("Timetable unverified", primary.map { nextDetail(ctx, $0) } ?? "Coverage unknown · check the operator", nil, [])
        }

        let zoneNote = deviceTimeZone != tz ? "Times in \(WBTime.zoneName(tz))" : nil
        func pick(_ e: Evaluated?) -> Answer.Pick? {
            e.map {
                Answer.Pick(
                    sailing: $0.sailing, leaveBy: $0.leaveBy, departure: $0.scheduled, secondsRemaining: secondsUntil($0.leaveBy, now: now))
            }
        }
        return Answer(
            state: state, primary: pick(primary), next: pick(second), missed: missed?.sailing,
            estimate: primary?.estimate ?? .none,
            text: AnswerText(headline: text.headline, detail: text.detail, next: text.next, notes: text.notes, zoneNote: zoneNote),
            timeZone: tz)
    }

    /// Everything the text composers share for one evaluation.
    struct Context {
        let board: DepartureBoard
        let now: Date
        let plan: Plan
        let style: ClockStyle
        let today: String
        let all: [Evaluated]
        var coverage: Coverage? { board.schedule.coverage }
        func t(_ d: Date) -> String { WBTime.clock(d, board.timeZone, style) }
    }

    /// The state table in docs/domain/leave-time.md, evaluated in order.
    static func decideState(_ ctx: Context, primary: Evaluated?) -> AnswerState {
        let todayStatus = ctx.board.dates.first { $0.date == ctx.today }?.status ?? .unknown
        if let p = primary, WBTime.localDate(p.effectiveDeparture, ctx.board.timeZone) == ctx.today || p.sailing.serviceDate == ctx.today {
            return secondsUntil(p.leaveBy, now: ctx.now) < 60 ? .leaveNow : .leave
        }
        guard let coverage = ctx.coverage else { return .unverified }
        switch todayStatus {
        case .noService: return .noServiceToday
        case .service: return .noMoreToday
        default: return coverage.end <= ctx.today ? .expired : .unverified
        }
    }

    static func leaveText(
        _ ctx: Context, primary p: Evaluated, second: Evaluated?, missed: Evaluated?
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let t = ctx.t
        let headline = Self.headline(
            seconds: secondsUntil(p.leaveBy, now: ctx.now), leaveBy: p.leaveBy, zone: ctx.board.timeZone, style: ctx.style)
        let who = ctx.plan.placeLabel.map { "Leave \($0) by" } ?? "Leave by"
        let detail = "\(who) \(t(p.leaveBy)) · \(t(p.scheduled)) ferry"
        let next: String
        if let n = second, n.sailing.serviceDate == p.sailing.serviceDate {
            next = "Next option: leave \(t(n.leaveBy))"
        } else {
            next = "Last boat of the day"
        }

        var notes: [String] = []
        for e in ctx.all where e.sailing.status != .scheduled && e.scheduled > ctx.now && e.scheduled < p.scheduled {
            notes.append(e.sailing.status == .cancelled ? "\(t(e.scheduled)) ferry cancelled" : "\(t(e.scheduled)) ferry skips this stop")
        }
        if let m = missed {
            let est = (m.estimate == .fresh && m.predicted != m.scheduled) ? " · est. \(t(m.predicted!))" : ""
            notes.append("Past your usual leave time for the \(t(m.scheduled)) ferry\(est)")
        }
        if p.estimate == .fresh, let pred = p.predicted, pred != p.scheduled {
            notes.append(
                pred > p.scheduled
                    ? "Estimated \(t(pred)) departure · still leave by \(t(p.leaveBy))"
                    : "Estimated \(t(pred)) departure · leave by \(t(p.leaveBy))")
        } else if p.estimate == .stale, let pred = p.predicted, let obs = p.sailing.predictionObservedAt.flatMap(WBTime.parse) {
            let age = Int((ctx.now.timeIntervalSince1970 - obs.timeIntervalSince1970) / 60)
            notes.append("Estimate of \(t(pred)) is \(age) min old · using timetable")
        }
        if ctx.coverage == nil { notes.append("Timetable coverage unknown") }
        return (headline, detail, next, notes)
    }

    static func noBoatsText(
        _ ctx: Context, state: AnswerState, primary: Evaluated?
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let headline = state == .noMoreToday ? "No more boats today" : "No boats today"
        let detail = primary.map { nextDetail(ctx, $0) } ?? noBoatsAhead(ctx.board, today: ctx.today)
        var next: String?
        if state == .noMoreToday {
            let last = ctx.all.filter { $0.sailing.serviceDate == ctx.today && $0.sailing.status == .scheduled }.max {
                $0.scheduled < $1.scheduled
            }
            next = last.map { "Last boat today was \(ctx.t($0.scheduled))" }
        }
        return (headline, detail, next, [])
    }

    /// `Next: Mon 7:00 AM ferry · leave by 6:40 AM`: a sailing on another day.
    /// Labelled by the terminal-local day it departs (not its service date), with
    /// the day period in 12-hour time, and the leave-by day when that differs.
    static func nextDetail(_ ctx: Context, _ p: Evaluated) -> String {
        let tz = ctx.board.timeZone
        let depDay = WBTime.localDate(p.scheduled, tz)
        let leaveDay = WBTime.localDate(p.leaveBy, tz)
        let leavePrefix = leaveDay == depDay ? "" : "\(WBTime.dayLabel(leaveDay, today: ctx.today)) "
        let dep = WBTime.full(p.scheduled, tz, ctx.style)
        let leave = WBTime.full(p.leaveBy, tz, ctx.style)
        return "Next: \(WBTime.dayLabel(depDay, today: ctx.today)) \(dep) ferry · leave by \(leavePrefix)\(leave)"
    }

    /// With no catchable sailing ahead: count only verified dates (service or
    /// noService) after today. "No boats" is never stretched over dates without
    /// a verified timetable.
    public static func noBoatsAhead(_ board: DepartureBoard, today: String) -> String {
        let after = board.dates.filter { $0.date > today }.sorted { $0.date < $1.date }
        func verified(_ s: DateStatus) -> Bool { s == .service || s == .noService }
        guard let first = after.first, verified(first.status) else { return "No verified timetable for tomorrow yet" }
        let k = after.prefix { verified($0.status) }.count
        if k == after.count { return k == 1 ? "No boats tomorrow" : "No boats in the next \(k) days" }
        return "No verified timetable after \(WBTime.absoluteDate(after[k - 1].date))"
    }

    /// The next instant the answer's text can change without new data: the
    /// earliest of the next terminal-local midnight ("today" and the state flip
    /// there) and, with a primary sailing, the countdown's next minute boundary
    /// (the 3-hour boundary while the headline is absolute) in leave states, or
    /// its leave-by + 1 ms otherwise. Surfaces schedule exactly one refresh here
    /// instead of polling. Pinned by `expect.nextChange` in every scenario.
    public static func nextTextChange(_ answer: Answer, now: Date) -> Date {
        let midnight = WBTime.nextMidnight(after: now, answer.timeZone)
        guard let p = answer.primary else { return midnight }
        var candidate: Date
        switch answer.state {
        case .leave, .leaveNow:
            let s = p.secondsRemaining
            if s < 0 { return now }
            let m = s / 60
            candidate =
                m >= 180
                ? p.leaveBy.addingTimeInterval(-10_800 + 0.001)
                : p.leaveBy.addingTimeInterval(-Double(m * 60) + 0.001)
            if candidate <= now { candidate = now.addingTimeInterval(1) }
        default:
            candidate = p.leaveBy.addingTimeInterval(0.001)
        }
        return min(candidate, midnight)
    }

    /// One accessibility sentence for the whole answer.
    public static func spokenSummary(_ answer: Answer, style: ClockStyle) -> String {
        let tz = answer.timeZone
        guard let p = answer.primary, answer.state == .leave || answer.state == .leaveNow else {
            return [answer.text.headline, answer.text.detail, answer.text.next].compactMap { $0 }.joined(separator: ". ")
        }
        var parts: [String] = []
        let s = p.secondsRemaining
        if s < 60 {
            parts.append("Leave now")
        } else if s / 60 < 60 {
            parts.append("Leave in \(s / 60) minute\(s / 60 == 1 ? "" : "s")")
        } else {
            parts.append(answer.text.headline)
        }
        parts.append("Leave by \(WBTime.spoken(p.leaveBy, tz, style)) for the \(WBTime.spoken(p.departure, tz, style)) ferry")
        if let n = answer.next, n.sailing.serviceDate == p.sailing.serviceDate {
            parts.append("Next option: leave at \(WBTime.spoken(n.leaveBy, tz, style))")
        } else {
            parts.append("Last boat of the day")
        }
        parts.append(contentsOf: answer.text.notes)
        return parts.joined(separator: ". ") + "."
    }
}
