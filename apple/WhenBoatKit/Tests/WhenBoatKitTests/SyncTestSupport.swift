import Foundation

@testable import WhenBoatKit

func tempStore() -> SnapshotStore {
    SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-sync-\(UUID().uuidString)"))
}

/// The screenshot's trip: San Francisco to Alameda Seaplane, 15 minutes to the ferry and 5 early.
func demoTripSettings() -> UserSettings {
    var s = UserSettings()
    s.browsing = true
    s.browseRoute = .init(from: "sf-ferry-building", to: "alameda-seaplane")
    s.browseAccessMinutes = 15
    s.browseMarginMinutes = 5
    s.clock = .h12
    return s
}

/// A fake WhenBoat service behind `URLProtocol`: each instance answers on its
/// own `.test` host, so tests run in parallel without sharing routes.
final class FakeService: @unchecked Sendable {
    private static let registry = NSLock()
    nonisolated(unsafe) private static var byHost: [String: FakeService] = [:]

    let host = "svc-\(UUID().uuidString.prefix(8).lowercased()).test"
    var baseURL: URL { URL(string: "http://\(host)")! }
    private let lock = NSLock()
    private var routes: [String: Data] = [:]
    private var failing: @Sendable (String) -> Bool = { _ in false }
    private var onFail: (@Sendable (String) -> Void)?
    private var requests: [String] = []

    init() {
        Self.registry.withLock { Self.byHost[host] = self }
    }

    static func lookup(_ host: String?) -> FakeService? { registry.withLock { host.flatMap { byHost[$0] } } }

    var session: URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubProtocol.self]
        return URLSession(configuration: config)
    }

    var log: [String] { lock.withLock { requests } }

    func serve(_ t: ServiceTimetable) {
        lock.withLock {
            routes = routes.filter { $0.key.hasSuffix("/realtime") }
            routes["/v1/regions/sfbay/manifest"] = t.manifest
            routes[t.terminalsPath] = t.terminals
            for (date, data) in t.days { routes[t.dayPath(date)] = data }
        }
    }

    func serveRealtime(_ data: Data) { lock.withLock { routes["/v1/regions/sfbay/realtime"] = data } }

    func serveAlerts(_ data: Data, at path: String = "/v1/regions/sfbay/alerts") { lock.withLock { routes[path] = data } }

    /// Paths answered with this status (and no body), like a 503 from the service; nil serves the path again.
    private var statuses: [String: (code: Int, retryAfter: Int?)] = [:]
    func answer(_ path: String, status: Int?, retryAfter: Int? = nil) {
        lock.withLock { statuses[path] = status.map { ($0, retryAfter) } }
    }

    /// Requests whose path matches fail like a dropped connection; `onFail`
    /// runs first (the moment of the interruption).
    func fail(when match: @escaping @Sendable (String) -> Bool, onFail: (@Sendable (String) -> Void)? = nil) {
        lock.withLock {
            failing = match
            self.onFail = onFail
        }
    }

    func offline() { fail(when: { _ in true }) }

    struct Reply {
        var status: Int
        var body: Data?
        var etag: String?
        var retryAfter: Int?
    }

    func respond(_ request: URLRequest) -> Reply? {
        let path = request.url?.path ?? ""
        let (fails, hook, body, status) = lock.withLock {
            requests.append(path)
            return (failing(path), onFail, routes[path], statuses[path])
        }
        if fails {
            hook?(path)
            return nil
        }
        if let status { return Reply(status: status.code, retryAfter: status.retryAfter) }
        guard let body else { return Reply(status: 404, body: Data("{}".utf8)) }
        let etag = "\"\(BundledTimetable.sha256(body).prefix(16))\""
        if request.value(forHTTPHeaderField: "If-None-Match") == etag { return Reply(status: 304, etag: etag) }
        return Reply(status: 200, body: body, etag: etag)
    }
}

final class StubProtocol: URLProtocol, @unchecked Sendable {
    override static func canInit(with request: URLRequest) -> Bool { request.url?.host?.hasSuffix(".test") == true }
    override static func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let url = request.url, let service = FakeService.lookup(url.host), let reply = service.respond(request) else {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        var headers = ["Content-Type": "application/json"]
        if let etag = reply.etag { headers["ETag"] = etag }
        if let seconds = reply.retryAfter { headers["Retry-After"] = "\(seconds)" }
        let response = HTTPURLResponse(url: url, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        if let body = reply.body { client?.urlProtocol(self, didLoad: body) }
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

/// One published timetable version as the service serves it.
struct ServiceTimetable {
    var version: String
    var manifest: Data
    var terminals: Data
    var days: [String: Data]

    var terminalsPath: String { "/v1/regions/sfbay/versions/\(version)/terminals" }
    func dayPath(_ date: String) -> String { "/v1/regions/sfbay/versions/\(version)/days/\(date)" }

    static func links(_ v: String) -> Manifest.Links {
        Manifest.Links(
            terminals: "/v1/regions/sfbay/versions/\(v)/terminals", day: "/v1/regions/sfbay/versions/\(v)/days/{date}",
            realtime: "/v1/regions/sfbay/realtime")
    }

    /// The demo pattern as a real (non-synthetic) version, three weeks from
    /// yesterday; `dropping` removes trips by id (a timetable change).
    static func demo(version: String, around now: Date, dropping: Set<String> = []) throws -> Self {
        let today = WBTime.localDate(now, DemoData.zone)
        let coverage = Coverage(start: WBTime.addDays(today, -1), end: WBTime.addDays(today, 20))
        let source = ScheduleInfo.Source(id: "test", name: "Test Ferry", feedVersion: version, url: nil)
        let manifest = Manifest(
            apiVersion: 1, region: "sfbay", name: "San Francisco Bay", timeZone: DemoData.zone,
            schedule: .init(version: version, synthetic: false, coverage: coverage, publishedAt: "2026-12-01T00:00:00Z", source: source),
            realtime: .init(supported: false, status: .none, observedAt: nil, pollSeconds: nil),
            operators: [.init(id: "test", name: "Test Ferry", url: "https://example.test", attribution: "Test")],
            links: links(version))
        let catalog = TerminalCatalog(
            apiVersion: 1, region: "sfbay", scheduleVersion: version, terminals: DemoData.terminals, retired: [])
        var days: [String: Data] = [:]
        var d = coverage.start
        while d < coverage.end {
            var file = DemoData.day(d)
            file.schedule = ScheduleInfo(version: version, synthetic: false, source: source, coverage: coverage)
            file.trips.removeAll { dropping.contains($0.tripId) }
            days[d] = try JSONEncoder.wb.encode(file)
            d = WBTime.addDays(d, 1)
        }
        return Self(
            version: version, manifest: try JSONEncoder.wb.encode(manifest), terminals: try JSONEncoder.wb.encode(catalog), days: days)
    }

    /// The same version with another coverage in its manifest.
    func covering(_ coverage: Coverage?) throws -> Self {
        var manifest = try JSONDecoder.wb.decode(Manifest.self, from: manifest)
        manifest.schedule.coverage = coverage
        var copy = self
        copy.manifest = try JSONEncoder.wb.encode(manifest)
        return copy
    }

    /// The bundled snapshot as the live service would serve the same version,
    /// optionally with realtime turned on in the manifest.
    static func bundled(_ doc: BundledTimetable.Document, realtimeEvery seconds: Int? = nil) throws -> Self {
        var manifest = doc.manifest
        let v = manifest.schedule.version
        manifest.links = links(v)
        if let seconds { manifest.realtime = .init(supported: true, status: .fresh, observedAt: nil, pollSeconds: seconds) }
        var days: [String: Data] = [:]
        for (date, file) in doc.days { days[date] = try JSONEncoder.wb.encode(file) }
        return Self(
            version: v, manifest: try JSONEncoder.wb.encode(manifest), terminals: try JSONEncoder.wb.encode(doc.terminals), days: days)
    }
}

/// A monotonic clock the test moves.
final class FakeUptime: @unchecked Sendable {
    private let lock = NSLock()
    private var value: TimeInterval = 1000
    func advance(_ seconds: TimeInterval) { lock.withLock { value += seconds } }
    var read: @Sendable () -> TimeInterval { { [self] in lock.withLock { value } } }
}

/// Values recorded from `@Sendable` closures.
final class Seen: @unchecked Sendable {
    private let lock = NSLock()
    private var list: [String] = []
    func add(_ v: String) { lock.withLock { list.append(v) } }
    var values: [String] { lock.withLock { list } }
}
