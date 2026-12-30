import Foundation

/// A pack with its models read.
public struct BayModels: Sendable {
    public var pack: BayPack
    public var land: [BayMesh]
    public var fleet: [String: BayMesh]
    /// How high the land is.
    public var ground: BayGround?
}

/// The Bay pack on the device (`ContentStore`), read as models.
public struct BayStore: Sendable {
    private let store: ContentStore<BayPack>

    /// `bundle` has the app's copy: `bay.json` and its models by name. `saved` is the folder downloads are kept in.
    public init(bundle: URL, saved: URL) {
        let index = "bay.json"
        store = ContentStore(
            index: index, address: "bay/\(BayPack.format).json", read: BayPack.read,
            bundled: { try? Data(contentsOf: bundle.appendingPathComponent($0 == index ? $0 : "\($0).glb")) }, saved: saved)
    }

    /// The newer of the two copies that is whole; nil when even the app's can't be read.
    /// Flow: docs/flows/live-boats.md#use-the-newest-3d-models
    public func load() -> BayModels? { store.load(Self.models) }

    /// The copy in the app: for demo mode, and for when a download can't be drawn.
    public func loadBundled() -> BayModels? { store.loadBundled(Self.models) }

    /// Downloads the published pack when it is newer than `current`, for the next `load`. Returns whether it did.
    /// Flow: docs/flows/live-boats.md#check-for-newer-3d-models
    @discardableResult
    public func update(from base: URL, current: BayPack, fetch: ContentFetch = fetchContent) async -> Bool {
        await store.update(from: base, current: current, fetch: fetch) { Self.models($0, $1) != nil }
    }

    /// Every model of a pack, or nil when one is missing or isn't what its name says.
    private static func models(_ pack: BayPack, _ data: (PackFile) -> Data?) -> BayModels? {
        var models = BayModels(pack: pack, land: [], fleet: [:])
        for (name, file) in pack.files {
            guard let meshes = data(file).flatMap(BayMesh.read) else { return nil }
            if name == pack.land {
                guard let ground = meshes.first(where: { $0.name == name }) else { return nil }
                models.land = meshes
                models.ground = BayGround(ground)
            } else {
                guard let mesh = meshes.first, meshes.count == 1, mesh.name == name else { return nil }
                models.fleet[name] = mesh
            }
        }
        return models
    }
}
