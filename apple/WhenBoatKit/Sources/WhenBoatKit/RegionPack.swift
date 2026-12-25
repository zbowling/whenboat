import Foundation

/// The index of what the apps know of a region besides its timetable
/// (docs/domain/content-packs.md; service/fixtures/content/region.json). The
/// copy in the app and a downloaded one are read the same way. `RegionPack` on
/// Android and service/src/lib/content/region.ts have the same rules.
public struct RegionPack: ContentPack {
    static let format = 1
    /// The travel table's JSON, in every pack.
    static let travel = "travel"
    private static let maxWaitMinutes = 180

    public var revision: Int
    var region: String
    public var files: [String: PackFile]
    var connections: [ConnectionRule] = []

    /// The pack an index describes, or nil when any of it is wrong. Fields it doesn't know are ignored, and
    /// connections of a kind it doesn't know are left out.
    /// Flow: docs/flows/timetable-data.md#use-the-newest-region-pack
    static func read(_ data: Data, region: String) -> Self? {
        guard let index = try? JSONDecoder().decode(Index.self, from: data), index.format == format, index.region == region,
            index.revision > 0, PackFile.valid(index.files), index.files[travel] != nil,
            (index.connections ?? []).allSatisfy(\.valid)
        else { return nil }
        return Self(
            revision: index.revision, region: region, files: index.files, connections: (index.connections ?? []).compactMap(\.rule))
    }

    /// Which shuttles meet a ferry (docs/domain/connections.md); none for a board of another region, whose
    /// terminal ids are its own.
    public func connections(for region: String) -> [ConnectionRule] { region == self.region ? connections : [] }

    private struct Index: Decodable {
        var format: Int
        var revision: Int
        var region: String
        var files: [String: PackFile]
        var connections: [Rule]?
    }

    private struct Rule: Decodable {
        var kind: String
        var shown: ConnectionRule.Pair
        var hub: String
        var ferryTerminals: [String]
        var transferMinutes: Int
        var maxWaitMinutes: Int

        var valid: Bool {
            ([kind, shown.from, shown.to, hub] + ferryTerminals).allSatisfy { !$0.isEmpty } && !ferryTerminals.isEmpty
                && transferMinutes > 0 && transferMinutes <= maxWaitMinutes && maxWaitMinutes <= RegionPack.maxWaitMinutes
        }

        var rule: ConnectionRule? {
            ConnectionKind(rawValue: kind).map {
                ConnectionRule(
                    kind: $0, shown: shown, hub: hub, ferryTerminals: ferryTerminals, transferMinutes: transferMinutes,
                    maxWaitMinutes: maxWaitMinutes)
            }
        }
    }
}

/// The region pack in use. It stays the same until the app starts again.
public struct RegionContent: Sendable {
    public var pack: RegionPack
    private let store: RegionStore

    fileprivate init(pack: RegionPack, store: RegionStore) {
        self.pack = pack
        self.store = store
    }

    /// The travel table, read now and not kept.
    public func travel() -> TravelTable? { store.travel(pack) }
}

/// The region pack on the device (`ContentStore`).
public struct RegionStore: Sendable {
    private let region: String
    private let store: ContentStore<RegionPack>

    /// `bundled` gives a file of the app's copy by name: `sfbay.json` or `sfbay-travel.deflate`. `saved` is the
    /// folder downloads are kept in.
    public init(region: String = "sfbay", bundled: @escaping @Sendable (String) -> Data?, saved: URL) {
        let index = "\(region).json"
        self.region = region
        store = ContentStore(
            index: index, address: "regions/\(region)/\(RegionPack.format).json", read: { RegionPack.read($0, region: region) },
            bundled: { name in
                if name == index { return bundled(index) }
                return bundled("\(region)-\(name).deflate").flatMap { try? ($0 as NSData).decompressed(using: .zlib) as Data }
            },
            saved: saved)
    }

    /// The newer of the two copies that is whole; nil when even the app's can't be read.
    /// Flow: docs/flows/timetable-data.md#use-the-newest-region-pack
    public func load() -> RegionContent? { store.load(whole) }

    /// The copy in the app, for demo mode.
    public func loadBundled() -> RegionContent? { store.loadBundled(whole) }

    private func whole(_ pack: RegionPack, _ data: (PackFile) -> Data?) -> RegionContent? {
        pack.files.values.allSatisfy { data($0) != nil } ? RegionContent(pack: pack, store: self) : nil
    }

    /// Downloads the published pack when it is newer than `current`, for the next start. Returns whether it did.
    /// Flow: docs/flows/timetable-data.md#check-for-a-newer-region-pack
    @discardableResult
    public func update(from base: URL, current: RegionPack, fetch: ContentFetch = fetchContent) async -> Bool {
        await store.update(from: base, current: current, fetch: fetch) { table($0, $1) != nil }
    }

    fileprivate func travel(_ pack: RegionPack) -> TravelTable? { store.open(pack, table) }

    /// The pack's travel table, unless it is another region's, a made-up one or of a format this build can't read.
    private func table(_ pack: RegionPack, _ data: (PackFile) -> Data?) -> TravelTable? {
        guard let table = pack.files[RegionPack.travel].flatMap(data).flatMap(TravelTable.decode(json:)),
            table.apiVersion == TravelTable.supportedApiVersion, table.region == region, !table.synthetic
        else { return nil }
        return table
    }
}
