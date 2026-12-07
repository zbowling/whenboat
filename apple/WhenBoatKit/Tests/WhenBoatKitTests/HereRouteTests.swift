import Foundation
import Testing

@testable import WhenBoatKit

// "From where you are" on iPhone and iPad: which route a fix is asked for
// (docs/domain/travel-time.md "When a fix is taken" and "Interactions"), on
// the fakes of HereLocationTests.

/// Code review 2026-12-06 (findings 2 and 7): what a fix is asked for, and
/// the parking a drive commute's band takes.
@Suite("From where you are: the route on screen")
@MainActor
struct HereRouteTests {
    /// Finding 2: a drive commute whose minutes leave parking out, with the
    /// rider's own 20 min added in the editor (`Add to travel time`), at San
    /// Francisco, whose usual parking is 8. The band's upper bound takes the
    /// rider's 20 (74 min), not the table's 8 (62 min, which let the rider
    /// leave 12 minutes later), and the footnote keeps the parking apart.
    @Test func aDriveCommuteKeepsTheRidersOwnParking() async throws {
        var screen = DemoScreen(commute: true)  // Mon 4:48 PM: the evening window, from San Francisco
        var commute = try #require(screen.settings.defaultCommute)
        commute.evening.mode = .drive
        commute.evening.accessMinutes = 12
        commute.evening = commute.evening.addingParking(20)
        screen.settings.commutes = [commute]
        // Saved and read back, as the settings store does.
        let saved = try JSONDecoder().decode(UserSettings.self, from: JSONEncoder().encode(screen.settings))
        screen.settings = saved
        #expect(screen.typed.from.id == "sf-ferry-building")
        #expect(screen.typed.plan.accessMinutes == 32)
        #expect(screen.typed.answer.footnote.first { $0.kind == .plan }?.text == "Drive 12 min + 20 min parking + 5 min margin")
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 12_000)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        #expect(c.parkAndWalkDefault(terminal: "sf-ferry-building") == 8)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        let band = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now)?.band)
        #expect(band.hiMinutes == 74, "the rider's 20 min parking, not the table's 8 (62)")
    }

    /// Review of the finding 2 fix: a mode switch away from Drive and back (a
    /// mis-tap, a later edit) kept the 32 min but dropped the 20 min parking
    /// in them, so the band took the table's 8 again (hi 62, not 74) and the
    /// footnote went back to `Drive 32 min + 5 min margin`.
    @Test func aModeSwitchAndBackKeepsTheRidersOwnParking() async throws {
        var screen = DemoScreen(commute: true)
        var commute = try #require(screen.settings.defaultCommute)
        commute.evening.mode = .drive
        commute.evening.accessMinutes = 12
        commute.evening = commute.evening.addingParking(20).changingMode(to: .walk).changingMode(to: .drive)
        #expect(commute.plan(.evening).parkingMinutes == 20)
        #expect(commute.plan(.evening).accessMinutes == 32)
        screen.settings.commutes = [commute]
        #expect(screen.typed.answer.footnote.first { $0.kind == .plan }?.text == "Drive 12 min + 20 min parking + 5 min margin")
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 12_000)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        let band = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now)?.band)
        #expect(band.hiMinutes == 74)
        // While it walks, the parking counts for nothing.
        #expect(commute.evening.changingMode(to: .walk).driveParkingMinutes == nil)
    }

    /// Finding 2, the editor's side: the parking is kept apart, a second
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

    /// Finding 7: with the switch on, a commute window that bikes has no
    /// estimate, so nothing asks for a fix (the screen appearing, pull to
    /// refresh, the switch's tap) and no re-fix waits.
    @Test func aCommuteThatBikesTakesNoFix() async {
        let screen = DemoScreen(at: "2026-12-07T08:00:00-08:00", commute: true)
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600), screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        #expect(screen.typed.plan.mode == .bike)
        // The app's recompute builds the screen's state before it shows.
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
        c.show()
        await c.settle()
        #expect(fake.requested.isEmpty, "no fix for a way of getting there without an estimate")
        #expect(!c.refixScheduled, "and none scheduled")
        c.refresh()
        await c.turnedOn()
        await c.settle()
        #expect(fake.requested.isEmpty)
        #expect(!c.refixScheduled)
    }

    /// Review of the finding 7 fix: the screen shows before its first state
    /// (no timetable yet at launch), on a commute that bikes. Nothing is
    /// asked for then: the first state is a bike's, which has no estimate.
    /// (The controller used to assume a walk and ask the OS for a fix.)
    @Test func aShowBeforeTheFirstStateAsksNothingForABike() async {
        let screen = DemoScreen(at: "2026-12-07T08:00:00-08:00", commute: true)
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        c.show()
        await c.settle()
        #expect(fake.requested.isEmpty, "no state yet: nothing asked")
        #expect(screen.typed.plan.mode == .bike)
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
        await c.settle()
        #expect(fake.requested.isEmpty)
        #expect(!c.refixScheduled)
    }

    /// The same order on a walk: the first state asks for its fix.
    @Test func aShowBeforeTheFirstStateAsksOnceTheWalkIsKnown() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        c.show()
        await c.settle()
        #expect(fake.requested.isEmpty)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        await c.settle()
        #expect(fake.requested.count == 1)
    }

    /// Finding 7: the screen turns from the evening walk to the morning bike
    /// (a flip) while visible: the re-fix stops. Back to the walk with its
    /// band still usable, the re-fix waits again and nothing new is asked.
    @Test func aRouteThatTurnsToBikeStopsTheReFix() async {
        var screen = DemoScreen(commute: true)
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        #expect(fake.requested.count == 1 && c.refixScheduled)
        screen.settings.directionOverride = DirectionOverride(direction: .morning, setAt: screen.now)
        #expect(screen.typed.plan.mode == .bike)
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
        await c.settle()
        #expect(!c.refixScheduled, "no estimate for the bike, so no re-fix")
        screen.settings.directionOverride = nil
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        await c.settle()
        #expect(fake.requested.count == 1, "the walk's band is still usable")
        #expect(c.refixScheduled)
    }

    /// Finding 7: a fresh reading too rough for the route gives no estimate,
    /// so it never counts as usable: the screen reopening asks again, and the
    /// precise reading available then gives the band. (A rough reading used
    /// to count as usable by its age alone, and no re-fix follows a reading
    /// that gives no band.)
    @Test func aFreshButRoughReadingDoesNotStopTheNextShowAsking() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600, accuracy: 400), screen.fix(north: 1600, accuracy: 400)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        #expect(fake.requested == [.nearestTenMeters, .best])
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now)?.offReason == .rough)
        #expect(!c.refixScheduled)
        c.hide()
        fake.fixes = [screen.fix(north: 1600)]
        c.show()
        await c.settle()
        #expect(fake.requested.count == 3, "the reopened screen asks again")
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.status == .band)
        #expect(c.refixScheduled)
    }
}
