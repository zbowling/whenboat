import Foundation
import Testing

@testable import WhenBoatKit

// The FROM picker's `Near you` rows on iPhone and iPad (commute-model.md
// "Near you: the picker's closest terminals"): `HereController.nearYou`
// keeps the fix `nearHold` last acted on beside the hold, in memory only,
// and lists the engine's rows from it. On the shipped table's slice around
// Alameda City Hall (near/cases.json `tables.alamedaCityHall`, a public
// landmark), the four Alameda terminals, quickest first.

@Suite("From where you are: the picker's Near you rows")
@MainActor
struct HereNearYouTests {
    static let now = Fixtures.date("2026-12-07T16:40:00-08:00")!
    static let fourAlameda = ["alameda-bohol-circle", "alameda-seaplane", "main-street-alameda", "harbor-bay"]
    static let woodstockDocks = ["alameda-bohol-circle", "jack-london-water-shuttle"]

    /// WhenBoat's `All terminals`, as the fixture case lists it.
    static var listed: [String] {
        Fixtures.find(NearFixtureTests.group("nearYou"), "alameda-city-hall")["listed"] as! [String]
    }

    static func cityHall(accuracy: Double = 15, speed: Double? = nil) -> HereFix {
        HereFix(latE6: 37_765_200, lonE6: -122_242_800, accuracyMeters: accuracy, speedMps: speed, observedAt: now, injected: false)
    }

    /// A controller on the City Hall slice whose first fix has landed.
    static func located(_ fake: FakeLocationProvider) async -> HereController {
        let c = HereController(provider: fake, clock: .fixed(now), loadTable: { Fixtures.nearTable("alamedaCityHall") })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.located != nil })
        return c
    }

    @Test func centralAlamedaListsTheFourAlamedaTerminals() async throws {
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [Self.cityHall()]
        let c = await Self.located(fake)
        let located = try #require(c.located)
        #expect(located.terminal == nil, "between terminals: Closest to me reads Not found yet")
        #expect(located.candidates == ["alameda-bohol-circle", "alameda-seaplane", "main-street-alameda"])
        #expect(c.nearYou(listed: Self.listed) == Self.fourAlameda, "the candidates, then Harbor Bay; Jack London is cut by the cap")
        // Only what the picker lists; its order is not read.
        #expect(c.nearYou(listed: Self.listed.reversed()) == Self.fourAlameda)
        // Woodstock's two docks would be every terminal listed: no group.
        #expect(c.nearYou(listed: Self.woodstockDocks).isEmpty)
    }

    /// A later fix that places nobody (moving, then close and imprecise)
    /// leaves the rows on the hold's own fix.
    @Test func aFixThatPlacesNobodyKeepsTheRows() async {
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [Self.cityHall()]
        let c = await Self.located(fake)
        fake.fixes = [Self.cityHall(speed: 12)]
        c.refresh()
        await c.settle(until: { c.fix?.speedMps == 12 })
        #expect(c.nearYou(listed: Self.listed) == Self.fourAlameda, "a moving fix says nothing")
        fake.fixes = [Self.cityHall(accuracy: 65), Self.cityHall(accuracy: 65)]
        c.refresh()
        await c.settle(until: { c.fix?.accuracyMeters == 65 })
        #expect(c.nearYou(listed: Self.listed) == Self.fourAlameda, "an imprecise close fix counts for nothing")
    }

    /// No rows without the grant or the switch, and the fix goes with them.
    @Test func noGrantOrSwitchNoRows() async {
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [Self.cityHall()]
        let c = await Self.located(fake)
        #expect(c.nearYou(listed: Self.listed).count == 4)
        fake.change(.granted(precise: false))
        #expect(c.nearYou(listed: Self.listed).isEmpty, "approximate")
        #expect(c.nearFix == nil, "no position is kept once the OS stops allowing it")
        fake.change(.granted(precise: true))
        #expect(c.nearYou(listed: Self.listed) == ["alameda-bohol-circle", "alameda-seaplane", "main-street-alameda"], "the hold only")
        c.setEnabled(false)
        #expect(c.nearYou(listed: Self.listed).isEmpty, "the switch off")
        #expect(c.nearFix == nil)
    }

    /// The Mac has no location: no rows.
    @Test func noProviderNoRows() {
        let c = HereController(provider: nil, clock: .fixed(Self.now), loadTable: { Fixtures.nearTable("alamedaCityHall") })
        c.setEnabled(true)
        #expect(c.nearYou(listed: Self.listed).isEmpty)
    }
}
