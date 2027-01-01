import Foundation

// The engine's strings beyond the answer's own lines: the footnote's
// segments and the main screen's row words (docs/domain/leave-time.md,
// "Spoken answer, footnote and rows"). Every surface renders them
// unchanged; pinned by every scenario (`footnoteSegments`, `footnoteSpoken`,
// `rows`) and labels `footnotePlans`.

/// One piece of the footnote under the answer, in order: the plan, at most
/// one location segment, the platform's own `operator` segment (a
/// placeholder: each surface writes its timetable words there), the credit for
/// delays and cancellations with its link,
/// the OpenStreetMap attribution with its link, and the demo markers.
public struct FootnoteSegment: Hashable, Sendable {
    public enum Kind: String, Hashable, Sendable { case plan, here, line, `operator`, realtime, attribution, demo }
    public var kind: Kind
    /// Nil only for the `operator` placeholder.
    public var text: String?
    /// The words heard; nil only for the `operator` placeholder.
    public var spoken: String?
    public var url: String?

    public init(kind: Kind, text: String?, spoken: String?, url: String? = nil) {
        self.kind = kind; self.text = text; self.spoken = spoken; self.url = url
    }

    /// Where the platform's own segments go.
    public static let operatorPlaceholder = Self(kind: .operator, text: nil, spoken: nil)
}

/// The status words of one main-screen row (a sailing still in port, or the
/// boat you're on as `departed`).
public struct RowStatus: Hashable, Sendable {
    public enum Kind: String, Hashable, Sendable {
        /// `leave 5:00` (heard `leave by 5:00 PM`): catchable.
        case leave
        case cancelled, skipsStop, noBoarding, noDropOff
        /// The operator's alert says service is suspended, or did and has gone (docs/domain/suspensions.md).
        case suspended, unconfirmed
        /// `leave now · might make it`: the deadline passed, but the band's reach doesn't rule it out.
        case mightMakeIt
        /// `can't walk there in time` / `can't drive there in time`.
        case cannot
        /// `past leave time`.
        case pastLeaveTime
        /// `departed`: the boat you're on, until its timetable arrival (`Engine.departedRow`).
        case departed
        /// At the terminal: the arrival only (`arrives 5:45`), no leave-by.
        case atTerminal
        /// No time to the terminal: the arrival only, no leave-by (`Engine.planNow`).
        case noLeaveTime
    }
    public var sailingId: String
    public var kind: Kind
    public var text: String
    public var spoken: String
    /// The row's leave-by: a from-here basis for today's boats while near.
    /// A departed row has none: its departure.
    public var leaveBy: Date
    /// `arrives 5:45` (`Labels.arrival`, row style); nil on a row the rider
    /// can't take. Joined after the status with ` · ` by layout.
    public var arrival: String?
    /// `arrives at 5:45 PM`.
    public var arrivalSpoken: String?
}

extension Engine {
    /// The main screen's row words, one per sailing still in port
    /// (`retainUntil > now`), in board order: `cancelled`, `skips this stop`,
    /// `no boarding here`, `no drop-off at {to}`; `suspended` or `unconfirmed`; with location a reach class
    /// (`leave now · might make it`, `can't walk there in time`); `past leave
    /// time`; else `leave 5:00` (heard `leave by 5:00 PM`). Today's boats use
    /// the from-here basis while near; other days the typed minutes. At the
    /// terminal today's boats say when they arrive (`arrives 5:45`).
    public static func rows(
        board: DepartureBoard, now: Date, plan: Plan, here: Here? = nil, style: ClockStyle, lang: String = "en"
    ) -> [RowStatus] {
        rowItems(board: board, now: now, plan: plan, here: here, style: style, lang: lang).map(\.1)
    }

    /// `rows`, each with its sailing as evaluated for the answer.
    /// Flow: docs/flows/answer.md#list-the-rows
    static func rowItems(
        board: DepartureBoard, now: Date, plan: Plan, here: Here?, style: ClockStyle, lang: String = "en"
    ) -> [(Evaluated, RowStatus)] {
        let plan = planNow(board: board, now: now, plan: plan)
        let ctx = Context(board: board, now: now, plan: plan, here: plan.untimed ? nil : here, style: style, lang: lang)
        let tz = board.timeZone
        func words(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(lang, "row.\(key)", params) }
        return ctx.all.filter { $0.retainUntil > now }.map { e in
            func row(_ kind: RowStatus.Kind, _ text: String, _ spoken: String? = nil) -> (Evaluated, RowStatus) {
                let arrival = kind == .cannot ? nil : Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style, lang: lang)
                return (
                    e,
                    RowStatus(
                        sailingId: e.sailing.id, kind: kind, text: text, spoken: spoken ?? text, leaveBy: e.leaveBy,
                        arrival: arrival?.text, arrivalSpoken: arrival?.spoken)
                )
            }
            switch e.sailing.status {
            case .cancelled: return row(.cancelled, words("cancelled"))
            case .skipped: return row(.skipsStop, words("skips"))
            case .scheduled: break
            }
            if e.sailing.boarding == .none { return row(.noBoarding, words("noBoarding")) }
            if e.sailing.alighting == .none { return row(.noDropOff, words("noDropOff", ["to": board.to.shortName])) }
            switch e.sailing.suspension?.state {
            case .suspended?: return row(.suspended, words("suspended"))
            case .unconfirmed?: return row(.unconfirmed, words("unconfirmed"))
            case nil: break
            }
            if plan.untimed {
                // No time to the terminal: boats say when they arrive, never when to leave.
                let arrival = Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style, lang: lang)
                return (
                    e,
                    RowStatus(
                        sailingId: e.sailing.id, kind: .noLeaveTime, text: arrival?.text ?? "", spoken: arrival?.spoken ?? "",
                        leaveBy: e.leaveBy, arrival: nil, arrivalSpoken: nil)
                )
            }
            if ctx.atGate(e) {
                // At the terminal a boat of today is its arrival only, also once its time has passed: nobody there is late to leave.
                let arrival = Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style, lang: lang)
                return (
                    e,
                    RowStatus(
                        sailingId: e.sailing.id, kind: .atTerminal, text: arrival?.text ?? "", spoken: arrival?.spoken ?? "",
                        leaveBy: e.leaveBy, arrival: nil, arrivalSpoken: nil)
                )
            }
            switch ctx.reach(e) {
            case .tight?:
                let status = words("mightMake")
                return row(.mightMakeIt, status, L10n.said(lang, status))
            case .cannot?: return row(.cannot, words("cannot.\(ctx.here!.mode.rawValue)"))
            case nil: break
            }
            if e.leaveBy < now { return row(.pastLeaveTime, words("pastLeave")) }
            return row(
                .leave, words("leave", ["time": WBTime.clock(e.leaveBy, tz, style)]),
                words("spoken.leave", ["time": WBTime.full(e.leaveBy, tz, style, lang: lang)]))
        }
    }

    /// The boat you're on (docs/domain/commute-model.md "The boat you're
    /// on"): the latest usable sailing on the board that is no longer in port
    /// (`retainUntil ≤ now`) and hasn't reached its timetable arrival, with an
    /// arrival label: `departed` and its arrival (`departed · arrives 5:45`).
    /// Nil when there is none. A boat still in port (a fresh later estimate
    /// keeps it there) has its own row instead, never both. No leave-by,
    /// reach class or reminder; it never changes the answer. Pinned by labels
    /// `departedRows` and every scenario's `departed`.
    /// Flow: docs/flows/answer.md#show-the-boat-youre-on
    public static func departedRow(board: DepartureBoard, now: Date, style: ClockStyle, lang: String = "en") -> RowStatus? {
        let tz = board.timeZone
        let bare = Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil)
        let onTheWater = board.sailings.map { evaluate($0, now: now, plan: bare) }
            .filter { e in
                e.usable && e.retainUntil <= now && (e.sailing.scheduledArrival.flatMap(WBTime.parse).map { $0 > now } ?? false)
            }
            .compactMap { e in Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style, lang: lang).map { (e, $0) } }
        guard
            let (e, arrival) = onTheWater.max(by: { a, b in
                if a.0.effectiveDeparture != b.0.effectiveDeparture { return a.0.effectiveDeparture < b.0.effectiveDeparture }
                if a.0.scheduled != b.0.scheduled { return a.0.scheduled < b.0.scheduled }
                return a.0.sailing.id < b.0.sailing.id
            })
        else { return nil }
        let departed = L10n.tr(lang, "row.departed")
        return RowStatus(
            sailingId: e.sailing.id, kind: .departed, text: departed, spoken: departed, leaveBy: e.effectiveDeparture,
            arrival: arrival.text, arrivalSpoken: arrival.spoken)
    }

    // MARK: Footnote

    /// The typed plan segment: `Walk 15 min + 5 min margin` (also `Bike`,
    /// `Drive`, `Transit`, `Other`; ` + 6 min parking` after a drive's
    /// minutes when they leave it out), `10 min to the terminal + 5 min
    /// margin` while browsing, `8 min to the dock + 2 min margin` in
    /// Woodstock. Heard: `Walk 15 minutes, plus 5 minutes' margin`. Pinned by
    /// labels `footnotePlans`.
    public static func planSegment(_ plan: Plan, lang: String = "en") -> FootnoteSegment {
        var rest = [marginWords(plan.marginMinutes, lang: lang)]
        let head: (text: String, spoken: String)
        if let mode = plan.mode {
            let parking = plan.parkingMinutes.flatMap { $0 > 0 ? $0 : nil } ?? 0
            head = segmentWords(lang, "mode.\(mode.rawValue)", plan.accessMinutes - parking)
            if parking > 0 { rest.insert(plusWords(lang, segmentWords(lang, "parking", parking)), at: 0) }
        } else {
            head = segmentWords(lang, plan.accessTo == .dock ? "toDock" : "toTerminal", plan.accessMinutes)
        }
        return FootnoteSegment(
            kind: .plan, text: head.text + rest.map { $0.text }.joined(), spoken: head.spoken + rest.map { $0.spoken }.joined())
    }

    /// A footnote segment, shown and heard: `{n} min margin`, `{n} minutes' margin`.
    static func segmentWords(_ lang: String, _ key: String, _ n: Int) -> (text: String, spoken: String) {
        (L10n.tr(lang, "footnote.\(key)", ["n": "\(n)"]), L10n.tr(lang, "footnote.spoken.\(key)", ["n": "\(n)"]))
    }

    /// ` + 5 min margin`, heard `, plus 5 minutes' margin`: one more part of the footnote's sum.
    static func plusWords(_ lang: String, _ part: (text: String, spoken: String)) -> (text: String, spoken: String) {
        (L10n.tr(lang, "footnote.plus") + part.text, L10n.tr(lang, "footnote.spoken.plus") + part.spoken)
    }

    /// ` + 5 min margin`, heard `, plus 5 minutes' margin`.
    static func marginWords(_ margin: Int, lang: String = "en") -> (text: String, spoken: String) {
        plusWords(lang, segmentWords(lang, "margin", margin))
    }

    /// The boarding line: a note when the answer's sailing is in a window (labels `lineNote`); never minutes.
    static func lineNoteSegment(_ lang: String) -> FootnoteSegment {
        FootnoteSegment(kind: .line, text: L10n.tr(lang, "footnote.lineNote"), spoken: L10n.tr(lang, "footnote.spoken.lineNote"))
    }

    /// The footnote (travel-time.md "The footnote"), whether the current
    /// band shows in the text (its expiry then changes the text), and the
    /// commute model's travel basis (nil for a plan of the older kind), which
    /// the journey line's leg reads (`Journey.legLabel`).
    /// `state`: the answer's; only the at-the-terminal one has no travel words, and any other answer there names the
    /// usual time. `lineNote`: the answer's sailing is in a boarding-line window (labels `lineNote`).
    /// `chanceFromHere`: a boat still in port is the answer's subject and its
    /// leave-by came from the band, so the commute model's footnote names the
    /// band. `usesBasis`: the boat the answer is about took its minutes from
    /// the basis: today's primary, else the boat still in port.
    /// `boatless`: the answer has no boat (suspended, unusable), so away from the terminal the footnote names
    /// the minutes the rows use. `waysShown`: the text names another way from the travel table.
    /// `reachInText`: the text has the reach class of a boat past its leave time.
    static func footnoteSegments(
        _ ctx: Context, state: AnswerState, fromHere: Bool, lineNote: Bool = false, chanceFromHere: Bool = false,
        usesBasis: Bool = false, boatless: Bool = false, waysShown: Bool = false, reachInText: Bool = false
    ) -> ([FootnoteSegment], Bool, FootnoteBasis?) {
        let lang = ctx.lang
        let tz = ctx.board.timeZone
        let margin = ctx.plan.marginMinutes
        var segments: [FootnoteSegment] = []
        var bandLabel = false, location = false, bandInText = false
        var travelBasis: FootnoteBasis?
        if ctx.plan.untimed { return (untimedFootnote(ctx, lineNote: lineNote), false, nil) }
        if let trip = ctx.plan.trip, let basis = ctx.tripBasis {
            // The commute model's travel segment: one number, the one the leave time used.
            var about = FootnoteBasis.usual(trip.usual)
            let rowsSpeak = boatless && !ctx.atFrom
            if state == .atTerminal {
                about = .atTerminal
            } else if fromHere || chanceFromHere || (rowsSpeak && basis.fromBand), let held = trip.held {
                let current = trip.hereBand == held.band
                about = .band(mode: held.key.mode, band: held.band.minutes, pace: trip.pace, from: current ? nil : held.band.observedAt)
                bandLabel = true
                location = true
                bandInText = current
            } else if basis.driveFloor, usesBasis || rowsSpeak {
                about = .driveFloor(minutes: basis.minutes)
                bandLabel = true
                location = true
            } else if trip.usual.source == .learned {
                // A learned time came from the travel table's estimates: it keeps the attribution.
                bandLabel = true
            }
            travelBasis = about
            if let said = Pace.travelFootnote(
                basis: about, bufferMinutes: margin, accessTo: ctx.plan.accessTo, timeZone: tz, style: ctx.style,
                lang: lang)
            {
                segments.append(FootnoteSegment(kind: .plan, text: said.text, spoken: said.spoken))
            }
        } else if fromHere, let held = ctx.held, let here = ctx.here {
            let l = Travel.heldLabel(held, here: here, now: ctx.now, timeZone: tz, style: ctx.style, lang: lang)
            let plus = marginWords(margin, lang: lang)
            segments.append(
                FootnoteSegment(
                    kind: .plan, text: "\(l.text)\(plus.text)", spoken: "\(l.spoken)\(plus.spoken)"))
            bandLabel = true
            location = true
            bandInText = ctx.band == held.band
        } else {
            segments.append(planSegment(ctx.plan, lang: lang))
        }
        // A reach class comes from the travel table. At the terminal the row of a boat that departs today has none.
        let reachShown = reachInText || ctx.all.contains { !ctx.atGate($0) && ctx.reach($0) != nil }
        if reachShown {
            bandInText = true
            bandLabel = true
            location = true
        }
        // The commute model's footnote is one number, the one the leave time used (as on Android and the web):
        // no band range beside it, and no `no estimate from here`.
        if !fromHere, ctx.plan.trip == nil, let here = ctx.here {
            if reachShown, let band = ctx.band {
                let l = Travel.label(
                    loMinutes: band.loMinutes, hiMinutes: band.hiMinutes, mode: here.mode, from: nil, timeZone: tz, style: ctx.style,
                    lang: lang)
                segments.append(FootnoteSegment(kind: .here, text: l.text, spoken: l.spoken))
            } else if ctx.near, here.status == .off, here.offReason?.saysNoEstimate == true, ctx.held == nil, ctx.plan.trip?.held == nil,
                ctx.tripBasis?.driveFloor != true, !ctx.atFrom
            {
                segments.append(
                    FootnoteSegment(
                        kind: .here, text: L10n.tr(lang, "footnote.noEstimate"), spoken: L10n.tr(lang, "footnote.spoken.noEstimate")))
                location = true
            }
        }
        // Another way named from the travel table carries its attribution.
        if waysShown {
            bandLabel = true
            location = true
        }
        if lineNote { segments.append(lineNoteSegment(lang)) }
        segments.append(.operatorPlaceholder)
        if let credit = realtimeCredit(ctx.board, lang) { segments.append(credit) }
        if bandLabel { segments.append(attribution(lang)) }
        if let demo = ctx.here?.demo {
            if demo.location, location { segments.append(demoMarker(lang, "footnote.demoLocation")) }
            if demo.table, bandLabel { segments.append(demoMarker(lang, "footnote.demoTravelTimes")) }
        }
        return (segments, bandInText, travelBasis)
    }

    /// `Data provided by 511.org`, with its link, while the board carries
    /// delays and cancellations; nil while it doesn't.
    static func realtimeCredit(_ board: DepartureBoard, _ lang: String) -> FootnoteSegment? {
        guard board.realtime.status == .fresh || board.realtime.status == .stale else { return nil }
        return FootnoteSegment(
            kind: .realtime, text: L10n.tr(lang, "footnote.realtime"), spoken: L10n.tr(lang, "footnote.spoken.realtime"),
            url: "https://511.org")
    }

    /// `© OpenStreetMap contributors`, with its link.
    static func attribution(_ lang: String) -> FootnoteSegment {
        FootnoteSegment(
            kind: .attribution, text: L10n.tr(lang, "footnote.osm"), spoken: L10n.tr(lang, "footnote.spoken.osm"),
            url: TravelConstants.attributionUrl)
    }

    /// `Demo location`, `Demo travel times` (invariant 6).
    static func demoMarker(_ lang: String, _ key: String) -> FootnoteSegment {
        let words = L10n.tr(lang, key)
        return FootnoteSegment(kind: .demo, text: words, spoken: words)
    }
}
