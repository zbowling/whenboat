import Foundation

// Asks the service how long the way is between a place the rider pinned and a
// terminal (docs/domain/travel-router.md). A question holds the rounded point,
// the terminal and the direction, and nothing about the rider. While there is
// no answer the travel table's minutes stand.

/// The answer for one place, terminal and direction; a mode is nil where the router has no path.
public struct PlaceRoutes: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "PlaceRoutes"
    public var walk: RoutedPaths?
    public var bike: RoutedPaths?
    public var drive: RoutedPaths?

    public init(walk: RoutedPaths?, bike: RoutedPaths?, drive: RoutedPaths?) {
        self.walk = walk; self.bike = bike; self.drive = drive
    }

    enum CodingKeys: String, CodingKey { case walk, bike, drive }

    /// Throws unless every mode is a pair of paths or null.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func paths(_ key: CodingKeys) throws -> RoutedPaths? {
            // `decode`, so a mode that is left out is an error and null isn't.
            guard let p = try c.decode(RoutedPaths?.self, forKey: key) else { return nil }
            for path in [p.quickest, p.slowest] where !(0...1_000_000 ~= path.seconds && 0...10_000_000 ~= path.meters) {
                throw DecodingError.dataCorruptedError(forKey: key, in: c, debugDescription: "out of range")
            }
            return p
        }
        walk = try paths(.walk)
        bike = try paths(.bike)
        drive = try paths(.drive)
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        // `encode`, so a mode with no path is written as null.
        try c.encode(walk, forKey: .walk)
        try c.encode(bike, forKey: .bike)
        try c.encode(drive, forKey: .drive)
    }

    func paths(_ mode: AccessMode) -> RoutedPaths? {
        switch TravelMode(mode) {
        case .walk: walk
        case .bike: bike
        case .drive: drive
        case nil: nil
        }
    }

    /// How a place keeps an answer: by the side of the ferry and the terminal.
    public static func key(_ leg: PlaceLeg, _ terminal: String) -> String { "\(leg.rawValue)|\(terminal)" }
}

/// What the router is asked: a place's point, the terminal and the side of the ferry.
public struct RouteQuestion: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "RouteQuestion"
    public var latE6: Int
    public var lonE6: Int
    public var terminal: String
    public var leg: PlaceLeg

    public init(latE6: Int, lonE6: Int, terminal: String, leg: PlaceLeg) {
        self.latE6 = latE6; self.lonE6 = lonE6; self.terminal = terminal; self.leg = leg
    }

    /// The request's body.
    struct Body: Codable, Hashable, Sendable {
        var terminal: String
        var direction: String
        var point: String
    }

    var body: Body {
        Body(terminal: terminal, direction: leg == .to ? "to" : "from", point: Engine.routerPoint(latE6: latE6, lonE6: lonE6))
    }
}

/// What the service said.
public enum TravelReply: Hashable, Sendable {
    case routes(PlaceRoutes)
    /// A place or a terminal it doesn't cover.
    case refused
    /// No answer now; `seconds` is how long it asked to be left alone.
    case later(seconds: Int?)
}

public enum TravelClient {
    /// The point is in the body, never in the address.
    static func request(base: URL, region: String, _ body: RouteQuestion.Body) -> URLRequest {
        let url = base.appendingPathComponent("v1/regions/\(region)/travel")
        // The router can take 15 seconds to wake.
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.httpShouldHandleCookies = false
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONEncoder().encode(body)
        return req
    }

    static func reply(status: Int, retryAfter: String?, _ data: Data) -> TravelReply {
        switch status {
        case 200: (try? JSONDecoder().decode(PlaceRoutes.self, from: data)).map { .routes($0) } ?? .later(seconds: nil)
        case 400, 404: .refused
        default: .later(seconds: retryAfter.flatMap { Int($0) })
        }
    }

    static func ask(base: URL, region: String, _ body: RouteQuestion.Body, session: URLSession = .shared) async -> TravelReply {
        guard let (data, response) = try? await session.data(for: request(base: base, region: region, body)),
            let http = response as? HTTPURLResponse
        else { return .later(seconds: nil) }
        return reply(status: http.statusCode, retryAfter: http.value(forHTTPHeaderField: "Retry-After"), data)
    }
}

/// One question at a time per place, terminal and direction, and none while the service asked for quiet.
@MainActor
public final class PlaceRouter {
    /// Before asking again after no answer, or a refusal that gives no time.
    static let retry = 60
    static let longestWait = 86_400

    private var asking: [RouteQuestion.Body: Task<PlaceRoutes?, Never>] = [:]
    /// Questions go one after another: the router is slow with several at once.
    private var last: Task<PlaceRoutes?, Never>?
    private var refused: Set<RouteQuestion.Body> = []
    private var quietUntil = Date.distantPast
    private let now: @MainActor () -> Date
    private let send: @Sendable (RouteQuestion.Body) async -> TravelReply

    init(now: @escaping @MainActor () -> Date, send: @escaping @Sendable (RouteQuestion.Body) async -> TravelReply) {
        self.now = now
        self.send = send
    }

    public convenience init(base: URL, region: String, now: @escaping @MainActor () -> Date) {
        self.init(now: now) { await TravelClient.ask(base: base, region: region, $0) }
    }

    /// The answer, or nil: not now, or never. The same question while one is out is one request,
    /// and it outlives the screen that asked it. `still` is read when its turn comes: a question
    /// the rider no longer allows isn't sent.
    /// Flow: docs/flows/arrive-by.md#ask-the-router
    public func ask(_ question: RouteQuestion, still: @escaping @MainActor () -> Bool = { true }) async -> PlaceRoutes? {
        let body = question.body
        if let task = asking[body] { return await task.value }
        guard !refused.contains(body), now() >= quietUntil else { return nil }
        let task = Task<PlaceRoutes?, Never> { [send, last] in
            _ = await last?.value
            // The question before this one may have been told to wait.
            guard now() >= quietUntil, still() else {
                asking[body] = nil
                return nil
            }
            let reply = await send(body)
            return self.took(reply, body)
        }
        asking[body] = task
        last = task
        return await task.value
    }

    private func took(_ reply: TravelReply, _ body: RouteQuestion.Body) -> PlaceRoutes? {
        asking[body] = nil
        switch reply {
        case .routes(let routes): return routes
        case .refused: refused.insert(body)
        case .later(let seconds):
            let wait = seconds.map { min(max($0, 1), Self.longestWait) } ?? Self.retry
            quietUntil = max(quietUntil, now().addingTimeInterval(TimeInterval(wait)))
        }
        return nil
    }
}
