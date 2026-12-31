import Foundation

// Route alerts (docs/domain/route-alerts.md): the routes a rider can pick, the
// route ids they stand for, and the route a notification opens. A pick is a
// pair of terminals, because route ids change with the timetable. Pinned by
// push/cases.json (`app`).

/// Two terminals a boat runs between, in either direction, in code-unit order.
public struct RoutePair: Codable, Hashable, Sendable, Identifiable {
    public let a: String
    public let b: String
    public var id: String { "\(a)|\(b)" }

    public init(_ one: String, _ other: String) {
        let ordered = Advisories.codeUnitOrder(other, one) ? (other, one) : (one, other)
        a = ordered.0
        b = ordered.1
    }

    /// The pair as the catalog names its terminals now.
    func current(in catalog: TerminalCatalog?) -> RoutePair { RoutePair(catalog?.resolved(a) ?? a, catalog?.resolved(b) ?? b) }
}

/// What route alerts need of a trip: its route, and where it calls in order.
public struct RouteTrip: Hashable, Sendable {
    public var routeId: String
    public var stops: [String]

    public init(routeId: String, stops: [String]) { self.routeId = routeId; self.stops = stops }

    func visits(_ from: String, then to: String) -> Bool {
        guard let i = stops.firstIndex(of: from) else { return false }
        return stops[(i + 1)...].contains(to)
    }

    func serves(_ pair: RoutePair) -> Bool { visits(pair.a, then: pair.b) || visits(pair.b, then: pair.a) }
}

public enum RouteAlerts {
    /// The most route ids a push carries (service/src/lib/push/message.ts).
    static let maxPushRoutes = 20

    /// Every pair a trip visits, in either order.
    public static func choices(_ trips: some Sequence<RouteTrip>) -> [RoutePair] {
        var out: Set<RoutePair> = []
        for stops in Set(trips.map(\.stops)) {
            for (i, from) in stops.enumerated() {
                for to in stops[(i + 1)...] where to != from { out.insert(RoutePair(from, to)) }
            }
        }
        return out.sorted { $0.a == $1.a ? Advisories.codeUnitOrder($0.b, $1.b) : Advisories.codeUnitOrder($0.a, $1.a) }
    }

    /// The published route ids the picked pairs stand for, sorted.
    /// Flow: docs/flows/route-alerts.md#pick-routes
    public static func routes(_ trips: some Sequence<RouteTrip>, picked: [RoutePair]) -> [String] {
        Set(trips.filter { trip in picked.contains { trip.serves($0) } }.map(\.routeId)).sorted(by: Advisories.codeUnitOrder)
    }

    /// What turning alerts on starts with: the remembered trips' pairs, latest first; with none, the pair on screen.
    /// Flow: docs/flows/route-alerts.md#pick-routes
    public static func suggested(_ trips: some Sequence<RouteTrip>, memory: [TripEntry], shown: RoutePair? = nil) -> [RoutePair] {
        let served = Set(choices(trips))
        var seen: Set<RoutePair> = []
        let remembered = memory.sorted { ($0.date, $0.lastAt) > ($1.date, $1.lastAt) }
            .map { RoutePair($0.from, $0.to) }
            .filter { served.contains($0) && seen.insert($0).inserted }
        return remembered.isEmpty ? [shown].compactMap { $0 }.filter(served.contains) : remembered
    }

    /// What tapping the bell beside a route does, or choosing `pairs` anywhere else: alerts on, for those
    /// routes and any already on. Picks kept from before alerts went off stay out. No pair changes nothing.
    /// Flow: docs/flows/route-alerts.md#tap-the-bell
    public static func following(_ pairs: [RoutePair], on: Bool, picked: [RoutePair]) -> (on: Bool, picked: [RoutePair]) {
        guard !pairs.isEmpty else { return (on, picked) }
        var out = on ? picked : []
        for pair in pairs where !out.contains(pair) { out.append(pair) }
        return (true, out)
    }

    /// Tapping a filled bell: that route out, and alerts off with none left.
    /// Flow: docs/flows/route-alerts.md#tap-the-bell
    public static func unfollowing(_ pair: RoutePair, on: Bool, picked: [RoutePair]) -> (on: Bool, picked: [RoutePair]) {
        let left = picked.filter { $0 != pair }
        return (on && !left.isEmpty, left)
    }

    /// The picked pair a push about `routes` opens, or nil when it is about none of them.
    /// Flow: docs/flows/route-alerts.md#open-the-route
    public static func opens(_ trips: some Sequence<RouteTrip>, picked: [RoutePair], routes: [String]) -> RoutePair? {
        let named = trips.filter { routes.contains($0.routeId) }
        if let pair = picked.first(where: { pair in named.contains { $0.serves(pair) } }) { return pair }
        return routes.count >= maxPushRoutes ? picked.first : nil
    }

    /// The way a tapped alert opens `pair`: the one whose next boat leaves
    /// first. `there` are the boats from `a`, `back` those from `b`; a tie, or
    /// no boat either way, keeps the pair's order.
    /// Flow: docs/flows/route-alerts.md#open-the-route
    public static func way(_ pair: RoutePair, there: [Sailing], back: [Sailing], now: Date) -> (from: String, to: String) {
        func next(_ boats: [Sailing]) -> Date? {
            boats.map { Engine.evaluate($0, now: now, plan: Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil)) }
                .filter { $0.usable && $0.effectiveDeparture >= now }
                .map(\.effectiveDeparture).min()
        }
        let (a, b) = (next(there), next(back))
        guard let b, a.map({ b < $0 }) ?? true else { return (pair.a, pair.b) }
        return (pair.b, pair.a)
    }

    /// The route ids a tapped or arriving notification carries; nil when it isn't a route alert.
    public static func pushedRoutes(_ userInfo: [AnyHashable: Any]) -> [String]? {
        guard let alert = userInfo["routeAlert"] as? [String: Any] else { return nil }
        return alert["routes"] as? [String] ?? []
    }

    /// The setting's words.
    public struct Words: Hashable, Sendable {
        public var title: String
        public var explain: String
        public var add: String
        public var remove: String
        /// On, with no route picked.
        public var none: String
        /// On, and not registered yet.
        public var waiting: String
        /// What WhenBoat's server keeps.
        public var server: String

        public init(lang: String) {
            title = L10n.tr(lang, "routeAlerts.title")
            explain = L10n.tr(lang, "routeAlerts.explain")
            add = L10n.tr(lang, "routeAlerts.add")
            remove = L10n.tr(lang, "routeAlerts.remove")
            none = L10n.tr(lang, "routeAlerts.none")
            waiting = L10n.tr(lang, "routeAlerts.waiting")
            server = L10n.tr(lang, "routeAlerts.server")
        }
    }

    /// The bell beside a route: its name, and what a tap on it says.
    public struct Bell: Hashable, Sendable {
        public var label: String
        public var followed: String
        public var unfollowed: String

        public init(_ a: String, _ b: String, lang: String) {
            label = L10n.tr(lang, "routeAlerts.bell")
            followed = L10n.tr(lang, "routeAlerts.followed", ["a": a, "b": b])
            unfollowed = L10n.tr(lang, "routeAlerts.unfollowed", ["a": a, "b": b])
        }
    }

    /// A picked pair by its terminals' names.
    public static func label(_ a: String, _ b: String, lang: String) -> String { L10n.tr(lang, "routeAlerts.pair", ["a": a, "b": b]) }
}

/// The cached timetable, as route alerts read it.
public struct RouteTimetable: Sendable {
    public var region: String
    public var trips: Set<RouteTrip>
    public var terminals: TerminalCatalog?

    public init(region: String, trips: Set<RouteTrip>, terminals: TerminalCatalog?) {
        self.region = region; self.trips = trips; self.terminals = terminals
    }

    /// A saved pair as the catalog names its terminals now.
    func current(_ pair: RoutePair) -> RoutePair { pair.current(in: terminals) }
}

public extension SnapshotStore {
    /// Nil while no timetable is cached. Reads every cached day once per
    /// timetable: call it off the main thread.
    func routeTimetable() -> RouteTimetable? {
        guard let region = manifest?.region else { return nil }
        let trips = routeTrips()
        return trips.isEmpty ? nil : RouteTimetable(region: region, trips: trips, terminals: terminals)
    }
}
