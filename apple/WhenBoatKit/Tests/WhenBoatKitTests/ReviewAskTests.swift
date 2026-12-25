import Foundation
import Testing

@testable import WhenBoatKit

// When the app may ask for a store rating (docs/flows/store-review.md),
// against service/fixtures/review/cases.json.
@Suite("Store review")
struct ReviewAskTests {
    nonisolated(unsafe) static let doc = Fixtures.json("review/cases.json")

    private func log(_ any: Any?) throws -> ReviewLog {
        let o = try #require(any as? [String: Any])
        return ReviewLog(
            since: Fixtures.date(o["since"]), days: o["days"] as! Int, lastDay: o["lastDay"] as? String, alerts: o["alerts"] as! Int,
            askedAt: Fixtures.date(o["askedAt"]), askedVersion: o["askedVersion"] as? String)
    }

    private func moment(_ any: Any?) throws -> ReviewMoment {
        let o = try #require(any as? [String: Any])
        if o["kind"] as? String == "alertSet" { return .alertSet(leaveBy: try #require(Fixtures.date(o["leaveBy"]))) }
        #expect(o["kind"] as? String == "caughtBoat")
        return .caughtBoat(departure: try #require(Fixtures.date(o["departure"])))
    }

    @Test func theTuningIsTheFixtures() throws {
        let c = try #require(Self.doc["config"] as? [String: Int])
        #expect(
            c == [
                "minAgeDays": Int(ReviewAsk.minAge / 86_400), "minDays": FeatureSettings().ratingDays,
                "minAlerts": FeatureSettings().ratingAlerts,
                "calmMinutes": Int(ReviewAsk.calm / 60), "aboardMinutes": Int(ReviewAsk.aboard / 60),
                "gapDays": Int(ReviewAsk.gap / 86_400), "settleSeconds": Int(ReviewAsk.settle),
            ])
    }

    @Test(arguments: Fixtures.ids(doc["opened"]))
    func opened(_ id: String) throws {
        let c = Fixtures.find(Self.doc["opened"], id)
        var got = try log(c["log"])
        got.opened(now: try #require(Fixtures.date(c["now"])), day: c["day"] as! String, setUpAt: Fixtures.date(c["setUpAt"]))
        #expect(got == (try log(c["expect"])))
    }

    @Test(arguments: Fixtures.ids(doc["due"]))
    func due(_ id: String) throws {
        let c = Fixtures.find(Self.doc["due"], id)
        let got = ReviewAsk.isDue(
            try log(c["log"]), moment: try moment(c["moment"]), now: try #require(Fixtures.date(c["now"])),
            version: c["version"] as! String)
        #expect(got == (c["expect"] as! Bool))
    }

    @Test func theStoreKeepsTheLogUntilReset() throws {
        let name = "review-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let store = ReviewStore(defaults: defaults)
        #expect(store.load() == ReviewLog())
        let now = Date(timeIntervalSince1970: 1_796_000_000)
        store.update {
            $0.opened(now: now, day: "2026-11-30", setUpAt: nil)
            $0.alerts += 1
            $0.asked(now: now, version: "1.3.0")
        }
        #expect(
            ReviewStore(defaults: defaults).load()
                == ReviewLog(since: now, days: 1, lastDay: "2026-11-30", alerts: 1, askedAt: now, askedVersion: "1.3.0"))
        store.reset()
        #expect(store.load() == ReviewLog())
    }
}
