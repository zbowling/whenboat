import Foundation
import Testing

@testable import WhenBoatKit

// trip-check/cases.json: the notification after an On my way trip
// (docs/flows/trip-check.md), decided by the engine and by the script the apps
// can download (docs/domain/content-packs.md#the-rules).

@Suite("After an On my way trip")
struct TripCheckFixtureTests {
    nonisolated(unsafe) static let file = Fixtures.json("trip-check/cases.json")
    nonisolated(unsafe) static let cases = file["cases"]

    @Test(arguments: Fixtures.ids(cases))
    func check(_ id: String) async throws { try await check(id, rules: nil) }

    #if canImport(JavaScriptCore)
    @Test(arguments: Fixtures.ids(cases))
    func script(_ id: String) async throws {
        let script = Fixtures.root.deletingLastPathComponent().appendingPathComponent("content/rules.js")
        let rules = RuleScript(try String(contentsOf: script, encoding: .utf8), limit: 20)
        try await check(id, rules: rules)
        // Not the built-in rule's answer.
        #expect(await rules.answer("tripCheck", ["cancelled": true]) == Data(#"{"ask":false}"#.utf8))
    }
    #endif

    private func check(_ id: String, rules: RuleScript?) async throws {
        let c = Fixtures.find(Self.cases, id)
        let t = c["trip"] as! [String: Any]
        let lang = c["lang"] as! String
        let lot = (t["parking"] as? [String: Any]).map {
            TripCheck.Lot(
                doc: Fixtures.decode(ParkingDoc.self, Self.file["doc"]!), terminal: $0["terminal"] as! String, at: Fixtures.date($0["at"])!,
                fetchedAt: Fixtures.date($0["fetchedAt"])!)
        }
        let trip = TripCheck.Trip(
            scheduled: Fixtures.date(t["scheduled"])!, departure: Fixtures.date(t["departure"])!, cancelled: t["cancelled"] as! Bool,
            stopped: (t["stopped"] as? String).map { LiveTripStopped(rawValue: $0)! }, timeZone: t["timeZone"] as! String, parking: lot)
        let got = await TripCheck.make(
            trip, now: Fixtures.date(c["now"])!, style: ClockStyle(rawValue: c["clock"] as! String)!, lang: lang, rules: rules)
        guard let want = c["expect"] as? [String: Any] else {
            #expect(got == nil)
            return
        }
        let check = try #require(got)
        #expect(check.at == Fixtures.date(want["at"]))
        #expect(check.title == want["title"] as? String)
        #expect(check.body == want["body"] as? String)
        #expect(TripCheck.made(lang: lang) == want["made"] as? String)
        #expect(TripCheck.missed(lang: lang) == want["missed"] as? String)
    }
}
