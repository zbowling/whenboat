import Foundation

// Where advisories live on the device (docs/domain/advisories.md, "Fetching
// and offline cache" and "Dismissal"): the cached `/alerts` list in the
// timetable cache directory (re-downloadable, excluded from backups), and the
// dismissal keys in the App Group defaults. Neither ever leaves the device.

/// The cached `GET /alerts` list of one region: the items exactly as
/// received, the ETag, and when a 200 or 304 last confirmed it.
public struct AdvisoryFeed: Codable, Hashable, Sendable {
    public var region: String
    public var alerts: [JSONValue]
    public var etag: String?
    /// The last 200 or 304 (nil if never): shown for 48 hours after it.
    public var fetchedAt: Date?
    /// The body's `suspensions` as received (`Suspension.read`). Nil in a list an older build saved.
    public var suspensions: [JSONValue]?

    public init(region: String, alerts: [JSONValue], etag: String?, fetchedAt: Date?, suspensions: [JSONValue]? = nil) {
        self.region = region; self.alerts = alerts; self.etag = etag; self.fetchedAt = fetchedAt; self.suspensions = suspensions
    }

    /// A `/alerts` body worth keeping: a JSON object for `region` whose
    /// `alerts` is an array. Items are checked one by one at selection time.
    public static func read(_ body: Data, region: String, etag: String?, fetchedAt: Date) -> Self? {
        guard let doc = try? JSONDecoder().decode(JSONValue.self, from: body), doc["region"]?.string == region,
            let alerts = doc["alerts"]?.array
        else { return nil }
        return Self(region: region, alerts: alerts, etag: etag, fetchedAt: fetchedAt, suspensions: doc["suspensions"]?.array ?? [])
    }
}

public extension SnapshotStore {
    private static func advisoryFile(_ region: String) -> String { "advisories/\(safeName(region)).json" }

    /// The cached advisory list for `region`, if one was ever confirmed.
    func advisoryFeed(region: String) -> AdvisoryFeed? {
        guard let feed: AdvisoryFeed = read(Self.advisoryFile(region)), feed.region == region else { return nil }
        return feed
    }

    func writeAdvisoryFeed(_ feed: AdvisoryFeed) throws { try write(feed, to: Self.advisoryFile(feed.region)) }

    /// Drops every cached advisory list (Reset). The next visible view fetches again.
    func removeAdvisoryFeeds() { remove("advisories") }

    /// The pair's route ids from **every** cached day file of the live
    /// timetable (`Advisories.pairRouteIds`), not only the board window: the
    /// water shuttle has no Monday trips, yet its route-scoped advisory still
    /// shows. Remembered per timetable generation, cached range and pair, so
    /// the day files are read once (only the trips' routes and terminals).
    func pairRouteIds(from: String, to: String) -> [String] {
        let st = state
        let key = "routeIds|\(st.generation ?? "flat")|\(st.cached?.start ?? "")|\(st.cached?.end ?? "")|\(from)|\(to)"
        if let ids: [String] = memoized(key) { return ids }
        var out: Set<String> = []
        for date in dayDates() {
            guard let data = try? Data(contentsOf: directory.appendingPathComponent(dayPath(date))),
                let day = try? JSONDecoder().decode(RouteDay.self, from: data)
            else { continue }
            for trip in day.trips where !out.contains(trip.routeId) {
                guard let i = trip.stops.firstIndex(where: { $0.terminal == from }),
                    trip.stops[(i + 1)...].contains(where: { $0.terminal == to })
                else { continue }
                out.insert(trip.routeId)
            }
        }
        let ids = out.sorted { $0.utf16.lexicographicallyPrecedes($1.utf16) }
        memoize(key, ids)
        return ids
    }

    /// Every distinct route and order of stops in the cached days, for route
    /// alerts. Remembered like `pairRouteIds`.
    internal func routeTrips() -> Set<RouteTrip> {
        let st = state
        let key = "routeTrips|\(st.generation ?? "flat")|\(st.cached?.start ?? "")|\(st.cached?.end ?? "")"
        if let trips: Set<RouteTrip> = memoized(key) { return trips }
        var out: Set<RouteTrip> = []
        for date in dayDates() {
            guard let data = try? Data(contentsOf: directory.appendingPathComponent(dayPath(date))),
                let day = try? JSONDecoder().decode(RouteDay.self, from: data)
            else { continue }
            for trip in day.trips { out.insert(RouteTrip(routeId: trip.routeId, stops: trip.stops.map(\.terminal))) }
        }
        memoize(key, out)
        return out
    }
}

/// Only what route ids need from a day file.
private struct RouteDay: Decodable {
    struct Trip: Decodable {
        struct Stop: Decodable { var terminal: String }
        var routeId: String
        var stops: [Stop]
    }
    var trips: [Trip]
}

/// This device's dismissed advisories: `{region}|{source}|{id}|{hash}` keys,
/// oldest first, at most 50. Stored in the App Group defaults (demo mode has
/// its own suite); never sent anywhere.
public struct AdvisoryDismissals: Sendable {
    public static let defaultsKey = "whenboat.advisories.dismissed"
    public static let limit = 50
    nonisolated(unsafe) let defaults: UserDefaults

    public init(defaults: UserDefaults) { self.defaults = defaults }

    public var keys: [String] { Array((defaults.stringArray(forKey: Self.defaultsKey) ?? []).suffix(Self.limit)) }

    /// Adds a key (moving it to the newest end) and keeps the newest 50.
    public func add(_ key: String) {
        var list = keys.filter { $0 != key }
        list.append(key)
        defaults.set(Array(list.suffix(Self.limit)), forKey: Self.defaultsKey)
    }

    /// After a 200: drops keys whose `(source, id)` is no longer in the list.
    public func prune(keeping live: Set<String>) {
        let list = keys
        guard !list.isEmpty else { return }
        let kept = list.filter { Advisories.sourceAndId(ofKey: $0).map(live.contains) ?? false }
        if kept != list { defaults.set(kept, forKey: Self.defaultsKey) }
    }

    public func removeAll() { defaults.removeObject(forKey: Self.defaultsKey) }
}
