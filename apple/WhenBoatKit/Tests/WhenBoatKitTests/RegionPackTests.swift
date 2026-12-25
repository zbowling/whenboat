import CryptoKit
import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/content/region.json: the region pack's index.

@Suite struct RegionPackTests {
    nonisolated(unsafe) static let doc = Fixtures.json("content/region.json")

    @Test(arguments: Fixtures.ids(doc["read"]))
    func read(_ id: String) throws {
        let c = Fixtures.find(Self.doc["read"], id)
        let pack = RegionPack.read(try JSONSerialization.data(withJSONObject: c["pack"]!), region: "sfbay")
        guard let expect = c["expect"] as? [String: Any] else {
            #expect(pack == nil)
            return
        }
        let got = try #require(pack)
        #expect(got.revision == expect["revision"] as? Int && got.files.keys.sorted() == expect["files"] as? [String])
        #expect(got.connections == (expect["connections"] as! [Any]).map { Fixtures.decode(ConnectionRule.self, $0) })
    }
}

/// The copy in the app, a download beside it, and an API that serves a pack.
@Suite struct RegionStoreTests {
    private let saved = FileManager.default.temporaryDirectory.appendingPathComponent("region-\(UUID().uuidString)")
    private let api = URL(string: "https://api.example")!

    /// A file of the copy the app bundles.
    @Sendable private static func bundled(_ name: String) -> Data? {
        let apple = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent()
        let folder = name.hasSuffix(".json") ? "Content" : "Travel"
        return try? Data(contentsOf: apple.appendingPathComponent("WhenBoat/Resources/\(folder)/\(name)"))
    }

    static func committed() throws -> RegionPack {
        let index = try #require(bundled("sfbay.json"))
        return try #require(RegionPack.read(index, region: "sfbay"))
    }

    /// The committed table's JSON with some fields changed.
    private static func table(_ change: [String: Any]) throws -> Data {
        let packed = try #require(bundled("sfbay-travel.deflate"))
        let json = try (packed as NSData).decompressed(using: .zlib) as Data
        let doc = try #require(try JSONSerialization.jsonObject(with: json) as? [String: Any])
        return try JSONSerialization.data(withJSONObject: doc.merging(change) { $1 })
    }

    private func update(_ store: RegionStore, revision: Int, travel: Data) async throws -> Bool {
        let sha = SHA256.hash(data: travel).map { String(format: "%02x", $0) }.joined()
        let index = try JSONSerialization.data(withJSONObject: [
            "format": 1, "revision": revision, "region": "sfbay", "files": ["travel": ["sha256": sha, "bytes": travel.count]],
        ])
        let packed = try (travel as NSData).compressed(using: .zlib) as Data
        let bodies = ["/v1/content/regions/sfbay/1.json": index, "/v1/content/files/\(sha).deflate": packed]
        let current = try #require(store.load()).pack
        return await store.update(from: api, current: current) { bodies[$0.url!.path] }
    }

    @Test func theAppsCopyIsUsedUntilANewerOneIsWhole() async throws {
        let store = RegionStore(bundled: Self.bundled, saved: saved)
        let shipped = try #require(store.load())
        let version = try #require(shipped.travel()?.version)
        let committed = try Self.committed()
        #expect(shipped.pack.revision == committed.revision)

        let next = committed.revision + 1
        // A table that is made up, another region's or in another format is not taken.
        for change: [String: Any] in [["synthetic": true], ["region": "puget"], ["apiVersion": 2], ["terminals": 1]] {
            let taken = try await update(store, revision: next, travel: Self.table(change))
            #expect(!taken, "\(change)")
        }
        #expect(store.load()?.pack.revision == committed.revision)

        #expect(try await update(store, revision: next, travel: Self.table(["version": "tt-next"])))
        let newer = try #require(store.load())
        #expect(newer.pack.revision == next && newer.travel()?.version == "tt-next")
        #expect(newer.pack.connections(for: "sfbay").isEmpty, "the tables of the pack in use, never a mix")
        #expect(shipped.travel()?.version == version, "the pack in use stays readable")

        // The one after keeps the files of the pack in use.
        #expect(try await update(store, revision: next + 1, travel: Self.table(["version": "tt-later"])))
        #expect(newer.travel()?.version == "tt-next")
        #expect(store.load()?.travel()?.version == "tt-later")
    }

    @Test func withoutACopyInTheAppThereIsNone() {
        #expect(RegionStore(bundled: { _ in nil }, saved: saved).load() == nil)
    }
}
