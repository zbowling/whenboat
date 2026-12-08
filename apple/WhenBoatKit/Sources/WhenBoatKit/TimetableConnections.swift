import Foundation

// The full timetable's connection lines (docs/domain/connections.md, Where it
// shows): the rules this build applies, and the ferry boards the engine pairs
// the shown board with, built from the same cached day files over the same
// dates, offline. Display only: only the timetable reads the result, never the
// answer, the main screen's rows, a widget, a reminder or a notification.

extension Connections {
    /// The rules this build applies: exactly the fixtures' `config`
    /// (service/fixtures/connections/cases.json, pinned by `ConnectionTests`):
    /// towards Oakland only, T 7 and M 25, San Francisco and South San
    /// Francisco. Towards Alameda is off in v1 (connections.md, Q5). The
    /// terminal catalog doesn't publish `connections` yet (Build order step 3),
    /// so these are the defaults until it does.
    public static let rules: [ConnectionRule] = [
        ConnectionRule(
            kind: .toFerry, shown: .init(from: "alameda-bohol-circle", to: "jack-london-water-shuttle"), hub: "oakland",
            ferryTerminals: ["sf-ferry-building", "south-san-francisco"], transferMinutes: 7, maxWaitMinutes: 25)
    ]

    /// The rules for a region: `rules` on San Francisco Bay, none anywhere
    /// else (their terminal ids are that region's; Android's
    /// `ConnectionRules.forRegion`).
    public static func rules(for region: String) -> [ConnectionRule] { region == "sfbay" ? rules : [] }

    /// The rows of `shown` that carry a connection, by their sailing id: empty
    /// for a pair no rule shows (every other pair, and the shuttle towards
    /// Alameda in v1). `board(from, to)` gives a ferry pair's board over
    /// `shown`'s dates, or nil, and then that terminal gives no labels.
    public static func timetable(
        shown: DepartureBoard, rules: [ConnectionRule]? = nil, style: ClockStyle, lang: String = "en",
        board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> [String: ConnectionRow] {
        // The shown board's own region's rules, unless the caller gives some.
        let rules = rules ?? Self.rules(for: shown.region)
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
        shown: DepartureBoard, store: SnapshotStore, rules: [ConnectionRule]? = nil, style: ClockStyle, now: Date,
        lang: String = "en"
    ) -> [String: ConnectionRow] {
        guard let start = shown.dates.first?.date else { return [:] }
        return timetable(shown: shown, rules: rules, style: style, lang: lang) { from, to in
            store.board(from: from, to: to, windowStart: start, days: shown.dates.count, now: now)
        }
    }
}
