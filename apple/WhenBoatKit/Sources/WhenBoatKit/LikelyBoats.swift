import Foundation
import Observation

// The boat likely to run each sailing: the API's `/v1/regions/{region}/boats`
// (docs/flows/likely-boat.md). For the timetable's Likely boat column
// and the answer panel's line; never an input to an answer, a row's words or a reminder.

public struct LikelyBoat: Codable, Hashable, Sendable {
    public var serviceDate: String
    public var tripId: String
    public var name: String
    /// The most people and bikes the boat carries.
    public var people: Int?
    public var bikes: Int?

    public init(serviceDate: String, tripId: String, name: String, people: Int?, bikes: Int?) {
        self.serviceDate = serviceDate
        self.tripId = tripId
        self.name = name
        self.people = people
        self.bikes = bikes
    }
}

public struct LikelyBoatsDoc: Codable, Equatable, Sendable {
    public var sailings: [LikelyBoat]

    public init(sailings: [LikelyBoat]) { self.sailings = sailings }
}

public enum LikelyBoatsClient {
    /// Always asks the network: a list kept by the system's cache could name a boat that has since been swapped.
    static func request(base: URL, region: String) -> URLRequest {
        let url = base.appendingPathComponent("v1/regions/\(region)/boats")
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        return req
    }

    /// One request; nil when the API can't be reached or answers anything but a document.
    public static func fetch(base: URL, region: String, session: URLSession = .shared) async -> LikelyBoatsDoc? {
        guard let (data, response) = try? await session.data(for: request(base: base, region: region)),
            (response as? HTTPURLResponse)?.statusCode == 200
        else { return nil }
        return try? JSONDecoder().decode(LikelyBoatsDoc.self, from: data)
    }
}

/// The list the timetable draws from, in memory only. A failed request leaves
/// it as it was until its names are too old to show.
@MainActor
@Observable
public final class LikelyBoats {
    /// How often the list is asked for while the timetable is on screen.
    public static let poll: TimeInterval = 60
    /// Names older than this are dropped: boats get swapped.
    public static let maxAge: TimeInterval = 15 * 60

    private var boats: [String: LikelyBoat] = [:]
    @ObservationIgnored private var fetchedAt: Date?
    @ObservationIgnored private var triedAt: Date?
    @ObservationIgnored private var asking: (region: String, task: Task<Void, Never>)?
    @ObservationIgnored private let fetch: @Sendable (_ region: String) async -> LikelyBoatsDoc?
    @ObservationIgnored private let now: @MainActor () -> Date

    public init(now: @escaping @MainActor () -> Date, fetch: @escaping @Sendable (_ region: String) async -> LikelyBoatsDoc?) {
        self.now = now
        self.fetch = fetch
    }

    /// Asks once a minute for `region` while a timetable shows; nil stops.
    ///
    /// Flow: docs/flows/likely-boat.md#ask-only-while-the-timetable-shows
    public func ask(for region: String?) {
        guard asking?.region != region else { return }
        asking?.task.cancel()
        asking = region.map { region in
            let task = Task { [weak self] in
                while !Task.isCancelled {
                    guard let wait = await self?.turn(region: region) else { return }
                    try? await Task.sleep(for: .seconds(wait))
                }
            }
            return (region, task)
        }
    }

    /// Asks if the last try was a minute ago; the seconds until the next one is due.
    func turn(region: String) async -> TimeInterval {
        let start = now()
        if let fetchedAt, start.timeIntervalSince(fetchedAt) > Self.maxAge { keep([]) }
        if let triedAt {
            let since = start.timeIntervalSince(triedAt)
            if since >= 0, since < Self.poll { return Self.poll - since }
        }
        triedAt = start
        // Its own task: leaving the screen mid-request keeps the answer for the way back.
        let doc = await Task { [fetch] in await fetch(region) }.value
        // A newer request has started since (the screen was left and came back): its answer counts.
        if let doc, triedAt == start { show(doc.sailings) }
        return Self.poll
    }

    /// The list as of this instant.
    public func show(_ sailings: [LikelyBoat]) {
        fetchedAt = now()
        keep(sailings)
    }

    private func keep(_ sailings: [LikelyBoat]) {
        let next = Dictionary(
            sailings.filter { !$0.name.isEmpty }.map { (Self.key($0.serviceDate, $0.tripId), $0) }, uniquingKeysWith: { a, _ in a })
        if next != boats { boats = next }
    }

    private static func key(_ date: String, _ trip: String) -> String { "\(date)|\(trip)" }

    /// The boat likely to run a sailing; nil when none is known, and for a cancelled, skipped or suspended one.
    public func likely(_ sailing: Sailing) -> LikelyBoat? {
        guard sailing.status == .scheduled, sailing.suspension == nil, let fetchedAt, now().timeIntervalSince(fetchedAt) <= Self.maxAge
        else { return nil }
        return boats[Self.key(sailing.serviceDate, sailing.tripId)]
    }

    /// The same in the timetable's words.
    public func boat(_ sailing: Sailing, lang: String) -> Labels.Boat? {
        likely(sailing).map { Labels.boat(name: $0.name, people: $0.people, bikes: $0.bikes, lang: lang) }
    }
}
