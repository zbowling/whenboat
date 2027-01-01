import Foundation

// The answer's missed-boat note and its no-boats lines, in the answer's language.
extension Engine {
    /// Notes rule 2 for the sailing whose deadline has passed and which is
    /// still in port: its reach class, or `Past your leave time` when the
    /// deadline came from location, else `Past your usual leave time`; each
    /// with ` · est. 5:28` when a fresh estimate differs.
    /// Flow: docs/flows/answer.md#word-the-answer
    static func missedNote(_ ctx: Context, _ t: (Date) -> String, _ m: Evaluated) -> String {
        let lang = ctx.lang
        let ferry = L10n.vehicle(lang, .ferry, .theTime, time: t(m.scheduled))
        let key: String
        switch ctx.reach(m) {
        case .tight?: key = "note.mightMake"
        case .cannot?: key = "note.cannot.\(ctx.here!.mode.rawValue)"
        case nil: key = ctx.usesHere(m) ? "note.pastLeave" : "note.pastUsualLeave"
        }
        let note = L10n.tr(lang, key, ["ferry": ferry])
        guard m.estimate == .fresh, let predicted = m.predicted, predicted != m.scheduled else { return note }
        return L10n.tr(lang, "note.estimated", ["note": note, "time": t(predicted)])
    }

    static func noBoatsText(
        _ ctx: Context, _ t: (Date) -> String, state: AnswerState, primary: Evaluated?
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let lang = ctx.lang
        let headline = L10n.tr(lang, state == .noMoreToday ? "answer.noMoreToday" : "answer.noServiceToday")
        let detail = primary.map { nextDetail(ctx, $0) } ?? noBoatsAhead(ctx.board, today: ctx.today, lang: lang)
        var next: String?
        if state == .noMoreToday {
            // Every usable boat today has left.
            let last = ctx.all.filter { $0.sailing.serviceDate == ctx.today && $0.usable }.max { $0.scheduled < $1.scheduled }
            next = last.map { L10n.tr(lang, "answer.lastBoatWas", ["time": t($0.scheduled)]) }
        }
        return (headline, detail, next, [])
    }

    /// `Biking or driving could make the 7:30 ferry`, or nil when no other way would.
    static func otherWayNote(_ ctx: Context, _ t: (Date) -> String, _ m: Evaluated) -> String? {
        let modes = ctx.catchingWays(m).map(\.mode.rawValue)
        guard let first = modes.first else { return nil }
        let key = first + modes.dropFirst().map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined()
        let note = L10n.tr(ctx.lang, "note.otherWay.\(key)", ["ferry": L10n.vehicle(ctx.lang, .ferry, .theTime, time: t(m.scheduled))])
        return withEstimate(ctx, t, m, note)
    }

    /// `est. 5:30` for a boat's row, and that time as heard (`5:30 PM`): a boat
    /// that runs, while its estimate is fresh and differs from the timetable.
    /// Pinned by rows/cases.json `estimates`.
    static func rowEstimate(_ e: Evaluated, timeZone: String, style: ClockStyle, lang: String) -> Said? {
        guard e.usable, e.estimate == .fresh, let predicted = e.predicted, predicted != e.scheduled else { return nil }
        let note = L10n.tr(lang, "note.estimated", ["note": "", "time": WBTime.clock(predicted, timeZone, style)])
        return Said(text: note.components(separatedBy: " · ").last ?? note, spoken: WBTime.full(predicted, timeZone, style, lang: lang))
    }

    /// `text · est. 7:38` when a fresh estimate moved `e`.
    static func withEstimate(_ ctx: Context, _ t: (Date) -> String, _ e: Evaluated, _ text: String) -> String {
        guard e.estimate == .fresh, let predicted = e.predicted, predicted != e.scheduled else { return text }
        return L10n.tr(ctx.lang, "note.estimated", ["note": text, "time": t(predicted)])
    }

    /// A boat still in port (leave-time.md): no boat today on the plan's
    /// minutes, but `chance` hasn't left. `Leave now` when the rider might make
    /// it, `Too late to walk` when a confident band says they can't, else
    /// `Past your leave time`; then another way that would, or tomorrow and
    /// the last boat. Never `No more boats today`.
    /// Flow: docs/flows/answer.md#a-boat-still-in-port
    static func stillInPortText(
        _ ctx: Context, _ t: (Date) -> String, chance c: Evaluated, primary: Evaluated?
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let lang = ctx.lang
        let ahead = primary.map { nextDetail(ctx, $0) } ?? noBoatsAhead(ctx.board, today: ctx.today, lang: lang)
        let reach = ctx.reach(c)
        let other = otherWayNote(ctx, t, c)
        let last = ctx.lastOfDay(c)
        if reach == .tight {
            let ferry = L10n.vehicle(lang, .ferry, .theTime, time: t(c.scheduled))
            let detail = withEstimate(ctx, t, c, L10n.tr(lang, last ? "answer.mightMakeLast" : "answer.mightMake", ["ferry": ferry]))
            return (L10n.tr(lang, "answer.leaveNow"), L10n.afterGate(lang, detail, c.sailing.gate), ahead, other.map { [$0] } ?? [])
        }
        let headline =
            reach == .cannot ? L10n.tr(lang, "answer.tooLate.\(ctx.here!.mode.rawValue)") : L10n.tr(lang, "answer.pastLeave")
        if let other { return (headline, other, ahead, []) }
        if last {
            return (headline, ahead, withEstimate(ctx, t, c, L10n.tr(lang, "answer.lastBoatLeaves", ["time": t(c.scheduled)])), [])
        }
        return (headline, ahead, missedNote(ctx, t, c), [])
    }

    /// `Next: Mon 7:00 AM ferry · leave by 6:40 AM`: a sailing on another day.
    /// Labelled by the terminal-local day it departs (not its service date), with
    /// the day period in 12-hour time, and the leave-by day when that differs.
    static func nextDetail(_ ctx: Context, _ p: Evaluated) -> String {
        let parts = dayParts(ctx, p)
        if ctx.plan.untimed { return L10n.tr(ctx.lang, "untimed.next", ["ferry": parts.ferry]) }
        return L10n.tr(ctx.lang, "answer.nextDetail", ["ferry": parts.ferry, "leave": parts.leave])
    }

    /// `For the 7:10 AM ferry tomorrow`: a picked sailing of another day. The
    /// headline already says when to leave, unless the leave-by is on another
    /// date than the departure: `Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.
    static func pickedDetail(_ ctx: Context, _ p: Evaluated) -> String {
        let tz = ctx.board.timeZone
        let date = WBTime.localDate(p.scheduled, tz)
        if WBTime.localDate(p.leaveBy, tz) == date {
            let time = WBTime.full(p.scheduled, tz, ctx.style, lang: ctx.lang)
            if case .tomorrow = WBTime.dayKind(date, today: ctx.today) {
                return L10n.tr(ctx.lang, "answer.dayDetail.tomorrow", ["time": time])
            }
            let day = WBTime.dayLabel(date, today: ctx.today, lang: ctx.lang)
            return L10n.tr(ctx.lang, "answer.dayDetail.on", ["time": time, "day": day])
        }
        let parts = dayParts(ctx, p)
        return L10n.tr(
            ctx.lang, "live.dayCaption", ["ferry": parts.ferry.prefix(1).uppercased() + parts.ferry.dropFirst(), "leave": parts.leave])
    }

    private static func dayParts(_ ctx: Context, _ p: Evaluated) -> (ferry: String, leave: String) {
        let tz = ctx.board.timeZone
        let depDay = WBTime.localDate(p.scheduled, tz)
        let leaveDay = WBTime.localDate(p.leaveBy, tz)
        let lang = ctx.lang
        let dep = WBTime.full(p.scheduled, tz, ctx.style, lang: lang)
        let leave = WBTime.full(p.leaveBy, tz, ctx.style, lang: lang)
        return (
            WBTime.dayVehicle(.ferry, time: dep, date: depDay, today: ctx.today, lang: lang),
            WBTime.dayTime(leave, date: leaveDay == depDay ? nil : leaveDay, today: ctx.today, lang: lang)
        )
    }

    /// With no catchable sailing ahead: count only verified dates (service or
    /// noService) after today. "No boats" is never stretched over dates without
    /// a verified timetable.
    /// Flow: docs/flows/answer.md#word-the-answer
    public static func noBoatsAhead(_ board: DepartureBoard, today: String, lang: String = "en") -> String {
        let after = board.dates.filter { $0.date > today }.sorted { $0.date < $1.date }
        func verified(_ s: DateStatus) -> Bool { s == .service || s == .noService }
        guard let first = after.first, verified(first.status) else { return L10n.tr(lang, "dateLine.unverifiedTomorrow") }
        let k = after.prefix { verified($0.status) }.count
        if k == after.count {
            return k == 1 ? L10n.tr(lang, "dateLine.noBoatsTomorrow") : L10n.tr(lang, "answer.noBoatsNextDays", ["n": "\(k)"])
        }
        return L10n.tr(lang, "answer.noVerifiedAfter", ["date": WBTime.absoluteDate(after[k - 1].date, lang: lang)])
    }

    /// `Leave here in 12 min`, `Leave here in 1 hr 15 min`, `Leave now`, `Leave at 6:50`;
    /// for a plan that leaves from a place the rider set, `Leave Home in 12 min`.
    static func headline(
        seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String = "en", plan: Plan? = nil
    )
        -> String
    {
        headlineWords(seconds: seconds, leaveBy: leaveBy, zone: zone, style: style, lang: lang, spoken: false, plan: plan)
    }

    /// The headline in words: `Leave here in 12 minutes`, `Leave here in 1 hour 15
    /// minutes`, `Leave now`, `Leave at 6:50 AM`.
    static func spokenHeadline(
        seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String = "en", plan: Plan? = nil
    )
        -> String
    {
        headlineWords(seconds: seconds, leaveBy: leaveBy, zone: zone, style: style, lang: lang, spoken: true, plan: plan)
    }

    static func headlineWords(
        seconds: Int, leaveBy: Date, zone: String, style: ClockStyle, lang: String, spoken: Bool, plan: Plan? = nil
    ) -> String {
        if seconds < 60 { return L10n.tr(lang, "answer.leaveNow") }
        let origin = plan?.origin ?? false
        let place = origin ? plan?.placeLabel : nil
        let from = !origin ? "leave" : place == nil ? "leaveElsewhere" : "leavePlace"
        func words(_ key: String, _ params: [String: String]) -> String {
            var params = params
            params["place"] = place
            return L10n.tr(lang, "answer.\(spoken ? "spoken." : "")\(from)\(key)", params)
        }
        let minutes = seconds / 60
        if minutes < 60 { return words("InMin", ["n": "\(minutes)"]) }
        if minutes < 180 {
            let h = minutes / 60, m = minutes % 60
            return m == 0
                ? words("InHr", ["h": "\(h)"]) : words("InHrMin", ["h": "\(h)", "m": "\(m)"])
        }
        let time = spoken ? WBTime.full(leaveBy, zone, style, lang: lang) : WBTime.clock(leaveBy, zone, style)
        return L10n.tr(lang, "answer.leaveAt", ["time": time])
    }

    /// Flow: docs/flows/answer.md#word-the-answer
    static func leaveText(
        _ ctx: Context, _ t: (Date) -> String, _ choice: Choice, primary p: Evaluated, missed: Evaluated?, fromHere: Bool
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let lang = ctx.lang
        let headline = Self.headline(
            seconds: secondsUntil(p.leaveBy, now: ctx.now), leaveBy: p.leaveBy, zone: ctx.board.timeZone, style: ctx.style, lang: lang,
            plan: ctx.plan)
        let detail =
            choice.late
            ? lateDetail(ctx, t, p)
            : choice.picked && !ctx.ofToday(p)
                ? pickedDetail(ctx, p)
                : L10n.tr(
                    lang, "answer.detail.\(who(ctx, fromHere: fromHere))",
                    whoParams(ctx, leave: t(p.leaveBy), ferry: L10n.vehicle(lang, .ferry, .time, time: t(p.scheduled))))
        let next = nextLine(ctx, t, choice, after: p, spoken: false)

        var notes = cancellationNotes(ctx, t, choice, before: p)
        if let m = missed {
            notes.append(missedNote(ctx, t, m))
        }
        if let m = choice.late ? p : missed, let other = otherWayNote(ctx, t, m) { notes.append(other) }
        // A pick past its leave time says its estimate in the detail.
        if choice.late {
        } else if p.estimate == .fresh, let pred = p.predicted, pred != p.scheduled {
            notes.append(
                L10n.tr(
                    lang, pred > p.scheduled ? "note.estimateLater" : "note.estimateEarlier",
                    ["estimate": t(pred), "leave": t(p.leaveBy)]))
        } else if let stale = staleNote(ctx, t, p) {
            notes.append(stale)
        }
        if ctx.coverage == nil { notes.append(L10n.tr(lang, "note.coverageUnknown")) }
        return (headline, L10n.afterGate(lang, detail, p.sailing.gate), next, notes)
    }

    /// The next line of an answer with a leave time: when to leave for the next boat that can be caught on the same
    /// service date; with only boats past their own leave time after `p`, the first of them and its arrival
    /// (`Then 12:30 ferry · arrives 12:55`); else `Last boat of the day`.
    /// Flow: docs/flows/answer.md#word-the-answer
    static func nextLine(_ ctx: Context, _ t: (Date) -> String, _ choice: Choice, after p: Evaluated, spoken: Bool) -> String {
        if let n = choice.sameDay(as: p) {
            return L10n.tr(ctx.lang, spoken ? "answer.spoken.nextOption" : "answer.nextOption", ["time": t(n.leaveBy)])
        }
        guard let later = following(ctx, p) else { return L10n.tr(ctx.lang, "answer.lastBoat") }
        let line = Pace.thenLine(later.nextFerry, lang: ctx.lang, spoken: spoken, t)
        // The heard line ends itself, and `L10n.sentences` ends it again.
        let end = L10n.tr(ctx.lang, "punct.sentenceEnd")
        return spoken && line.hasSuffix(end) ? String(line.dropLast(end.count)) : line
    }

    /// The first usable boat on `p`'s service date that departs after it and hasn't left, whether or not its leave time
    /// has passed. Nil when `p` is the day's last boat (docs/domain/leave-time.md "The day's last boat").
    static func following(_ ctx: Context, _ p: Evaluated) -> Evaluated? {
        ctx.all.filter {
            $0.usable && $0.retainUntil > ctx.now && $0.sailing.serviceDate == p.sailing.serviceDate && departsBefore(p, $0)
        }
        .min(by: departsBefore)
    }

    /// `Estimate of 5:15 is 28 min old · using timetable`: an estimate too old to use.
    static func staleNote(_ ctx: Context, _ t: (Date) -> String, _ p: Evaluated) -> String? {
        guard p.estimate == .stale, let pred = p.predicted, let obs = p.sailing.predictionObservedAt.flatMap(WBTime.parse) else {
            return nil
        }
        let age = Int((ctx.now.timeIntervalSince1970 - obs.timeIntervalSince1970) / 60)
        return L10n.tr(ctx.lang, "note.estimateStale", ["estimate": t(pred), "n": "\(age)"])
    }

    /// Cancellations and skipped stops between now and `p` (a picked sailing's rows say these themselves).
    static func cancellationNotes(_ ctx: Context, _ t: (Date) -> String, _ choice: Choice, before p: Evaluated) -> [String] {
        guard !choice.picked else { return [] }
        return ctx.all.filter { $0.sailing.status != .scheduled && $0.scheduled > ctx.now && $0.scheduled < p.scheduled }.map { e in
            e.sailing.status == .cancelled
                ? L10n.tr(ctx.lang, "ferry.cancelled", ["time": t(e.scheduled)])
                : L10n.tr(ctx.lang, "note.skips", ["ferry": L10n.vehicle(ctx.lang, .ferry, .timeSubject, time: t(e.scheduled))])
        }
    }

    /// A pick past its leave time: `Might make the 5:20 ferry` within reach, else that its leave time has passed.
    static func lateDetail(_ ctx: Context, _ t: (Date) -> String, _ e: Evaluated) -> String {
        guard ctx.reach(e) == .tight else { return missedNote(ctx, t, e) }
        let ferry = L10n.vehicle(ctx.lang, .ferry, .theTime, time: t(e.scheduled))
        return withEstimate(ctx, t, e, L10n.tr(ctx.lang, "answer.mightMake", ["ferry": ferry]))
    }

    /// The answer's sailing and the one after it.
    struct Choice {
        var primary: Evaluated?
        var second: Evaluated?
        /// The rider's pick, when the answer without it would be another one.
        var picked = false
        /// The pick's leave time has passed, but it hasn't left.
        var late = false
        /// With no time to the terminal: the day's last boat, kept in port by a later estimate.
        var held = false
        /// The suspended boats the answer is about, instead of a primary.
        var halted: [Evaluated] = []

        /// The sailing after the answer's, when it is on `p`'s service date.
        func sameDay(as p: Evaluated) -> Evaluated? {
            second.flatMap { $0.sailing.serviceDate == p.sailing.serviceDate ? $0 : nil }
        }
    }

    /// The state table in docs/domain/leave-time.md, evaluated in order.
    /// Flow: docs/flows/answer.md#decide-the-state
    static func decideState(_ ctx: Context, _ choice: Choice) -> AnswerState {
        if !choice.halted.isEmpty { return .suspended }
        let state = stateWithTime(ctx, choice)
        return ctx.plan.untimed && (choice.held || state == .leave || state == .leaveNow) ? .untimed : state
    }

    static func stateWithTime(_ ctx: Context, _ choice: Choice) -> AnswerState {
        let todayStatus = ctx.board.dates.first { $0.date == ctx.today }?.status ?? .unknown
        if let p = choice.primary, ctx.ofToday(p) || choice.picked {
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

    /// The next boat, or the sailing the rider picked from the rows
    /// (leave-time.md "A picked sailing") while it can still be caught, or is
    /// past its leave time, in port and not out of reach. A pick that has
    /// left or isn't on the board changes nothing.
    /// Flow: docs/flows/answer.md#choose-the-boat
    /// Flow: docs/flows/answer.md#pick-a-later-boat
    static func choose(_ ctx: Context, picked: String?) -> Choice {
        let options = order(ctx.all, now: ctx.now)
        let found = picked.flatMap { id in options.firstIndex { $0.sailing.id == id } }
        if found == nil, !ctx.atFrom,
            let e = ctx.all.first(where: {
                $0.sailing.id == picked && $0.usable && $0.leaveBy < ctx.now && $0.retainUntil > ctx.now && ctx.reach($0) != .cannot
            })
        {
            return Choice(primary: e, second: options.first, picked: true, late: true)
        }
        let halted = haltedBoats(ctx, next: options.first)
        if found == nil, !halted.isEmpty { return Choice(halted: halted) }
        let at = found ?? 0
        var choice = Choice()
        if at < options.count {
            let isPick = found != nil && (at > 0 || !ctx.ofToday(options[at]) || !halted.isEmpty)
            choice = Choice(primary: options[at], second: at + 1 < options.count ? options[at + 1] : nil, picked: isPick)
        }
        return untimedHeld(ctx, choice).map { Choice(primary: $0, held: true) } ?? choice
    }

    /// Which `Leave … by` the answer says, as its key's last part: `leaveHereBy`
    /// (a from-here basis), `leavePlaceBy` (`Leave work by`), or `leaveBy`.
    static func who(_ ctx: Context, fromHere: Bool) -> String {
        if fromHere { return "leaveHereBy" }
        return ctx.plan.placeLabel == nil ? "leaveBy" : "leavePlaceBy"
    }

    /// `Leave work by 5:00 PM for the 5:20 PM ferry, Gate G`.
    static func spokenLeaveBy(_ ctx: Context, _ p: Evaluated, _ full: (Date) -> String, fromHere: Bool) -> String {
        let ferry = L10n.vehicle(ctx.lang, .ferry, .theTime, time: full(p.scheduled))
        let line = L10n.tr(
            ctx.lang, "answer.spoken.\(who(ctx, fromHere: fromHere))", whoParams(ctx, leave: full(p.leaveBy), ferry: ferry))
        return p.sailing.gate == nil ? line : L10n.said(ctx.lang, L10n.afterGate(ctx.lang, line, p.sailing.gate))
    }

    /// The `who` template's values: the leave-by, the ferry and the place, if any.
    static func whoParams(_ ctx: Context, leave: String, ferry: String) -> [String: String] {
        var params = ["leave": leave, "ferry": ferry]
        if let place = ctx.plan.placeLabel { params["place"] = place }
        return params
    }
}
