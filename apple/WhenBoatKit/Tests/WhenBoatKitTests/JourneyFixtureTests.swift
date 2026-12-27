import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/labels/cases.json: the journey line above FROM
// (docs/domain/commute-model.md "The journey line"). No times, so one run
// per case.

@Suite("Journey line")
struct JourneyFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("labels/cases.json")
    static func group(_ name: String) -> Any? { (doc[name] as! [String: Any])["cases"] }

    static func said(_ any: Any?) -> Said? {
        (any as? [String: Any]).map { Said(text: $0["text"] as! String, spoken: $0["spoken"] as! String) }
    }

    static func mm(_ any: Any?) -> Int64? { (any as? NSNumber).map { $0.int64Value } }

    @Test(arguments: Fixtures.ids(group("distanceUnits")))
    func distanceUnits(_ id: String) {
        let c = Fixtures.find(Self.group("distanceUnits"), id)
        #expect(Journey.distanceUnits(region: c["region"] as? String).rawValue == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("hereDistances")))
    func hereDistance(_ id: String) throws {
        let c = Fixtures.find(Self.group("hereDistances"), id)
        let units = try #require(DistanceUnits(rawValue: c["units"] as! String))
        #expect(Journey.hereDistance(crowMm: try #require(Self.mm(c["crowMm"])), units: units) == Self.said(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("legLabels")))
    func legLabel(_ id: String) throws {
        let c = Fixtures.find(Self.group("legLabels"), id)
        let got = Journey.legLabel(
            basis: PaceFixtureTests.footnoteBasis(c["basis"]), ownWay: c["ownWay"] as! Bool, hereBand: c["hereBand"] as! Bool,
            accessTo: try #require(AccessTarget(rawValue: c["accessTo"] as! String)))
        #expect(got == Self.said(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("youLocations")))
    func youLocation(_ id: String) throws {
        let c = Fixtures.find(Self.group("youLocations"), id)
        let got = Journey.youLocation(
            grant: try #require(LocationGrant(rawValue: c["grant"] as! String)),
            fix: c["fix"] is [String: Any] ? Fixtures.fix(c["fix"]) : nil,
            mode: try #require(TravelMode(rawValue: c["mode"] as! String)), now: try #require(Fixtures.date(c["now"])))
        let e = c["expect"] as! [String: Any]
        #expect(got.location == YouLocation(rawValue: e["location"] as! String))
        #expect(Fixtures.millis(got.until) == Fixtures.millis(Fixtures.date(e["until"])))
    }

    @Test(arguments: Fixtures.ids(group("youLines")))
    func youLine(_ id: String) throws {
        let c = Fixtures.find(Self.group("youLines"), id)
        let i = c["input"] as! [String: Any]
        let got = Journey.youLine(
            YouLineInput(
                location: try #require(YouLocation(rawValue: i["location"] as! String)), atFrom: i["atFrom"] as! Bool,
                atTo: i["atTo"] as! Bool, crowMm: Self.mm(i["crowMm"]),
                units: try #require(DistanceUnits(rawValue: i["units"] as! String)),
                basis: PaceFixtureTests.footnoteBasis(i["basis"]), ownWay: i["ownWay"] as! Bool, hereBand: i["hereBand"] as! Bool,
                early: i["early"] as! Bool, accessTo: try #require(AccessTarget(rawValue: i["accessTo"] as! String)),
                from: i["from"] as! String))
        let e = c["expect"] as! [String: Any]
        let want = (e["line"] as? [String: Any]).map {
            YouLine(
                text: $0["text"] as! String, distance: $0["distance"] as! String, leg: $0["leg"] as? String,
                spoken: $0["spoken"] as! String)
        }
        #expect(got.line == want)
        #expect(got.spokenFrom == e["spokenFrom"] as! String)
    }
}
