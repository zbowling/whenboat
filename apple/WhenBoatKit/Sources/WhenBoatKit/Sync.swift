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
        /// `changed`: some of it came, so the timetable on the device is another one all the same.
        case failed(String, changed: Bool = false)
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
        // An earlier launch's last refresh failed: this one tries again, as if it had just failed.
        if store.state.lastSyncError != nil {
            failures = 1
            retryAt = uptime() + SyncRetry.first
        }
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
        /// A downloaded file doesn't belong to the manifest's version, or can't be read.
        case mismatch(String)
        /// The new version has no file for today that can be used yet; the old timetable stays.
        case noDays
        /// The service has no file for a day its coverage promises.
        case missingDay(String)
        /// The service can't answer, and may say how many seconds to wait (`Retry-After`).
        case refused(status: Int, retryAfter: Int?)
    }

    /// The refresh in flight: callers that ask meanwhile share its outcome.
    private var running: Task<Outcome, Never>?
    /// Failed refreshes in a row, and when the next try is due (`uptime`): `SyncRetry`.
    private var failures = 0
    private var retryAt: TimeInterval?
    /// Until when (`uptime`) the service asked not to be asked again.
    private var heldUntil: TimeInterval?

    /// Refreshes the manifest, terminals and the day-file window. Safe to call often:
    /// a 304 manifest with a complete window costs one tiny request.
    ///
    /// Same version: missing days are added in place, and the recorded coverage
    /// is the contiguous run of days the cache holds (days installed from the
    /// bundle or downloaded earlier beyond the window stay usable offline).
    /// New version: it is staged beside the live timetable and replaces it in
    /// one switch only once its manifest, catalog and today's file are here.
    /// Until then an interrupted download leaves the previous timetable in use
    /// and is resumed by the next refresh.
    /// A day the coverage promises and the service doesn't have, a file that
    /// can't be used, a dropped connection or a refusal is a failure: the days
    /// that came are used, and the next refresh asks for the rest.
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

    /// Flow: docs/flows/timetable-data.md#sync-the-timetable
    private func performRefresh(now: Date) async -> Outcome {
        var changed = false
        do {
            let st = store.state
            let (manifestData, etag, status) = try await get("/v1/regions/\(config.region)/manifest", etag: st.manifestETag)
            var manifest = store.manifest
            if status == 200, let data = manifestData {
                manifest = try JSONDecoder.wb.decode(Manifest.self, from: data)
            }
            guard status != 404, let manifest else { throw URLError(.cannotParseResponse) }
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
            let result: Download
            if replace {
                result = try await replaceTimetable(
                    manifest: manifest, data: status == 200 ? manifestData : nil, start: start, end: end, today: today)
                store.updateState { if status == 200 { $0.manifestETag = etag } }
                changed = true
            } else {
                result = try await download(
                    manifest, from: start, to: end, today: today, has: store.hasDay, write: { try store.writeRaw($0, to: $1) })
                // Same version: the manifest may say something new about realtime.
                if status == 200, let data = manifestData { try store.writeRaw(data, to: "manifest.json") }
                store.prune(keepFrom: start)
                let run = store.contiguousDays(from: start, today: today, limit: manifest.schedule.coverage?.end)
                store.updateState {
                    if status == 200 { $0.manifestETag = etag }
                    if let run { $0.cached = run }
                }
                changed = status == 200 || store.state.cached != st.cached
            }
            if let stopped = result.stopped { throw stopped }
            switch result.gap {
            case nil: break
            // Without a coverage nothing promised that day: the published days end there.
            case .missingDay where manifest.schedule.coverage == nil: break
            case let gap?: throw gap
            }
            store.updateState {
                $0.lastSync = now
                $0.lastSyncError = nil
            }
            failures = 0
            retryAt = nil
            heldUntil = nil
            return replace ? .updated(version: version) : .unchanged
        } catch {
            store.updateState { $0.lastSyncError = String(describing: error) }
            failures += 1
            retryAt = uptime() + SyncRetry.wait(failures: failures, after: error)
            heldUntil = SyncRetry.hold(after: error).map { uptime() + $0 }
            return .failed(String(describing: error), changed: changed)
        }
    }

    /// Seconds until a failed refresh is due again, 0 once it is; nil when the last one worked.
    var retryWait: TimeInterval? { retryAt.map { max(0, $0 - uptime()) } }

    /// Whether the service's `Retry-After` still runs: opening the app doesn't
    /// ask it again before then; the rider and a new connection do.
    public var held: Bool { heldUntil.map { uptime() < $0 } ?? false }

    /// What kept a download from getting every day it asked for.
    private struct Download {
        /// Why the first day the service doesn't have, or has no usable file for, is missing.
        var gap: SyncError?
        /// The dropped connection or refusal that ended it.
        var stopped: (any Error)?
    }

    /// Downloads the days of `start ..< end` that aren't here, up to the first
    /// one from today on that it can't get. A dropped connection or a refusal
    /// ends it at any day. A file that can't be written throws.
    private func download(
        _ manifest: Manifest, from start: String, to end: String, today: String, has: (String) -> Bool,
        write: (Data, String) throws -> Void
    ) async throws -> Download {
        var result = Download()
        var date = start
        while date < end {
            if !has(date) {
                let file: Result<Data, SyncError>
                do {
                    file = try await day(date, manifest: manifest)
                } catch {
                    result.stopped = error
                    return result
                }
                switch file {
                case .success(let data):
                    try write(data, "days/\(date).json")
                case .failure(let error):
                    result.gap = result.gap ?? error
                    // Days are used as one run, which starts at today when yesterday's is missing.
                    if date >= today { return result }
                }
            }
            date = WBTime.addDays(date, 1)
        }
        return result
    }

    /// Downloads `version`'s catalog and window into a staging folder (resuming
    /// what an interrupted attempt left, and starting from what the live
    /// timetable holds of the same version), then switches readers to it once
    /// today's file is there. The recorded coverage is the contiguous run of
    /// staged days from `start`. Returns what kept the rest of the window from
    /// coming; throws, with nothing switched, when today's file didn't come.
    private func replaceTimetable(
        manifest: Manifest, data manifestData: Data?, start: String, end: String, today: String
    ) async throws -> Download {
        let version = manifest.schedule.version
        let staging = try store.stage(version: version)
        store.seed(staging, daysFrom: start)
        staging.dropUnusableDays(of: manifest)
        if !staging.has("terminals.json") {
            let (t, _, code) = try await get(manifest.links.terminals, etag: nil)
            guard code == 200, let t else { throw URLError(.badServerResponse) }
            let catalog = try JSONDecoder.wb.decode(TerminalCatalog.self, from: t)
            guard catalog.region == manifest.region, catalog.scheduleVersion == version else { throw SyncError.mismatch("terminals") }
            try staging.writeRaw(t, to: "terminals.json")
        }
        let result = try await download(
            manifest, from: start, to: end, today: today, has: staging.hasDay, write: { try staging.writeRaw($0, to: $1) })
        guard end <= today || staging.hasDay(today),
            let run = staging.contiguousDays(from: start, today: today, limit: manifest.schedule.coverage?.end)
        else { throw result.stopped ?? SyncError.noDays }
        if let manifestData {
            try staging.writeRaw(manifestData, to: "manifest.json")
        } else {
            try staging.write(manifest, to: "manifest.json")
        }
        try store.commit(staging) { $0.cached = run }
        return result
    }

    /// One day file of the manifest's version, checked; a failure when the service doesn't have it or it can't be used.
    private func day(_ date: String, manifest: Manifest) async throws -> Result<Data, SyncError> {
        let path = manifest.links.day.replacingOccurrences(of: "{date}", with: date)
        let (data, _, code) = try await get(path, etag: nil)
        guard code == 200, let data else { return .failure(.missingDay(date)) }
        guard DayFile.usable(data, on: date, of: manifest) != nil else { return .failure(.mismatch("day \(date)")) }
        return .success(data)
    }

    /// Seconds between realtime fetches while someone is looking, from the
    /// manifest on disk: nil when the region has no realtime. Read after each
    /// manifest sync, so a bundled manifest without realtime doesn't stop a
    /// region that has it. At least 15 s, whatever the service says.
    /// Flow: docs/flows/timetable-data.md#read-the-realtime-document
    public func realtimePollInterval() -> TimeInterval? {
        guard let manifest = store.manifest, manifest.realtimeLink != nil else { return nil }
        return TimeInterval(max(15, manifest.realtime.pollSeconds ?? 60))
    }

    /// Fetches the realtime overlay (only while someone is looking). True when
    /// a new document was stored.
    /// Flow: docs/flows/timetable-data.md#read-the-realtime-document
    @discardableResult
    public func refreshRealtime() async -> Bool {
        guard let link = store.manifest?.realtimeLink else { return false }
        guard let (data, etag, status) = try? await get(link, etag: store.state.realtimeETag), status == 200,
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
    /// Flow: docs/flows/advisories.md#fetch-while-someone-is-looking
    @discardableResult
    public func refreshAdvisories(now: Date) async -> AdvisoryRefresh {
        lastAdvisoryFetch = uptime()
        let region = store.manifest?.region ?? config.region
        let path = store.manifest?.links.alerts ?? "/v1/regions/\(region)/alerts"
        let cached = store.advisoryFeed(region: region)
        // A list saved before `suspensions` was kept is asked for in full, not confirmed.
        guard let (data, etag, status) = try? await get(path, etag: cached?.suspensions == nil ? nil : cached?.etag) else { return .failed }
        if status == 304, var feed = cached {
            feed.fetchedAt = now
            try? store.writeAdvisoryFeed(feed)
            return .confirmed
        }
        guard status == 200, let data, let feed = AdvisoryFeed.read(data, region: region, etag: etag, fetchedAt: now)
        else { return .failed }
        do {
            try store.writeAdvisoryFeed(feed)
        } catch {
            return .failed
        }
        return .replaced(live: Advisories.liveSourceIds(feed.alerts))
    }

    /// Fetches advisories while a view that shows them is visible: at once
    /// when the last try was at least a minute ago (otherwise when the
    /// interval since it is up), then every 5 minutes, until the task is
    /// cancelled. `now` is the injected clock; `onResult` runs after each try.
    /// Flow: docs/flows/advisories.md#fetch-while-someone-is-looking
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

    /// One GET of `/parking` or `/busy` at the manifest's `link` (`ParkingModel` and `BusyModel` say when).
    public func document(_ link: String, etag: String?) async -> DocumentReply {
        guard let (data, newTag, status) = try? await get(link, etag: etag) else { return .failed }
        switch status {
        case 200: return data.map { .document($0, etag: newTag) } ?? .failed
        case 304: return .confirmed
        case 404: return .gone
        default: return .failed
        }
    }

    private func get(_ path: String, etag: String?) async throws -> (Data?, String?, Int) {
        let link =
            path.hasPrefix("http") ? URL(string: path) : config.baseURL.appendingPathComponent(String(path.drop(while: { $0 == "/" })))
        // Links come from the manifest: a malformed one fails this request only.
        guard let url = link else { throw URLError(.badURL) }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let etag { req.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        let (data, response) = try await session.data(for: req)
        let http = response as? HTTPURLResponse
        let code = http?.statusCode ?? 0
        if code == 304 { return (nil, etag, 304) }
        guard (200..<300).contains(code) || code == 404 else {
            throw SyncError.refused(status: code, retryAfter: http?.value(forHTTPHeaderField: "Retry-After").flatMap(Int.init))
        }
        return (code == 200 ? data : nil, http?.value(forHTTPHeaderField: "ETag"), code)
    }
}
