import Foundation

// Shuttle-to-ferry connections: which ferry a water-shuttle row is for, as one
// visible and one heard line for the full timetable
// (docs/domain/connections.md). Pure, with no clock: pairing reads the
// timetable, and realtime can only take a pair away. Display only: nothing
// here feeds the answer, a row's status, a reminder or a notification.
// Pinned by service/fixtures/connections/cases.json; the TypeScript and
// Kotlin engines build the same rows and text.

public enum ConnectionKind: String, Codable, Hashable, Sendable {
    /// The shuttle, then the ferry.
    case toFerry
    /// The ferry, then the shuttle.
    case fromFerry
}

/// One rule as the terminal catalog publishes it (`connections`).
public struct ConnectionRule: Codable, Hashable, Sendable {
    public struct Pair: Codable, Hashable, Sendable {
        public var from: String
        public var to: String
        public init(from: String, to: String) { self.from = from; self.to = to }
    }
    public var kind: ConnectionKind
    /// The shuttle pair whose rows get the label.
    public var shown: Pair
    /// The ferry terminal the transfer is at (`oakland`).
    public var hub: String
    /// The ferry terminals that count, in display order.
    public var ferryTerminals: [String]
    /// T: the shortest transfer, whole minutes, inclusive.
    public var transferMinutes: Int
    /// M: the longest wait, whole minutes, inclusive.
    public var maxWaitMinutes: Int

    public init(kind: ConnectionKind, shown: Pair, hub: String, ferryTerminals: [String], transferMinutes: Int, maxWaitMinutes: Int) {
        self.kind = kind
        self.shown = shown
        self.hub = hub
        self.ferryTerminals = ferryTerminals
        self.transferMinutes = transferMinutes
        self.maxWaitMinutes = maxWaitMinutes
    }
}

public struct Connection: Hashable, Sendable {
    /// The ferry's sailing id on its board.
    public var sailingId: String
    /// The ferry terminal: the destination (toFerry) or the origin (fromFerry).
    public var terminal: String
    /// The ferry's scheduledDeparture exactly as its board gives it.
    public var departure: String
}

public struct ConnectionRow: Hashable, Sendable {
    /// A sailing on the shown board; every one appears, in board order.
    public var sailingId: String
    /// In the rule's ferryTerminals order.
    public var connections: [Connection]
    /// The visible line, or nil when `connections` is empty.
    public var label: String?
    /// The heard line, or nil.
    public var spoken: String?
}

/// A row's visible and heard lines, both nil for no connections.
public struct ConnectionText: Hashable, Sendable {
    public var label: String?
    public var spoken: String?
}

/// One ferry in a row's text: the terminal's catalog shortName and the ferry's scheduled departure.
public struct ConnectionPlace: Hashable, Sendable {
    public var place: String
    public var departure: Date
    public init(place: String, departure: Date) { self.place = place; self.departure = departure }
}

public enum Connections {
    /// Shown once at the top of a timetable list that has any connection.
    public static let note = "WhenBoat's connections, from the timetable. Not guaranteed."

    /// `note` in `lang`.
    public static func connectionsNote(_ lang: String) -> String { L10n.tr(lang, "connections.note") }

    /// A sailing with its instants in whole milliseconds.
    private struct Timed {
        var sailing: Sailing
        var dep: Int64
        var arr: Int64?
        /// The local date of the scheduled departure in the shown board's zone.
        var day: String
    }

    private struct Found {
        var ferry: Sailing
        var place: String
    }

    private static let minute: Int64 = 60_000

    /// Every sailing on `shown`, in board order, with the ferries it connects
    /// with under `rule` and its label. `ferries` holds at most one board per
    /// ferry terminal: hub → t (toFerry) or t → hub (fromFerry); boards for
    /// any other pair are ignored. Each service date is paired on its own,
    /// with a per-terminal gate: the shown date and the ferry board's date
    /// must both be `service`, on the same schedule version.
    public static func rows(
        shown: DepartureBoard, ferries: [DepartureBoard], rule: ConnectionRule, style: ClockStyle, lang: String = "en"
    ) -> [ConnectionRow] {
        let zone = shown.timeZone
        // terminal → shuttle id → the ferry it connects with there
        var found: [String: [String: Found]] = [:]
        if shown.from.id == rule.shown.from, shown.to.id == rule.shown.to {
            for terminal in rule.ferryTerminals {
                if let board = ferryBoard(ferries, rule: rule, terminal: terminal) {
                    found[terminal] = connect(shown: shown, board: board, rule: rule)
                }
            }
        }
        return shown.sailings.map { s in
            let list = rule.ferryTerminals.compactMap { t in found[t]?[s.id].map { (terminal: t, hit: $0) } }
            let text = Self.text(
                kind: rule.kind,
                ferries: list.map { ConnectionPlace(place: $0.hit.place, departure: WBTime.parse($0.hit.ferry.scheduledDeparture)!) },
                timeZone: zone, style: style, lang: lang)
            return ConnectionRow(
                sailingId: s.id,
                connections: list.map {
                    Connection(sailingId: $0.hit.ferry.id, terminal: $0.terminal, departure: $0.hit.ferry.scheduledDeparture)
                },
                label: text.label, spoken: text.spoken)
        }
    }

    /// The row's one visible and one heard line for its connections, in
    /// order: `For the 8:00 ferry to San Francisco and the 8:05 to South San
    /// Francisco` (heard `8:00 AM`, `8:05 AM`), or `After the 9:20 ferry from
    /// San Francisco` towards Alameda, rendered in `timeZone`.
    /// Flow: docs/flows/connections.md#show-it-on-the-row
    public static func text(
        kind: ConnectionKind, ferries: [ConnectionPlace], timeZone: String, style: ClockStyle, lang: String = "en"
    ) -> ConnectionText {
        if ferries.isEmpty { return ConnectionText(label: nil, spoken: nil) }
        let key = kind == .toFerry ? "connections.toFerry" : "connections.fromFerry"
        func say(_ time: (Date) -> String) -> String {
            var list = ""
            for (i, f) in ferries.enumerated() {
                let params = ["time": time(f.departure), "place": f.place]
                list = i == 0 ? L10n.tr(lang, key, params) : L10n.tr(lang, "\(key)More", params.merging(["list": list]) { a, _ in a })
            }
            return list
        }
        return ConnectionText(
            label: say { WBTime.clock($0, timeZone, style) },
            spoken: say { WBTime.full($0, timeZone, style, lang: lang) })
    }

    /// The first board in `ferries` for `terminal`: hub → terminal (toFerry) or terminal → hub (fromFerry).
    private static func ferryBoard(_ ferries: [DepartureBoard], rule: ConnectionRule, terminal: String) -> DepartureBoard? {
        ferries.first {
            switch rule.kind {
            case .toFerry: $0.from.id == rule.hub && $0.to.id == terminal
            case .fromFerry: $0.from.id == terminal && $0.to.id == rule.hub
            }
        }
    }

    /// One ferry terminal's connections, date by date: shuttle id → the ferry
    /// and its place. Nothing for a date unless both boards say `service` for
    /// it, on the same schedule version.
    private static func connect(shown: DepartureBoard, board: DepartureBoard, rule: ConnectionRule) -> [String: Found] {
        guard board.schedule.version == shown.schedule.version else { return [:] }
        let t = Int64(rule.transferMinutes) * minute
        let m = Int64(rule.maxWaitMinutes) * minute
        let place = rule.kind == .toFerry ? board.to.shortName : board.from.shortName
        var dates: [String] = []
        for s in shown.sailings where !dates.contains(s.serviceDate) { dates.append(s.serviceDate) }
        var out: [String: Found] = [:]
        for date in dates where status(shown, date) == .service && status(board, date) == .service {
            let shuttles = timed(shown.sailings, date: date, zone: shown.timeZone)
            let ferries = timed(board.sailings, date: date, zone: shown.timeZone)
            let paired =
                rule.kind == .toFerry
                ? pairToFerry(shuttles, ferries, t: t, m: m) : pairFromFerry(shuttles, ferries, t: t, m: m)
            for s in shuttles {
                if let f = paired[s.sailing.id], survives(rule.kind, s, f, t: t) {
                    out[s.sailing.id] = Found(ferry: f.sailing, place: place)
                }
            }
        }
        return out
    }

    private static func status(_ board: DepartureBoard, _ date: String) -> DateStatus? {
        board.dates.first { $0.date == date }?.status
    }

    private static func timed(_ sailings: [Sailing], date: String, zone: String) -> [Timed] {
        sailings.compactMap { s in
            guard s.serviceDate == date, s.boarding != .none, s.alighting != .none,
                let dep = WBTime.parse(s.scheduledDeparture)
            else { return nil }
            return Timed(
                sailing: s, dep: WBTime.millis(dep), arr: s.scheduledArrival.flatMap(WBTime.parse).map(WBTime.millis),
                day: WBTime.localDate(dep, zone))
        }
    }

    /// (key, id) order.
    private static func ordered(_ list: [Timed], by key: (Timed) -> Int64) -> [Timed] {
        list.sorted { key($0) != key($1) ? key($0) < key($1) : $0.sailing.id < $1.sailing.id }
    }

    /// Towards Oakland: shuttles by (scheduledArrival, id), ferries by
    /// (scheduledDeparture, id). A shuttle names the first ferry it makes,
    /// and connects if the wait is within M and no later shuttle makes that
    /// ferry. Status and estimates are ignored here.
    /// Flow: docs/flows/connections.md#pair-shuttle-and-ferry
    private static func pairToFerry(_ shuttles: [Timed], _ ferries: [Timed], t: Int64, m: Int64) -> [String: Timed] {
        let ss = ordered(shuttles.filter { $0.arr != nil }) { $0.arr! }
        let fs = ordered(ferries) { $0.dep }
        func wait(_ s: Timed, _ f: Timed) -> Int64 { f.dep - s.arr! }
        func pairs(_ s: Timed, _ f: Timed) -> Bool { s.day == f.day && wait(s, f) >= t }
        var out: [String: Timed] = [:]
        for (i, s) in ss.enumerated() {
            guard let named = fs.first(where: { pairs(s, $0) }), wait(s, named) <= m,
                !ss[(i + 1)...].contains(where: { pairs($0, named) })
            else { continue }
            out[s.sailing.id] = named
        }
        return out
    }

    /// Towards Alameda: shuttles by (scheduledDeparture, id), ferries by
    /// (scheduledArrival, id). A shuttle names the last ferry in time, and
    /// connects if the wait is within M and no earlier shuttle makes that
    /// ferry. Status and estimates are ignored here.
    /// Flow: docs/flows/connections.md#pair-shuttle-and-ferry
    private static func pairFromFerry(_ shuttles: [Timed], _ ferries: [Timed], t: Int64, m: Int64) -> [String: Timed] {
        let ss = ordered(shuttles) { $0.dep }
        let fs = ordered(ferries.filter { $0.arr != nil }) { $0.arr! }
        func wait(_ s: Timed, _ f: Timed) -> Int64 { s.dep - f.arr! }
        func pairs(_ s: Timed, _ f: Timed) -> Bool { s.day == f.day && wait(s, f) >= t }
        var out: [String: Timed] = [:]
        for (i, s) in ss.enumerated() {
            guard let named = fs.last(where: { pairs(s, $0) }), wait(s, named) <= m,
                !ss[..<i].contains(where: { pairs($0, named) })
            else { continue }
            out[s.sailing.id] = named
        }
        return out
    }

    /// How late an estimate says a boat leaves (0 without one, or when it's early).
    private static func delay(_ x: Timed) -> Int64 {
        guard let p = x.sailing.predictedDeparture.flatMap(WBTime.parse) else { return 0 }
        return max(0, WBTime.millis(p) - x.dep)
    }

    /// How early an estimate says a boat leaves (0 without one, or when it's late).
    private static func early(_ x: Timed) -> Int64 {
        guard let p = x.sailing.predictedDeparture.flatMap(WBTime.parse) else { return 0 }
        return max(0, x.dep - WBTime.millis(p))
    }

    /// Realtime can only remove: a cancelled or skipped boat breaks the pair,
    /// and so does a late feeder or an early onward boat that leaves under T.
    /// A late onward boat and an early feeder are ignored, so nothing is ever
    /// rescued. Freshness doesn't matter.
    /// Flow: docs/flows/connections.md#drop-what-realtime-breaks
    private static func survives(_ kind: ConnectionKind, _ s: Timed, _ f: Timed, t: Int64) -> Bool {
        guard s.sailing.status == .scheduled, f.sailing.status == .scheduled else { return false }
        guard s.sailing.suspension == nil, f.sailing.suspension == nil else { return false }
        switch kind {
        case .toFerry: return (f.dep - early(f)) - (s.arr! + delay(s)) >= t
        case .fromFerry: return (s.dep - early(s)) - (f.arr! + delay(f)) >= t
        }
    }
}
