import Foundation

// The leave-time engine: (board, now, plan, here) → Answer. Pure and
// deterministic. Rules: docs/domain/leave-time.md and, with location,
// docs/domain/travel-time.md. Pinned by service/fixtures/scenarios.

/// Where the rider's minutes take them: a terminal, or Woodstock's dock.
public enum AccessTarget: String, Codable, Hashable, Sendable { case terminal, dock }

/// One window of a terminal's boarding line (travel-time.md "Driver
/// defaults"): a sailing whose scheduled departure falls on one of `days`
/// (ISO weekdays, Monday = 1) from `from` to `to` (terminal-local `HH:MM`,
/// both inclusive) gets the engine's line note. `minutes` is the table's
/// figure; no leave-by adds it.
public struct LineWindow: Codable, Hashable, Sendable {
    public var minutes: Int
    public var days: [Int]
    public var from: String
    public var to: String

    public init(minutes: Int, days: [Int], from: String, to: String) {
        self.minutes = minutes; self.days = days; self.from = from; self.to = to
    }
}

/// A plan's boarding-line windows: the from-terminal's windows and the zone they are written in.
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
    /// The from-terminal's boarding-line windows, or nil. They add no
    /// minutes: the footnote shows a note when the answer's sailing is in one
    /// (`Engine.inLineWindow`), whatever the plan's mode.
    public var line: PlanLine?
    /// The commute model's inputs (docs/domain/commute-model.md section 3),
    /// or nil for a plan of the older kind, whose rules are then unchanged.
    /// With it `accessMinutes` is the usual time `T` and `marginMinutes` the
    /// buffer. In memory only: never encoded.
    public var trip: TripPlan?
    /// A fresh, accurate fix says FROM is out of the way's reach (travel-time.md
    /// "Too far from here"): near departure, today's boats get no leave time.
    /// In memory only: never encoded.
    public var tooFar: TooFar?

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
    /// FROM is out of the way's reach from where the rider is (`Plan.tooFar`):
    /// `Too far to walk from here`, and no leave time.
    case tooFar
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

    /// Whether a sailing is in one of its from-terminal's boarding-line
    /// windows (travel-time.md "Driver defaults"; pinned by labels
    /// `lineNote`): the scheduled departure's ISO weekday and local HH:MM, by
    /// the terminal's own clock, both window ends inclusive. It decides the
    /// footnote's note only and never changes a leave-by.
    public static func inLineWindow(_ line: PlanLine?, scheduledDeparture: Date) -> Bool {
        guard let line, !line.windows.isEmpty else { return false }
        let local = WBTime.parts(scheduledDeparture, line.timeZone)
        let day = WBTime.isoWeekday(String(format: "%04d-%02d-%02d", local.year, local.month, local.day))
        let hhmm = String(format: "%02d:%02d", local.hour, local.minute)
        return line.windows.contains { $0.days.contains(day) && $0.from <= hhmm && hhmm <= $0.to }
    }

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
            retainUntil: retain, usable: usable, accessMinutes: plan.accessMinutes)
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

    /// `Leave in 12 min`, `Leave in 1 hr 15 min`, `Leave now`, `Leave at 6:50`.
    static func headline(seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String = "en") -> String {
        headlineWords(seconds: seconds, leaveBy: leaveBy, zone: zone, style: style, lang: lang, spoken: false)
    }

    /// The headline in words: `Leave in 12 minutes`, `Leave in 1 hour 15
    /// minutes`, `Leave now`, `Leave at 6:50 AM`.
    static func spokenHeadline(seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String = "en") -> String {
        headlineWords(seconds: seconds, leaveBy: leaveBy, zone: zone, style: style, lang: lang, spoken: true)
    }

    static func headlineWords(seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String, spoken: Bool) -> String {
        if seconds < 60 { return L10n.tr(lang, "answer.leaveNow") }
        let k = spoken ? "answer.spoken." : "answer."
        let minutes = seconds / 60
        if minutes < 60 { return L10n.tr(lang, "\(k)leaveInMin", ["n": "\(minutes)"]) }
        if minutes < 180 {
            let h = minutes / 60, m = minutes % 60
            return m == 0
                ? L10n.tr(lang, "\(k)leaveInHr", ["h": "\(h)"]) : L10n.tr(lang, "\(k)leaveInHrMin", ["h": "\(h)", "m": "\(m)"])
        }
        let time = spoken ? WBTime.full(leaveBy, zone, style, lang: lang) : WBTime.clock(leaveBy, zone, style)
        return L10n.tr(lang, "answer.leaveAt", ["time": time])
    }

    /// `lang`: the language of every string (docs/localization.md); `en` by default.
    public static func answer(  // swiftlint:disable:this function_body_length
        board: DepartureBoard, now: Date, plan: Plan, here: Here? = nil, deviceTimeZone: String, style: ClockStyle,
        lang: String = "en"
    ) -> Answer {
        let ctx = Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        let tz = board.timeZone
        let options = order(ctx.all, now: now)
        let state = decideState(ctx, primary: options.first)
        // Too far: no leave time, so no primary or next boat either.
        let primary = state == .tooFar ? nil : options.first
        let second = state == .tooFar || options.count < 2 ? nil : options[1]
        let fromHere = primary.map(ctx.usesHere) ?? false

        // Rule 2's sailing: the most recent usable one whose deadline has
        // passed and which is still in port. In leave states always; with no
        // boat today on the plan's minutes, it is a boat still in port
        // (leave-time.md) when it departs today or is on today's service.
        var missed = ctx.all.filter { $0.usable && $0.leaveBy < now && $0.retainUntil > now }.max { $0.leaveBy < $1.leaveBy }
        var chance: Evaluated?
        switch state {
        case .leave, .leaveNow: break
        case .noMoreToday:
            if let m = missed, ctx.departsToday(m) || m.sailing.serviceDate == ctx.today { chance = m } else { missed = nil }
        default: missed = nil
        }
        let catching = missed.map(ctx.catchingWays) ?? []

        // At the terminal: `Departs in 8 min`, from `Pace.atTerminalText`.
        let atGate = state == .atTerminal ? primary.map { atTerminalText(ctx, $0, then: second) } : nil

        func lines(_ t: (Date) -> String) -> (headline: String, detail: String, next: String?, notes: [String]) {
            switch state {
            case .leave, .leaveNow:
                return leaveText(ctx, t, primary: primary!, second: second, missed: missed, fromHere: fromHere)
            case .noMoreToday, .noServiceToday:
                if let chance { return stillInPortText(ctx, t, chance: chance, primary: primary) }
                return noBoatsText(ctx, t, state: state, primary: primary)
            case .expired:
                // A last date that was carried forward from a weekly pattern was never in
                // the operator's feed: it isn't called "Verified" (leave-time.md, "Several operators").
                let end = WBTime.addDays(board.schedule.coverage!.end, -1)
                let carried = (board.schedule.operators ?? []).contains { ($0.carriedForwardFrom).map { $0 <= end } ?? false }
                return (
                    L10n.tr(lang, "answer.expired"),
                    L10n.tr(
                        lang, carried ? "answer.timetableEnded" : "answer.verifiedEnded", ["date": WBTime.absoluteDate(end, lang: lang)]),
                    L10n.tr(lang, "answer.checkOperator"), []
                )
            case .unverified:
                return (
                    L10n.tr(lang, "answer.unverified"),
                    primary.map { nextDetail(ctx, $0) } ?? L10n.tr(lang, "answer.coverageUnknown"), nil, []
                )
            case .atTerminal:
                let text = atGate!
                return (text.headline, text.detail, text.next, [])
            case .tooFar:
                return (
                    L10n.tr(lang, "answer.tooFar.\(ctx.tooFar!.mode.rawValue)"),
                    L10n.tr(lang, "answer.tooFarHint.\(plan.accessTo == .dock ? "dock" : "terminal")"), nil, []
                )
            }
        }
        let shown = lines { WBTime.clock($0, tz, style) }
        let heard = lines { WBTime.full($0, tz, style, lang: lang) }
        let zoneNote =
            deviceTimeZone != tz ? L10n.tr(lang, "answer.zoneNote", ["zone": WBTime.zoneName(tz, lang: lang)]) : nil

        // The spoken answer (Kotlin's Speech.kt): ` · ` becomes the language's
        // `, `, parts are joined and ended as the language does (`L10n.sentences`).
        func said(_ s: String) -> String { L10n.said(lang, s) }
        var parts: [String]
        if let atGate {
            // `Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry. Then …`, then the notes.
            let end = L10n.tr(lang, "punct.sentenceEnd")
            let gate = atGate.spoken.hasSuffix(end) ? String(atGate.spoken.dropLast(end.count)) : atGate.spoken
            parts = [gate]
        } else if let p = primary, state == .leave || state == .leaveNow {
            let full = { WBTime.full($0, tz, style, lang: lang) }
            parts = [
                spokenHeadline(seconds: secondsUntil(p.leaveBy, now: now), leaveBy: p.leaveBy, zone: tz, style: style, lang: lang),
                L10n.tr(
                    lang, "answer.spoken.\(who(ctx, fromHere: fromHere))",
                    whoParams(ctx, leave: full(p.leaveBy), ferry: L10n.vehicle(lang, .ferry, .theTime, time: full(p.scheduled)))),
                second.map { $0.sailing.serviceDate == p.sailing.serviceDate } == true
                    ? L10n.tr(lang, "answer.spoken.nextOption", ["time": full(second!.leaveBy)]) : L10n.tr(lang, "answer.lastBoat"),
            ]
        } else {
            parts = [heard.headline, said(heard.detail)] + [heard.next].compactMap { $0.map(said) }
        }
        parts += heard.notes.map(said) + [zoneNote].compactMap { $0 }
        let spoken = L10n.sentences(lang, parts)

        let (footnote, bandInText, travelBasis) = footnoteSegments(
            ctx, fromHere: fromHere, lineNote: primary.map { inLineWindow(plan.line, scheduledDeparture: $0.scheduled) } ?? false,
            chanceFromHere: chance.map(ctx.usesHere) ?? false, waysShown: !catching.isEmpty)
        var changes = ctx.all.compactMap(\.estimateExpiry)
        if bandInText, let here, let band = ctx.band { changes.append(band.expiry(here.mode)) }
        changes += tripChanges(plan.trip) + [atGate?.nextChange].compactMap { $0 }
        // A boat still in port: the answer changes when it leaves. Another way named: when its band
        // expires or its own leave-by passes.
        if let chance { changes.append(chance.retainUntil) }
        if let m = missed {
            for w in catching {
                changes.append(w.expiry)
                changes.append(m.effectiveDeparture.addingTimeInterval(-Double((w.minutes + plan.marginMinutes) * 60) + 0.001))
            }
        }
        // Too far: the fix stops counting; or, not near yet, the typed boat comes near while it still counts.
        if let far = ctx.tooFar {
            changes.append(far.until)
        } else if let far = plan.tooFar, now < far.until, !ctx.typedNear, let p = ctx.typedPrimary, ctx.departsToday(p) {
            let comesNear = p.effectiveDeparture.addingTimeInterval(-Double(TravelConstants.hereHorizonMinutes * 60))
            if comesNear < far.until { changes.append(comesNear) }
        }
        if here != nil || plan.trip?.held != nil || plan.trip?.driveFloor != nil, !ctx.near, let p = ctx.typedPrimary, ctx.departsToday(p) {
            changes.append(p.effectiveDeparture.addingTimeInterval(-Double(TravelConstants.hereHorizonMinutes * 60)))
        }
        // The boat you're on goes at its timetable arrival.
        if let d = departedRow(board: board, now: now, style: style, lang: lang),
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
        /// The language of every string the composers build.
        let lang: String
        let today: String
        /// The typed plan's primary with `T`: it decides `near` (pinned by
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
        /// The commute model's basis for today's sailings (nil for a plan of
        /// the older kind): the minutes, whether they are from the band
        /// (`fromBand`), and whether the drive figure raised them.
        let tripBasis: TripBasis?
        /// The rider is at FROM (the commute model's `atFrom`).
        var atFrom: Bool { plan.trip?.atFrom ?? false }
        /// The typed primary departs today within the horizon, with or without location.
        let typedNear: Bool
        /// `plan.tooFar` when it applies: the fix still counts and `typedNear`
        /// (never at the terminal). Decided on the usual time, so a straight-line
        /// floor that leaves no boat catchable today still says too far.
        let tooFar: TooFar?
        let all: [Evaluated]
        var coverage: Coverage? { board.schedule.coverage }

        init(board: DepartureBoard, now: Date, plan: Plan, here: Here?, style: ClockStyle, lang: String = "en") {
            self.board = board
            self.now = now
            self.plan = plan
            self.here = here
            self.style = style
            self.lang = lang
            let tz = board.timeZone
            let today = WBTime.localDate(now, tz)
            self.today = today
            let typed = board.sailings.map { Engine.evaluate($0, now: now, plan: plan) }
            let typedPrimary = Engine.order(typed, now: now).first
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
                all =
                    basis == t
                    ? typed
                    : typed.map {
                        departsToday($0) ? Engine.evaluate($0.sailing, now: now, plan: basisPlan) : $0
                    }
            }
            let typedNear =
                typedPrimary.map { departsToday($0) && WBTime.millis($0.effectiveDeparture) <= WBTime.millis(now) + horizon } == true
            self.typedNear = typedNear
            if let far = plan.tooFar, now < far.until, typedNear, !(plan.trip?.atFrom ?? false) {
                tooFar = far
            } else {
                tooFar = nil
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

        /// The rider's other ways that would catch `e` with the buffer, beside
        /// a reach class only (leave-time.md "A boat still in port"): each
        /// usable way whose minutes plus the margin still leave from now, in
        /// the order walk, bike, drive.
        func catchingWays(_ e: Evaluated) -> [OtherWay] {
            guard let here, reach(e) != nil else { return [] }
            return [TravelMode.walk, .bike, .drive].compactMap { mode in
                here.ways.first { w in
                    w.mode == mode && w.mode != here.mode && w.usable(now: now)
                        && WBTime.millis(e.effectiveDeparture) - Int64((w.minutes + plan.marginMinutes) * 60_000) >= WBTime.millis(now)
                }
            }
        }

        /// No later usable boat shares `e`'s service date.
        func lastOfDay(_ e: Evaluated) -> Bool {
            !all.contains { $0.usable && $0.sailing.serviceDate == e.sailing.serviceDate && $0.scheduled > e.scheduled }
        }
    }

    /// The state table in docs/domain/leave-time.md, evaluated in order.
    static func decideState(_ ctx: Context, primary: Evaluated?) -> AnswerState {
        if ctx.tooFar != nil { return .tooFar }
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

    /// Which `Leave … by` the answer says, as its key's last part: `leaveHereBy`
    /// (a from-here basis), `leavePlaceBy` (`Leave work by`), or `leaveBy`.
    static func who(_ ctx: Context, fromHere: Bool) -> String {
        if fromHere { return "leaveHereBy" }
        return ctx.plan.placeLabel == nil ? "leaveBy" : "leavePlaceBy"
    }

    /// The `who` template's values: the leave-by, the ferry and the place, if any.
    static func whoParams(_ ctx: Context, leave: String, ferry: String) -> [String: String] {
        var params = ["leave": leave, "ferry": ferry]
        if let place = ctx.plan.placeLabel { params["place"] = place }
        return params
    }

    static func leaveText(
        _ ctx: Context, _ t: (Date) -> String, primary p: Evaluated, second: Evaluated?, missed: Evaluated?, fromHere: Bool
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let lang = ctx.lang
        let headline = Self.headline(
            seconds: secondsUntil(p.leaveBy, now: ctx.now), leaveBy: p.leaveBy, zone: ctx.board.timeZone, style: ctx.style, lang: lang)
        let detail = L10n.tr(
            lang, "answer.detail.\(who(ctx, fromHere: fromHere))",
            whoParams(ctx, leave: t(p.leaveBy), ferry: L10n.vehicle(lang, .ferry, .time, time: t(p.scheduled))))
        let next: String
        if let n = second, n.sailing.serviceDate == p.sailing.serviceDate {
            next = L10n.tr(lang, "answer.nextOption", ["time": t(n.leaveBy)])
        } else {
            next = L10n.tr(lang, "answer.lastBoat")
        }

        var notes: [String] = []
        for e in ctx.all where e.sailing.status != .scheduled && e.scheduled > ctx.now && e.scheduled < p.scheduled {
            notes.append(
                e.sailing.status == .cancelled
                    ? L10n.tr(lang, "ferry.cancelled", ["time": t(e.scheduled)])
                    : L10n.tr(lang, "note.skips", ["ferry": L10n.vehicle(lang, .ferry, .timeSubject, time: t(e.scheduled))]))
        }
        if let m = missed {
            notes.append(missedNote(ctx, t, m))
            if let other = otherWayNote(ctx, t, m) { notes.append(other) }
        }
        if p.estimate == .fresh, let pred = p.predicted, pred != p.scheduled {
            notes.append(
                L10n.tr(
                    lang, pred > p.scheduled ? "note.estimateLater" : "note.estimateEarlier",
                    ["estimate": t(pred), "leave": t(p.leaveBy)]))
        } else if p.estimate == .stale, let pred = p.predicted, let obs = p.sailing.predictionObservedAt.flatMap(WBTime.parse) {
            let age = Int((ctx.now.timeIntervalSince1970 - obs.timeIntervalSince1970) / 60)
            notes.append(L10n.tr(lang, "note.estimateStale", ["estimate": t(pred), "n": "\(age)"]))
        }
        if ctx.coverage == nil { notes.append(L10n.tr(lang, "note.coverageUnknown")) }
        return (headline, detail, next, notes)
    }
}
