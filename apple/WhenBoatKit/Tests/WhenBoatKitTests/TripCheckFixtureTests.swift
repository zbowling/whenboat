import Foundation
import Testing

@testable import WhenBoatKit

// trip-check/cases.json: the notification after an On my way trip (docs/flows/trip-check.md).

@Suite("After an On my way trip")
struct TripCheckFixtureTests {
    nonisolated(unsafe) static let file = Fixtures.json("trip-check/cases.json")
    nonisolated(unsafe) static let cases = file["cases"]

    @Test(arguments: Fixtures.ids(cases))
    func check(_ id: String) throws {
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
        let got = TripCheck.make(
            trip, now: Fixtures.date(c["now"])!, style: ClockStyle(rawValue: c["clock"] as! String)!, lang: lang)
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
