import Foundation

/// The local timetable cache. One directory (in the App Group container, so
/// widgets read the exact files the app downloaded) holding the manifest,
/// terminal catalog, a contiguous range of day files and the latest realtime
/// document. Everything the UI shows is computed from these files. The
/// directory is excluded from device and iCloud backups: it is public and
/// re-downloadable (settings, commutes and reminders are backed up).
public final class SnapshotStore: @unchecked Sendable {
    public struct State: Codable, Hashable, Sendable {
        public var scheduleVersion: String?
        public var manifestETag: String?
        public var realtimeETag: String?
        /// Contiguous downloaded day files `[start, end)`.
        public var cached: Coverage?
        public var lastSync: Date?
        public var lastSyncError: String?
        public init() {}
    }

    public let directory: URL
    private let lock = NSLock()
    private var memo: [String: Any] = [:]

    public init(directory: URL) {
        self.directory = directory
        try? FileManager.default.createDirectory(at: directory.appendingPathComponent("days"), withIntermediateDirectories: true)
        Self.excludeFromBackup(directory)
    }

    /// Keeps the timetable cache out of backups (it is re-downloaded on restore).
    static func excludeFromBackup(_ url: URL) {
        var target = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? target.setResourceValues(values)
    }

    /// Whether the cache directory is excluded from backups (it always should be).
    public var isExcludedFromBackup: Bool {
        var url = directory
        url.removeAllCachedResourceValues()
        return (try? url.resourceValues(forKeys: [.isExcludedFromBackupKey]))?.isExcludedFromBackup ?? false
    }

    /// The shared store. `appGroup` nil (tests, previews) uses Application Support.
    public static func shared(appGroup: String?, demo: Bool = false) -> SnapshotStore {
        let base =
            appGroup.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        // Demo data never shares a directory with real data.
        return SnapshotStore(directory: base.appendingPathComponent(demo ? "WhenBoatDemo" : "WhenBoat", isDirectory: true))
    }

    // MARK: Reading

    public var state: State { read("state.json") ?? State() }
    public var manifest: Manifest? { read("manifest.json") }
    public var terminals: TerminalCatalog? { read("terminals.json") }
    public var realtime: RealtimeDoc? { read("realtime.json") }
    public func day(_ date: String) -> DayFile? { read("days/\(date).json") }

    public var isEmpty: Bool { manifest == nil }

    public func terminal(_ id: String) -> Terminal? { terminals?.terminals.first { $0.id == id } }

    /// Builds the board for a pair from local files only.
    public func board(from: String, to: String, windowStart: String, days: Int, now: Date) -> DepartureBoard? {
        guard let manifest, let a = terminal(from), let b = terminal(to) else { return nil }
        let st = state
        var files: [String: DayFile] = [:]
        for i in 0..<days {
            let d = WBTime.addDays(windowStart, i)
            if let f = day(d) { files[d] = f }
        }
        return BoardBuilder.build(
            .init(
                region: manifest.region, timeZone: manifest.timeZone, from: a.ref, to: b.ref,
                feedCoverage: manifest.schedule.coverage, cached: st.cached, days: files,
                windowStart: windowStart, windowDays: days, realtime: realtime, now: now))
    }

    // MARK: Writing

    public func write<T: Encodable>(_ value: T, to name: String) throws {
        let url = directory.appendingPathComponent(name)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder.wb.encode(value).write(to: url, options: .atomic)
        lock.withLock { memo[name] = value }
    }

    public func writeRaw(_ data: Data, to name: String) throws {
        let url = directory.appendingPathComponent(name)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
        lock.withLock { _ = memo.removeValue(forKey: name) }
    }

    public func updateState(_ change: (inout State) -> Void) {
        var s = state
        change(&s)
        try? write(s, to: "state.json")
    }

    /// Drops day files dated before `keepFrom`. Files from another timetable
    /// version are removed by `removeDays(from:)` during sync.
    public func prune(keepFrom: String) {
        let dir = directory.appendingPathComponent("days")
        for name in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] where name < "\(keepFrom).json" {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            lock.withLock { _ = memo.removeValue(forKey: "days/\(name)") }
        }
    }

    /// Drops day files dated `from` or later (a superseded version past a gap).
    public func removeDays(from: String) {
        let dir = directory.appendingPathComponent("days")
        for name in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] where name >= "\(from).json" {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            lock.withLock { _ = memo.removeValue(forKey: "days/\(name)") }
        }
    }

    public func removeAll() {
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory.appendingPathComponent("days"), withIntermediateDirectories: true)
        Self.excludeFromBackup(directory)
        lock.withLock { memo.removeAll() }
    }

    private func read<T: Decodable>(_ name: String) -> T? {
        if let cached = lock.withLock({ memo[name] }) as? T { return cached }
        guard let data = try? Data(contentsOf: directory.appendingPathComponent(name)),
            let value = try? JSONDecoder.wb.decode(T.self, from: data)
        else { return nil }
        lock.withLock { memo[name] = value }
        return value
    }

    /// Forget in-memory copies (another process — the app or a widget — may have written).
    public func invalidate() { lock.withLock { memo.removeAll() } }
}
