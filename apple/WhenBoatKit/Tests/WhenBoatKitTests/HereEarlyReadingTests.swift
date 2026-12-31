import Foundation
import Testing

@testable import WhenBoatKit

// The first launch (docs/flows/where-you-are.md "Show the first reading"):
// the You line says the fix is on its way, the first usable reading shows the
// distance at once, and only the fix itself decides anything that lasts.

@Suite("From where you are: the first reading")
@MainActor
struct HereEarlyReadingTests {
    /// Hands over `first` early, then waits for `deliver`, as a phone whose Wi-Fi reading comes before GPS.
    final class EarlyProvider: LocationProvider {
        var permission: LocationPermission = .granted(precise: true)
        var injected: Bool { false }
        var onPermissionChange: (@MainActor () -> Void)?
        var first: HereFix?
        private var waiting: CheckedContinuation<HereFix?, Never>?
        var asked: Bool { waiting != nil }

        func requestPermission() async -> LocationPermission { permission }
        func fix(accuracy: LocationAccuracy, timeout: Duration) async -> HereFix? {
            await fix(accuracy: accuracy, timeout: timeout) { _ in }
        }
        func fix(accuracy: LocationAccuracy, timeout: Duration, early: @escaping @MainActor (HereFix) -> Void) async -> HereFix? {
            if let first { early(first) }
            return await withCheckedContinuation { waiting = $0 }
        }
        func deliver(_ fix: HereFix?) {
            let w = waiting
            waiting = nil
            w?.resume(returning: fix)
        }
        func cancel() { deliver(nil) }
    }

    let screen = DemoScreen()

    func controller(_ provider: any LocationProvider) -> HereController {
        let c = HereController(provider: provider, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)
        c.setEnabled(true)
        return c
    }

    func here(_ c: HereController) throws -> TripHere {
        try #require(
            c.tripHere(
                from: "sf-ferry-building", to: "alameda-seaplane", usualMinutes: 10, settings: screen.settings, near: true, now: screen.now)
        )
    }

    @Test func anEarlyReadingShowsTheDistanceAndKeepsNothing() async throws {
        let provider = EarlyProvider()
        let c = controller(provider)
        #expect(try here(c).you == .finding)
        c.show()
        await c.settle(until: { provider.asked })
        #expect(try here(c).you == .finding, "no reading yet")
        provider.deliver(nil)
        await c.settle(until: { c.failed })
        #expect(try here(c).you == .old, "no fix came: nothing is being found any more")

        provider.first = screen.fix(north: 1600, accuracy: 65)
        c.refresh()
        await c.settle(until: { c.beforeEarly != nil })
        let early = try here(c)
        #expect(early.you == .fresh && early.crowMm != nil && early.hereBand != nil)
        #expect(early.early, "its minutes read `about`")
        #expect(early.est == nil, "never remembered as a look")
        #expect(c.pending && c.located == nil && c.tripFix == nil && c.paceHold == nil)

        let fix = screen.fix(north: 1600, accuracy: 8)
        provider.deliver(fix)
        await c.settle(until: { !c.pending })
        #expect(c.fix == fix && c.beforeEarly == nil && c.tripFix != nil)
        #expect(try !here(c).early)
        // The hold is the fix's own, never the rougher reading's, which it could only rise from.
        let plain = FakeLocationProvider(.granted(precise: true))
        plain.fixes = [fix]
        let alone = controller(plain)
        alone.show()
        await alone.settle(until: { alone.fix != nil })
        #expect(try here(c).held == here(alone).held)
    }

    /// The first reading counts in the rider's own way: at car speed it shows the distance and the minutes to a
    /// driver at once, and says nothing about a walk, whose fix is still being found.
    @Test func aFirstReadingAtSpeedCountsForADriveOnly() async throws {
        func early(_ way: GettingThere) async throws -> (here: TripHere, pending: Bool) {
            var settings = screen.settings
            settings.gettingThere = way.rawValue
            settings.gettingThereAsked = true
            let provider = EarlyProvider()
            provider.first = screen.fix(north: 1600, accuracy: 65)
            provider.first?.speedMps = 15
            let c = controller(provider)
            func here() throws -> TripHere {
                try #require(
                    c.tripHere(
                        from: "sf-ferry-building", to: "alameda-seaplane", usualMinutes: 10, settings: settings, near: true,
                        now: screen.now))
            }
            // The screen asks what is known before it shows, as `AppModel` does.
            _ = try here()
            c.show()
            await c.settle(until: { provider.asked })
            return (try here(), c.pending)
        }
        let drive = try await early(.drive)
        #expect(drive.pending && drive.here.early, "the ask goes on")
        #expect(drive.here.you == .fresh && drive.here.crowMm != nil && drive.here.mode == .drive && drive.here.hereBand != nil)
        let walk = try await early(.walk)
        #expect(walk.pending && walk.here.you == .finding && walk.here.crowMm == nil)
        #expect(walk.here.driveFloor == nil && walk.here.tooFar == nil && !walk.here.early)
    }

    @Test func aCancelledFixTakesItsEarlyReadingWithIt() async throws {
        let provider = EarlyProvider()
        provider.first = screen.fix(north: 1600, accuracy: 65)
        let c = controller(provider)
        c.show()
        await c.settle(until: { c.beforeEarly != nil })
        #expect(c.fix != nil)
        c.hide()
        #expect(c.fix == nil && c.beforeEarly == nil)
    }

    @Test func aReadingTooRoughForAWalkIsNotShown() async throws {
        let provider = EarlyProvider()
        provider.first = screen.fix(north: 1600, accuracy: 101)
        let c = controller(provider)
        c.show()
        await c.settle(until: { provider.asked })
        #expect(c.fix == nil)
        #expect(try here(c).you == .finding)
    }

    @Test func aPreciseReadingEndsTheAskAndSoDoesTheBestAfterEightSeconds() {
        // `#expect` can't call a mutating method, so each answer is read first.
        var r = FixReadings(accuracy: .nearestTenMeters)
        let first = r.take(screen.fix(north: 0, accuracy: 65), elapsed: 1)
        let rougher = r.take(screen.fix(north: 0, accuracy: 90), elapsed: 2)
        #expect(!first && !rougher)
        #expect(r.best?.accuracyMeters == 65)
        let precise = r.take(screen.fix(north: 0, accuracy: 30), elapsed: 3)
        #expect(precise)
        var indoors = FixReadings(accuracy: .nearestTenMeters)
        let settled = indoors.take(screen.fix(north: 0, accuracy: 65), elapsed: 8)
        #expect(settled)
        var drive = FixReadings(accuracy: .hundredMeters)
        let enough = drive.take(screen.fix(north: 0, accuracy: 100), elapsed: 1)
        #expect(enough)
    }
}
