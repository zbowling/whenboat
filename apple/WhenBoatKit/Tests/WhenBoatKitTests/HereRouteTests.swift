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

    /// Review 2026-12-06 b, finding 2: once added, the parking could be
    /// neither changed nor cleared (the editor hid it for good), and lowering
    /// `Travel time` ate into it (`Drive 0 min + 15 min parking`). The
    /// editor's `Parking and walk` row changes it, `Remove parking and walk`
    /// clears it, and `Travel time` is the travel alone.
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
        // Third review 2026-12-06: Walk, the minutes stepped down to 10, Drive again. The
        // kept parking no longer applies to minutes the rider set as a walk; it used to
        // come back clamped, as `Drive 0 min + 10 min parking`.
        let walked = added.changingMode(to: .walk).settingTravelMinutes(10)
        #expect(walked.accessMinutes == 10 && walked.parkingMinutes == nil)
        let back = walked.changingMode(to: .drive)
        #expect(back.travelMinutes == 10 && back.driveParkingMinutes == nil)
        commute.evening = back
        #expect(Engine.planSegment(commute.plan(.evening)).text == "Drive 10 min + 5 min margin")
        // The same minutes set again as a walk change nothing.
        #expect(added.changingMode(to: .walk).settingTravelMinutes(32) == added.changingMode(to: .walk))
    }

    /// The editor offers both: the stepper on the parking kept apart and the
    /// way to take it out, and its `Travel time` is the travel alone.
    @Test func theEditorCanChangeAndClearTheParking() throws {
        let editor = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/CommuteSetupView.swift"))
        for word in ["window.settingParking($0)", "window.settingParking(nil)", "window.settingTravelMinutes($0)", "window.travelMinutes"] {
            #expect(editor.contains(word), "\(word)")
        }
        #expect(!editor.contains("$window.accessMinutes"), "no control steps the whole minutes past the parking")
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

    /// Review 2026-12-06 b, finding 7: the route's terminal isn't in the
    /// travel table (a new terminal the bundled table predates), so there is
    /// no band to work out. Nothing asks the OS for a position: the screen
    /// appearing, pull to refresh, the switch's tap, a new grant. It used to
    /// ask every time the screen appeared, for a fix nothing could use.
    @Test func aTerminalTheTableLacksTakesNoFix() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600), screen.fix(north: 1600)]
        var table = try #require(DemoTravel.table(.bay))
        table.terminals["sf-ferry-building"] = nil
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { table })
        c.setEnabled(true)
        #expect(screen.typed.from.id == "sf-ferry-building")
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        c.refresh()
        await c.turnedOn()
        fake.change(.granted(precise: true))
        c.hide()
        c.show()
        await c.settle()
        #expect(fake.requested.isEmpty, "no position asked for a terminal without an estimate")
        #expect(!c.refixScheduled)
        // The answer is today's.
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.status == .off)
        #expect(screen.located(c).answer.text == screen.typed.answer.text)
        // The other way (from a terminal the table has) still asks.
        var back = screen
        back.settings.browseRoute = back.settings.browseRoute.flipped
        _ = c.here(for: back.typed, settings: back.settings, now: back.now)
        await c.settle()
        #expect(fake.requested.count == 1)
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
