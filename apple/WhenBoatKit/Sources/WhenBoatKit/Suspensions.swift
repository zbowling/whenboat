import Foundation

// Boats an operator's alert calls suspended (docs/domain/suspensions.md).
// Pure: `/alerts` lists the routes and until when, and a board built on this
// device marks the sailings in that time. The answer, the rows and the
// reminders do the rest. Pinned by service/fixtures/suspensions.

/// What the operator's alert says about a sailing: it may not run. Not a
/// cancellation: the sailing keeps its status, its row and its arrival.
public struct BoatSuspension: Codable, Hashable, Sendable {
    /// `unconfirmed`: the alert has gone, and nothing says service is back.
    public enum State: String, Codable, Hashable, Sendable { case suspended, unconfirmed }
    /// What the alert calls the service.
    public enum Service: String, Codable, Hashable, Sendable { case ferry, shuttle }
    public var state: State
    public var service: Service

    public init(state: State, service: Service) {
        self.state = state; self.service = service
    }
}

/// One entry of `suspensions` in `GET /alerts`.
public struct Suspension: Hashable, Sendable {
    public var route: String
    /// Nil: already under way.
    public var start: Date?
    public var until: Date
    public var mark: BoatSuspension

    public init(route: String, start: Date?, until: Date, mark: BoatSuspension) {
        self.route = route; self.start = start; self.until = until; self.mark = mark
    }

    /// The well-formed entries of a list as received; a list an older server doesn't send is empty.
    public static func read(_ list: [JSONValue]?) -> [Self] { (list ?? []).compactMap(Self.init) }

    private init?(_ x: JSONValue) {
        guard let route = x["route"]?.string, let until = x["until"]?.string.flatMap(WBTime.parse),
            let state = x["state"]?.string.flatMap(BoatSuspension.State.init), let start = x["start"],
            let service = x["service"]?.string.flatMap(BoatSuspension.Service.init)
        else { return nil }
        let from = start.string.flatMap(WBTime.parse)
        guard from != nil || start == .null else { return nil }
        self.init(route: route, start: from, until: until, mark: BoatSuspension(state: state, service: service))
    }

    func covers(_ s: Sailing, departs: Date) -> Bool {
        route == s.routeId && (start.map { $0 <= departs } ?? true) && departs < until
    }
}

public extension DepartureBoard {
    /// The board with its suspended sailings marked: those of a listed route
    /// whose timetable departure is in `[start, until)`. `suspended` wins over
    /// `unconfirmed`.
    /// Flow: docs/flows/suspensions.md#mark-the-boats
    func marked(_ list: [Suspension]) -> Self {
        guard !list.isEmpty else { return self }
        var out = self
        out.sailings = sailings.map { s in
            guard let departs = WBTime.parse(s.scheduledDeparture) else { return s }
            let on = list.filter { $0.covers(s, departs: departs) }
            guard let by = on.first(where: { $0.mark.state == .suspended }) ?? on.first else { return s }
            var marked = s
            marked.suspension = by.mark
            return marked
        }
        return out
    }

    /// The board without marks, for what follows one boat the rider already
    /// chose (the Live Activity, On my way), as `SnapshotStore.board(marked: false)`.
    var unmarked: Self {
        var out = self
        for i in out.sailings.indices { out.sailings[i].suspension = nil }
        return out
    }
}

public extension SnapshotStore {
    /// What the operator's alerts call suspended, from the cached list and for
    /// as long as its banners count (48 h since it was last confirmed).
    func suspensions(region: String, now: Date) -> [Suspension] {
        guard let feed = advisoryFeed(region: region), let at = feed.fetchedAt,
            now.timeIntervalSince(at) < Advisories.maxAge
        else { return [] }
        return Suspension.read(feed.suspensions)
    }

    /// The cached list's `suspensions` as received: widgets are drawn again only when it changes.
    var cachedSuspensions: [JSONValue] { manifest.flatMap { advisoryFeed(region: $0.region) }?.suspensions ?? [] }
}

extension Sailing {
    /// In the timetable for this pair and not cancelled.
    var runs: Bool { status == .scheduled && boarding != .none && alighting != .none }
}

extension Engine {
    /// The suspended boats the answer is about: today's that could still be
    /// caught, in departure order. None while `next`, the next boat that isn't
    /// suspended, leaves today before the first of them or is another route's.
    /// Flow: docs/flows/suspensions.md#stop-the-countdown
    static func haltedBoats(_ ctx: Context, next: Evaluated?) -> [Evaluated] {
        let marked = ctx.all
            .filter { $0.sailing.runs && $0.sailing.suspension != nil && $0.leaveBy >= ctx.now && ctx.ofToday($0) }
            .sorted(by: departsBefore)
        guard let first = marked.first else { return [] }
        if let next, ctx.ofToday(next), departsBefore(next, first) || next.sailing.routeId != first.sailing.routeId { return [] }
        return marked
    }

    /// `Suspended`, `Timetable: 12:59, then 1:35`, `These boats may not run`.
    static func haltedText(
        _ ctx: Context, _ t: (Date) -> String, _ halted: [Evaluated]
    )
        -> (headline: String, detail: String, next: String?, notes: [String])
    {
        let state = halted[0].sailing.suspension?.state ?? .suspended
        let time = t(halted[0].scheduled)
        let then = halted.dropFirst().first.map { t($0.scheduled) }
        let words = state == .unconfirmed ? "noWordBack" : then == nil ? "boatMayNotRun" : "boatsMayNotRun"
        return (
            L10n.tr(ctx.lang, "answer.\(state.rawValue)"),
            then.map { L10n.tr(ctx.lang, "answer.timetableTwo", ["time": time, "then": $0]) }
                ?? L10n.tr(ctx.lang, "answer.timetable", ["time": time]),
            L10n.tr(ctx.lang, "answer.\(words)"), []
        )
    }

    /// The small line over the headline: `Shuttle service`.
    static func haltedLead(_ ctx: Context, _ halted: [Evaluated]) -> String? {
        halted.first?.sailing.suspension.map { L10n.tr(ctx.lang, "answer.service.\($0.service.rawValue)") }
    }
}
