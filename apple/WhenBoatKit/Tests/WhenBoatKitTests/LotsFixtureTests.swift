import Foundation
import Testing

@testable import WhenBoatKit

// lots/cases.json: how busy the ferry lots look on the 3D Bay (docs/flows/parked-cars.md).

@Suite("Cars in the ferry lots")
struct LotsFixtureTests {
    private struct Rule: LotRule, Decodable {
        var at: String
        var away: [String]
        var back: Int
    }
    nonisolated(unsafe) static let fx = Fixtures.json("lots/cases.json")
    nonisolated(unsafe) static let cases = fx["cases"] as! [[String: Any]]

    @Test(arguments: cases.map { $0["id"] as! String })
    func share(_ id: String) {
        let c = Self.cases.first { $0["id"] as? String == id }!
        let rule = Fixtures.decode(Rule.self, c["rule"] ?? Self.fx["rule"]!)
        let doc = (c["doc"] as? [String: Any]).map { Fixtures.decode(BusyDoc.self, $0) }
        let got = Lots.share(rule, doc, zone: Self.fx["timeZone"] as! String, at: Fixtures.date(c["at"])!)
        #expect(abs(got - (c["share"] as! NSNumber).doubleValue) < 0.0005)
    }

    @Test func places() {
        for c in Self.fx["places"] as! [[String: Any]] {
            let spaces = (c["counts"] as! [Int]).reduce(0, +)
            let (most, share) = ((c["most"] as! NSNumber).doubleValue, (c["share"] as! NSNumber).doubleValue)
            #expect(Lots.places(spaces, most: most, share: share) == c["expect"] as? Int)
        }
    }
}
