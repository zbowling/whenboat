import CryptoKit
import Foundation

/// What every content pack has in common (docs/domain/content-packs.md).
public protocol ContentPack: Sendable {
    /// The higher of two replaces the other.
    var revision: Int { get }
    /// The pack's files by name.
    var files: [String: PackFile] { get }
}

/// One file of a pack, by the hash and size of its bytes.
public struct PackFile: Sendable, Hashable, Decodable {
    var sha256: String
    var bytes: Int

    private static let maxBytes = 32 * 1024 * 1024

    static func valid(_ files: [String: Self]) -> Bool {
        files.allSatisfy { name, file in
            name.wholeMatch(of: /[a-z0-9][a-z0-9-]*/) != nil && file.sha256.wholeMatch(of: /[0-9a-f]{64}/) != nil
                && (1...maxBytes).contains(file.bytes)
        }
    }

    func matches(_ data: Data) -> Bool {
        data.count == bytes && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == sha256
    }

    /// Downloads it; nil unless it is what it should be. `content` is the API's `/v1/content`.
    func fetch(from content: URL, _ fetch: ContentFetch) async -> Data? {
        guard let packed = await fetch(Self.request(content.appendingPathComponent("files/\(sha256).deflate"))),
            let data = try? (packed as NSData).decompressed(using: .zlib) as Data, matches(data)
        else { return nil }
        return data
    }

    /// Low Data Mode and other constrained networks are left alone.
    static func request(_ url: URL) -> URLRequest {
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.allowsConstrainedNetworkAccess = false
        return request
    }
}

extension ContentPack {
    /// Whether a pack with this revision replaces the current one.
    static func isNewer(_ offered: Int, than current: Int) -> Bool { offered > current }

    /// The files to fetch, by hash: the ones not held.
    func needed(held: Set<String>) -> [String: PackFile] {
        Dictionary(files.values.filter { !held.contains($0.sha256) }.map { ($0.sha256, $0) }, uniquingKeysWith: { a, _ in a })
    }
}

/// One download at a time replaces an index and removes the files it no longer needs.
private let contentCommit = NSLock()

/// A pack on the device: the copy in the app, and a newer one downloaded from
/// WhenBoat's API beside it (docs/domain/content-packs.md). Whatever goes wrong
/// with a download, the copy in use stays.
struct ContentStore<Pack: ContentPack>: Sendable {
    /// The index's name in both folders: `bay.json`.
    let index: String
    /// Where the index is published, under `/v1/content/`.
    let address: String
    /// The pack an index describes, or nil when any of it is wrong.
    let read: @Sendable (Data) -> Pack?
    /// The app's own copy: the index, or a file of the pack, by name.
    let bundled: @Sendable (String) -> Data?
    /// The folder downloads are kept in.
    let saved: URL

    /// The newer of the two copies that `open` can use; nil when even the app's can't be read.
    func load<Contents>(_ open: (Pack, (PackFile) -> Data?) -> Contents?) -> Contents? {
        let shipped = shipped()
        if let pack = downloaded(), Pack.isNewer(pack.revision, than: shipped?.revision ?? 0),
            let contents = open(pack, { data($0, shipped) })
        {
            return contents
        }
        return shipped.flatMap { pack in open(pack) { data($0, pack) } }
    }

    /// The app's own copy: for demo mode, and for when a download can't be used after all.
    func loadBundled<Contents>(_ open: (Pack, (PackFile) -> Data?) -> Contents?) -> Contents? {
        shipped().flatMap { pack in open(pack) { data($0, pack) } }
    }

    /// A pack that `load` gave, opened again.
    func open<Contents>(_ pack: Pack, _ open: (Pack, (PackFile) -> Data?) -> Contents?) -> Contents? {
        let shipped = shipped()
        return open(pack) { data($0, shipped) }
    }

    /// The bytes of a pack's files, for as long as it is in use.
    func reader() -> @Sendable (PackFile) -> Data? {
        let shipped = shipped()
        return { data($0, shipped) }
    }

    /// Downloads the published pack when it is newer than `current` and `usable`, for the next `load`. Returns
    /// whether it did.
    func update(
        from base: URL, current: Pack, fetch: ContentFetch, usable: (Pack, (PackFile) -> Data?) -> Bool
    ) async -> Bool {
        let content = base.appendingPathComponent("v1/content")
        guard let body = await fetch(PackFile.request(content.appendingPathComponent(address))),
            let pack = read(body), Pack.isNewer(pack.revision, than: max(current.revision, whole()?.revision ?? 0))
        else { return false }
        let shipped = shipped()
        let held = Set(pack.files.values.filter { data($0, shipped) != nil }.map(\.sha256))
        do {
            try FileManager.default.createDirectory(at: saved, withIntermediateDirectories: true)
            for (sha256, file) in pack.needed(held: held) {
                guard let bytes = await file.fetch(from: content, fetch) else { return false }
                try bytes.write(to: path(sha256), options: .atomic)
            }
            // The index goes last, once every file is what it should be.
            // Another download may have kept a newer pack meanwhile.
            return try contentCommit.withLock {
                guard usable(pack, { data($0, shipped) }), downloaded()?.revision ?? 0 <= pack.revision else { return false }
                try body.write(to: saved.appendingPathComponent(index), options: .atomic)
                prune(keeping: [pack, current])
                return true
            }
        } catch { return false }
    }

    private func shipped() -> Pack? { bundled(index).flatMap(read) }

    private func downloaded() -> Pack? { (try? Data(contentsOf: saved.appendingPathComponent(index))).flatMap(read) }

    /// The downloaded pack, with all its files.
    private func whole() -> Pack? {
        let shipped = shipped()
        return downloaded().flatMap { pack in pack.files.values.allSatisfy { data($0, shipped) != nil } ? pack : nil }
    }

    private func path(_ sha256: String) -> URL { saved.appendingPathComponent(sha256) }

    /// A file's bytes: the app's own when it has them, else a download that is still whole.
    private func data(_ file: PackFile, _ shipped: Pack?) -> Data? {
        if let name = shipped?.files.first(where: { $0.value == file })?.key { return bundled(name) }
        return (try? Data(contentsOf: path(file.sha256))).flatMap { file.matches($0) ? $0 : nil }
    }

    /// The copy in use keeps its files until it is replaced: the app may read them again before it starts anew.
    private func prune(keeping packs: [Pack]) {
        let keep = Set(packs.flatMap { $0.files.values.map(\.sha256) } + [index])
        let files = (try? FileManager.default.contentsOfDirectory(at: saved, includingPropertiesForKeys: nil)) ?? []
        for file in files where !keep.contains(file.lastPathComponent) { try? FileManager.default.removeItem(at: file) }
    }
}

/// The body of a 200, or nil.
public typealias ContentFetch = @Sendable (URLRequest) async -> Data?

/// `ContentFetch` on the network.
@Sendable public func fetchContent(_ request: URLRequest) async -> Data? {
    guard let (data, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200
    else { return nil }
    return data
}
