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

    public struct Document: Codable, Sendable {
        public var apiVersion: Int
        public var region: String
        public var generatedAt: String
        public var manifest: Manifest
        public var terminals: TerminalCatalog
        public var days: [String: DayFile]
    }

    public enum Outcome: Equatable, Sendable {
        case installed(version: String)
        case skipped(String)
        case failed(String)
    }

    public enum Failure: Error, Equatable {
        case checksum
        case format(String)
    }

    /// The bundled files for `region`, when the bundle has them.
    public static func resources(in bundle: Bundle, region: String = "sfbay") -> (data: URL, sidecar: URL)? {
        guard let data = bundle.url(forResource: "\(region)-snapshot", withExtension: "deflate"),
            let sidecar = bundle.url(forResource: "\(region)-snapshot", withExtension: "json")
        else { return nil }
        return (data, sidecar)
    }

    /// Raw DEFLATE → the document. `NSData`'s `.zlib` algorithm is raw DEFLATE.
    public static func decode(_ deflated: Data) throws -> Document {
        let raw = try (deflated as NSData).decompressed(using: .zlib) as Data
        let doc = try JSONDecoder.wb.decode(Document.self, from: raw)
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
    /// days still cover today.
    public static func skipReason(sidecar: Sidecar, cached: Manifest?, now: Date) -> String? {
        guard let cached else { return nil }
        if cached.region != sidecar.region { return "cache is for \(cached.region)" }
        if cached.schedule.version == sidecar.version { return "cache already has \(sidecar.version)" }
        if cached.schedule.synthetic { return nil }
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
    /// empty, or when the bundle is newer than the cache and covers today.
    /// `maxDays` limits the days written (from yesterday); nil writes them all.
    @discardableResult
    public static func installIfNeeded(
        into store: SnapshotStore, from bundle: Bundle, region: String = "sfbay", now: Date, maxDays: Int? = nil
    ) -> Outcome {
        guard let urls = resources(in: bundle, region: region) else { return .skipped("no bundled timetable") }
        return installIfNeeded(into: store, data: urls.data, sidecar: urls.sidecar, region: region, now: now, maxDays: maxDays)
    }

    /// `installIfNeeded(into:from:)` with explicit file locations.
    @discardableResult
    public static func installIfNeeded(
        into store: SnapshotStore, data dataURL: URL, sidecar sidecarURL: URL, region: String = "sfbay", now: Date, maxDays: Int? = nil
    ) -> Outcome {
        do {
            let sidecar = try JSONDecoder.wb.decode(Sidecar.self, from: Data(contentsOf: sidecarURL))
            guard sidecar.apiVersion == apiVersion, sidecar.region == region else { return .skipped("unsupported bundle") }
            if let reason = skipReason(sidecar: sidecar, cached: store.manifest, now: now) { return .skipped(reason) }
            let data = try Data(contentsOf: dataURL)
            guard sha256(data) == sidecar.sha256 else { throw Failure.checksum }
            let doc = try decode(data)
            guard doc.manifest.schedule.version == sidecar.version, doc.region == region else {
                throw Failure.format("bundle and sidecar disagree")
            }
            try install(doc, into: store, now: now, maxDays: maxDays)
            return .installed(version: doc.manifest.schedule.version)
        } catch {
            return .failed(String(describing: error))
        }
    }

    /// Replaces the cache with the document: the terminal catalog, the day files
    /// from yesterday (terminal time) on, then the manifest last, so a partial
    /// install never looks complete. `lastSync` stays empty, so the app still
    /// checks the service as soon as it can.
    public static func install(_ doc: Document, into store: SnapshotStore, now: Date, maxDays: Int? = nil) throws {
        let dates = doc.days.keys.sorted()
        guard let first = dates.first, let last = dates.last else { throw Failure.format("no days") }
        let bundleEnd = WBTime.addDays(last, 1)
        let yesterday = WBTime.addDays(WBTime.localDate(now, doc.manifest.timeZone), -1)
        let start = max(first, yesterday)
        var end = bundleEnd
        if let maxDays { end = min(end, WBTime.addDays(start, maxDays)) }

        store.removeAll()
        try store.write(doc.terminals, to: "terminals.json")
        var date = start
        while date < end {
            guard let day = doc.days[date] else { throw Failure.format("missing \(date)") }
            try store.write(day, to: "days/\(date).json")
            date = WBTime.addDays(date, 1)
        }
        try store.write(doc.manifest, to: "manifest.json")
        store.updateState {
            $0 = SnapshotStore.State()
            $0.scheduleVersion = doc.manifest.schedule.version
            // An expired bundle keeps its own range, so the engine says "Timetable expired".
            $0.cached = start < end ? Coverage(start: start, end: end) : Coverage(start: first, end: bundleEnd)
        }
    }
}
