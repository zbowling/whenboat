import Foundation

// The leave-time engine: (board, now, plan, here) → Answer. Pure and
// deterministic. Rules: docs/domain/leave-time.md and, with location,
// docs/domain/travel-time.md. Pinned by service/fixtures/scenarios.

/// Where the rider's minutes take them: a terminal, or Woodstock's dock.
public enum AccessTarget: String, Codable, Hashable, Sendable { case terminal, dock }

/// One window of a terminal's boarding-line allowance (travel-time.md
/// "Driver defaults"): `minutes` for sailings whose scheduled departure falls
/// on one of `days` (ISO weekdays, Monday = 1) from `from` to `to`
/// (terminal-local `HH:MM`, both inclusive).
public struct LineWindow: Codable, Hashable, Sendable {
    public var minutes: Int
    public var days: [Int]
    public var from: String
    public var to: String

    public init(minutes: Int, days: [Int], from: String, to: String) {
        self.minutes = minutes; self.days = days; self.from = from; self.to = to
    }
}

/// A plan's line allowance: the from-terminal's windows and the zone they are written in.
public struct PlanLine: Codable, Hashable, Sendable {
    public var timeZone: String
    public var windows: [LineWindow]

    public init(timeZone: String, windows: [LineWindow]) {
        self.timeZone = timeZone; self.windows = windows
    }
}

public struct Plan: Codable, Hashable, Sendable {
    public var accessMinutes: Int
    public var marginMinutes: Int
    /// "work", "home", or nil while browsing.
    public var placeLabel: String?
    /// A commute window's way of getting there; nil while browsing and in Woodstock.
    public var mode: AccessMode?
    /// The part of a drive's `accessMinutes` that is parking and the walk to
    /// the gate, or nil (the footnote's ` + 6 min parking`).
    public var parkingMinutes: Int?
    /// True for a commute window and a Woodstock dock time: minutes the rider
    /// set for a known origin (a band that contains them keeps them).
    public var ownMinutes: Bool
    /// `terminal`, or Woodstock's `dock` (`8 min to the dock`).
    public var accessTo: AccessTarget
    /// The from-terminal's boarding-line allowance, or nil. The engine adds
    /// it only where a drive's parking is added (`Engine.lineMinutes`), so a
    /// plan may carry it whatever its mode.
    public var line: PlanLine?
    /// The commute model's inputs (docs/domain/commute-model.md section 3),
    /// or nil for a plan of the older kind, whose rules are then unchanged.
    /// With it `accessMinutes` is the usual time `T` and `marginMinutes` the
    /// buffer. In memory only: never encoded.
    public var trip: TripPlan?

    public init(
        accessMinutes: Int, marginMinutes: Int, placeLabel: String?, mode: AccessMode? = nil, parkingMinutes: Int? = nil,
        ownMinutes: Bool = false, accessTo: AccessTarget = .terminal, line: PlanLine? = nil, trip: TripPlan? = nil
    ) {
        self.trip = trip
        self.accessMinutes = accessMinutes
        self.marginMinutes = marginMinutes
        self.placeLabel = placeLabel
        self.mode = mode
        self.parkingMinutes = parkingMinutes
        self.ownMinutes = ownMinutes
        self.accessTo = accessTo
        self.line = line
    }

    enum CodingKeys: String, CodingKey { case accessMinutes, marginMinutes, placeLabel, mode, parkingMinutes, ownMinutes, accessTo, line }

    /// Tolerant: a plan written without the footnote fields reads as browsing to a terminal.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        accessMinutes = try c.decode(Int.self, forKey: .accessMinutes)
        marginMinutes = try c.decode(Int.self, forKey: .marginMinutes)
        placeLabel = try c.decodeIfPresent(String.self, forKey: .placeLabel)
        mode = try c.decodeIfPresent(AccessMode.self, forKey: .mode)
        parkingMinutes = try c.decodeIfPresent(Int.self, forKey: .parkingMinutes)
        ownMinutes = try c.decodeIfPresent(Bool.self, forKey: .ownMinutes) ?? false
        accessTo = try c.decodeIfPresent(AccessTarget.self, forKey: .accessTo) ?? .terminal
        line = try c.decodeIfPresent(PlanLine.self, forKey: .line)
    }

    var leadSeconds: TimeInterval { TimeInterval((accessMinutes + marginMinutes) * 60) }

    /// The same plan with `minutes` to get there (a from-here basis).
    func with(accessMinutes minutes: Int) -> Self {
        var p = self
        p.accessMinutes = minutes
        return p
    }
}

public enum EstimateKind: String, Codable, Sendable { case none, fresh, stale }

public enum AnswerState: String, Codable, Sendable {
    case leave, leaveNow, noMoreToday, noServiceToday, expired, unverified
    /// The rider is at the trip's FROM terminal (commute-model.md "At the
    /// terminal"): `Departs in 8 min`, basis 0, no buffer.
    case atTerminal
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
    /// The sailing notes rule 2 is about, when that note shows.
    public var missed: Sailing?
    public var estimate: EstimateKind
    public var text: AnswerText
    public var timeZone: String
    /// One sentence for screen readers and Siri, every time with its day
    /// period: `Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM
    /// ferry. Next option: leave at 5:45 PM.`
    public var spoken: String
    /// The footnote's segments, in order (`FootnoteSegment`).
    public var footnote: [FootnoteSegment]
    /// True when the primary's leave-by comes from a from-here basis (`Leave here by`).
    public var fromHere: Bool
    /// The trip's travel basis, the footnote's one number: the journey line's leg (nil for an older plan).
    public var travelBasis: FootnoteBasis?
    /// Instants the text changes without new data beyond the countdown and
    /// midnight: each fresh estimate going stale, the band expiring while it
    /// shows, the typed primary coming near, the departed row's timetable
    /// arrival (`Engine.nextTextChange`).
    var changes: [Date]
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
    /// The minutes this leave-by used (`T`, or a from-here basis).
    public var accessMinutes: Int
    /// The boarding-line allowance inside `leaveBy`, minutes (0: none).
    public var lineMinutes: Int = 0

    /// The first instant a fresh estimate is stale (its age in whole seconds
    /// passes 600): `predictionObservedAt + 601 s`. Nil unless fresh.
    public var estimateExpiry: Date? {
        guard estimate == .fresh, let obs = sailing.predictionObservedAt.flatMap(WBTime.parse) else { return nil }
        return obs.addingTimeInterval(Double(Engine.freshEstimateSeconds + 1))
    }
}

public enum Engine {
    /// An estimate observed at most this long ago is fresh (inclusive).
    public static let freshEstimateSeconds = 600

    /// The boarding-line allowance one sailing's leave-by takes (travel-time.md
    /// "Driver defaults"; pinned by labels `lineMinutes`). It goes wherever a
    /// drive's parking is added: a plan that drives with its parking kept
    /// apart, or a leave-by that comes from a drive band (`fromDriveBand`).
    /// Then the largest `minutes` of the windows the sailing's scheduled
    /// departure is in, by the terminal's own clock. 0 otherwise: never for a
    /// walker, or for minutes that are the rider's own door-to-gate total.
    public static func lineMinutes(_ plan: Plan, scheduledDeparture: Date, fromDriveBand: Bool = false) -> Int {
        guard let line = plan.line, !line.windows.isEmpty else { return 0 }
        let parts = plan.mode == .drive && (plan.parkingMinutes ?? 0) > 0
        guard parts || fromDriveBand else { return 0 }
        let local = WBTime.parts(scheduledDeparture, line.timeZone)
        let day = WBTime.isoWeekday(String(format: "%04d-%02d-%02d", local.year, local.month, local.day))
        let hhmm = String(format: "%02d:%02d", local.hour, local.minute)
        return line.windows.filter { $0.days.contains(day) && $0.from <= hhmm && hhmm <= $0.to }.map(\.minutes).max() ?? 0
    }

    /// `fromDriveBand`: the plan's minutes are a from-here basis from a drive
    /// band, whose minutes include parking, so the leave-by takes the line.
    public static func evaluate(_ s: Sailing, now: Date, plan: Plan, fromDriveBand: Bool = false) -> Evaluated {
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
        let line = lineMinutes(plan, scheduledDeparture: scheduled, fromDriveBand: fromDriveBand)
        return Evaluated(
            sailing: s, scheduled: scheduled, predicted: predicted, estimate: estimate,
            effectiveDeparture: effective, leaveBy: effective.addingTimeInterval(-plan.leadSeconds - Double(line * 60)),
            retainUntil: retain, usable: usable, accessMinutes: plan.accessMinutes, lineMinutes: line)
    }

    /// Whole seconds until `leaveBy`, rounded down (toward "leave now").
    public static func secondsUntil(_ leaveBy: Date, now: Date) -> Int {
        Int((leaveBy.timeIntervalSince1970 - now.timeIntervalSince1970).rounded(.down))
    }

    /// Usable sailings whose deadline has not passed, in departure order,
    /// with the typed plan (no location).
    public static func catchable(_ board: DepartureBoard, now: Date, plan: Plan) -> [Evaluated] {
        order(board.sailings.map { evaluate($0, now: now, plan: plan) }, now: now)
    }

    /// The catchable ones of `all`: by effective departure, then timetable time, then id.
    static func order(_ all: [Evaluated], now: Date) -> [Evaluated] {
        all.filter { $0.usable && $0.leaveBy >= now }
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

    /// The headline in words: `Leave in 12 minutes`, `Leave in 1 hour 15
    /// minutes`, `Leave now`, `Leave at 6:50 AM`.
    static func spokenHeadline(seconds: Int, leaveBy: Date, zone: String, style: ClockStyle) -> String {
        if seconds < 60 { return "Leave now" }
        let minutes = seconds / 60
        if minutes < 60 { return "Leave in \(Words.minutes(minutes))" }
        if minutes < 180 {
            let h = minutes / 60, m = minutes % 60
            return m == 0 ? "Leave in \(Words.hours(h))" : "Leave in \(Words.hours(h)) \(Words.minutes(m))"
        }
        return "Leave at \(WBTime.full(leaveBy, zone, style))"
    }

    public static func answer(
        board: DepartureBoard, now: Date, plan: Plan, here: Here? = nil, deviceTimeZone: String, style: ClockStyle
    ) -> Answer {
        let ctx = Context(board: board, now: now, plan: plan, here: here, style: style)
        let tz = board.timeZone
        let options = order(ctx.all, now: now)
        let primary = options.first
        let second = options.count > 1 ? options[1] : nil
        let state = decideState(ctx, primary: primary)
        let fromHere = primary.map(ctx.usesHere) ?? false

        // Rule 2's sailing: the most recent usable one whose deadline has
        // passed and which is still in port. In leave states always; under
        // `No more boats today` only with a reach class.
        var missed = ctx.all.filter { $0.usable && $0.leaveBy < now && $0.retainUntil > now }.max { $0.leaveBy < $1.leaveBy }
        switch state {
        case .leave, .leaveNow: break
        case .noMoreToday: if let m = missed, ctx.reach(m) == nil { missed = nil }
        default: missed = nil
        }

        // At the terminal: `Departs in 8 min`, from `Pace.atTerminalText`.
        let atGate = state == .atTerminal ? primary.map { atTerminalText(ctx, $0, then: second) } : nil

        func lines(_ t: (Date) -> String) -> (headline: String, detail: String, next: String?, notes: [String]) {
            switch state {
            case .leave, .leaveNow:
                return leaveText(ctx, t, primary: primary!, second: second, missed: missed, fromHere: fromHere)
            case .noMoreToday, .noServiceToday:
                return noBoatsText(ctx, t, state: state, primary: primary, missed: missed)
            case .expired:
                // A last date that was carried forward from a weekly pattern was never in
                // the operator's feed: it isn't called "Verified" (leave-time.md, "Several operators").
                let end = WBTime.addDays(board.schedule.coverage!.end, -1)
                let carried = (board.schedule.operators ?? []).contains { ($0.carriedForwardFrom).map { $0 <= end } ?? false }
                return (
                    "Timetable expired", "\(carried ? "Timetable" : "Verified timetable") ended \(WBTime.absoluteDate(end))",
                    "Check the operator for current times", []
                )
            case .unverified:
                return ("Timetable unverified", primary.map { nextDetail(ctx, $0) } ?? "Coverage unknown · check the operator", nil, [])
            case .atTerminal:
                let text = atGate!
                return (text.headline, text.detail, text.next, [])
            }
        }
        let shown = lines { WBTime.clock($0, tz, style) }
        let heard = lines { WBTime.full($0, tz, style) }
        let zoneNote = deviceTimeZone != tz ? "Times in \(WBTime.zoneName(tz))" : nil

        // The spoken answer (Kotlin's Speech.kt): ` · ` becomes `, `, parts
        // are joined with `. ` and it ends with `.`.
        func said(_ s: String) -> String { s.replacingOccurrences(of: " · ", with: ", ") }
        var parts: [String]
        if let p = primary, state == .leave || state == .leaveNow {
            let full = { WBTime.full($0, tz, style) }
            parts = [
                spokenHeadline(seconds: secondsUntil(p.leaveBy, now: now), leaveBy: p.leaveBy, zone: tz, style: style),
                "\(who(ctx, fromHere: fromHere)) \(full(p.leaveBy)) for the \(full(p.scheduled)) ferry",
                second.map { $0.sailing.serviceDate == p.sailing.serviceDate } == true
                    ? "Next option: leave at \(full(second!.leaveBy))" : "Last boat of the day",
            ]
        } else {
            parts = [heard.headline, said(heard.detail)] + [heard.next].compactMap { $0.map(said) }
        }
        parts += heard.notes.map(said) + [zoneNote].compactMap { $0 }
        var spoken = parts.joined(separator: ". ") + "."
        if let atGate { spoken = atGate.spoken + (zoneNote.map { " \($0)." } ?? "") }

        let (footnote, bandInText, travelBasis) = footnoteSegments(ctx, fromHere: fromHere, line: primary?.lineMinutes ?? 0)
        var changes = ctx.all.compactMap(\.estimateExpiry)
        if bandInText, let here, let band = ctx.band { changes.append(band.expiry(here.mode)) }
        changes += tripChanges(plan.trip) + [atGate?.nextChange].compactMap { $0 }
        if here != nil || plan.trip?.held != nil || plan.trip?.driveFloor != nil, !ctx.near, let p = ctx.typedPrimary, ctx.departsToday(p) {
            changes.append(p.effectiveDeparture.addingTimeInterval(-Double(TravelConstants.hereHorizonMinutes * 60)))
        }
        // The boat you're on goes at its timetable arrival.
        if let d = departedRow(board: board, now: now, style: style),
            let arrival = board.sailings.first(where: { $0.id == d.sailingId })?.scheduledArrival.flatMap(WBTime.parse)
        {
            changes.append(arrival)
        }

        func pick(_ e: Evaluated?) -> Answer.Pick? {
            e.map {
                Answer.Pick(
                    sailing: $0.sailing, leaveBy: $0.leaveBy, departure: $0.scheduled, secondsRemaining: secondsUntil($0.leaveBy, now: now))
            }
        }
        return Answer(
            state: state, primary: pick(primary), next: pick(second), missed: missed?.sailing,
            estimate: primary?.estimate ?? .none,
            text: AnswerText(headline: shown.headline, detail: shown.detail, next: shown.next, notes: shown.notes, zoneNote: zoneNote),
            timeZone: tz, spoken: spoken, footnote: footnote, fromHere: fromHere, travelBasis: travelBasis, changes: changes)
    }

    /// Every sailing on the board evaluated as the answer evaluates it: today's
    /// with the from-here basis while near, the rest with the typed minutes.
    public static func evaluateAll(board: DepartureBoard, now: Date, plan: Plan, here: Here? = nil) -> [Evaluated] {
        Context(board: board, now: now, plan: plan, here: here, style: .h24).all
    }

    enum Reach { case tight, cannot }

    /// Everything the text composers share for one evaluation.
    struct Context {
        let board: DepartureBoard
        let now: Date
        let plan: Plan
        let here: Here?
        let style: ClockStyle
        let today: String
        /// The typed plan's primary with `T`, read without the line allowance:
        /// it decides `near`, and a line must never move that instant, or a
        /// hold would drop sooner and a leave-by could get later (pinned by
        /// `line-near-hold-never-later`).
        let typedPrimary: Evaluated?
        /// The typed primary departs today and leaves within the horizon.
        let near: Bool
        /// `here.held` when its key is the current terminal, mode and `T`, and
        /// location is in use (not off for denied, approximate or notEstimated).
        let held: HereHold?
        /// The minutes today's sailings use: the hold while near, else `T`.
        let basisMinutes: Int
        /// The current band while usable.
        let band: TravelBand?
        /// The rider is plainly at the route's other terminal.
        let otherEnd: Bool
        /// A from-here leave-by comes from a drive band, whose minutes include
        /// parking: it takes the line allowance.
        let fromDriveBand: Bool
        /// The commute model's basis for today's sailings (nil for a plan of
        /// the older kind): the minutes, whether they are from the band
        /// (`fromBand`), and whether the drive figure raised them.
        let tripBasis: TripBasis?
        /// The rider is at FROM (the commute model's `atFrom`).
        var atFrom: Bool { plan.trip?.atFrom ?? false }
        let all: [Evaluated]
        var coverage: Coverage? { board.schedule.coverage }

        init(board: DepartureBoard, now: Date, plan: Plan, here: Here?, style: ClockStyle) {
            self.board = board
            self.now = now
            self.plan = plan
            self.here = here
            self.style = style
            let tz = board.timeZone
            let today = WBTime.localDate(now, tz)
            self.today = today
            let tripLine = plan.trip?.line ?? false
            let typed = board.sailings.map { Engine.evaluate($0, now: now, plan: plan, fromDriveBand: tripLine) }
            let lineless = plan.line == nil ? typed : board.sailings.map { Engine.evaluate($0, now: now, plan: plan.with(line: nil)) }
            let typedPrimary = Engine.order(lineless, now: now).first
            self.typedPrimary = typedPrimary
            // By the effective departure's local date, as Kotlin and TypeScript.
            func departsToday(_ e: Evaluated) -> Bool { WBTime.localDate(e.effectiveDeparture, tz) == today }
            let horizon = Int64(TravelConstants.hereHorizonMinutes) * 60_000
            let near =
                (here != nil || plan.trip != nil)
                && typedPrimary.map {
                    departsToday($0) && WBTime.millis($0.effectiveDeparture) <= WBTime.millis(now) + horizon
                } == true
            self.near = near
            let t = plan.accessMinutes
            if let trip = plan.trip {
                // The commute model (commute-model.md "The candidate, the hold and the basis").
                self.held = nil
                let rows = Engine.tripRows(trip, board: board, now: now, plan: plan, near: near, typed: typed, departsToday: departsToday)
                self.fromDriveBand = rows.basis.drives
                tripBasis = rows.basis
                basisMinutes = rows.basis.minutes
                all = rows.all
            } else {
                tripBasis = nil
                let held = here.flatMap { h in
                    !h.notInUse && h.held?.key == HereHoldKey(terminal: board.from.id, mode: h.mode, typedMinutes: t) ? h.held : nil
                }
                self.held = held
                // Never below T: location only ever moves a leave-by earlier.
                let basis = near ? max(t, held?.basisMinutes ?? t) : t
                self.basisMinutes = basis
                let basisPlan = plan.with(accessMinutes: basis)
                let fromDriveBand = here?.mode == .drive
                self.fromDriveBand = fromDriveBand
                all =
                    basis == t
                    ? typed
                    : typed.map {
                        departsToday($0) ? Engine.evaluate($0.sailing, now: now, plan: basisPlan, fromDriveBand: fromDriveBand) : $0
                    }
            }
            let band = here?.usableBand(now: now)
            self.band = band
            if let here, let band, let other = here.other, other.usable(here.mode, now: now) {
                otherEnd = other.hiMinutes < band.reachMinutes
            } else {
                otherEnd = false
            }
        }

        func t(_ d: Date) -> String { WBTime.clock(d, board.timeZone, style) }

        /// The sailing's effective departure is on today's terminal-local date
        /// (a fresh earlier estimate can bring a just-after-midnight boat into today).
        func departsToday(_ e: Evaluated) -> Bool { WBTime.localDate(e.effectiveDeparture, board.timeZone) == today }

        /// The sailing's leave-by comes from a from-here basis.
        func usesHere(_ e: Evaluated) -> Bool {
            if let basis = tripBasis { return basis.fromBand && departsToday(e) && e.accessMinutes == basis.minutes }
            return e.accessMinutes > plan.accessMinutes
        }

        /// The reach class of a sailing whose deadline has passed, with a
        /// usable band and not at the route's other end: `cannot` when the
        /// band is confident and its reach, counted from the fix, arrives
        /// after the boat leaves (plus 5 min on the day's last boat; strict),
        /// else `tight`. Never for a catchable boat, and never without a band.
        func reach(_ e: Evaluated) -> Reach? {
            guard let band, !otherEnd, departsToday(e), e.usable, now < e.retainUntil, e.leaveBy < now else { return nil }
            // At a terminal (FROM or another tabled one) nothing is out of reach by the table.
            if let trip = plan.trip, trip.atFrom || trip.suppressReach { return nil }
            let later = all.contains {
                $0.usable && $0.sailing.serviceDate == e.sailing.serviceDate && $0.scheduled > e.scheduled
            }
            let slack = later ? 0 : TravelConstants.lastBoatSlackMinutes * 60
            let arrives = band.observedAt.addingTimeInterval(Double(band.reachMinutes * 60))
            let cannot = band.confident && WBTime.millis(arrives) > WBTime.millis(e.retainUntil.addingTimeInterval(Double(slack)))
            return cannot ? .cannot : .tight
        }
    }

    /// The state table in docs/domain/leave-time.md, evaluated in order.
    static func decideState(_ ctx: Context, primary: Evaluated?) -> AnswerState {
        let todayStatus = ctx.board.dates.first { $0.date == ctx.today }?.status ?? .unknown
        if let p = primary, WBTime.localDate(p.effectiveDeparture, ctx.board.timeZone) == ctx.today || p.sailing.serviceDate == ctx.today {
            if ctx.atFrom, ctx.departsToday(p) { return .atTerminal }
            return secondsUntil(p.leaveBy, now: ctx.now) < 60 ? .leaveNow : .leave
        }
        guard let coverage = ctx.coverage else { return .unverified }
        switch todayStatus {
        case .noService: return .noServiceToday
        case .service: return .noMoreToday
        default: return coverage.end <= ctx.today ? .expired : .unverified
        }
    }

    /// `Leave here by` (a from-here basis), `Leave work by`, or `Leave by`.
    static func who(_ ctx: Context, fromHere: Bool) -> String {
        if fromHere { return "Leave here by" }
        return ctx.plan.placeLabel.map { "Leave \($0) by" } ?? "Leave by"
    }

    static func leaveText(
        _ ctx: Context, _ t: (Date) -> String, primary p: Evaluated, second: Evaluated?, missed: Evaluated?, fromHere: Bool
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let headline = Self.headline(
            seconds: secondsUntil(p.leaveBy, now: ctx.now), leaveBy: p.leaveBy, zone: ctx.board.timeZone, style: ctx.style)
        let detail = "\(who(ctx, fromHere: fromHere)) \(t(p.leaveBy)) · \(t(p.scheduled)) ferry"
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
        if let m = missed { notes.append(missedNote(ctx, t, m)) }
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

    /// Notes rule 2 for the sailing whose deadline has passed and which is
    /// still in port: its reach class, or `Past your leave time` when the
    /// deadline came from location, else `Past your usual leave time`; each
    /// with ` · est. 5:28` when a fresh estimate differs.
    static func missedNote(_ ctx: Context, _ t: (Date) -> String, _ m: Evaluated) -> String {
        let est = (m.estimate == .fresh && m.predicted != m.scheduled) ? " · est. \(t(m.predicted!))" : ""
        let ferry = "\(t(m.scheduled)) ferry"
        switch ctx.reach(m) {
        case .tight?: return "Might make the \(ferry) if you leave now\(est)"
        case .cannot?: return "Can't \(ctx.here!.mode.rawValue) to the \(ferry) in time\(est)"
        case nil:
            return ctx.usesHere(m) ? "Past your leave time for the \(ferry)\(est)" : "Past your usual leave time for the \(ferry)\(est)"
        }
    }

    static func noBoatsText(
        _ ctx: Context, _ t: (Date) -> String, state: AnswerState, primary: Evaluated?, missed: Evaluated?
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
            next = last.map { "Last boat today was \(t($0.scheduled))" }
        }
        return (headline, detail, next, missed.map { [missedNote(ctx, t, $0)] } ?? [])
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
}
