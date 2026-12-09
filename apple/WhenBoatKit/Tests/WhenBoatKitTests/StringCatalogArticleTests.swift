import Foundation
import Testing

@testable import WhenBoatKit

// Every String Catalog under apple/ (docs/localization.md, "A time's article
// in the apps' and pages' own words"): Spanish never hard-codes `la` or `las`
// before a time (`a las 1:00` is wrong), a `{x|form}` is used only in a
// language whose engine catalog has that form, and each Spanish `{time|art}`
// sits right before its time and renders `la 1:00` and `las 5:20`.
@Suite("String Catalogs: a time's article")
struct StringCatalogArticleTests {
    /// apple/
    static let apple = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()

    /// The engine's language for a String Catalog language (`fil` is Tagalog).
    static func engineLang(_ catalogLang: String) -> String { catalogLang == "fil" ? "tl" : catalogLang }

    /// (catalog, language, key, value) for every translated value, variations included.
    static let values: [(file: String, lang: String, key: String, value: String)] = {
        guard let e = FileManager.default.enumerator(at: apple, includingPropertiesForKeys: nil) else { return [] }
        let files = e.compactMap { $0 as? URL }.filter {
            $0.pathExtension == "xcstrings" && !$0.path.contains("/build/") && !$0.path.contains("/.build/")
        }
        var out: [(String, String, String, String)] = []
        func walk(_ node: Any, _ file: String, _ lang: String, _ key: String) {
            if let d = node as? [String: Any] {
                if let unit = d["stringUnit"] as? [String: Any], let v = unit["value"] as? String { out.append((file, lang, key, v)) }
                for (k, v) in d where k != "stringUnit" { walk(v, file, lang, key) }
            } else if let a = node as? [Any] {
                for v in a { walk(v, file, lang, key) }
            }
        }
        for url in files {
            let name = String(url.path.dropFirst(apple.path.count + 1))
            guard let data = try? Data(contentsOf: url),
                let doc = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                let strings = doc["strings"] as? [String: Any]
            else { continue }
            for (key, entry) in strings {
                guard let locs = (entry as? [String: Any])?["localizations"] as? [String: Any] else { continue }
                for (lang, loc) in locs { walk(loc, name, lang, key) }
            }
        }
        return out
    }()

    @Test func catalogsAreRead() {
        #expect(Self.values.contains { $0.file == "WhenBoat/Resources/Localizable.xcstrings" && $0.lang == "es" })
        #expect(Self.values.contains { $0.file == "WhenBoatKit/Sources/WhenBoatUI/Resources/Localizable.xcstrings" })
    }

    @Test func spanishNeverHardCodesATimesArticle() throws {
        let hardCoded = try Regex(#"(?i)\b(la|las) %([0-9]+\$)?@"#)
        for v in Self.values where v.lang == "es" {
            #expect(v.value.firstMatch(of: hardCoded) == nil, "\(v.file) \(v.key): \(v.value)")
        }
    }

    @Test func aFormIsUsedOnlyWhereTheLanguageHasIt() throws {
        let form = try Regex(#"\{[A-Za-z][A-Za-z0-9]*\|([A-Za-z][A-Za-z0-9]*)\}"#)
        for v in Self.values {
            for m in v.value.matches(of: form) {
                let name = m.output[1].substring.map(String.init) ?? ""
                for n in ["one", "other"] {
                    #expect(engineCatalog[Self.engineLang(v.lang)]?["@\(name).\(n)"] != nil, "\(v.file) \(v.lang) \(v.key): \(v.value)")
                }
            }
        }
    }

    @Test func spanishArticleSitsBeforeItsTimeAndAgreesWithTheHour() throws {
        let placed = try Regex(#"\{time\|art\} (%([0-9]+\$)?@)"#)
        let spanish = Self.values.filter { $0.lang == "es" && $0.value.contains("{time|art}") }
        #expect(!spanish.isEmpty)
        for v in spanish {
            let m = try #require(v.value.firstMatch(of: placed), "\(v.file) \(v.key): \(v.value)")
            let placeholder = String(m.output[1].substring ?? "")
            for (time, article) in [("1:00 p. m.", "la"), ("01:00", "la"), ("13:00", "las"), ("5:20 p. m.", "las")] {
                let template = v.value.replacingOccurrences(of: "{time|art} \(placeholder)", with: "{time|art} {time}")
                let got = try L10n.fillChecked("es", template, ["time": time], key: v.key)
                #expect(got.contains(" \(article) \(time)"), "\(v.file) \(v.key): \(got)")
            }
        }
    }
}
