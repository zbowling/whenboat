import Foundation

/// The one route of a single-route companion app, defined by terminal ids,
/// and how its choices live in `UserSettings` (docs/design/woodstock.md).
/// Woodstock by WhenBoat is the Oakland–Alameda Water Shuttle.
///
/// The companion stores what it shows like any browsed pair, so the engine,
/// reminders, widgets and background refresh read it unchanged:
/// `browseRoute` is the direction last chosen (remembered on the device),
/// `browseAccessMinutes` the time to that direction's FROM terminal (kept per
/// terminal in `accessMinutesByTerminal`), and `browseMarginMinutes` the
/// margin. `shape` keeps any settings on the pair.
public struct FixedPair: Hashable, Sendable {
    /// `outbound` runs `a` → `b`, `inbound` `b` → `a`.
    public enum Way: String, CaseIterable, Sendable {
        case outbound, inbound
        public var reversed: Self { self == .outbound ? .inbound : .outbound }
    }

    public var region: String
    /// The FROM terminal of `outbound`, the way shown first.
    public var a: String
    public var b: String

    public init(region: String, a: String, b: String) {
        self.region = region
        self.a = a
        self.b = b
    }

    /// The Oakland–Alameda Water Shuttle: `outbound` is Towards Oakland
    /// (Alameda Bohol Circle → Jack London Square), `inbound` Towards Alameda.
    public static let waterShuttle = Self(region: "sfbay", a: "alameda-bohol-circle", b: "jack-london-water-shuttle")

    /// The minutes to a terminal the rider hasn't set: WhenBoat's browsing default.
    public static let defaultMinutes = UserSettings().browseAccessMinutes

    public func route(_ way: Way) -> UserSettings.Route {
        way == .outbound ? .init(region: region, from: a, to: b) : .init(region: region, from: b, to: a)
    }

    /// The operators that run the boats between the pair's docks.
    public func operators(in catalog: TerminalCatalog?) -> Set<String> {
        let docks = (catalog?.terminals ?? []).filter { [a, b].contains($0.id) }
        return Set(docks.flatMap { $0.operators ?? [$0.operator] })
    }

    /// The last date the pair's boats are verified through: their own
    /// operator's, or the whole timetable's when it lists no operators.
    public func lastDate(in schedule: Manifest.Schedule, catalog: TerminalCatalog?) -> String? {
        let own = operators(in: catalog)
        let ends = (schedule.operators ?? []).filter { own.contains($0.id) }.map(\.coverage.end)
        return (ends.min() ?? schedule.coverage?.end).map { WBTime.addDays($0, -1) }
    }

    /// Which way a pair of terminals runs; nil when it isn't this pair.
    public func way(from: String, to: String) -> Way? {
        if from == a, to == b { return .outbound }
        if from == b, to == a { return .inbound }
        return nil
    }

    /// The way the settings show: the one last chosen, `outbound` before any.
    public func way(in s: UserSettings) -> Way { way(from: s.browseRoute.from, to: s.browseRoute.to) ?? .outbound }

    /// The rider's minutes to `terminal`, or `defaultMinutes`.
    public func minutes(to terminal: String, in s: UserSettings) -> Int {
        s.accessMinutesByTerminal?[terminal] ?? Self.defaultMinutes
    }

    /// The settings with `way` chosen (and its FROM terminal's minutes).
    public func choosing(_ way: Way, in s: UserSettings) -> UserSettings {
        var s = s
        s.browseRoute = route(way)
        return shape(s)
    }

    /// The settings an answer for `route` is computed with while the screen
    /// shows it for a moment without choosing it (a tapped alert, a reminder
    /// alternative): the time to that route's own FROM terminal, so the other
    /// direction never gets the remembered one's (conservative: a longer walk
    /// to that dock is never shortened). Any other route: unchanged.
    public func showing(_ route: UserSettings.Route, in s: UserSettings) -> UserSettings {
        guard let way = way(from: route.from, to: route.to) else { return s }
        return choosing(way, in: s)
    }

    /// The settings with `minutes` to `terminal`.
    public func setting(minutes: Int, to terminal: String, in s: UserSettings) -> UserSettings {
        var s = s
        var all = s.accessMinutesByTerminal ?? [:]
        all[terminal] = minutes
        s.accessMinutesByTerminal = all
        return shape(s)
    }

    /// Keeps settings on the pair: browsing it in the chosen way (`outbound`
    /// when none is, as after Reset), with the time to that way's FROM
    /// terminal and no commute flip. Idempotent.
    public func shape(_ s: UserSettings) -> UserSettings {
        var s = s
        s.browsing = true
        s.directionOverride = nil
        s.browseRoute = route(way(in: s))
        s.browseAccessMinutes = minutes(to: s.browseRoute.from, in: s)
        return s
    }

    /// `state` when it answers this pair in either way; nil for any other route.
    public func only(_ state: ClockState?) -> ClockState? {
        guard let state, way(from: state.from.id, to: state.to.id) != nil else { return nil }
        return state
    }
}

extension ClockState {
    /// `make` for every surface of an app that may be a single-route
    /// companion (`pair`; nil in WhenBoat, which gets `make` unchanged). When
    /// the timetable lacks either terminal of the route (retired, renumbered,
    /// or no longer served), `make` falls back to the catalog's first route,
    /// which suits WhenBoat's browsing. A companion shows none instead (its
    /// empty panel, the widget's empty state): never another route's answer
    /// under its direction labels, worked out with its dock's minutes, and
    /// never a leave alert for that other boat.
    public static func make(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String = TimeZone.current.identifier,
        routeOverride: UserSettings.Route? = nil, only pair: FixedPair?, lang: String = "en"
    ) -> Self? {
        guard let pair else {
            return make(
                settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone, routeOverride: routeOverride, lang: lang)
        }
        // The companion's minutes are the rider's own time to the FROM dock.
        return pair.only(
            make(
                settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone, routeOverride: routeOverride, accessTo: .dock,
                lang: lang))
    }
}
