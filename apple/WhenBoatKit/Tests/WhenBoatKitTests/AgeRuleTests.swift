import Foundation
import Testing

@testable import WhenBoatKit

// The rider's age group (docs/flows/age.md), against service/fixtures/age/cases.json.
@Suite("Age group")
struct AgeRuleTests {
    nonisolated(unsafe) static let doc = Fixtures.json("age/cases.json")

    private func answer(_ any: Any?) throws -> AgeAnswer {
        let o = try #require(any as? [String: Any])
        switch o["kind"] as? String {
        case "range": return .range(lower: o["lower"] as? Int, upper: o["upper"] as? Int)
        case "notShared": return .notShared
        default:
            #expect(o["kind"] as? String == "unavailable")
            return .unavailable
        }
    }

    @Test func theAgesAreTheFixtures() {
        #expect(Self.doc["config"] as? [String: Int] == ["teenFrom": AgeGroup.teenFrom, "adultFrom": AgeGroup.adultFrom])
    }

    @Test(arguments: Fixtures.ids(doc["group"]))
    func group(_ id: String) throws {
        let c = Fixtures.find(Self.doc["group"], id)
        #expect(AgeGroup(try answer(c["answer"])).rawValue == c["group"] as? String)
    }

    @Test func allows() throws {
        for c in try #require(Self.doc["allows"] as? [[String: Any]]) {
            let group = try #require(AgeGroup(rawValue: c["group"] as! String))
            #expect(group.allowsSharing == (c["sharing"] as! Bool), "\(group)")
            #expect(group.allowsAlerts == (c["alerts"] as! Bool), "\(group)")
        }
    }
}
