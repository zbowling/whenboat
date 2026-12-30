import Foundation
import Testing

@testable import WhenBoatKit

// busy/cases.json: how full a boat usually is (docs/flows/how-full.md).

@Suite("How full the boat usually is")
struct BusyFixtureTests {
    nonisolated(unsafe) static let fx = Fixtures.json("busy/cases.json")
    nonisolated(unsafe) static let cases = fx["cases"] as! [[String: Any]]

    static func group(_ name: String) -> [[String: Any]] { (fx[name] as! [String: Any])["cases"] as! [[String: Any]] }

    static func run(_ c: [String: Any], lang: String = "en", synthetic: Bool = false) -> BusyText? {
        var doc = Fixtures.decode(BusyDoc.self, c["doc"]!)
        if synthetic { doc.synthetic = true }
        let boat = (c["boat"] as? [String: Any]).map { (people: $0["people"] as? Int, bikes: $0["bikes"] as? Int) }
        return Busy.text(
            doc, from: c["from"] as! String, to: c["to"] as! String, departure: Fixtures.date(c["departure"])!, boat: boat, lang: lang)
    }

    @Test(arguments: cases.map { $0["id"] as! String })
    func text(_ id: String) throws {
        let c = Self.cases.first { $0["id"] as? String == id }!
        let got = Self.run(c)
        guard let want = c["expect"] as? [String: Any] else {
            #expect(got == nil)
            return
        }
        let text = try #require(got)
        #expect(!text.demo)
        #expect(text.percent == want["percent"] as? Int)
        #expect(text.level.rawValue == want["level"] as? String)
        #expect(text.icons == want["icons"] as? Int)
        #expect(text.eyebrow == want["eyebrow"] as? String)
        #expect(text.title == want["title"] as? String)
        #expect(text.detail == want["detail"] as? String)
        let bikes = want["bikes"] as? [String: String]
        #expect(text.bikes?.title == bikes?["title"])
        #expect(text.bikes?.detail == bikes?["detail"])
        let row = want["row"] as! [String: Any]
        #expect(text.row.percent == text.percent)
        #expect(text.row.icons == row["icons"] as? Int)
        #expect(text.row.label == row["label"] as? String)
        #expect(text.row.bikes == row["bikes"] as? String)
        #expect(text.row.spoken == row["spoken"] as? String)
    }

    @Test func details() throws {
        let want = (Self.fx["details"] as! [String: Any])["expect"] as! [String: Any]
        let past = try #require(Self.run(Self.cases[0])).past
        for (got, key) in [(past.people, "people"), (past.bikes, "bikes")] {
            let w = want[key] as! [String: Any]
            #expect(got == .init(title: w["title"] as! String, limit: w["limit"] as! String, of: w["of"] as! Int))
        }
        let trips = (want["trips"] as! [[String: Any]]).map {
            BusyPast.Trip(
                day: $0["day"] as! String, people: $0["people"] as! Int, bikes: $0["bikes"] as! Int, spoken: $0["spoken"] as! String)
        }
        #expect(past.trips == trips)
        #expect(past.how == want["how"] as? String)
        #expect(past.source == want["source"] as? String)
    }

    @Test func inventedCountsAreMarked() { #expect(Self.run(Self.cases[0], synthetic: true)?.demo == true) }

    @Test func otherLanguages() throws {
        for l in Self.group("langs") {
            let got = try #require(Self.run(Self.cases[0], lang: l["lang"] as! String))
            #expect(got.title == l["title"] as? String)
            #expect(got.eyebrow == l["eyebrow"] as? String)
            #expect(got.row.spoken == l["spoken"] as? String)
        }
    }

    @Test func notes() {
        for n in Self.group("notes") { #expect(Busy.note(n["date"] as! String, lang: n["lang"] as! String) == n["expect"] as? String) }
    }
}
