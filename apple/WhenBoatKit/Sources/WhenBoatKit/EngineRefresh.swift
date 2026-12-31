import Foundation

// When the answer's text can next change, so a surface wakes once then and never polls
// (docs/flows/answer.md).

extension Engine {
    // MARK: Refresh

    /// The next instant the answer's text can change without new data: the
    /// earliest of the next terminal-local midnight ("today" and the state flip
    /// there); with a primary sailing, the countdown's next minute boundary
    /// (the 3-hour boundary while the headline is absolute) in leave states,
    /// or its leave-by + 1 ms otherwise; every fresh estimate on the board
    /// going stale (`predictionObservedAt + 601 s`, whatever its sailing's
    /// status or day); and with location, the band's expiry while it shows in
    /// the text and the instant the typed primary comes near; and the departed
    /// row's timetable arrival, when it goes. Surfaces
    /// schedule exactly one refresh here instead of polling. Pinned by
    /// `expect.nextChange` in every scenario.
    /// Flow: docs/flows/answer.md#wake-at-the-next-change
    public static func nextTextChange(_ answer: Answer, now: Date) -> Date {
        var wake = WBTime.nextMidnight(after: now, answer.timeZone)
        for c in answer.changes + [answer.departedArrival].compactMap({ $0 }) where c > now && c < wake { wake = c }
        guard let p = answer.primary else { return wake }
        var candidate: Date
        switch answer.state {
        case .leave, .leaveNow, .untimed:
            let s = p.secondsRemaining
            // A picked boat past its leave time has no countdown: `changes` has the instant it leaves.
            if s < 0 { return wake }
            let m = s / 60
            candidate =
                m >= 180
                ? p.leaveBy.addingTimeInterval(-10_800 + 0.001)
                : p.leaveBy.addingTimeInterval(-Double(m * 60) + 0.001)
            if candidate <= now { candidate = now.addingTimeInterval(1) }
        default:
            candidate = p.leaveBy.addingTimeInterval(0.001)
        }
        return min(candidate, wake)
    }
}
