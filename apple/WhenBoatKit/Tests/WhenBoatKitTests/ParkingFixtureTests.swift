import Foundation
import Testing

@testable import WhenBoatKit

// parking/cases.json `text`: what a rider reads (docs/domain/parking.md).

@Suite("Terminal parking")
struct ParkingFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("parking/cases.json")
    static func group(_ name: String) -> Any? { (doc[name] as! [String: Any])["cases"] }

    static func run(_ c: [String: Any], _ style: ClockStyle, lang: String = "en") -> ParkingText? {
        Parking.text(
            Fixtures.decode(ParkingDoc.self, c["doc"]!), terminal: c["terminal"] as! String, at: Fixtures.date(c["at"])!,
            now: Fixtures.date(c["now"])!, fetchedAt: Fixtures.date(c["fetchedAt"])!, style: style, lang: lang)
    }

    static func expectRow(_ got: ParkingText, _ want: Any?) {
        let want = want as! [String: Any]
        #expect(got.title == want["title"] as? String)
        #expect(got.detail == want["detail"] as? String)
        #expect(got.spoken == want["spoken"] as? String)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(group("text"))))
    func text(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.group("text"), sc.id)
        let expected = c["expect"] as! [String: Any]
        let got = try #require(Self.run(c, sc.style))
        Self.expectRow(got, (expected["row"] as! [String: Any])[sc.style.rawValue])
        #expect(got.live == (expected["kind"] as! String == "live"))
        #expect(got.demo == expected["demo"] as! Bool)
        #expect(Fixtures.millis(got.nextChange) == Fixtures.millis(Fixtures.date(expected["nextChange"])))
        guard let facts = (expected["facts"] as? [String: Any])?[sc.style.rawValue] as? [String: [String]] else { return }
        #expect(got.facts.price == facts["price"])
        #expect(got.facts.pay == facts["pay"])
        #expect(got.facts.spaces == facts["spaces"])
        #expect(got.facts.full == facts["full"])
        #expect(got.facts.source == facts["source"])
    }

    @Test(arguments: 0..<Fixtures.cases(group("textLangs")).count)
    func textInEveryLanguage(_ i: Int) throws {
        let t = Fixtures.cases(Self.group("textLangs"))[i]
        let c = Fixtures.find(Self.group("text"), t["case"] as! String)
        let got = try #require(Self.run(c, ClockStyle(rawValue: t["clock"] as! String)!, lang: t["lang"] as! String))
        let expected = t["expect"] as! [String: Any]
        Self.expectRow(got, expected["row"])
        if let price = expected["price"] as? [String] { #expect(got.facts.price == price) }
        if let full = expected["full"] as? [String] { #expect(got.facts.full == full) }
        if let pay = expected["pay"] as? [String] { #expect(got.facts.pay == pay) }
    }

    @Test(arguments: Fixtures.ids(group("nothing")))
    func nothing(_ id: String) {
        #expect(Self.run(Fixtures.find(Self.group("nothing"), id), .h12) == nil)
    }
}
