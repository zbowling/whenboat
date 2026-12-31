import Foundation
import Testing

@testable import WhenBoatKit

// "From where you are" on iPhone and iPad: what a fix gives the trip on
// screen (docs/domain/travel-time.md "When a fix is taken" and
// "Interactions"), on the fakes of HereLocationTests.

@Suite("From where you are: the route on screen")
@MainActor
struct HereRouteTests {
    /// The editor's side: the parking is kept apart, a second
    /// `Add to travel time` adds again (the minutes never get shorter), and
    /// only a drive takes it.
    @Test func addingParkingKeepsItApartAndNeverShortensTheMinutes() {
        let drive = CommuteWindow(start: "16:00", end: "19:30", accessMinutes: 12, marginMinutes: 5, mode: .drive, placeLabel: "work")
        let once = drive.addingParking(20)
        #expect(once.accessMinutes == 32 && once.parkingMinutes == 20 && once.driveParkingMinutes == 20)
        let twice = once.addingParking(10)
        #expect(twice.accessMinutes == 42 && twice.parkingMinutes == 30)
        var walk = drive
        walk.mode = .walk
        #expect(walk.addingParking(20) == walk)
        var shortened = once
        shortened.accessMinutes = 15
        #expect(shortened.driveParkingMinutes == 15, "never more than the whole minutes")
        shortened.mode = .walk
        #expect(shortened.driveParkingMinutes == nil)
    }

    /// Once added, the parking stays editable: the editor's `Parking and
    /// walk` row changes it, `Remove parking and walk` clears it, and
    /// lowering `Travel time` never eats into it (`Travel time` is the travel
    /// alone, never `Drive 0 min + 15 min parking`).
    @Test func parkingKeptApartCanBeChangedAndCleared() {
        let drive = CommuteWindow(start: "16:00", end: "19:30", accessMinutes: 12, marginMinutes: 5, mode: .drive, placeLabel: "work")
        let added = drive.addingParking(20)
        #expect(added.travelMinutes == 12 && added.accessMinutes == 32)
        // Changed: the whole minutes follow, the travel time stays.
        let less = added.settingParking(8)
        #expect(less.accessMinutes == 20 && less.driveParkingMinutes == 8 && less.travelMinutes == 12)
        // Travel time stepped down: the parking stays whole on top of it.
        let shorter = added.settingTravelMinutes(5)
        #expect(shorter.accessMinutes == 25 && shorter.driveParkingMinutes == 20 && shorter.travelMinutes == 5)
        #expect(added.settingTravelMinutes(0).accessMinutes == 20, "never fewer minutes than the parking the rider gave")
        // Cleared: the minutes are the travel time again, and nothing says parking.
        let cleared = added.settingParking(nil)
        #expect(cleared == drive)
        var commute = DemoData.commute
        commute.evening = added
        #expect(Engine.planSegment(commute.plan(.evening)).text == "Drive 12 min + 20 min parking + 5 min margin")
        commute.evening = less
        #expect(Engine.planSegment(commute.plan(.evening)).text == "Drive 12 min + 8 min parking + 5 min margin")
        commute.evening = cleared
        #expect(commute.plan(.evening).parkingMinutes == nil)
        #expect(Engine.planSegment(commute.plan(.evening)).text == "Drive 12 min + 5 min margin")
        // A saved window whose parking outgrew its minutes (travel time lowered by an earlier build).
        var stale = added
        stale.accessMinutes = 15
        #expect(stale.travelMinutes == 0 && stale.settingTravelMinutes(10).accessMinutes == 25)
        #expect(stale.settingTravelMinutes(10).parkingMinutes == 15)
        // Nothing to change without parking kept apart, or for another way of getting there.
        #expect(drive.settingParking(10) == drive)
        #expect(added.changingMode(to: .walk).settingParking(nil) == added.changingMode(to: .walk))
        #expect(added.changingMode(to: .walk).travelMinutes == 32)
        // A mis-tap to Walk and back keeps the parking with its minutes.
        #expect(added.changingMode(to: .walk).changingMode(to: .drive) == added)
        // Walk, the minutes stepped down to 10, Drive again. The kept parking doesn't
        // apply to minutes the rider set as a walk, so it never comes back clamped
        // as `Drive 0 min + 10 min parking`.
        let walked = added.changingMode(to: .walk).settingTravelMinutes(10)
        #expect(walked.accessMinutes == 10 && walked.parkingMinutes == nil)
        let back = walked.changingMode(to: .drive)
        #expect(back.travelMinutes == 10 && back.driveParkingMinutes == nil)
        commute.evening = back
        #expect(Engine.planSegment(commute.plan(.evening)).text == "Drive 10 min + 5 min margin")
        // The same minutes set again as a walk change nothing.
        #expect(added.changingMode(to: .walk).settingTravelMinutes(32) == added.changingMode(to: .walk))
    }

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
