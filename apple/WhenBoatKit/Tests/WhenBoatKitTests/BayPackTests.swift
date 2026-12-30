import CryptoKit
import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/content/bay.json: the Bay pack's index and which copy is used.

@Suite struct BayPackTests {
    nonisolated(unsafe) static let doc = Fixtures.json("content/bay.json")

    private static func pack(_ any: Any?) throws -> BayPack? { BayPack.read(try JSONSerialization.data(withJSONObject: any!)) }

    @Test(arguments: Fixtures.ids(doc["read"]))
    func read(_ id: String) throws {
        let c = Fixtures.find(Self.doc["read"], id)
        let pack = try Self.pack(c["pack"])
        guard let expect = c["expect"] as? [String: Any] else {
            #expect(pack == nil)
            return
        }
        let got = try #require(pack)
        #expect(got.revision == expect["revision"] as? Int && got.land == expect["land"] as? String)
        #expect(got.files.keys.sorted() == expect["models"] as? [String])
        #expect(got.layers == expect["layers"] as? [String: Double] && got.headings == expect["headings"] as? [String: Double])
        #expect(got.hulls.keys.sorted() == expect["hulls"] as? [String])
        #expect(got.docks.count == expect["docks"] as? Int && got.places.map(\.id) == expect["places"] as? [String])
        #expect(got.light.map(\.sun) == expect["suns"] as? [Double] && got.glow.count == expect["glows"] as? Int)
        #expect(got.lit.mapValues { $0.values.reduce(0) { $0 + $1.count / 3 } } == expect["lit"] as? [String: Int])
        #expect((got.city?.blocks ?? []).map(\.file) == expect["blocks"] as? [String])
    }

    @Test func aBoatsModel() throws {
        let c = Self.doc["model"] as! [String: Any]
        let pack = try #require(try Self.pack(c["pack"]))
        for boat in c["cases"] as! [[String: Any]] {
            let name = boat["name"] as! String
            #expect(pack.model(for: name) == boat["model"] as? String)
            #expect(
                pack.hull(of: name)
                    == BayBerths.Hull(length: BayBerthsTests.number(boat["length"]), beam: BayBerthsTests.number(boat["beam"])))
        }
    }

    @Test func theHigherRevisionWins() {
        for c in Self.doc["use"] as! [[String: Any]] {
            let saved = (c["saved"] as? Int).map { BayPack.isNewer($0, than: c["bundled"] as! Int) } ?? false
            #expect((saved ? "saved" : "bundled") == c["expect"] as? String)
        }
        for c in Self.doc["download"] as! [[String: Any]] {
            #expect(BayPack.isNewer(c["offered"] as! Int, than: c["current"] as! Int) == c["expect"] as? Bool)
        }
    }

    @Test func onlyTheFilesNotHeldAreFetched() {
        for c in Self.doc["need"] as! [[String: Any]] {
            let files = (c["files"] as! [String: String]).mapValues { PackFile(sha256: $0, bytes: 1) }
            let needed = BayPack(revision: 1, land: "bay", files: files).needed(held: Set(c["held"] as! [String]))
            #expect(needed.keys.sorted() == (c["expect"] as! [String]).sorted())
        }
    }

    /// The lists' portraits and the map draw a boat alike.
    @Test func theCommittedPackDrawsEveryBoatAsTheListsDo() {
        let hulls = Fixtures.json("fleet/cases.json")["hulls"] as! [String: [String]]
        for (model, names) in hulls {
            for name in names { #expect(BayTests.pack.model(for: name) == model) }
        }
        #expect(Set(BayTests.pack.docks.map(\.at)) == Set(BayTests.pack.headings.keys))
    }
}

/// The copy in the app, a download beside it, and an API that serves a pack.
@Suite struct BayStoreTests {
    private let folder: URL
    private let store: BayStore
    private let api = URL(string: "https://api.example")!

    /// A small pack: the ring's model stands in for the land's file, under the land's name.
    init() throws {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent("bay-\(UUID().uuidString)")
        let bundle = folder.appendingPathComponent("bundle")
        try FileManager.default.createDirectory(at: bundle, withIntermediateDirectories: true)
        for (name, data) in Self.files(land: "bay") { try data.write(to: bundle.appendingPathComponent("\(name).glb")) }
        try Self.index(1, Self.files(land: "bay")).write(to: bundle.appendingPathComponent("bay.json"))
        store = BayStore(bundle: bundle, saved: folder.appendingPathComponent("saved"))
    }

    /// One triangle a model, in the format `BayMesh` reads.
    private static func model(_ names: [String]) -> Data {
        var body = Data()
        for value in [Float](repeating: 0.5, count: 27) {
            withUnsafeBytes(of: value.bitPattern.littleEndian) { body.append(contentsOf: $0) }
        }
        for value: UInt16 in [0, 1, 2, 0] { withUnsafeBytes(of: value.littleEndian) { body.append(contentsOf: $0) } }
        let meshes = names.map {
            #"{"name":"\#($0)","primitives":[{"attributes":{"POSITION":0,"NORMAL":1,"COLOR_0":2},"indices":3}]}"#
        }
        let views = [(0, 36), (36, 36), (72, 36), (108, 6)].map { #"{"buffer":0,"byteOffset":\#($0.0),"byteLength":\#($0.1)}"# }
        let accessors =
            (0..<3).map { #"{"bufferView":\#($0),"componentType":5126,"count":3,"type":"VEC3"}"# }
            + [#"{"bufferView":3,"componentType":5123,"count":3,"type":"SCALAR"}"#]
        var text =
            #"{"meshes":[\#(meshes.joined(separator: ","))],"bufferViews":[\#(views.joined(separator: ","))],"accessors":[\#(accessors.joined(separator: ","))]}"#
        while text.utf8.count % 4 != 0 { text += " " }
        var file = Data()
        for word: UInt32 in [0x4654_6C67, 2, UInt32(28 + text.utf8.count + body.count), UInt32(text.utf8.count), 0x4E4F_534A] {
            withUnsafeBytes(of: word.littleEndian) { file.append(contentsOf: $0) }
        }
        file.append(Data(text.utf8))
        for word: UInt32 in [UInt32(body.count), 0x004E_4942] { withUnsafeBytes(of: word.littleEndian) { file.append(contentsOf: $0) } }
        return file + body
    }

    private static func files(land: String..., gemini: String = "gemini") -> [String: Data] {
        ["bay": model(land), "ferry": model(["ferry"]), "selection": model(["selection"]), "gemini": model([gemini])]
    }

    private static func sha(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }

    private static func index(_ revision: Int, _ files: [String: Data]) throws -> Data {
        try JSONSerialization.data(withJSONObject: [
            "format": 2, "revision": revision, "land": "bay",
            "files": files.mapValues { ["sha256": sha($0), "bytes": $0.count] as [String: Any] },
        ])
    }

    /// What the API answers, by path, and what it was asked for.
    private actor Server {
        private var bodies: [String: Data] = [:]
        private(set) var asked: [String] = []

        init(_ revision: Int, _ files: [String: Data], damaged: Bool = false) throws {
            bodies["/v1/content/bay/2.json"] = try BayStoreTests.index(revision, files)
            for data in files.values {
                let served = damaged ? Data(data.dropLast()) + [9] : data
                bodies["/v1/content/files/\(BayStoreTests.sha(data)).deflate"] = try (served as NSData).compressed(using: .zlib) as Data
            }
        }

        func get(_ request: URLRequest) -> Data? {
            #expect(!request.allowsConstrainedNetworkAccess)
            let path = request.url!.path
            asked.append(path)
            return bodies[path]
        }
    }

    private func update(_ server: Server) async throws -> Bool {
        let current = try #require(store.load()).pack
        return await store.update(from: api, current: current) { await server.get($0) }
    }

    @Test func aNewerPackIsDownloadedForTheNextLoad() async throws {
        #expect(store.load()?.land.map(\.name) == ["bay"])
        let next = Self.files(land: "bay", "piers")
        let server = try Server(2, next)
        #expect(try await update(server))
        // Only the land changed, so only it was fetched.
        #expect(await server.asked == ["/v1/content/bay/2.json", "/v1/content/files/\(Self.sha(next["bay"]!)).deflate"])
        let models = try #require(store.load())
        #expect(models.pack.revision == 2 && models.land.map(\.name) == ["bay", "piers"] && models.fleet.count == 3)
        // It is up to date now.
        #expect(try await !update(server))
        #expect(await server.asked.count == 3)
    }

    @Test func aBadDownloadLeavesTheCopyInUse() async throws {
        let next = Self.files(land: "bay", "piers")
        #expect(try await !update(try Server(1, next)))
        #expect(try await !update(try Server(2, next, damaged: true)))
        // Whole files that aren't the models they should be.
        #expect(try await !update(try Server(2, Self.files(land: "hills"))))
        #expect(try await !update(try Server(2, Self.files(land: "bay", gemini: "pyxis"))))
        #expect(store.load()?.pack.revision == 1)
    }

    @Test func aDownloadThatLostAFileIsFetchedAgain() async throws {
        let next = Self.files(land: "bay", "piers")
        #expect(try await update(try Server(2, next)))
        try FileManager.default.removeItem(at: folder.appendingPathComponent("saved/\(Self.sha(next["bay"]!))"))
        #expect(store.load()?.pack.revision == 1)
        #expect(try await update(try Server(2, next)))
        #expect(store.load()?.pack.revision == 2)
    }

    @Test func aNewerPackDropsTheFilesOfTheOldOne() async throws {
        #expect(try await update(try Server(2, Self.files(land: "bay", "piers"))))
        #expect(try await update(try Server(3, Self.files(land: "bay", "hills"))))
        let saved = try FileManager.default.contentsOfDirectory(atPath: folder.appendingPathComponent("saved").path)
        // The copy in use (2) keeps its land until the next one replaces it.
        #expect(saved.count == 3)
        #expect(try await update(try Server(4, Self.files(land: "bay", "trees"))))
        #expect(
            !FileManager.default.fileExists(atPath: folder.appendingPathComponent("saved/\(Self.sha(Self.model(["bay", "piers"])))").path))
    }

    @Test func withoutACopyInTheAppNothingIsDrawn() {
        #expect(BayStore(bundle: folder.appendingPathComponent("none"), saved: folder).load() == nil)
    }
}
