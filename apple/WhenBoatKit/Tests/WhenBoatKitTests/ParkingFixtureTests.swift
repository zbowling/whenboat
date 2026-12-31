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

    static func hour(_ h: [String: Any]) -> ParkingHour {
        ParkingHour(
            label: h["label"] as? String, percent: h["percent"] as! Int, band: ParkingBand(rawValue: h["band"] as! String)!,
            here: h["here"] as! Bool, spoken: h["spoken"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("drives")))
    func drives(_ id: String) {
        let c = Fixtures.find(Self.group("drives"), id)
        var settings = UserSettings()
        settings.gettingThere = c["gettingThere"] as! String
        if let t = c["terminal"] as? [String: Any] {
            let own = t["ownTime"] as! Bool, drove = t["drove"] as! Bool
            settings.terminals["a"] = TerminalTime(
                typedMinutes: own || drove ? 20 : nil, ownTime: own, drove: drove, gettingThere: t["gettingThere"] as? String)
        }
        let home = SavedPlace(id: "home", name: "Home", latE6: 37_800_000, lonE6: -122_400_000)
        let place = (c["place"] as? String).map { FromEnd.place(home, mode: GettingThere(rawValue: $0)!, minutes: 12) }
        #expect(Parking.drives(Parking.settings(settings, from: place, terminal: "a"), to: "a") == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("reaches")))
    func reaches(_ id: String) throws {
        let c = Fixtures.find(Self.group("reaches"), id)
        let got = Parking.reachesLot(
            scheduledDeparture: try #require(Fixtures.date(c["scheduledDeparture"])), marginMinutes: c["marginMinutes"] as! Int,
            parkAndWalkMinutes: c["parkAndWalkMinutes"] as? Int, now: Fixtures.date(c["now"]))
        #expect(got == Fixtures.date(c["expect"]))
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(group("rows"))))
    func rows(_ sc: StyledCase) {
        let c = Fixtures.find(Self.group("rows"), sc.id)
        let expected = c["expect"] as! [String: Any]
        let got = Parking.rows(
            Fixtures.decode(ParkingDoc.self, c["doc"]!), terminal: c["terminal"] as! String,
            ats: (c["ats"] as! [Any]).map { Fixtures.date($0) }, style: sc.style)
        let rows = (expected["rows"] as! [Any]).map { r -> ParkingRows.Row? in
            guard let r = r as? [String: Any] else { return nil }
            return .init(percent: r["percent"] as! Int, band: ParkingBand(rawValue: r["band"] as! String)!, label: r["label"] as! String)
        }
        #expect(got.rows == rows)
        let divider = expected["divider"] as? [String: Any]
        #expect(got.divider?.index == divider?["index"] as? Int)
        #expect(got.divider?.label == (divider?["label"] as? [String: Any])?[sc.style.rawValue] as? String)
        #expect(got.demo == expected["demo"] as! Bool)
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
        let fill = expected["fill"] as? [String: Any]
        #expect(got.fill?.percent == fill?["percent"] as? Int)
        #expect(got.fill?.band.rawValue == fill?["band"] as? String)
        #expect(got.fill?.live == fill?["live"] as? Bool)
        #expect((got.fill?.live == false) == (expected["kind"] as! String == "usual"))
        if let hours = (expected["hours"] as? [String: Any])?[sc.style.rawValue] as? [[String: Any]] {
            #expect(got.hours == hours.map(Self.hour))
        }
        guard let facts = (expected["facts"] as? [String: Any])?[sc.style.rawValue] as? [String: [String]] else { return }
        #expect(got.facts.price == facts["price"])
        #expect(got.facts.pay == facts["pay"])
        #expect(got.facts.spaces == facts["spaces"])
        #expect(got.facts.full == facts["full"])
        #expect(got.facts.validate == facts["validate"])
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
