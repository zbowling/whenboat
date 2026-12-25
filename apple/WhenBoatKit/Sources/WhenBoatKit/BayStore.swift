import CryptoKit
import Foundation

/// A pack with its models read.
public struct BayModels: Sendable {
    public var pack: BayPack
    public var land: [BayMesh]
    public var fleet: [String: BayMesh]
}

/// The Bay pack on the device: the copy in the app, and a newer one downloaded
/// from WhenBoat's API beside it (docs/domain/content-packs.md). Whatever goes
/// wrong with a download, the copy in use stays.
public struct BayStore: Sendable {
    /// The body of a 200, or nil.
    public typealias Fetch = @Sendable (URLRequest) async -> Data?

    private static let index = "bay.json"
    private let bundle: URL
    private let saved: URL

    /// `bundle` has the app's copy: `bay.json` and its models by name. `saved` is the folder downloads are kept in.
    public init(bundle: URL, saved: URL) {
        self.bundle = bundle
        self.saved = saved
    }

    /// The newer of the two copies that is whole; nil when even the app's can't be read.
    /// Flow: docs/flows/live-boats.md#use-the-newest-3d-models
    public func load() -> BayModels? {
        let shipped = Self.pack(in: bundle)
        if let pack = Self.pack(in: saved), BayPack.isNewer(pack.revision, than: shipped?.revision ?? 0),
            let models = models(pack, shipped)
        {
            return models
        }
        return shipped.flatMap { models($0, $0) }
    }

    /// The copy in the app: for demo mode, and for when a download can't be drawn.
    public func loadBundled() -> BayModels? { Self.pack(in: bundle).flatMap { models($0, $0) } }

    /// Downloads the published pack when it is newer than `current`, for the next `load`. Returns whether it did.
    /// Flow: docs/flows/live-boats.md#check-for-newer-3d-models
    @discardableResult
    public func update(from base: URL, current: BayPack, fetch: Fetch = Self.network) async -> Bool {
        let content = base.appendingPathComponent("v1/content")
        guard let index = await fetch(Self.request(content.appendingPathComponent("bay/\(BayPack.format).json"))),
            let pack = BayPack.read(index), BayPack.isNewer(pack.revision, than: current.revision)
        else { return false }
        let shipped = Self.pack(in: bundle)
        let held = Set(pack.files.values.filter { data($0, shipped) != nil }.map(\.sha256))
        do {
            try FileManager.default.createDirectory(at: saved, withIntermediateDirectories: true)
            for (sha256, file) in pack.needed(held: held) {
                let url = content.appendingPathComponent("files/\(sha256).deflate")
                guard let body = await fetch(Self.request(url)),
                    let bytes = try? (body as NSData).decompressed(using: .zlib) as Data, Self.matches(bytes, file)
                else { return false }
                try bytes.write(to: path(sha256), options: .atomic)
            }
            // The index goes last, once every file reads as the model it should be.
            // Another download may have kept a newer pack meanwhile.
            guard models(pack, shipped) != nil, Self.pack(in: saved)?.revision ?? 0 <= pack.revision else { return false }
            try index.write(to: saved.appendingPathComponent(Self.index), options: .atomic)
        } catch { return false }
        prune(keeping: pack)
        return true
    }

    /// Low Data Mode and other constrained networks are left alone.
    static func request(_ url: URL) -> URLRequest {
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.allowsConstrainedNetworkAccess = false
        return request
    }

    public static let network: Fetch = { request in
        guard let (data, response) = try? await URLSession.shared.data(for: request),
            (response as? HTTPURLResponse)?.statusCode == 200
        else { return nil }
        return data
    }

    private static func pack(in folder: URL) -> BayPack? {
        (try? Data(contentsOf: folder.appendingPathComponent(index))).flatMap(BayPack.read)
    }

    private func path(_ sha256: String) -> URL { saved.appendingPathComponent("\(sha256).glb") }

    /// A file's bytes: the app's own when it has them, else a download that is still whole.
    private func data(_ file: BayPack.File, _ shipped: BayPack?) -> Data? {
        if let name = shipped?.files.first(where: { $0.value == file })?.key {
            return try? Data(contentsOf: bundle.appendingPathComponent("\(name).glb"))
        }
        return (try? Data(contentsOf: path(file.sha256))).flatMap { Self.matches($0, file) ? $0 : nil }
    }

    private static func matches(_ data: Data, _ file: BayPack.File) -> Bool {
        data.count == file.bytes && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == file.sha256
    }

    /// Every model of a pack, or nil when one is missing or isn't what its name says.
    private func models(_ pack: BayPack, _ shipped: BayPack?) -> BayModels? {
        var models = BayModels(pack: pack, land: [], fleet: [:])
        for (name, file) in pack.files {
            guard let data = data(file, shipped), let meshes = BayMesh.read(data) else { return nil }
            if name == pack.land {
                guard meshes.contains(where: { $0.name == name }) else { return nil }
                models.land = meshes
            } else {
                guard let mesh = meshes.first, meshes.count == 1, mesh.name == name else { return nil }
                models.fleet[name] = mesh
            }
        }
        return models
    }

    private func prune(keeping pack: BayPack) {
        let keep = Set(pack.files.values.map { "\($0.sha256).glb" } + [Self.index])
        let files = (try? FileManager.default.contentsOfDirectory(at: saved, includingPropertiesForKeys: nil)) ?? []
        for file in files where !keep.contains(file.lastPathComponent) { try? FileManager.default.removeItem(at: file) }
    }
}
