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
    /// Elapsed seconds on a monotonic clock (not the time of day): only how
    /// long ago the overlay was fetched. Injected in tests.
    let uptime: @Sendable () -> TimeInterval

    public init(
        config: Config, store: SnapshotStore, session: URLSession = .shared,
        uptime: @escaping @Sendable () -> TimeInterval = SyncEngine.uptime
    ) {
        self.config = config
        self.store = store
        self.session = session
        self.uptime = uptime
    }

    /// Seconds since this process started using it, on `ContinuousClock`.
    public static let uptime: @Sendable () -> TimeInterval = {
        let origin = ContinuousClock.now
        return {
            let d = origin.duration(to: .now).components
            return TimeInterval(d.seconds) + TimeInterval(d.attoseconds) / 1e18
        }
    }()

    /// When the overlay was last requested (`uptime`).
    private var lastRealtimeFetch: TimeInterval?

    public enum SyncError: Error, Equatable {
        /// A downloaded file doesn't belong to the manifest's version.
        case mismatch(String)
        /// The new version has no day files yet; the old timetable stays.
        case noDays
    }

    /// The refresh in flight: callers that ask meanwhile share its outcome.
    private var running: Task<Outcome, Never>?

    /// Refreshes the manifest, terminals and the day-file window. Safe to call often:
    /// a 304 manifest with a complete window costs one tiny request.
    ///
    /// Same version: missing days are added in place, and the recorded coverage
    /// is the contiguous run of days the cache holds (days installed from the
    /// bundle or downloaded earlier beyond the window stay usable offline).
    /// New version: it is staged beside the live timetable and replaces it in
    /// one switch only once its manifest, catalog and days agree; an
    /// interrupted download leaves the previous timetable in use and is resumed
    /// by the next refresh.
    ///
    /// Calls that overlap (a launch and a scene activation, a wrist raise and
    /// the app's own task) share one refresh: two would download the same
    /// files and write one staging folder at the same time.
    @discardableResult
    public func refresh(now: Date) async -> Outcome {
        if let running { return await running.value }
        let task = Task { await self.performRefresh(now: now) }
        running = task
        let outcome = await task.value
        running = nil
        return outcome
    }

    private func performRefresh(now: Date) async -> Outcome {
        do {
            let st = store.state
            let (manifestData, etag, status) = try await get("/v1/regions/\(config.region)/manifest", etag: st.manifestETag)
            var manifest = store.manifest
            if status == 200, let data = manifestData {
                manifest = try JSONDecoder.wb.decode(Manifest.self, from: data)
            }
            guard let manifest else { throw URLError(.cannotParseResponse) }
            let version = manifest.schedule.version

            // Day files: yesterday (for after-midnight trips) … +windowDays, clipped to coverage.
            let today = WBTime.localDate(now, manifest.timeZone)
            var start = WBTime.addDays(today, -1)
            var end = WBTime.addDays(today, config.windowDays)
            if let c = manifest.schedule.coverage {
                start = max(start, c.start)
                end = min(end, c.end)
            }

            // A store from before staged replacement may mix versions: restage it
            // once (keeping the files of this version it already holds).
            let replace = version != st.scheduleVersion || st.generation == nil || store.terminals == nil
            if replace {
                try await replaceTimetable(
                    manifest: manifest, data: status == 200 ? manifestData : nil, start: start, end: end, today: today)
                store.updateState {
                    if status == 200 { $0.manifestETag = etag }
                    $0.lastSync = now
                    $0.lastSyncError = nil
                }
                return .updated(version: version)
            }

            var d = start
            while d < end {
                if !store.hasDay(d) {
                    guard let data = try await day(d, manifest: manifest) else { break }  // not published (yet)
                    try store.writeRaw(data, to: "days/\(d).json")
                }
                d = WBTime.addDays(d, 1)
            }
            // Same version: the manifest may say something new about realtime.
            if status == 200, let data = manifestData { try store.writeRaw(data, to: "manifest.json") }
            store.prune(keepFrom: start)
            let run = store.contiguousDays(from: start, today: today, limit: manifest.schedule.coverage?.end)
            store.updateState {
                if status == 200 { $0.manifestETag = etag }
                if let run { $0.cached = run }
                $0.lastSync = now
                $0.lastSyncError = nil
            }
            return .unchanged
        } catch {
            store.updateState { $0.lastSyncError = String(describing: error) }
            return .failed(String(describing: error))
        }
    }

    /// Downloads `version`'s catalog and window into a staging folder (resuming
    /// what an interrupted attempt left, and starting from what the live
    /// timetable holds of the same version), then switches readers to it. The
    /// recorded coverage is the contiguous run of staged days from `start`.
    private func replaceTimetable(manifest: Manifest, data manifestData: Data?, start: String, end: String, today: String) async throws {
        let version = manifest.schedule.version
        let staging = try store.stage(version: version)
        store.seed(staging, daysFrom: start)
        if !staging.has("terminals.json") {
            let (t, _, code) = try await get(manifest.links.terminals, etag: nil)
            guard code == 200, let t else { throw URLError(.badServerResponse) }
            let catalog = try JSONDecoder.wb.decode(TerminalCatalog.self, from: t)
            guard catalog.scheduleVersion == version else { throw SyncError.mismatch("terminals") }
            try staging.writeRaw(t, to: "terminals.json")
        }
        var got = start
        while got < end {
            if !staging.hasDay(got) {
                guard let data = try await day(got, manifest: manifest) else { break }  // stop at the first gap: contiguous
                try staging.writeRaw(data, to: "days/\(got).json")
            }
            got = WBTime.addDays(got, 1)
        }
        guard start < got, let run = staging.contiguousDays(from: start, today: today, limit: manifest.schedule.coverage?.end)
        else { throw SyncError.noDays }
        if let manifestData {
            try staging.writeRaw(manifestData, to: "manifest.json")
        } else {
            try staging.write(manifest, to: "manifest.json")
        }
        try store.commit(staging) { $0.cached = run }
    }

    /// One day file of the manifest's version, checked; nil when it isn't published.
    private func day(_ date: String, manifest: Manifest) async throws -> Data? {
        let path = manifest.links.day.replacingOccurrences(of: "{date}", with: date)
        let (data, _, code) = try await get(path, etag: nil)
        guard code == 200, let data else { return nil }
        let file = try JSONDecoder.wb.decode(DayFile.self, from: data)
        guard file.date == date, file.schedule.version == manifest.schedule.version else { throw SyncError.mismatch("day \(date)") }
        return data
    }

    /// Seconds between realtime fetches while someone is looking, from the
    /// manifest on disk: nil when the region has no realtime. Read after each
    /// manifest sync, so a bundled manifest without realtime doesn't stop a
    /// region that has it. At least 15 s, whatever the service says.
    public func realtimePollInterval() -> TimeInterval? {
        guard let rt = store.manifest?.realtime, rt.supported else { return nil }
        return TimeInterval(max(15, rt.pollSeconds ?? 60))
    }

    /// Fetches the realtime overlay (only while someone is looking). True when
    /// a new document was stored.
    @discardableResult
    public func refreshRealtime() async -> Bool {
        guard let manifest = store.manifest, manifest.realtime.supported else { return false }
        guard let (data, etag, status) = try? await get(manifest.links.realtime, etag: store.state.realtimeETag), status == 200,
            let data, (try? JSONDecoder.wb.decode(RealtimeDoc.self, from: data)) != nil
        else { return false }
        try? store.writeRaw(data, to: "realtime.json")
        store.updateState { $0.realtimeETag = etag }
        return true
    }

    /// Polls the realtime overlay at the manifest's interval until the task is
    /// cancelled (the app left the screen) or the region has no realtime.
    /// `onChange` runs after each new document. `sleep` is injected for tests.
    ///
    /// A poll that starts again within one interval of the last request (the
    /// screen came back at once, or polling restarted after a manifest sync)
    /// waits out the rest of the interval instead of asking again at once.
    public func pollRealtime(
        sleep: @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        onChange: @Sendable () async -> Void
    ) async {
        while !Task.isCancelled, let interval = realtimePollInterval() {
            if let last = lastRealtimeFetch, case let wait = interval - (uptime() - last), wait > 0.5 {
                do { try await sleep(wait) } catch { return }
                continue
            }
            lastRealtimeFetch = uptime()
            if await refreshRealtime() { await onChange() }
            do { try await sleep(interval) } catch { return }
        }
    }

    // MARK: Advisories

    /// What one `/alerts` request did to the cache.
    public enum AdvisoryRefresh: Sendable, Equatable {
        /// A 200 with a valid document replaced the list; `live` holds every
        /// `(source, id)` in it (dismissal keys for anything else are dropped).
        case replaced(live: Set<String>)
        /// A 304: the cached list was confirmed.
        case confirmed
        /// Offline, any other status, or an invalid document: the cache is untouched.
        case failed
    }

    /// When `/alerts` was last requested (`uptime`).
    private var lastAdvisoryFetch: TimeInterval?
    /// As a view becomes visible, ask again only if the last try was at least this long ago.
    public static let advisoryMinGap: TimeInterval = 60
    /// While it stays visible.
    public static let advisoryInterval: TimeInterval = 300

    /// Fetches the region's advisories (`manifest.links.alerts`, or
    /// `/v1/regions/{region}/alerts` when the manifest predates it), whether
    /// or not the region has realtime, with `If-None-Match`. A 200 with a
    /// valid document replaces the cached list and sets `fetchedAt = now`; a
    /// 304 sets `fetchedAt = now`; anything else leaves the cache untouched.
    /// The request names no route, terminal or rider.
    @discardableResult
    public func refreshAdvisories(now: Date) async -> AdvisoryRefresh {
        lastAdvisoryFetch = uptime()
        let region = store.manifest?.region ?? config.region
        let path = store.manifest?.links.alerts ?? "/v1/regions/\(region)/alerts"
        let cached = store.advisoryFeed(region: region)
        guard let (data, etag, status) = try? await get(path, etag: cached?.etag) else { return .failed }
        if status == 304, var feed = cached {
            feed.fetchedAt = now
            try? store.writeAdvisoryFeed(feed)
            return .confirmed
        }
        guard status == 200, let data, let alerts = AdvisoryFeed.items(of: data, region: region) else { return .failed }
        do {
            try store.writeAdvisoryFeed(AdvisoryFeed(region: region, alerts: alerts, etag: etag, fetchedAt: now))
        } catch {
            return .failed
        }
        return .replaced(live: Advisories.liveSourceIds(alerts))
    }

    /// Fetches advisories while a view that shows them is visible: at once
    /// when the last try was at least a minute ago (otherwise when the
    /// interval since it is up), then every 5 minutes, until the task is
    /// cancelled. `now` is the injected clock; `onResult` runs after each try.
    public func pollAdvisories(
        now: @Sendable () -> Date,
        sleep: @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        onResult: @Sendable (AdvisoryRefresh) async -> Void
    ) async {
        if let last = lastAdvisoryFetch, case let since = uptime() - last, since < Self.advisoryMinGap {
            do { try await sleep(Self.advisoryInterval - since) } catch { return }
        }
        while !Task.isCancelled {
            let result = await refreshAdvisories(now: now())
            await onResult(result)
            do { try await sleep(Self.advisoryInterval) } catch { return }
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
