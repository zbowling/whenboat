import Foundation

// No time to the terminal (docs/domain/leave-time.md "No time to the
// terminal"): location is off and the rider hasn't set one, so the answer
// counts down to the boat and never says when to leave. Pinned by the
// `untimed-*` scenarios and pace `untimed`. A rider too far away, or with
// location on and nothing to place them, gets the same answer near departure
// (`Engine.planNow`; the `too-far-*` and `unplaced-*` scenarios).

extension Pace {
    /// Whether the rider's time to the terminal is unknown: this device can
    /// use location (`canLocate`) but it's off (the setting, the permission,
    /// or approximate only), and their time is neither typed nor learned. A
    /// device with no location at all keeps the default minutes.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func untimed(canLocate: Bool, locationOn: Bool, source: UsualTime.Source) -> Bool {
        canLocate && !locationOn && source == .standard
    }

    /// Whether location is on but nothing says how long the rider takes
    /// (`Plan.unplaced`; pace/cases.json `unplaced`). `estimates`: location is
    /// on and the table lists FROM in the rider's way (or is still loading).
    /// `placed`: a band, the drive floor or the gate. `straight`:
    /// `Travel.straightFromHere` gave a result. A drive with only a straight
    /// line has no time, learned or not: the table covers every drive it could
    /// have learned.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func unplaced(estimates: Bool, source: UsualTime.Source, way: GettingThere, placed: Bool, straight: Bool) -> Bool {
        if !estimates || placed || way == .other || source == .typed { return false }
        return straight ? way == .drive : source == .standard
    }

    /// Whether a surface that never sees a location (a widget, the watch,
    /// Siri) has no time to `terminal` to answer with, though location is on
    /// (pace/cases.json `neverTimed`): no time of the rider's own, and no look
    /// that ever estimated the trip there in their way. Its plan is then
    /// `Plan.unplaced`.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func neverTimed(
        estimates: Bool, terminal: String, source: UsualTime.Source, way: GettingThere, memory: [TripEntry]
    ) -> Bool {
        unplaced(estimates: estimates, source: source, way: way, placed: false, straight: false)
            && !memory.contains { $0.from == terminal && $0.est?.mode.rawValue == way.rawValue }
    }
}

/// Why `Engine.planNow` gives no leave time: `tooFar`, or with nil no estimate from here.
struct Away: Hashable, Sendable {
    var tooFar: TooFar?
}

extension Plan {
    /// Why the rider has no leave time at `now`, whether or not a boat is near; nil when they have one.
    func away(at now: Date) -> Away? {
        guard !untimed else { return nil }
        let far = tooFar.flatMap { now < $0.until ? $0 : nil }
        return far != nil || unplaced ? Away(tooFar: far) : nil
    }

    /// The plan for a rider whose time to the terminal isn't known: every leave-by is the departure.
    /// `line` is the terminal's own boarding line, so it stays.
    static func untimed(to accessTo: AccessTarget, line: PlanLine?) -> Plan {
        var plan = Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil, accessTo: accessTo)
        plan.untimed = true
        return plan.with(line: line)
    }
}

extension Engine {
    /// The plan the answer uses at `now`. A too-far fix or no fix at all
    /// counts near departure only: the usual time's boat leaves today within
    /// 90 minutes. A leave time would then be one the rider can't make, or a
    /// guess, so the answer is the untimed one. Decided on the usual time, so
    /// a straight-line floor that leaves no boat catchable today changes nothing.
    /// Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
    static func planNow(board: DepartureBoard, now: Date, plan: Plan) -> Plan {
        guard let away = plan.away(at: now), !(plan.trip?.atFrom ?? false),
            Context(board: board, now: now, plan: plan, here: nil, style: .h24).typedNear
        else { return plan }
        var out = Plan.untimed(to: plan.accessTo, line: plan.line)
        out.away = away
        return out
    }

    /// Too far: the fix stops counting; or, not near yet, the typed boat comes near while the reason still holds.
    static func awayChanges(_ ctx: Context) -> [Date] {
        if let away = ctx.plan.away { return [away.tooFar?.until].compactMap { $0 } }
        guard let away = ctx.plan.away(at: ctx.now), !ctx.typedNear, let p = ctx.typedPrimary, ctx.departsToday(p) else { return [] }
        let comesNear = p.effectiveDeparture.addingTimeInterval(-Double(TravelConstants.hereHorizonMinutes * 60))
        return away.tooFar.map { comesNear < $0.until } ?? true ? [comesNear] : []
    }

    /// The first of `awayChanges` after `now`, for a surface that draws ahead of time.
    static func awayChange(board: DepartureBoard, now: Date, plan: Plan) -> Date? {
        let plan = planNow(board: board, now: now, plan: plan)
        return awayChanges(Context(board: board, now: now, plan: plan, here: nil, style: .h24)).filter { $0 > now }.min()
    }

    /// The day's last boat, held in port by a later estimate: still the answer until it leaves (the last of several).
    /// Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
    static func untimedHeld(_ ctx: Context, _ choice: Choice) -> Evaluated? {
        guard ctx.plan.untimed, stateWithTime(ctx, choice) == .noMoreToday else { return nil }
        return ctx.all.filter { $0.usable && $0.leaveBy < ctx.now && $0.retainUntil > ctx.now && ctx.ofToday($0) }
            .max { ($0.effectiveDeparture, $0.scheduled, $0.sailing.id) < ($1.effectiveDeparture, $1.scheduled, $1.sailing.id) }
    }

    /// `5:20 ferry · arrives 5:45`, `5:20 ferry · est. 5:28` when a fresh
    /// estimate moved it, or a picked sailing of another day.
    static func untimedDetail(_ ctx: Context, _ p: Evaluated, _ choice: Choice) -> Said {
        let lang = ctx.lang
        if choice.picked, !ctx.ofToday(p) {
            let day = L10n.afterGate(lang, pickedDetail(ctx, p), p.sailing.gate)
            return Said(text: day, spoken: L10n.sentences(lang, [L10n.said(lang, day)]))
        }
        let tz = ctx.board.timeZone
        let moved = p.estimate == .fresh && p.predicted != p.scheduled ? p.predicted : nil
        let shown = L10n.afterGate(lang, L10n.vehicle(lang, .ferry, .time, time: ctx.t(p.scheduled)), p.sailing.gate)
        let ferry = L10n.vehicle(lang, .ferry, .theTime, time: WBTime.full(p.scheduled, tz, ctx.style, lang: lang))
        let heard = L10n.said(lang, L10n.afterGate(lang, ferry, p.sailing.gate))
        guard let time = moved ?? arrival(ctx, p.sailing) else {
            return Said(text: shown, spoken: L10n.tr(lang, "untimed.spoken.ferry", ["ferry": heard]))
        }
        let key = moved == nil ? "arrives" : "estimated"
        return Said(
            text: L10n.tr(lang, "untimed.\(key)", ["ferry": shown, "time": ctx.t(time)]),
            spoken: L10n.tr(
                lang, "untimed.spoken.\(key)", ["ferry": heard, "time": WBTime.full(time, tz, ctx.style, lang: lang)]))
    }

    private static func arrival(_ ctx: Context, _ s: Sailing) -> Date? {
        guard Labels.arrival(s, now: ctx.now, timeZone: ctx.board.timeZone, clock: ctx.style, lang: ctx.lang) != nil else { return nil }
        return s.scheduledArrival.flatMap(WBTime.parse)
    }

    /// Cancellations and skipped stops before the boat, and unknown coverage.
    static func untimedNotes(_ ctx: Context, _ t: (Date) -> String, _ choice: Choice, before p: Evaluated) -> [String] {
        cancellationNotes(ctx, t, choice, before: p) + (ctx.coverage == nil ? [L10n.tr(ctx.lang, "note.coverageUnknown")] : [])
    }

    /// `Your time to the terminal isn't set` (or why there is none from here),
    /// the boarding line's note, the operator, and for a rider too far away the
    /// attribution (the claim comes from the travel table) and the demo markers.
    static func untimedFootnote(_ ctx: Context, lineNote: Bool) -> [FootnoteSegment] {
        let lang = ctx.lang
        let far = ctx.plan.away?.tooFar
        let words =
            if let far {
                L10n.tr(lang, "answer.tooFar.\(far.mode.rawValue)")
            } else if ctx.plan.away != nil {
                L10n.tr(lang, "footnote.spoken.noEstimate")
            } else {
                L10n.tr(lang, "footnote.notSet.\(ctx.plan.accessTo == .dock ? "dock" : "terminal")")
            }
        var out = [FootnoteSegment(kind: .plan, text: words, spoken: words)]
        if lineNote { out.append(lineNoteSegment(lang)) }
        out.append(.operatorPlaceholder)
        if let credit = realtimeCredit(ctx.board, lang) { out.append(credit) }
        guard let far else { return out }
        out.append(attribution(lang))
        if far.demo.location { out.append(demoMarker(lang, "footnote.demoLocation")) }
        if far.demo.table { out.append(demoMarker(lang, "footnote.demoTravelTimes")) }
        return out
    }
}
