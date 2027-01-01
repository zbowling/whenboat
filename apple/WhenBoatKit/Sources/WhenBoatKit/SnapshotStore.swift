import Foundation

/// The local timetable cache (docs/flows/timetable-data.md). One directory (in
/// the App Group container, so widgets read the exact files the app downloaded)
/// holding the manifest, terminal catalog, a contiguous range of day files and
/// the latest realtime document. Everything the UI shows is computed from these
/// files. The directory is excluded from device and iCloud backups: it is public
/// and re-downloadable (settings and reminders are backed up).
///
/// Layout: `state.json` and `realtime.json` at the top; each timetable
/// version in its own folder, `versions/<generation>/` (`manifest.json`,
/// `terminals.json`, `days/<date>.json`). `state.json` names the active
/// folder, so a new version is written next to the live one (`stage`) and
/// readers, in this process or another (the widgets), switch to it in one
/// atomic write of `state.json` (`commit`). A refresh interrupted before the
/// new version's file for today leaves the previous timetable untouched and
/// usable; one interrupted later switches with the days that came. The day files
/// of one version never change, so a same-version refresh adds days to the
/// active folder in place. A store written before generations existed keeps
/// its files at the top (`generation == nil`) until its first refresh moves
/// them into a generation (keeping the days it holds, see `seed`).
public final class SnapshotStore: @unchecked Sendable {
    // @unchecked Sendable: `memo` and `derived` are only touched under `lock`.
    public struct State: Codable, Hashable, Sendable {
        public var scheduleVersion: String?
        public var manifestETag: String?
        public var realtimeETag: String?
        /// Contiguous downloaded day files `[start, end)`.
        public var cached: Coverage?
        public var lastSync: Date?
        public var lastSyncError: String?
        /// The folder under `versions/` that readers use; nil is the flat
        /// layout of stores written before staged replacement.
        public var generation: String?
        /// The bundled timetable version last installed here. It outlives a
        /// sync that replaces it, so the same bundle isn't installed again.
        public var bundleVersion: String?
        public init() {}
    }

    public let directory: URL
    private let lock = NSLock()
    private var memo: [String: Any] = [:]
    /// Values derived from files that never change under their key (the key
    /// names the generation and range): kept across `invalidate`.
    private var derived: [String: Any] = [:]

    public init(directory: URL) {
        self.directory = directory
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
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
        let directory = base.appendingPathComponent(demo ? "WhenBoatDemo" : "WhenBoat", isDirectory: true)
        // An unsigned Mac build (a local Debug build, CI) is handed the App Group's path but may not
        // write there, and demo mode would die at launch. The synthetic demo timetable is rebuilt at
        // every launch and read by this process only, so it then goes to a temporary directory.
        // Real data never moves: widgets and intents must find it in the group.
        if demo, !isWritable(directory) {
            return SnapshotStore(
                directory: FileManager.default.temporaryDirectory.appendingPathComponent("WhenBoatDemo", isDirectory: true))
        }
        return SnapshotStore(directory: directory)
    }

    /// Whether files can be created in `directory` (it is created if needed).
    static func isWritable(_ directory: URL) -> Bool {
        let fm = FileManager.default
        guard (try? fm.createDirectory(at: directory, withIntermediateDirectories: true)) != nil else { return false }
        let probe = directory.appendingPathComponent(".write-\(UUID().uuidString)")
        guard fm.createFile(atPath: probe.path, contents: Data()) else { return false }
        try? fm.removeItem(at: probe)
        return true
    }

    // MARK: Paths

    static let versionsFolder = "versions"

    /// Files that belong to one timetable version (and so to a generation).
    static func isVersioned(_ name: String) -> Bool {
        name == "manifest.json" || name == "terminals.json" || name.hasPrefix("days/")
    }

    /// `name` relative to the store directory, inside the active generation
    /// when it is a timetable file.
    private func path(_ name: String) -> String {
        guard Self.isVersioned(name), let g = state.generation else { return name }
        return "\(Self.versionsFolder)/\(g)/\(name)"
    }

    // MARK: Reading

    public var state: State { read("state.json") ?? State() }
    public var manifest: Manifest? { read(path("manifest.json")) }
    public var terminals: TerminalCatalog? { read(path("terminals.json")) }
    public var realtime: RealtimeDoc? { read("realtime.json") }

    /// The active timetable's file for `date`. One that can't be used, such as a file with an unreadable time saved
    /// before syncs refused it, is removed: the coverage no longer spans that day, and the app syncs when it next opens.
    /// Flow: docs/flows/timetable-data.md#sync-the-timetable
    public func day(_ date: String) -> DayFile? {
        let file = "days/\(date).json"
        let name = path(file)
        if let cached = lock.withLock({ memo[name] }) as? DayFile { return cached }
        let url = directory.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: url) else { return nil }
        // The manifest beside this file, whichever timetable is in use by now.
        guard let day = DayFile.usable(data, on: date, of: read(name.dropLast(file.count) + "manifest.json")) else {
            try? FileManager.default.removeItem(at: url)
            guard path(file) == name else { return nil }
            updateState {
                $0.lastSync = nil
                guard let c = $0.cached, c.start <= date, date < c.end else { return }
                let start = c.start == date ? WBTime.addDays(date, 1) : c.start
                let end = c.start == date ? c.end : date
                $0.cached = start < end ? Coverage(start: start, end: end) : nil
            }
            return nil
        }
        lock.withLock { memo[name] = day }
        return day
    }

    /// Whether the active timetable has a file for `date` (without decoding it).
    public func hasDay(_ date: String) -> Bool {
        FileManager.default.fileExists(atPath: directory.appendingPathComponent(path("days/\(date).json")).path)
    }

    public var isEmpty: Bool { manifest == nil }

    public func terminal(_ id: String) -> Terminal? { terminals?.terminals.first { $0.id == id } }

    /// The longest run of day files in the active timetable starting at `start`
    /// (or, when that day is missing, at the first present day before `today`),
    /// ending before `limit`. Every file in a generation was checked against
    /// its version when it was written, so presence is enough.
    public func contiguousDays(from start: String, today: String, limit: String?) -> Coverage? {
        Self.contiguousDays(from: start, today: today, limit: limit, has: hasDay)
    }

    static func contiguousDays(from start: String, today: String, limit: String?, has: (String) -> Bool) -> Coverage? {
        var first = start
        while first < today && !has(first) { first = WBTime.addDays(first, 1) }
        // Bounded even without a coverage end: a timetable never holds years of days.
        let cap = limit ?? WBTime.addDays(first, 400)
        var end = first
        while end < cap && has(end) { end = WBTime.addDays(end, 1) }
        return first < end ? Coverage(start: first, end: end) : nil
    }

    /// Builds the board for a pair from local files only. `marked`: with the
    /// boats the operator's alerts call suspended marked. Without marks for
    /// what follows one boat the rider already chose (the Live Activity, the
    /// watch's countdown), which goes on until the boat leaves.
    public func board(
        from: String, to: String, windowStart: String, days: Int, now: Date, marked: Bool = true
    ) -> DepartureBoard? {
        guard let manifest, let a = terminal(from), let b = terminal(to) else { return nil }
        var files: [String: DayFile] = [:]
        for i in 0..<days {
            let d = WBTime.addDays(windowStart, i)
            if let f = day(d) { files[d] = f }
        }
        let st = state  // after the days: reading one may end the coverage
        let start = BoardBuilder.PairTerminal(a), end = BoardBuilder.PairTerminal(b)
        var board = BoardBuilder.build(
            .init(
                region: manifest.region, timeZone: manifest.timeZone, from: start, to: end,
                feedCoverage: manifest.schedule.coverage, operators: manifest.schedule.operators, cached: st.cached, days: files,
                windowStart: windowStart, windowDays: days, realtime: realtime, now: now))
        // No day file in the window: the manifest says whose timetable it is, and whether it is synthetic.
        if files.isEmpty {
            board.schedule = BoardBuilder.schedule(of: manifest, from: start, to: end, coverage: board.schedule.coverage)
        }
        return marked ? board.marked(suspensions(region: manifest.region, now: now)) : board
    }

    // MARK: Writing in place

    /// Writes `value` (timetable files go into the active generation: only
    /// files of the active version belong there).
    public func write<T: Encodable>(_ value: T, to name: String) throws {
        let rel = path(name)
        try Self.write(JSONEncoder.wb.encode(value), to: directory.appendingPathComponent(rel))
        lock.withLock { memo[rel] = value }
    }

    public func writeRaw(_ data: Data, to name: String) throws {
        let rel = path(name)
        try Self.write(data, to: directory.appendingPathComponent(rel))
        lock.withLock { _ = memo.removeValue(forKey: rel) }
    }

    static func write(_ data: Data, to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    public func updateState(_ change: (inout State) -> Void) {
        var s = state
        change(&s)
        try? write(s, to: "state.json")
    }

    /// Drops the active timetable's day files dated before `keepFrom`.
    public func prune(keepFrom: String) {
        removeDays { $0 < keepFrom }
    }

    /// Drops the active timetable's day files dated `from` or later.
    public func removeDays(from: String) {
        removeDays { $0 >= from }
    }

    private func removeDays(where match: (String) -> Bool) {
        let folder = path("days/x.json").dropLast("x.json".count)
        let dir = directory.appendingPathComponent(String(folder))
        for name in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        where name.hasSuffix(".json") && match(String(name.dropLast(5))) {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            lock.withLock { _ = memo.removeValue(forKey: "\(folder)\(name)") }
        }
    }

    /// Drops the realtime overlay (it belongs to the timetable it was fetched for).
    public func removeRealtime() {
        try? FileManager.default.removeItem(at: directory.appendingPathComponent("realtime.json"))
        lock.withLock { _ = memo.removeValue(forKey: "realtime.json") }
    }

    public func removeAll() {
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        Self.excludeFromBackup(directory)
        lock.withLock {
            memo.removeAll()
            derived.removeAll()
        }
    }

    // MARK: Staged replacement

    /// A timetable version being written beside the live one. Nothing reads it
    /// until `commit`. Its folder is named after the version, so an interrupted
    /// download is resumed by the next attempt for the same version (day files
    /// of a version never change).
    public final class Staging: Sendable {
        public let version: String
        public let directory: URL

        init(version: String, directory: URL) {
            self.version = version
            self.directory = directory
        }

        public func write<T: Encodable>(_ value: T, to name: String) throws {
            try SnapshotStore.write(JSONEncoder.wb.encode(value), to: directory.appendingPathComponent(name))
        }

        public func writeRaw(_ data: Data, to name: String) throws {
            try SnapshotStore.write(data, to: directory.appendingPathComponent(name))
        }

        public func has(_ name: String) -> Bool {
            FileManager.default.fileExists(atPath: directory.appendingPathComponent(name).path)
        }

        public func hasDay(_ date: String) -> Bool { has("days/\(date).json") }

        /// The run of staged days from `start` (see `SnapshotStore.contiguousDays`).
        public func contiguousDays(from start: String, today: String, limit: String?) -> Coverage? {
            SnapshotStore.contiguousDays(from: start, today: today, limit: limit, has: hasDay)
        }

        /// Removes the days that can't be used, such as ones an earlier build left behind unchecked.
        func dropUnusableDays(of manifest: Manifest) {
            let days = directory.appendingPathComponent("days")
            for name in (try? FileManager.default.contentsOfDirectory(atPath: days.path)) ?? [] where name.hasSuffix(".json") {
                let data = try? Data(contentsOf: days.appendingPathComponent(name))
                if data.flatMap({ DayFile.usable($0, on: String(name.dropLast(5)), of: manifest) }) == nil { remove("days/\(name)") }
            }
        }

        /// Removes a file that no longer belongs (a day that failed a check).
        public func remove(_ name: String) {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
    }

    static func safeName(_ version: String) -> String {
        let allowed = Set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.")
        let name = String(version.map { allowed.contains($0) ? $0 : "_" }.prefix(80))
        return name.isEmpty ? "_" : name
    }

    /// Opens (or resumes) the staging folder for `version`.
    public func stage(version: String) throws -> Staging {
        let url = directory.appendingPathComponent("\(Self.versionsFolder)/\(Self.safeName(version)).staging", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return Staging(version: version, directory: url)
    }

    /// Restaging the version already in use keeps what the live timetable
    /// holds of it: its catalog and its days from `start` on are linked into
    /// `staging` (hard links: day files never change, and every write replaces
    /// a file rather than editing it), so only missing days are downloaded and
    /// installed days beyond the download window stay usable offline. That is
    /// the one-time move of a store from before generations (the flat layout),
    /// and a live generation that lost its catalog. Flat files are checked one
    /// by one, since an interrupted refresh from before staged replacement may
    /// have mixed versions there; a generation's files were checked when written.
    public func seed(_ staging: Staging, daysFrom start: String) {
        let st = state
        let base: URL
        if let g = st.generation {
            guard st.scheduleVersion == staging.version else { return }
            base = directory.appendingPathComponent("\(Self.versionsFolder)/\(g)", isDirectory: true)
        } else {
            base = directory
        }
        let checked = st.generation == nil
        let fm = FileManager.default
        func take(_ name: String, if belongs: (Data) -> Bool) {
            guard !staging.has(name) else { return }
            let source = base.appendingPathComponent(name)
            if checked {
                guard let data = try? Data(contentsOf: source), belongs(data) else { return }
            }
            let target = staging.directory.appendingPathComponent(name)
            try? fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            if (try? fm.linkItem(at: source, to: target)) == nil { try? fm.copyItem(at: source, to: target) }
        }
        let version = staging.version
        take("terminals.json") { (try? JSONDecoder.wb.decode(TerminalCatalog.self, from: $0))?.scheduleVersion == version }
        for name in (try? fm.contentsOfDirectory(atPath: base.appendingPathComponent("days").path)) ?? []
        where name.hasSuffix(".json") && String(name.dropLast(5)) >= start {
            let date = String(name.dropLast(5))
            take("days/\(name)") { data in Self.dayHeader(data).map { $0.date == date && $0.version == version } ?? false }
        }
    }

    /// A day file's date and schedule version, read without parsing its trips.
    static func dayHeader(_ data: Data) -> (date: String, version: String)? {
        guard let members = try? JSONMembers.scan(data, data.startIndex..<data.endIndex),
            let date = members.first(where: { $0.key == "date" })?.value,
            let schedule = members.first(where: { $0.key == "schedule" })?.value,
            let d = try? JSONDecoder().decode(String.self, from: data[date]),
            let info = try? JSONDecoder.wb.decode(ScheduleInfo.self, from: data[schedule])
        else { return nil }
        return (d, info.version)
    }

    public enum StagingError: Error, Equatable {
        /// The staged manifest, catalog and day files don't agree.
        case incomplete(String)
    }

    /// Makes the staged timetable the live one, in one atomic write of
    /// `state.json`. It must hold a manifest and catalog of its version and
    /// at least one day; otherwise nothing changes and it throws. `change`
    /// sets the rest of the state (coverage, ETag, sync time) in the same write.
    /// Older generations are removed, except the one just replaced, which a
    /// reader in another process may still be reading.
    public func commit(_ staging: Staging, _ change: (inout State) -> Void) throws {
        let dec = JSONDecoder.wb
        guard let m = try? dec.decode(Manifest.self, from: Data(contentsOf: staging.directory.appendingPathComponent("manifest.json"))),
            m.schedule.version == staging.version
        else { throw StagingError.incomplete("manifest") }
        guard
            let t = try? dec.decode(
                TerminalCatalog.self, from: Data(contentsOf: staging.directory.appendingPathComponent("terminals.json"))),
            t.scheduleVersion == staging.version
        else { throw StagingError.incomplete("terminals") }
        let days = (try? FileManager.default.contentsOfDirectory(atPath: staging.directory.appendingPathComponent("days").path)) ?? []
        guard days.contains(where: { $0.hasSuffix(".json") }) else { throw StagingError.incomplete("days") }

        // A unique name: the live generation may hold the same version (demo data).
        let generation = "\(Self.safeName(staging.version))-\(UUID().uuidString.prefix(8).lowercased())"
        let versions = directory.appendingPathComponent(Self.versionsFolder, isDirectory: true)
        try FileManager.default.moveItem(at: staging.directory, to: versions.appendingPathComponent(generation, isDirectory: true))

        let previous = state.generation
        var s = state
        change(&s)
        s.scheduleVersion = staging.version
        s.generation = generation
        try write(s, to: "state.json")
        lock.withLock { memo = memo.filter { !Self.isVersioned($0.key) && !$0.key.hasPrefix("\(Self.versionsFolder)/") } }
        lock.withLock { memo["state.json"] = s }
        removeGenerations(keeping: [generation, previous].compactMap { $0 }, keepFlat: previous == nil)
    }

    /// Removes generation folders (and stale staging folders) not in `keep`,
    /// and the flat pre-generation files unless `keepFlat`.
    private func removeGenerations(keeping keep: [String], keepFlat: Bool) {
        let fm = FileManager.default
        let versions = directory.appendingPathComponent(Self.versionsFolder, isDirectory: true)
        for name in (try? fm.contentsOfDirectory(atPath: versions.path)) ?? [] where !keep.contains(name) {
            try? fm.removeItem(at: versions.appendingPathComponent(name))
        }
        guard !keepFlat else { return }
        for name in ["manifest.json", "terminals.json", "days"] {
            try? fm.removeItem(at: directory.appendingPathComponent(name))
        }
    }

    /// The dates of the live timetable's day files, in order.
    func dayDates() -> [String] {
        let dir = directory.appendingPathComponent(String(path("days/x.json").dropLast("/x.json".count)))
        return ((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [])
            .filter { $0.hasSuffix(".json") }.map { String($0.dropLast(5)) }.sorted()
    }

    /// A day file's path relative to the store directory.
    func dayPath(_ date: String) -> String { path("days/\(date).json") }

    func memoized<T>(_ key: String) -> T? { lock.withLock { derived[key] as? T } }
    func memoize(_ key: String, _ value: Any) { lock.withLock { derived[key] = value } }

    /// Removes a file or folder at the top of the store (not a timetable file).
    func remove(_ name: String) {
        try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        lock.withLock { memo = memo.filter { !$0.key.hasPrefix(name) } }
    }

    func read<T: Decodable>(_ name: String) -> T? {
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
