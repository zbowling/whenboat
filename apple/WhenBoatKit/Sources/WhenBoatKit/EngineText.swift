import Foundation

// The answer's missed-boat note and its no-boats lines, in the answer's language.
extension Engine {
    /// Notes rule 2 for the sailing whose deadline has passed and which is
    /// still in port: its reach class, or `Past your leave time` when the
    /// deadline came from location, else `Past your usual leave time`; each
    /// with ` · est. 5:28` when a fresh estimate differs.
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
        _ ctx: Context, _ t: (Date) -> String, state: AnswerState, primary: Evaluated?, missed: Evaluated?
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let lang = ctx.lang
        let headline = L10n.tr(lang, state == .noMoreToday ? "answer.noMoreToday" : "answer.noServiceToday")
        let detail = primary.map { nextDetail(ctx, $0) } ?? noBoatsAhead(ctx.board, today: ctx.today, lang: lang)
        var next: String?
        if state == .noMoreToday {
            let last = ctx.all.filter { $0.sailing.serviceDate == ctx.today && $0.sailing.status == .scheduled }.max {
                $0.scheduled < $1.scheduled
            }
            next = last.map { L10n.tr(lang, "answer.lastBoatWas", ["time": t($0.scheduled)]) }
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
        let lang = ctx.lang
        let dep = WBTime.full(p.scheduled, tz, ctx.style, lang: lang)
        let leave = WBTime.full(p.leaveBy, tz, ctx.style, lang: lang)
        return L10n.tr(
            lang, "answer.nextDetail",
            [
                "ferry": WBTime.dayVehicle(.ferry, time: dep, date: depDay, today: ctx.today, lang: lang),
                "leave": WBTime.dayTime(leave, date: leaveDay == depDay ? nil : leaveDay, today: ctx.today, lang: lang),
            ])
    }

    /// With no catchable sailing ahead: count only verified dates (service or
    /// noService) after today. "No boats" is never stretched over dates without
    /// a verified timetable.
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
}
