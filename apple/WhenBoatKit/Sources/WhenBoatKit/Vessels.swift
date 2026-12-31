import Foundation

// Live boat positions: the API's `/v1/regions/{region}/vessels` (the operator's
// GTFS-realtime vehicle positions joined to the timetable). Shown on the Live
// boats tab only; never an input to an answer, row or reminder.

public struct LiveTerminal: Codable, Sendable, Equatable {
    public var id: String
    public var shortName: String
    public var lat: Double
    public var lon: Double
    /// `yard`: where boats tie up out of service (a maintenance facility), not a terminal riders use.
    public var kind: String?
}

public struct VesselTrip: Codable, Sendable, Equatable {
    public var routeId: String?
    /// The route by the terminals it serves (`Richmond – San Francisco`).
    public var routeName: String?
    /// `#RRGGBB`: the route's color on the map and in the list.
    public var routeColor: String?
    public var from: String?
    public var to: String?
    public var scheduledDeparture: String?
    public var nextStop: String?
    public var nextStopScheduled: String?
    /// The gate it arrives at there (`F`); nil where the terminal has none.
    public var nextStopGate: String?
}

public struct Vessel: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    /// Its operator's id in `VesselsDoc.operators`.
    public var `operator`: String?
    public var hull: String {
        let name = self.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch name.hasPrefix("mv ") ? String(name.dropFirst(3)) : name {
        case "woodstock": return "woodstock"
        case "dorado", "delphinus": return "dorado"
        // Dorado class too, with the upper deck enclosed.
        case "karl", "zalophus": return "karl"
        case "argo", "carina", "cetus", "hydrus": return "hydrus"
        case "gemini", "pisces", "scorpio", "taurus": return "gemini"
        case "lyra", "pyxis", "vela": return "pyxis"
        case "intintoli", "mare island": return "intintoli"
        case "peralta": return "peralta"
        case "bay breeze": return "breeze"
        // Golden Gate Ferry's.
        case "marin", "sonoma", "san francisco": return "spaulding"
        case "del norte": return "delnorte"
        case "napa", "golden gate": return "napa"
        case "mendocino": return "mendocino"
        default: return "ferry"
        }
    }

    public var lat: Double
    public var lon: Double
    public var bearing: Double?
    public var speedKnots: Double?
    /// `docked`, `underway` or `stopped`.
    public var state: String
    public var at: String?
    public var trip: VesselTrip?
    /// For a docked boat with no trip: its terminal's next sailing (not a claim that this boat runs it).
    public var nextSailing: NextSailing?
    /// Special event service, which the timetable doesn't have.
    public var event: EventService?
    public var facts: BoatFacts?
    public var observedAt: String

    /// The route the boat is on, or waiting for at its terminal: id, name and color.
    public var route: (id: String, name: String, color: String?)? {
        if let t = trip, let id = t.routeId { return (id, t.routeName ?? id, t.routeColor) }
        if let n = nextSailing { return (n.routeId, n.routeName, n.routeColor) }
        return nil
    }

    /// Its route's `#RRGGBB` as 0xRRGGBB, or nil.
    public var routeRGB: Int? {
        guard let hex = route?.color, hex.count == 7, hex.hasPrefix("#") else { return nil }
        return Int(hex.dropFirst(), radix: 16)
    }
}

public struct NextSailing: Codable, Sendable, Equatable {
    public var routeId: String
    public var routeName: String
    public var routeColor: String?
    public var to: String?
    public var scheduledDeparture: String
}

/// A boat carrying riders to or from a special event: at a dock the timetable never calls at, or lately left it.
public struct EventService: Codable, Sendable, Equatable {
    public var dock: String
    /// The dock's name (`Pier 48`): it isn't one of the document's terminals.
    public var name: String
    /// True at the dock, false once the boat has left it.
    public var docked: Bool

    public init(dock: String, name: String, docked: Bool) {
        self.dock = dock
        self.name = name
        self.docked = docked
    }
}

/// A route's boats, under its name.
public struct RouteGroup: Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    /// `#RRGGBB`, or nil.
    public var color: String?
    /// Its operator's name when the list has boats of several, else nil.
    public var `operator`: String?
    public var boats: [Vessel]
}

/// Boats on no route, or on special event service: all of them, or one operator's.
public struct IdleGroup: Sendable, Equatable {
    public var `operator`: String?
    public var boats: [Vessel]
}

public struct LiveOperator: Codable, Sendable, Equatable {
    public var id: String
    public var name: String

    public init(id: String, name: String) {
        self.id = id
        self.name = name
    }
}

public enum LiveBoatsList {
    /// Where the app keeps the rider's view of the Live boats map (centre and height), in its own defaults.
    public static let viewKey = "WBLiveBoatsView"

    /// Boats by route (routes by name), then those on special event service, then the boats on no route: the way
    /// riders look for a boat.
    /// With boats of several operators, each group names its own.
    /// Flow: docs/flows/live-boats.md#group-boats-by-route
    public static func byRoute(
        _ vessels: [Vessel], operators: [LiveOperator] = []
    ) -> (routes: [RouteGroup], events: [IdleGroup], idle: [IdleGroup]) {
        let operatorOf = { (v: Vessel) in operators.count > 1 ? operators.first { $0.id == v.operator }?.name : nil }
        var groups: [String: RouteGroup] = [:]
        var order: [String] = []
        var rest: [Vessel] = []
        for v in vessels {
            guard let r = v.route else {
                rest.append(v)
                continue
            }
            if groups[r.id] == nil {
                groups[r.id] = RouteGroup(id: r.id, name: r.name, color: r.color, operator: operatorOf(v), boats: [])
                order.append(r.id)
            }
            groups[r.id]?.boats.append(v)
        }
        let routes = order.compactMap { groups[$0] }.sorted { $0.name < $1.name }
        // In the operators' order, so the groups keep their places as boats come and go.
        let byOperator = { (vessels: [Vessel]) in
            (operators.map { Optional($0.name) } + [nil]).compactMap { name -> IdleGroup? in
                let boats = vessels.filter { operatorOf($0) == name }
                return boats.isEmpty ? nil : IdleGroup(operator: name, boats: boats)
            }
        }
        return (routes, byOperator(rest.filter { $0.event != nil }), byOperator(rest.filter { $0.event == nil }))
    }
}

/// What a one-route app shows of the live boats: its docks, and the boats at or between them.
public struct LiveBoatsScope: Sendable, Equatable {
    /// The route's terminals, by id.
    public var terminals: Set<String>
    /// The route's own boat, shown wherever it is.
    public var boatName: String?

    public init(terminals: Set<String>, boatName: String? = nil) {
        self.terminals = terminals
        self.boatName = boatName
    }

    public func terminals(_ all: [LiveTerminal]) -> [LiveTerminal] { all.filter { terminals.contains($0.id) } }

    /// The named boat, and any boat sailing between the docks, tied up at one or waiting at one for the route's next sailing.
    /// A boat's name as feeds vary it: any case, with or without `MV`.
    private static func plain(_ name: String) -> String {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return n.hasPrefix("mv ") ? String(n.dropFirst(3)) : n
    }

    public func boats(_ all: [Vessel]) -> [Vessel] {
        all.filter { v in
            if let boatName, Self.plain(v.name) == Self.plain(boatName) { return true }
            if let t = v.trip, let from = t.from, let to = t.to { return terminals.contains(from) && terminals.contains(to) }
            guard let at = v.at, terminals.contains(at) else { return false }
            return v.trip == nil
        }
    }
}

public struct VesselsDoc: Codable, Sendable, Equatable {
    /// `live`, `unavailable` or `off`.
    public var status: String
    public var observedAt: String?
    public var attribution: String?
    /// The operators whose boats are in `vessels`.
    public var operators: [LiveOperator] = []
    public var terminals: [LiveTerminal]
    public var vessels: [Vessel]

    public init(
        status: String, observedAt: String? = nil, attribution: String? = nil, terminals: [LiveTerminal] = [],
        vessels: [Vessel] = []
    ) {
        self.status = status
        self.observedAt = observedAt
        self.attribution = attribution
        self.terminals = terminals
        self.vessels = vessels
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        status = try c.decode(String.self, forKey: .status)
        observedAt = try c.decodeIfPresent(String.self, forKey: .observedAt)
        attribution = try c.decodeIfPresent(String.self, forKey: .attribution)
        operators = try c.decodeIfPresent([LiveOperator].self, forKey: .operators) ?? []
        terminals = try c.decodeIfPresent([LiveTerminal].self, forKey: .terminals) ?? []
        vessels = try c.decodeIfPresent([Vessel].self, forKey: .vessels) ?? []
    }

    public var isLive: Bool { status == "live" }

    /// When its newest position was reported; nil when it gives none.
    public var newest: Date? { observedAt.flatMap(WBTime.parse) }

    /// What stays of a report too old to show: its docks.
    public var cleared: Self {
        var out = self
        (out.status, out.observedAt, out.vessels) = ("unavailable", nil, [])
        return out
    }
}

/// The Live boats status line's counts, in whole seconds.
public enum LivePoll {
    /// Whether the last report may still be shown when no newer one has come: for 2 minutes after it was
    /// `fetchedAt`, and only while its newest position (`observedAt`, nil when it gives none) is 5 minutes old or less.
    /// Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open
    public static func keeps(fetchedAt: Date, observedAt: Date?, now: Date) -> Bool {
        now.timeIntervalSince(fetchedAt) <= 120 && observedAt.map { now.timeIntervalSince($0) <= 300 } ?? true
    }

    /// How old a report is; never negative.
    public static func age(of report: Date, at now: Date) -> Int { max(0, Int(now.timeIntervalSince(report))) }

    /// How many minutes ago a boat was seen; nil while that is under 2 minutes, when its line doesn't say.
    /// Flow: docs/flows/live-boats.md#say-how-old-a-boats-report-is
    public static func minutesSinceSeen(_ v: Vessel, at now: Date) -> Int? {
        guard let seen = WBTime.parse(v.observedAt) else { return nil }
        let age = age(of: seen, at: now)
        return age >= 120 ? age / 60 : nil
    }

    /// How long until the next poll, rounded up; nil once it is due.
    public static func wait(until next: Date?, at now: Date) -> Int? {
        guard let next, next > now else { return nil }
        return Int(next.timeIntervalSince(now).rounded(.up))
    }
}

public enum VesselsClient {
    /// Always asks the network: a position kept by the system's cache could be hours old and still say it is live.
    static func request(base: URL, region: String) -> URLRequest {
        let url = base.appendingPathComponent("v1/regions/\(region)/vessels")
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        return req
    }

    /// One request; nil when the API can't be reached or answers anything but a document.
    /// Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open
    public static func fetch(base: URL, region: String, session: URLSession = .shared) async -> VesselsDoc? {
        guard let (data, response) = try? await session.data(for: request(base: base, region: region)),
            (response as? HTTPURLResponse)?.statusCode == 200
        else { return nil }
        return try? JSONDecoder().decode(VesselsDoc.self, from: data)
    }
}

/// One boat's line under its name, as parts the app words in its own language.
public indirect enum VesselLine: Equatable, Sendable {
    case dockedLeaves(at: String, time: String, to: String)
    case dockedTo(at: String, to: String)
    case arrived(at: String)
    case toVia(to: String, next: String, time: String)
    case toDue(to: String, time: String)
    case to(String)
    case idleAt(String)
    /// Docked with no trip; its terminal's next sailing leaves at `time` for `to`.
    case waiting(at: String, time: String, to: String)
    /// On special event service: at its dock, or lately left it.
    case eventAt(String)
    case eventFrom(String)
    case idle
    /// A line about reaching the next stop, ending with the gate the boat arrives at.
    case atGate(Self, gate: String)

    /// `name` turns a terminal id into its short name; `time` an ISO instant into a clock time.
    /// Flow: docs/flows/live-boats.md#say-what-a-boat-is-doing
    public static func of(_ v: Vessel, name: (String?) -> String?, time: (String?) -> String?) -> Self {
        let t = v.trip
        let to = name(t?.to)
        let at = name(v.at)
        guard let t, let to else {
            if let at, let n = v.nextSailing, let leaves = time(n.scheduledDeparture), let bound = name(n.to) {
                return .waiting(at: at, time: leaves, to: bound)
            }
            if let event = v.event, event.docked { return .eventAt(event.name) }
            return at.map { .idleAt($0) } ?? v.event.map { .eventFrom($0.name) } ?? .idle
        }
        let gated = { (line: Self) -> Self in t.nextStopGate.map { .atGate(line, gate: $0) } ?? line }
        if v.state == "docked", let at, at == to {
            return t.nextStop == v.at ? gated(.arrived(at: at)) : .arrived(at: at)
        }
        if v.state == "docked", let at {
            if at == name(t.from), let leaves = time(t.scheduledDeparture) { return .dockedLeaves(at: at, time: leaves, to: to) }
            return .dockedTo(at: at, to: to)
        }
        let next = name(t.nextStop)
        let due = time(t.nextStopScheduled)
        if let next, next != to, let due { return gated(.toVia(to: to, next: next, time: due)) }
        if let due { return gated(.toDue(to: to, time: due)) }
        return .to(to)
    }
}
