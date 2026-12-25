import Foundation

// The full timetable's connection lines (docs/domain/connections.md, Where it
// shows): the rules this build applies, and the ferry boards the engine pairs
// the shown board with, built from the same cached day files over the same
// dates, offline. Display only: only the timetable reads the result, never the
// answer, the main screen's rows, a widget, a reminder or a notification.

extension Connections {
    /// The rows of `shown` that carry a connection, by their sailing id: empty
    /// for a pair no rule shows (every other pair, and the shuttle towards
    /// Alameda in v1). `board(from, to)` gives a ferry pair's board over
    /// `shown`'s dates, or nil, and then that terminal gives no labels.
    public static func timetable(
        shown: DepartureBoard, rules: [ConnectionRule], style: ClockStyle, lang: String = "en",
        board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> [String: ConnectionRow] {
        guard let rule = rules.first(where: { $0.shown.from == shown.from.id && $0.shown.to == shown.to.id }) else { return [:] }
        let ferries = rule.ferryTerminals.compactMap { t in rule.kind == .toFerry ? board(rule.hub, t) : board(t, rule.hub) }
        var out: [String: ConnectionRow] = [:]
        for row in rows(shown: shown, ferries: ferries, rule: rule, style: style, lang: lang) where row.label != nil {
            out[row.sailingId] = row
        }
        return out
    }

    /// As above, with the ferry boards built from `store`'s cached day files
    /// (and its realtime document, which can only remove a connection) over
    /// the same window as `shown`. Nothing here depends on `now` but the
    /// boards' realtime freshness, which connections ignore.
    public static func timetable(
        shown: DepartureBoard, store: SnapshotStore, rules: [ConnectionRule], style: ClockStyle, now: Date,
        lang: String = "en"
    ) -> [String: ConnectionRow] {
        guard let start = shown.dates.first?.date else { return [:] }
        return timetable(shown: shown, rules: rules, style: style, lang: lang) { from, to in
            store.board(from: from, to: to, windowStart: start, days: shown.dates.count, now: now)
        }
    }
}
