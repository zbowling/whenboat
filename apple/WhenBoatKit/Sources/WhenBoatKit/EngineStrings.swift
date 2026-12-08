import Foundation

// The engine's strings beyond the answer's own lines: the footnote's
// segments and the main screen's row words (docs/domain/leave-time.md,
// "Spoken answer, footnote and rows"). Every surface renders them
// unchanged; pinned by every scenario (`footnoteSegments`, `footnoteSpoken`,
// `rows`) and labels `footnotePlans`.

/// One piece of the footnote under the answer, in order: the plan, at most
/// one location segment, the platform's own `operator` segment (a
/// placeholder: each surface writes its timetable and realtime words there),
/// the OpenStreetMap attribution with its link, and the demo markers.
public struct FootnoteSegment: Hashable, Sendable {
    public enum Kind: String, Hashable, Sendable { case plan, here, `operator`, attribution, demo }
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
    /// `no boarding here`, `no drop-off at {to}`; with location a reach class
    /// (`leave now · might make it`, `can't walk there in time`); `past leave
    /// time`; else `leave 5:00` (heard `leave by 5:00 PM`). Today's boats use
    /// the from-here basis while near; other days the typed minutes.
    public static func rows(board: DepartureBoard, now: Date, plan: Plan, here: Here? = nil, style: ClockStyle) -> [RowStatus] {
        rowItems(board: board, now: now, plan: plan, here: here, style: style).map(\.1)
    }

    /// `rows`, each with its sailing as evaluated for the answer.
    static func rowItems(board: DepartureBoard, now: Date, plan: Plan, here: Here?, style: ClockStyle) -> [(Evaluated, RowStatus)] {
        let ctx = Context(board: board, now: now, plan: plan, here: here, style: style)
        let tz = board.timeZone
        return ctx.all.filter { $0.retainUntil > now }.map { e in
            func row(_ kind: RowStatus.Kind, _ text: String, _ spoken: String? = nil) -> (Evaluated, RowStatus) {
                let arrival = kind == .cannot ? nil : Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style)
                return (
                    e,
                    RowStatus(
                        sailingId: e.sailing.id, kind: kind, text: text, spoken: spoken ?? text, leaveBy: e.leaveBy,
                        arrival: arrival?.text, arrivalSpoken: arrival?.spoken)
                )
            }
            switch e.sailing.status {
            case .cancelled: return row(.cancelled, "cancelled")
            case .skipped: return row(.skipsStop, "skips this stop")
            case .scheduled: break
            }
            if e.sailing.boarding == .none { return row(.noBoarding, "no boarding here") }
            if e.sailing.alighting == .none { return row(.noDropOff, "no drop-off at \(board.to.shortName)") }
            switch ctx.reach(e) {
            case .tight?: return row(.mightMakeIt, "leave now · might make it", "leave now, might make it")
            case .cannot?: return row(.cannot, "can't \(ctx.here!.mode.rawValue) there in time")
            case nil: break
            }
            if ctx.atFrom, ctx.departsToday(e), e.leaveBy >= now {
                // At the terminal a row is its arrival only.
                let arrival = Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style)
                return (
                    e,
                    RowStatus(
                        sailingId: e.sailing.id, kind: .atTerminal, text: arrival?.text ?? "", spoken: arrival?.spoken ?? "",
                        leaveBy: e.leaveBy, arrival: nil, arrivalSpoken: nil)
                )
            }
            if e.leaveBy < now { return row(.pastLeaveTime, "past leave time") }
            return row(.leave, "leave \(WBTime.clock(e.leaveBy, tz, style))", "leave by \(WBTime.full(e.leaveBy, tz, style))")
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
    public static func departedRow(board: DepartureBoard, now: Date, style: ClockStyle) -> RowStatus? {
        let tz = board.timeZone
        let bare = Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil)
        let onTheWater = board.sailings.map { evaluate($0, now: now, plan: bare) }
            .filter { e in
                e.usable && e.retainUntil <= now && (e.sailing.scheduledArrival.flatMap(WBTime.parse).map { $0 > now } ?? false)
            }
            .compactMap { e in Labels.arrival(e.sailing, now: now, timeZone: tz, clock: style).map { (e, $0) } }
        guard
            let (e, arrival) = onTheWater.max(by: { a, b in
                if a.0.effectiveDeparture != b.0.effectiveDeparture { return a.0.effectiveDeparture < b.0.effectiveDeparture }
                if a.0.scheduled != b.0.scheduled { return a.0.scheduled < b.0.scheduled }
                return a.0.sailing.id < b.0.sailing.id
            })
        else { return nil }
        return RowStatus(
            sailingId: e.sailing.id, kind: .departed, text: "departed", spoken: "departed", leaveBy: e.effectiveDeparture,
            arrival: arrival.text, arrivalSpoken: arrival.spoken)
    }

    // MARK: Footnote

    /// The typed plan segment: `Walk 15 min + 5 min margin` (also `Bike`,
    /// `Drive`, `Transit`, `Other`; ` + 6 min parking` after a drive's
    /// minutes when they leave it out), `10 min to the terminal + 5 min
    /// margin` while browsing, `8 min to the dock + 2 min margin` in
    /// Woodstock. Heard: `Walk 15 minutes, plus 5 minutes' margin`. Pinned by
    /// labels `footnotePlans`. With the answer's sailing's line allowance
    /// (`line` minutes), ` + 8 min line` comes just before the margin, heard
    /// `, plus 8 minutes for the line`.
    public static func planSegment(_ plan: Plan, line: Int = 0) -> FootnoteSegment {
        let margin = plan.marginMinutes
        let queue = lineWords(line)
        guard let mode = plan.mode else {
            let place = plan.accessTo.rawValue
            return FootnoteSegment(
                kind: .plan, text: "\(plan.accessMinutes) min to the \(place)\(queue.text) + \(margin) min margin",
                spoken: "\(Words.minutes(plan.accessMinutes)) to the \(place)\(queue.spoken), plus \(Words.possessive(margin)) margin")
        }
        let name = mode.rawValue.prefix(1).uppercased() + mode.rawValue.dropFirst()
        let parking = plan.parkingMinutes.flatMap { $0 > 0 ? $0 : nil }
        let minutes = plan.accessMinutes - (parking ?? 0)
        let text =
            "\(name) \(minutes) min" + (parking.map { " + \($0) min parking" } ?? "") + queue.text + " + \(margin) min margin"
        let spoken =
            "\(name) \(Words.minutes(minutes))" + (parking.map { ", plus \(Words.possessive($0)) parking" } ?? "") + queue.spoken
            + ", plus \(Words.possessive(margin)) margin"
        return FootnoteSegment(kind: .plan, text: text, spoken: spoken)
    }

    /// The line allowance, between the travel and the margin: ` + 8 min line`,
    /// heard `, plus 8 minutes for the line`; empty for 0.
    static func lineWords(_ line: Int) -> (text: String, spoken: String) {
        line > 0 ? (" + \(line) min line", ", plus \(Words.minutes(line)) for the line") : ("", "")
    }

    /// The footnote (travel-time.md "The footnote"), whether the current
    /// band shows in the text (its expiry then changes the text), and the
    /// commute model's travel basis (nil for a plan of the older kind), which
    /// the journey line's leg reads (`Journey.legLabel`).
    /// `line` is the answer's sailing's line allowance, which the plan segment names.
    static func footnoteSegments(_ ctx: Context, fromHere: Bool, line: Int = 0) -> ([FootnoteSegment], Bool, FootnoteBasis?) {
        let queue = lineWords(line)
        let tz = ctx.board.timeZone
        let margin = ctx.plan.marginMinutes
        var segments: [FootnoteSegment] = []
        var bandLabel = false, location = false, bandInText = false
        var travelBasis: FootnoteBasis?
        if let trip = ctx.plan.trip, let basis = ctx.tripBasis {
            // The commute model's travel segment: one number, the one the leave time used.
            var about = FootnoteBasis.usual(trip.usual)
            if trip.atFrom {
                about = .atTerminal
            } else if fromHere, let held = trip.held {
                let current = trip.hereBand == held.band
                about = .band(mode: held.key.mode, band: held.band.minutes, pace: trip.pace, from: current ? nil : held.band.observedAt)
                bandLabel = true
                location = true
                bandInText = current
            } else if basis.driveFloor, ctx.typedPrimary.map(ctx.departsToday) == true {
                about = .driveFloor(minutes: basis.minutes)
                bandLabel = true
                location = true
            } else if trip.usual.source == .learned {
                // A learned time came from the travel table's estimates: it keeps the attribution.
                bandLabel = true
            }
            travelBasis = about
            if let said = Pace.travelFootnote(
                basis: about, bufferMinutes: margin, line: line, accessTo: ctx.plan.accessTo, timeZone: tz, style: ctx.style)
            {
                segments.append(FootnoteSegment(kind: .plan, text: said.text, spoken: said.spoken))
            }
        } else if fromHere, let held = ctx.held, let here = ctx.here {
            let l = Travel.heldLabel(held, here: here, now: ctx.now, timeZone: tz, style: ctx.style)
            segments.append(
                FootnoteSegment(
                    kind: .plan, text: "\(l.text)\(queue.text) + \(margin) min margin",
                    spoken: "\(l.spoken)\(queue.spoken), plus \(Words.possessive(margin)) margin"))
            bandLabel = true
            location = true
            bandInText = ctx.band == held.band
        } else {
            segments.append(planSegment(ctx.plan, line: line))
        }
        let reachShown = ctx.all.contains { ctx.reach($0) != nil }
        if reachShown { bandInText = true }
        // The commute model's footnote is one number, the one the leave time used (as on Android and the web):
        // no band range beside it, and no `no estimate from here`.
        if !fromHere, ctx.plan.trip == nil, let here = ctx.here {
            if reachShown, let band = ctx.band {
                let l = Travel.label(
                    loMinutes: band.loMinutes, hiMinutes: band.hiMinutes, mode: here.mode, from: nil, timeZone: tz, style: ctx.style)
                segments.append(FootnoteSegment(kind: .here, text: l.text, spoken: l.spoken))
                bandLabel = true
                location = true
            } else if ctx.near, here.status == .off, here.offReason?.saysNoEstimate == true, ctx.held == nil, ctx.plan.trip?.held == nil,
                ctx.tripBasis?.driveFloor != true, !ctx.atFrom
            {
                segments.append(FootnoteSegment(kind: .here, text: "no estimate from here", spoken: "No estimate from here"))
                location = true
            }
        }
        segments.append(.operatorPlaceholder)
        if bandLabel {
            segments.append(
                FootnoteSegment(
                    kind: .attribution, text: TravelConstants.attributionText, spoken: TravelConstants.attributionSpoken,
                    url: TravelConstants.attributionUrl))
        }
        if let demo = ctx.here?.demo {
            if demo.location, location { segments.append(FootnoteSegment(kind: .demo, text: "Demo location", spoken: "Demo location")) }
            if demo.table, bandLabel {
                segments.append(FootnoteSegment(kind: .demo, text: "Demo travel times", spoken: "Demo travel times"))
            }
        }
        return (segments, bandInText, travelBasis)
    }
}
