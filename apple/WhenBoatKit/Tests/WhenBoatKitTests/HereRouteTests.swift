import Foundation
import Testing

@testable import WhenBoatKit

// "From where you are" on iPhone and iPad: what a fix gives the trip on
// screen (docs/domain/travel-time.md "When a fix is taken" and
// "Interactions"), on the fakes of HereLocationTests.

@Suite("From where you are: the route on screen")
@MainActor
struct HereRouteTests {
    /// The trip's terminal isn't in the travel table (a terminal the bundled
    /// table predates): no estimate, and the answer is the typed one. The
    /// other way, from a terminal the table has, takes one from the same fix.
    @Test func aTerminalTheTableLacksHasNoEstimate() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        var table = try #require(DemoTravel.table(.bay))
        table.terminals["sf-ferry-building"] = nil
        let c = screen.controller(fake, table: table)
        c.setEnabled(true)
        #expect(screen.from == "sf-ferry-building")
        _ = screen.found(c)
        c.show()
        await c.settle(until: { c.fix != nil })
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .off && here.offReason == .noTable)
        #expect(screen.located(c).answer.text == screen.typed.answer.text)
        var back = screen
        (back.from, back.to) = (screen.to, screen.from)
        #expect(back.found(c)?.driveFloor != nil)
        #expect(fake.requested.count == 1)
    }

    /// A fresh reading too rough for the route gives no estimate,
    /// so it never counts as usable: the screen reopening asks again, and the
    /// precise reading available then gives the band. (A rough reading used
    /// to count as usable by its age alone, and no re-fix follows a reading
    /// that gives no band.)
    @Test func aFreshButRoughReadingDoesNotStopTheNextShowAsking() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600, accuracy: 400), screen.fix(north: 1600, accuracy: 400)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        #expect(fake.requested == [.nearestTenMeters, .best])
        #expect(screen.found(c)?.here?.offReason == .rough)
        #expect(!c.refixScheduled)
        c.hide()
        fake.fixes = [screen.fix(north: 1600)]
        c.show()
        await c.settle()
        #expect(fake.requested.count == 3, "the reopened screen asks again")
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .band)
        #expect(c.refixScheduled)
    }
}
