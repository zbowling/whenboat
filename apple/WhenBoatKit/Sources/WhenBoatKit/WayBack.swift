import Foundation

// The panel's link from a picked boat back to the one to leave for (docs/flows/answer.md).

extension Engine {
    /// `Show 5:20 ferry`: the panel's link to the boat `base` (the answer
    /// without the rider's pick) is about, while `shown` is about another one.
    /// It says today's when the shown boat leaves on another day. nil when
    /// there is no other boat to leave for. Pinned by picked/cases.json `back`.
    /// Flow: docs/flows/answer.md#go-back-from-a-picked-boat
    public static func wayBack(from shown: Answer, to base: Answer, now: Date, style: ClockStyle, lang: String = "en") -> Said? {
        guard let from = shown.primary?.sailing, let to = base.primary?.sailing, from.id != to.id,
            [.leave, .leaveNow, .atTerminal, .untimed].contains(base.state),
            let leaves = WBTime.parse(from.scheduledDeparture), let departure = WBTime.parse(to.scheduledDeparture)
        else { return nil }
        let tz = base.timeZone
        let today = WBTime.localDate(now, tz)
        let otherDay = WBTime.localDate(leaves, tz) != today
        let key = otherDay && WBTime.localDate(departure, tz) == today ? "answer.showToday" : "answer.show"
        return Said(
            text: L10n.tr(lang, key, ["time": WBTime.clock(departure, tz, style)]),
            spoken: L10n.tr(lang, key, ["time": WBTime.full(departure, tz, style, lang: lang)]))
    }
}
