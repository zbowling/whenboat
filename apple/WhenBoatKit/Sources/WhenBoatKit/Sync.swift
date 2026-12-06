import Foundation

/// Downloads data. Never computes answers. Polite: conditional requests,
/// versioned immutable day files, realtime only on request.
public actor SyncEngine {
    public struct Config: Sendable {
        public var baseURL: URL
        public var region: String
        public var windowDays: Int
        public init(baseURL: URL, region: String = "sfbay", windowDays: Int = 14) {
            self.baseURL = baseURL; self.region = region; self.windowDays = windowDays
        }
    }

    public enum Outcome: Sendable, Equatable {
        case unchanged
        case updated(version: String)
        case failed(String)
    }

    let config: Config
    let store: SnapshotStore
    let session: URLSession

    public init(config: Config, store: SnapshotStore, session: URLSession = .shared) {
        self.config = config
        self.store = store
        self.session = session
    }

    /// Refreshes the manifest, terminals and the day-file window. Safe to call often:
    /// a 304 manifest with a complete window costs one tiny request.
    @discardableResult
    public func refresh(now: Date) async -> Outcome {
        do {
            let (manifestData, etag, status) = try await get("/v1/regions/\(config.region)/manifest", etag: store.state.manifestETag)
            var manifest = store.manifest
            if status == 200, let data = manifestData {
                manifest = try JSONDecoder.wb.decode(Manifest.self, from: data)
            }
            guard let manifest else { throw URLError(.cannotParseResponse) }
            let versionChanged = manifest.schedule.version != store.state.scheduleVersion

            if versionChanged || store.terminals == nil {
                let (t, _, _) = try await get(manifest.links.terminals, etag: nil)
                if let t { try store.writeRaw(t, to: "terminals.json") }
            }

            // Day files: yesterday (for after-midnight trips) … +windowDays, clipped to coverage.
            let today = WBTime.localDate(now, manifest.timeZone)
            var start = WBTime.addDays(today, -1)
            var end = WBTime.addDays(today, config.windowDays)
            if let c = manifest.schedule.coverage {
                start = max(start, c.start)
                end = min(end, c.end)
            }
            var got = start
            var d = start
            while d < end {
                if versionChanged || store.day(d) == nil {
                    let path = manifest.links.day.replacingOccurrences(of: "{date}", with: d)
                    let (data, _, code) = try await get(path, etag: nil)
                    guard code == 200, let data else { break }  // stop at the first gap: the cache stays contiguous
                    try store.writeRaw(data, to: "days/\(d).json")
                }
                d = WBTime.addDays(d, 1)
                got = d
            }
            // After a version change, files past the first gap still hold the old
            // timetable: drop them so they are re-downloaded, never counted as cached.
            if versionChanged { store.removeDays(from: got) }
            if status == 200, let data = manifestData { try store.writeRaw(data, to: "manifest.json") }
            store.prune(keepFrom: WBTime.addDays(today, -1))
            store.updateState {
                $0.scheduleVersion = manifest.schedule.version
                if status == 200 { $0.manifestETag = etag }
                $0.cached = start < got ? Coverage(start: start, end: got) : (versionChanged ? nil : $0.cached)
                $0.lastSync = now
                $0.lastSyncError = nil
            }
            return versionChanged ? .updated(version: manifest.schedule.version) : .unchanged
        } catch {
            store.updateState { $0.lastSyncError = String(describing: error) }
            return .failed(String(describing: error))
        }
    }

    /// Fetches the realtime overlay (only while someone is looking).
    public func refreshRealtime() async {
        guard let manifest = store.manifest, manifest.realtime.supported else { return }
        if let (data, etag, status) = try? await get(manifest.links.realtime, etag: store.state.realtimeETag), status == 200, let data {
            try? store.writeRaw(data, to: "realtime.json")
            store.updateState { $0.realtimeETag = etag }
        }
    }

    private func get(_ path: String, etag: String?) async throws -> (Data?, String?, Int) {
        let url =
            path.hasPrefix("http") ? URL(string: path)! : config.baseURL.appendingPathComponent(String(path.drop(while: { $0 == "/" })))
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let etag { req.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        let (data, response) = try await session.data(for: req)
        let http = response as? HTTPURLResponse
        let code = http?.statusCode ?? 0
        if code == 304 { return (nil, etag, 304) }
        guard (200..<300).contains(code) || code == 404 else { throw URLError(.badServerResponse) }
        return (code == 200 ? data : nil, http?.value(forHTTPHeaderField: "ETag"), code)
    }
}

/// Anonymous route counts: at most one event per terminal pair per day, no identifiers.
public actor Telemetry {
    let baseURL: URL
    let platform: String
    let appVersion: String
    let defaults: UserDefaults
    let session: URLSession

    /// `suiteName` selects where the once-a-day markers live (nil = standard defaults).
    public init(baseURL: URL, platform: String, appVersion: String, suiteName: String? = nil, session: URLSession = .shared) {
        self.baseURL = baseURL; self.platform = platform; self.appVersion = appVersion
        self.defaults = suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        self.session = session
    }

    /// Prefix of the once-a-day markers (`<prefix><region>.<from>.<to>` = date). Reset removes them.
    public static let markerPrefix = "whenboat.telemetry.sent."

    public func routeUsed(region: String, from: String, to: String, source: String, today: String, enabled: Bool) async {
        guard enabled else { return }
        let key = "\(Self.markerPrefix)\(region).\(from).\(to)"
        guard defaults.string(forKey: key) != today else { return }
        defaults.set(today, forKey: key)
        let body: [String: Any] = [
            "schema": 1, "platform": platform, "appVersion": appVersion,
            "events": [["type": "route", "region": region, "from": from, "to": to, "source": source]],
        ]
        var req = URLRequest(url: baseURL.appendingPathComponent("v1/telemetry"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        _ = try? await session.data(for: req)
    }
}
