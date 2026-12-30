import Foundation
import Testing

@testable import WhenBoatKit

/// arrive/cases.json `exact` and `asks`: the router's answer for where the rider is.
@Suite("The router's answer for where the rider is")
struct ExactFixtureTests {
    private static func cases(_ name: String) -> [[String: Any]] {
        (Fixtures.json("arrive/cases.json")[name] as! [String: Any])["cases"] as! [[String: Any]]
    }

    private static func table(_ c: [String: Any]) throws -> TravelTable? {
        let tables = Fixtures.json("travel/cases.json")["tables"] as! [String: Any]
        return try (c["table"] as? String).map { name in
            try #require(TravelTable.decode(json: JSONSerialization.data(withJSONObject: tables[name]!)))
        }
    }

    private static func fix(_ c: [String: Any]) -> HereFix {
        let f = c["fix"] as! [String: Any]
        return HereFix(
            latE6: f["latE6"] as! Int, lonE6: f["lonE6"] as! Int, accuracyMeters: (f["accuracyMeters"] as! NSNumber).doubleValue,
            speedMps: (f["speedMps"] as? NSNumber)?.doubleValue, observedAt: .distantPast, injected: false)
    }

    private static func band(_ any: Any?) -> PaceBand? {
        guard let b = any as? [String: Any] else { return nil }
        return PaceBand(
            loMinutes: b["loMinutes"] as! Int, hiMinutes: b["hiMinutes"] as! Int, reachMinutes: b["reachMinutes"] as! Int,
            floorMinutes: b["floorMinutes"] as! Int, precise: true, agrees: false, observedAt: .distantPast)
    }

    private static func point(_ p: [Int]) -> PointE6 { PointE6(latE6: p[0], lonE6: p[1]) }

    @Test("An answer narrows the table's band")
    func exact() throws {
        for c in Self.cases("exact") {
            let routed = (c["routed"] as? [String: Any]).map { Fixtures.decode(RoutedPaths.self, $0) }
            let got = Engine.exactBand(
                table: try Self.table(c), terminal: c["terminal"] as! String, mode: TravelMode(rawValue: c["mode"] as! String)!,
                fix: Self.fix(c), point: Self.point(c["point"] as! [Int]), routed: routed, band: Self.band(c["band"])!)
            var want = Self.band(c["expect"])
            want?.exact = true
            #expect(got == want, "\(c["id"] as! String)")
        }
    }

    @Test("When the router is asked")
    func asks() throws {
        for c in Self.cases("asks") {
            let got = Engine.asksHere(
                table: try Self.table(c), terminal: c["terminal"] as! String, fix: Self.fix(c), near: c["near"] as! Bool,
                banded: c["banded"] as! Bool, answered: (c["answered"] as! [[Int]]).map(Self.point))
            #expect(got == (c["expect"] as! Bool), "\(c["id"] as! String)")
        }
    }
}
