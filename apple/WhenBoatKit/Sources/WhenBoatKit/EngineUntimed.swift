import Foundation

// No time to the terminal (docs/domain/leave-time.md "No time to the
// terminal"): location is off and the rider hasn't set one, so the answer
// counts down to the boat and never says when to leave. Pinned by the
// `untimed-*` scenarios and pace `untimed`.

extension Pace {
    /// Whether the rider's time to the terminal is unknown: this device can
    /// use location (`canLocate`) but it's off (the setting, the permission,
    /// or approximate only), and their time is neither typed nor learned. A
    /// device with no location at all keeps the default minutes.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func untimed(canLocate: Bool, locationOn: Bool, source: UsualTime.Source) -> Bool {
        canLocate && !locationOn && source == .standard
    }
}

extension Plan {
    /// The plan for a rider whose time to the terminal isn't known: every leave-by is the departure.
    /// `line` is the terminal's own boarding line, so it stays.
    static func untimed(to accessTo: AccessTarget, line: PlanLine?) -> Plan {
        var plan = Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil, accessTo: accessTo)
        plan.untimed = true
        return plan.with(line: line)
    }
}

extension Engine {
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
            let day = pickedDetail(ctx, p)
            return Said(text: day, spoken: L10n.sentences(lang, [L10n.said(lang, day)]))
        }
        let tz = ctx.board.timeZone
        let moved = p.estimate == .fresh && p.predicted != p.scheduled ? p.predicted : nil
        let shown = L10n.vehicle(lang, .ferry, .time, time: ctx.t(p.scheduled))
        let heard = L10n.vehicle(lang, .ferry, .theTime, time: WBTime.full(p.scheduled, tz, ctx.style, lang: lang))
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

    /// `Your time to the terminal isn't set`.
    static func untimedSegment(_ ctx: Context) -> FootnoteSegment {
        let words = L10n.tr(ctx.lang, "footnote.notSet.\(ctx.plan.accessTo == .dock ? "dock" : "terminal")")
        return FootnoteSegment(kind: .plan, text: words, spoken: words)
    }
}
