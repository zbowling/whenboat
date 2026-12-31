import Foundation

/// A pack with its models read.
public struct BayModels: Sendable {
    public var pack: BayPack
    public var land: [BayMesh]
    public var fleet: [String: BayMesh]
    /// How high the land is.
    public var ground: BayGround?
    /// Reads one model of the city.
    public var piece: @Sendable (BayCity.Piece) -> BayMesh? = { _ in nil }
}

/// The Bay pack on the device (`ContentStore`), read as models.
public struct BayStore: Sendable {
    private let store: ContentStore<BayPack>
    /// Where the near models that the app doesn't come with are kept (`BayDetail`). An update of the pack empties `saved`.
    private let detail: URL

    /// `bundle` has the app's copy: `bay.json` and its models by name. `saved` is the folder downloads are kept in.
    public init(bundle: URL, saved: URL) {
        let index = "bay.json"
        detail = saved.deletingLastPathComponent().appendingPathComponent("\(saved.lastPathComponent)-detail")
        store = ContentStore(
            index: index, address: "bay/\(BayPack.format).json", read: BayPack.read,
            bundled: { name in
                // A model is a glTF file, and the land and the city are packed.
                (name == index ? [name] : ["\(name).glb", "\(name).bin"]).lazy
                    .compactMap { try? Data(contentsOf: bundle.appendingPathComponent($0), options: .mappedIfSafe) }.first
            }, saved: saved)
    }

    /// What downloads the city's near models from the API.
    @MainActor public func detail(from base: URL) -> BayDetail { BayDetail(folder: detail, base: base) }

    /// The newer of the two copies that is whole; nil when even the app's can't be read.
    /// Flow: docs/flows/live-boats.md#use-the-newest-3d-models
    public func load() -> BayModels? { whole(store.load(Self.models)) }

    /// The copy in the app: for demo mode, and for when a download can't be drawn.
    public func loadBundled() -> BayModels? { whole(store.loadBundled(Self.models)) }

    /// The models with a way to read the city's, which stay in their files until they are needed.
    private func whole(_ models: BayModels?) -> BayModels? {
        guard var models, let city = models.pack.city else { return models }
        let (files, read, folder) = (models.pack.files, store.reader(), detail)
        models.piece = { piece in
            let open = { (more: PackFile?) in
                (more.map { BayDetail.read($0, in: folder) } ?? files[piece.file].flatMap(read)).flatMap(BayPieces.init)
            }
            let mesh = open(city.detail(of: piece))?.mesh(piece.part, name: "\(piece.file)-\(piece.part)")
            guard let mesh, let fronts = city.fronts(of: piece) else { return mesh }
            // Without them the walls are plain.
            return open(fronts.file)?.part(fronts.part).flatMap(mesh.walled) ?? mesh
        }
        return models
    }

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
            guard let bytes = data(file) else { return nil }
            if name == pack.land {
                guard let land = land(pack, bytes), land.contains(where: { $0.name == name }) else { return nil }
                models.land = land
                models.ground = BayGround(land.filter { $0.name == name || $0.name.hasPrefix("\(name) ") })
            } else if let city = pack.city, name == BayCity.bridge || city.blocks.contains(where: { $0.file == name }) {
                guard let pieces = BayPieces(bytes), city.fits(pieces, in: name) else { return nil }
            } else {
                guard let meshes = BayMesh.read(bytes) else { return nil }
                guard let mesh = meshes.first, meshes.count == 1, mesh.name == name else { return nil }
                models.fleet[name] = mesh
            }
        }
        return models
    }

    private static func land(_ pack: BayPack, _ bytes: Data) -> [BayMesh]? {
        guard let parts = pack.city?.land else { return BayMesh.read(bytes) }
        guard let pieces = BayPieces(bytes), pieces.count == parts.count else { return nil }
        let meshes = parts.enumerated().compactMap { n, part in pieces.mesh(n, name: part.name) }
        return meshes.count == parts.count ? meshes : nil
    }
}
