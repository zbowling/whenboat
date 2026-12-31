import CryptoKit
import Foundation

/// The real timetable snapshot every app ships, so it answers before it has
/// ever reached the service (built by service/tools/bundle-snapshot.ts).
///
/// `{region}-snapshot.deflate` is raw DEFLATE (RFC 1951, no zlib or gzip
/// header) of UTF-8 JSON `{apiVersion, region, generatedAt, manifest,
/// terminals, days}`; `days` maps every date from the build's yesterday to the
/// end of verified coverage onto the published DayFile. `{region}-snapshot.json`
/// is the small sidecar (version, coverage, sha256) read without decompressing.
public enum BundledTimetable {
    public static let apiVersion = 1

    public struct Sidecar: Codable, Hashable, Sendable {
        public struct Bytes: Codable, Hashable, Sendable {
            /// Not called by the app: the size of the .deflate file, which a test checks.
            public var compressed: Int
            public var raw: Int
        }
        public var apiVersion: Int
        public var region: String
        public var file: String
        public var version: String
        public var feedVersion: String?
        /// Dates held in the bundle, end exclusive.
        public var coverage: Coverage
        public var days: Int
        /// SHA-256 of the .deflate file.
        public var sha256: String
        public var bytes: Bytes
        public var generatedAt: String
    }

    /// The decoded snapshot. `days` holds the days asked for (all of them by
    /// default); `dates` lists every date the snapshot carries.
    public struct Document: Sendable {
        public var apiVersion: Int
        public var region: String
        public var generatedAt: String
        public var manifest: Manifest
        public var terminals: TerminalCatalog
        public var days: [String: DayFile]
        /// Every date in the snapshot, sorted, including ones not decoded.
        public var dates: [String]
    }

    /// Everything but the days, decoded from the document's own bytes.
    struct Head: Decodable {
        var apiVersion: Int
        var region: String
        var generatedAt: String
        var manifest: Manifest
        var terminals: TerminalCatalog
    }

    /// Which days to decode: from `from` (default: yesterday in terminal time),
    /// at most `maxDays`. An expired snapshot still yields its last day, so the
    /// engine can say `Timetable expired`.
    public struct Selection: Sendable {
        public var now: Date
        public var maxDays: Int?

        public init(now: Date, maxDays: Int? = nil) {
            self.now = now
            self.maxDays = maxDays
        }

        public func range(zone: String, dates: [String]) -> Range<String>? {
            guard let first = dates.first, let last = dates.last else { return nil }
            let bundleEnd = WBTime.addDays(last, 1)
            let start = max(first, WBTime.addDays(WBTime.localDate(now, zone), -1))
            guard start < bundleEnd else { return last..<bundleEnd }
            var end = bundleEnd
            if let maxDays { end = min(end, WBTime.addDays(start, max(1, maxDays))) }
            return start..<end
        }
    }

    public enum Outcome: Equatable, Sendable {
        case installed(version: String)
        /// Same version as the cache: bundled days the cache lacked were added.
        case extended(version: String, through: String)
        case skipped(String)
        case failed(String)
    }

    public enum Failure: Error, Equatable {
        case checksum
        case format(String)
    }

    /// The bundled files for `region`, when the bundle has them. An app
    /// extension (the widgets, an App Intent run by them) doesn't carry the
    /// snapshot itself; it reads the one in its containing app.
    public static func resources(in bundle: Bundle, region: String = "sfbay") -> (data: URL, sidecar: URL)? {
        for b in [bundle] + [containingApp(of: bundle)].compactMap({ $0 }) {
            if let data = b.url(forResource: "\(region)-snapshot", withExtension: "deflate"),
                let sidecar = b.url(forResource: "\(region)-snapshot", withExtension: "json")
            {
                return (data, sidecar)
            }
        }
        return nil
    }

    /// `WhenBoat.app` for an extension at `WhenBoat.app/PlugIns/X.appex` (iOS)
    /// or `WhenBoat.app/Contents/PlugIns/X.appex` (macOS); nil for an app.
    static func containingApp(of bundle: Bundle) -> Bundle? {
        let url = bundle.bundleURL
        guard url.pathExtension == "appex" else { return nil }
        var app = url.deletingLastPathComponent().deletingLastPathComponent()
        if app.lastPathComponent == "Contents" { app = app.deletingLastPathComponent() }
        return app.pathExtension == "app" ? Bundle(url: app) : nil
    }

    /// Raw DEFLATE → the document. `NSData`'s `.zlib` algorithm is raw DEFLATE.
    /// `selection` limits the days decoded (nil decodes all of them). Only
    /// the parts used are parsed: the snapshot is months of days, and a widget
    /// extension or the watch that keeps ten of them can't afford a parse of
    /// the whole document (about 40 MB at the time of writing).
    public static func decode(_ deflated: Data, selection: Selection? = nil) throws -> Document {
        let raw = try (deflated as NSData).decompressed(using: .zlib) as Data
        let top = try JSONMembers.scan(raw, raw.startIndex..<raw.endIndex)
        func member(_ key: String) throws -> Range<Int> {
            guard let r = top.first(where: { $0.key == key })?.value else { throw Failure.format("no \(key)") }
            return r
        }
        var head = Data("{".utf8)
        for (i, key) in ["apiVersion", "region", "generatedAt", "manifest", "terminals"].enumerated() {
            head += Data("\(i == 0 ? "" : ",")\"\(key)\":".utf8) + raw[try member(key)]
        }
        head += Data("}".utf8)
        let decoder = JSONDecoder.wb
        let h = try decoder.decode(Head.self, from: head)
        let all = try JSONMembers.scan(raw, try member("days"))
        let dates = all.map(\.key).sorted()
        let range = selection?.range(zone: h.manifest.timeZone, dates: dates)
        var days: [String: DayFile] = [:]
        for (date, value) in all where range.map({ $0.contains(date) }) ?? true {
            days[date] = try decoder.decode(DayFile.self, from: raw[value])
        }
        let doc = Document(
            apiVersion: h.apiVersion, region: h.region, generatedAt: h.generatedAt, manifest: h.manifest, terminals: h.terminals,
            days: days, dates: dates)
        guard doc.apiVersion == apiVersion else { throw Failure.format("apiVersion \(doc.apiVersion)") }
        guard doc.terminals.scheduleVersion == doc.manifest.schedule.version else { throw Failure.format("terminals version") }
        return doc
    }

    public static func sha256(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// Why the bundle should not replace what is cached, or nil to install it.
    /// It installs when the cache is empty, or when the bundle holds a different,
    /// newer schedule version (built after the cached one was published) whose
    /// days still cover today. `installedBundle` is the bundle version this
    /// store installed earlier: when the cache now holds another version, a
    /// sync replaced it, and the service is authoritative (a rollback, or
    /// ingest that lags the app), so that bundle never goes back over it.
    public static func skipReason(sidecar: Sidecar, cached: Manifest?, installedBundle: String? = nil, now: Date) -> String? {
        guard let cached else { return nil }
        if cached.region != sidecar.region { return "cache is for \(cached.region)" }
        if cached.schedule.version == sidecar.version { return "cache already has \(sidecar.version)" }
        if cached.schedule.synthetic { return nil }
        if installedBundle == sidecar.version { return "the service replaced \(sidecar.version)" }
        let newer: Bool
        if let built = WBTime.parse(sidecar.generatedAt), let published = cached.schedule.publishedAt.flatMap(WBTime.parse) {
            newer = built > published
        } else {
            newer = sidecar.coverage.end > (cached.schedule.coverage?.end ?? "")
        }
        guard newer else { return "cache is newer than the bundle" }
        let today = WBTime.localDate(now, cached.timeZone)
        guard sidecar.coverage.start <= today, today < sidecar.coverage.end else { return "bundle does not cover \(today)" }
        return nil
    }

    /// On launch: installs the bundled snapshot into `store` when the cache is
    /// empty, or when the bundle is newer than the cache, covers today and
    /// isn't one the service already replaced here.
    /// `maxDays` limits the days written (from yesterday); nil writes them all.
    @discardableResult
    public static func installIfNeeded(
        into store: SnapshotStore, from bundle: Bundle, region: String = "sfbay", now: Date, maxDays: Int? = nil
    ) -> Outcome {
        guard let urls = resources(in: bundle, region: region) else { return .skipped("no bundled timetable") }
        return installIfNeeded(into: store, data: urls.data, sidecar: urls.sidecar, region: region, now: now, maxDays: maxDays)
    }

    /// `installIfNeeded(into:from:)` with explicit file locations.
    /// Flow: docs/flows/timetable-data.md#start-from-the-bundled-copy
    @discardableResult
    public static func installIfNeeded(
        into store: SnapshotStore, data dataURL: URL, sidecar sidecarURL: URL, region: String = "sfbay", now: Date, maxDays: Int? = nil
    ) -> Outcome {
        do {
            let sidecar = try JSONDecoder.wb.decode(Sidecar.self, from: Data(contentsOf: sidecarURL))
            guard sidecar.apiVersion == apiVersion, sidecar.region == region else { return .skipped("unsupported bundle") }
            let cached = store.manifest
            let sameVersion = cached?.region == region && cached?.schedule.version == sidecar.version
            if sameVersion, let reason = extendReason(sidecar: sidecar, store: store, now: now, maxDays: maxDays) {
                return .skipped(reason)
            }
            if !sameVersion,
                let reason = skipReason(sidecar: sidecar, cached: cached, installedBundle: store.state.bundleVersion, now: now)
            {
                return .skipped(reason)
            }
            let doc = try load(dataURL, sidecar: sidecar, region: region, selection: Selection(now: now, maxDays: maxDays))
            if sameVersion {
                let through = try extend(store, with: doc, now: now)
                return .extended(version: doc.manifest.schedule.version, through: through)
            }
            try install(doc, into: store, now: now, maxDays: maxDays)
            return .installed(version: doc.manifest.schedule.version)
        } catch {
            return .failed(String(describing: error))
        }
    }

    /// Reset: back to the timetable the app ships with, whatever the cache
    /// holds (a newer downloaded version included). It is staged and switched
    /// in one step like any install, so a widget or App Intent reading
    /// meanwhile never finds an empty store (nor starts its own install into
    /// it). The realtime overlay goes with the timetable it was fetched for,
    /// and the sync markers start over, so the app checks the service next.
    @discardableResult
    public static func reinstall(into store: SnapshotStore, from bundle: Bundle, region: String = "sfbay", now: Date) -> Outcome {
        guard let urls = resources(in: bundle, region: region) else { return .skipped("no bundled timetable") }
        return reinstall(into: store, data: urls.data, sidecar: urls.sidecar, region: region, now: now)
    }

    /// `reinstall(into:from:)` with explicit file locations.
    @discardableResult
    public static func reinstall(
        into store: SnapshotStore, data dataURL: URL, sidecar sidecarURL: URL, region: String = "sfbay", now: Date
    )
        -> Outcome
    {
        do {
            let sidecar = try JSONDecoder.wb.decode(Sidecar.self, from: Data(contentsOf: sidecarURL))
            guard sidecar.apiVersion == apiVersion, sidecar.region == region else { return .skipped("unsupported bundle") }
            let doc = try load(dataURL, sidecar: sidecar, region: region, selection: Selection(now: now))
            try install(doc, into: store, now: now)
            store.removeRealtime()
            return .installed(version: doc.manifest.schedule.version)
        } catch {
            return .failed(String(describing: error))
        }
    }

    /// The bundled document, checked against its sidecar.
    static func load(_ dataURL: URL, sidecar: Sidecar, region: String, selection: Selection) throws -> Document {
        let data = try Data(contentsOf: dataURL)
        guard sha256(data) == sidecar.sha256 else { throw Failure.checksum }
        let doc = try decode(data, selection: selection)
        guard doc.manifest.schedule.version == sidecar.version, doc.region == region else {
            throw Failure.format("bundle and sidecar disagree")
        }
        return doc
    }

    /// For a cache that already has the bundled version: why there is nothing
    /// to add, or nil when the bundle holds days (from yesterday, within
    /// `maxDays`) that the cache's contiguous range lacks (a widget installed
    /// only a few, or the cache ran short while offline).
    static func extendReason(sidecar: Sidecar, store: SnapshotStore, now: Date, maxDays: Int?) -> String? {
        let done = "cache already has \(sidecar.version)"
        guard let zone = store.manifest?.timeZone else { return done }
        let start = max(sidecar.coverage.start, WBTime.addDays(WBTime.localDate(now, zone), -1))
        var end = sidecar.coverage.end
        if let maxDays { end = min(end, WBTime.addDays(start, max(1, maxDays))) }
        guard start < end else { return done }
        if let have = store.state.cached, have.start <= start, have.end >= end { return done }
        return nil
    }

    /// Writes the document's decoded days the active timetable lacks (same
    /// version, so in place) and records the contiguous range now held.
    /// Returns the new end of that range.
    static func extend(_ store: SnapshotStore, with doc: Document, now: Date) throws -> String {
        for (date, day) in doc.days.sorted(by: { $0.key < $1.key }) where !store.hasDay(date) {
            try store.write(day, to: "days/\(date).json")
        }
        let today = WBTime.localDate(now, doc.manifest.timeZone)
        let start = max(doc.dates.first ?? today, WBTime.addDays(today, -1))
        let limit = doc.manifest.schedule.coverage?.end ?? doc.dates.last.map { WBTime.addDays($0, 1) }
        let run = store.contiguousDays(from: start, today: today, limit: limit)
        store.updateState { s in
            if let run, run.end > (s.cached?.end ?? "") { s.cached = run }
        }
        return store.state.cached?.end ?? start
    }

    /// Replaces the cache with the document: the terminal catalog, the decoded
    /// day files (from yesterday, terminal time, by default), then the manifest
    /// are staged beside the live timetable, which readers keep using until
    /// the switch. `lastSync` is cleared, so the app still checks the service
    /// as soon as it can.
    public static func install(_ doc: Document, into store: SnapshotStore, now: Date, maxDays: Int? = nil) throws {
        let selection = Selection(now: now, maxDays: maxDays)
        guard let range = selection.range(zone: doc.manifest.timeZone, dates: doc.dates) else { throw Failure.format("no days") }
        let staging = try store.stage(version: doc.manifest.schedule.version)
        try staging.write(doc.terminals, to: "terminals.json")
        var date = range.lowerBound
        while date < range.upperBound {
            guard let day = doc.days[date] else { throw Failure.format("missing \(date)") }
            try staging.write(day, to: "days/\(date).json")
            date = WBTime.addDays(date, 1)
        }
        try staging.write(doc.manifest, to: "manifest.json")
        // An expired bundle keeps its last day, so the engine says "Timetable expired".
        try store.commit(staging) {
            $0 = SnapshotStore.State()
            $0.cached = Coverage(start: range.lowerBound, end: range.upperBound)
            $0.bundleVersion = doc.manifest.schedule.version
        }
    }
}

/// The members of one JSON object as byte ranges, without parsing the values
/// (strings are skipped with their escapes, nesting is counted).
enum JSONMembers {
    struct Malformed: Error {}

    static func scan(_ data: Data, _ range: Range<Int>) throws -> [(key: String, value: Range<Int>)] {
        try data.withUnsafeBytes { (buf: UnsafeRawBufferPointer) in
            let b = buf.bindMemory(to: UInt8.self)
            let base = data.startIndex
            var i = range.lowerBound - base
            let end = range.upperBound - base
            func skipSpace() { while i < end, b[i] == 0x20 || b[i] == 0x0A || b[i] == 0x0D || b[i] == 0x09 { i += 1 } }
            /// `i` at an opening quote → just past the closing one.
            func skipString() throws {
                i += 1
                while i < end {
                    if b[i] == 0x5C { i += 2; continue }  // backslash escape
                    if b[i] == 0x22 { i += 1; return }
                    i += 1
                }
                throw Malformed()
            }
            func skipValue() throws {
                switch b[i] {
                case 0x22: try skipString()
                case 0x7B, 0x5B:
                    var depth = 0
                    while i < end {
                        switch b[i] {
                        case 0x22: try skipString(); continue
                        case 0x7B, 0x5B: depth += 1
                        case 0x7D, 0x5D:
                            depth -= 1
                            if depth == 0 { i += 1; return }
                        default: break
                        }
                        i += 1
                    }
                    throw Malformed()
                default:
                    while i < end, ![0x2C, 0x7D, 0x5D, 0x20, 0x0A, 0x0D, 0x09].contains(b[i]) { i += 1 }
                }
            }
            var out: [(key: String, value: Range<Int>)] = []
            skipSpace()
            guard i < end, b[i] == 0x7B else { throw Malformed() }
            i += 1
            while true {
                skipSpace()
                guard i < end else { throw Malformed() }
                if b[i] == 0x7D { return out }
                guard b[i] == 0x22 else { throw Malformed() }
                let keyStart = i
                try skipString()
                let key = try JSONDecoder().decode(String.self, from: Data(buf[keyStart..<i]))
                skipSpace()
                guard i < end, b[i] == 0x3A else { throw Malformed() }
                i += 1
                skipSpace()
                guard i < end else { throw Malformed() }
                let valueStart = i
                try skipValue()
                out.append((key, (base + valueStart)..<(base + i)))
                skipSpace()
                guard i < end else { throw Malformed() }
                if b[i] == 0x2C { i += 1 }
            }
        }
    }
}
