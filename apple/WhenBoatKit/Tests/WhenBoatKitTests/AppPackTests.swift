import CryptoKit
import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/content/app.json: the app pack's index, its words and its settings.

@Suite struct AppPackTests {
    nonisolated(unsafe) static let doc = Fixtures.json("content/app.json")

    @Test(arguments: Fixtures.ids(doc["read"]))
    func read(_ id: String) throws {
        let c = Fixtures.find(Self.doc["read"], id)
        let pack = AppPack.read(try JSONSerialization.data(withJSONObject: c["pack"]!))
        guard let expect = c["expect"] as? [String: Any] else {
            #expect(pack == nil)
            return
        }
        let got = try #require(pack)
        #expect(got.revision == expect["revision"] as? Int)
        #expect(got.text.flatMap { lang, words in words.keys.map { "\(lang) \($0)" } }.sorted() == expect["text"] as? [String])
    }

    @Test func wordsThatFitAreLaidOverTheCatalog() throws {
        let words = try #require(Self.doc["words"] as? [String: Any])
        let catalog = try #require(words["catalog"] as? [String: [String: String]])
        for c in try #require(words["cases"] as? [[String: Any]]) {
            let lang = c["lang"] as! String
            let key = c["key"] as! String
            let template = c["template"] as! String
            var want = catalog
            if c["used"] as! Bool { want[lang]?[key] = template }
            #expect(L10n.lay([lang: [key: template]], over: catalog) == want, "\(template)")
        }
    }

    @Test(arguments: Fixtures.ids(doc["settings"]))
    func settings(_ id: String) throws {
        let c = Fixtures.find(Self.doc["settings"], id)
        let want = try #require(c["expect"] as? [String: Any])
        #expect(want.count == 7)
        var expect = FeatureSettings()
        expect.bay3d = want["bay3d"] as! Bool
        expect.likelyBoat = want["likelyBoat"] as! Bool
        expect.parking = want["parking"] as! Bool
        expect.tripCheck = want["tripCheck"] as! Bool
        expect.rating = want["rating"] as! Bool
        expect.ratingDays = want["ratingDays"] as! Int
        expect.ratingAlerts = want["ratingAlerts"] as! Int
        let index = try JSONSerialization.data(withJSONObject: ["format": 1, "revision": 1, "settings": c["values"]!])
        #expect(AppPack.read(index)?.settings == expect)
    }

    @Test func aDownloadIsUsedFromTheNextStart() async throws {
        let bundled = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("WhenBoat/Resources/Content/app.json")
        let saved = FileManager.default.temporaryDirectory.appendingPathComponent("app-pack-\(UUID().uuidString)")
        let store = AppPackStore(bundled: { $0 == "app.json" ? try? Data(contentsOf: bundled) : nil }, saved: saved)
        let shipped = try #require(store.load())
        #expect(shipped.settings == FeatureSettings())

        func update(_ revision: Int) async -> Bool {
            let index = Data(#"{"format":1,"revision":\#(revision),"settings":{"parking":false}}"#.utf8)
            return await store.update(from: URL(string: "https://api.example")!, current: shipped) {
                $0.url?.path == "/v1/content/app/1.json" ? index : nil
            }
        }
        #expect(await !update(shipped.revision))
        #expect(await update(shipped.revision + 1))
        #expect(store.load()?.settings.parking == false)
        #expect(store.load()?.rules == nil)
    }

    @Test func aPackBringsItsRules() async throws {
        let script = try Data(contentsOf: Fixtures.root.deletingLastPathComponent().appendingPathComponent("content/rules.js"))
        let sha256 = SHA256.hash(data: script).map { String(format: "%02x", $0) }.joined()
        let index = Data(#"{"format":1,"revision":9,"files":{"rules":{"sha256":"\#(sha256)","bytes":\#(script.count)}}}"#.utf8)
        let saved = FileManager.default.temporaryDirectory.appendingPathComponent("app-pack-\(UUID().uuidString)")
        let store = AppPackStore(bundled: { _ in nil }, saved: saved)
        let none = AppPack(revision: 1, files: [:], text: [:], settings: FeatureSettings())

        func update(_ file: Data?) async -> Bool {
            await store.update(from: URL(string: "https://api.example")!, current: none) {
                $0.url?.path == "/v1/content/app/1.json" ? index : file
            }
        }
        #expect(await !update(nil))
        #expect(store.load() == nil)
        #expect(await update(try (script as NSData).compressed(using: .zlib) as Data))
        #expect(store.load()?.rules == String(decoding: script, as: UTF8.self))
        // The system emptied part of the cache.
        try FileManager.default.removeItem(at: saved.appendingPathComponent(sha256))
        #expect(store.load() == nil)
    }
}
