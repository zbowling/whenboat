import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live-map/cases.json: where the Live boats map opens
// (docs/flows/live-boats.md).

@Suite("Where Live boats opens")
struct LiveOpeningTests {
    nonisolated(unsafe) static let doc = Fixtures.json("live-map/cases.json")

    static func number(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }

    static func terminals(_ any: Any?) -> [LiveTerminal]? {
        (any as? [[String: Any]]).map {
            $0.map {
                LiveTerminal(
                    id: $0["id"] as! String, shortName: $0["id"] as! String,
                    lat: number($0["lat"]), lon: number($0["lon"]), kind: $0["kind"] as? String)
            }
        }
    }

    @Test(arguments: Fixtures.ids(doc["cases"]))
    func opening(_ id: String) throws {
        let c = Fixtures.find(Self.doc["cases"], id)
        let me = try #require(c["me"] as? [String: Any])
        let got = LiveOpening.of(
            lat: Self.number(me["lat"]), lon: Self.number(me["lon"]),
            terminals: try #require(Self.terminals(c["terminals"]) ?? Self.terminals(Self.doc["terminals"])),
            bothDocks: c["bothDocks"] as? Bool ?? false)
        guard let want = c["expect"] as? [String: Any] else {
            #expect(got == nil)
            return
        }
        let center = try #require(want["center"] as? [String: Any])
        let opening = try #require(got)
        #expect(opening.docks == want["docks"] as? [String])
        #expect(abs(opening.lat - Self.number(center["lat"])) < 1e-6)
        #expect(abs(opening.lon - Self.number(center["lon"])) < 1e-6)
        #expect(opening.reachKm == Self.number(want["reachKm"]))
    }
}
