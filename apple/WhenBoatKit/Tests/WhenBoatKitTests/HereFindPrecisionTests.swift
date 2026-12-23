import Foundation
import Testing

@testable import WhenBoatKit

// Finding the terminal on iPhone and iPad (docs/platforms/apple.md "Fixes"):
// a fix the near hold would count for nothing near close terminals
// (`close && !precise`) gets one retry at the best accuracy, as a `rough`
// fix does, and the more accurate of the two is kept. Far from close
// terminals, and for a typed route's band, the first fix decides.

@Suite("From where you are: finding the terminal's precision")
@MainActor
struct HereFindPrecisionTests {
    /// About 650 m west of the demo Seaplane terminal, in Main Street's walk grid too: a close fix.
    static func westAlameda(accuracy: Double, at: Date) -> HereFix {
        HereFix(latE6: 37_776_400, lonE6: -122_303_300, accuracyMeters: accuracy, speedMps: nil, observedAt: at, injected: false)
    }

    /// Indoors the first reading is Wi-Fi at 65 m, which near close terminals
    /// counts for nothing in `nearHold` (`close && !precise`), and GPS at 8 m
    /// follows. Finding the terminal, that fix gets the `rough` fix's retry at
    /// best, so each ask lands the 8 m one and the confirming fix 20 s later
    /// confirms the terminal (Android's walk request waits for it the same way).
    @Test func anImpreciseFixNearCloseTerminalsGetsTheRetryAtBest() async throws {
        let screen = DemoScreen()
        let now = NowBox(screen.now)
        let later = screen.now.addingTimeInterval(Double(NearConstants.holdConfirmSeconds))
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [
            Self.westAlameda(accuracy: 65, at: screen.now), Self.westAlameda(accuracy: 8, at: screen.now),
            Self.westAlameda(accuracy: 65, at: later), Self.westAlameda(accuracy: 8, at: later),
        ]
        let c = HereController(provider: fake, clock: WBClock { now.value }, loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)  // the test sends the confirming fix itself
        #expect(c.nearest(Self.westAlameda(accuracy: 65, at: screen.now)).close, "the spot is near close terminals")
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters, .best], "65 m is not rough (150 m), but it is over 30 m near close terminals")
        #expect(c.fix?.accuracyMeters == 8)
        #expect(c.nearHold?.challenger != nil, "a close pick waits for its confirming fix")
        #expect(c.located == nil)
        // Enough for the first run to show a trip, never as a confirmed terminal.
        #expect(c.findOutcome == .likely)
        #expect(c.likely?.terminal == "alameda-seaplane" && c.likely?.confirmed == false)
        // The confirming fix, 20 s later (the controller's own wait is real time; a refresh stands in for it).
        now.value = later
        c.refresh()
        await c.settle(until: { fake.requested.count >= 4 && c.located != nil })
        #expect(fake.requested == [.nearestTenMeters, .best, .nearestTenMeters, .best])
        #expect(c.located?.terminal == "alameda-seaplane")
        #expect(c.findOutcome == .found)
        #expect(c.likely == nil, "a confirmed terminal replaces the first fix's")
    }

    /// The OS's prompt closing can make the app inactive for a moment, which
    /// cancels the first request. That is not an answer: setup keeps looking,
    /// and the request at the next show decides.
    @Test func aRequestCancelledByTheScreenGoingAwayIsNotAFailure() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        // One for the cancelled request, one for the next.
        fake.fixes = [Self.westAlameda(accuracy: 8, at: screen.now), Self.westAlameda(accuracy: 8, at: screen.now)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)
        c.setEnabled(true)
        c.show()
        #expect(c.findOutcome == .pending)
        c.hide()
        #expect(c.fix == nil)
        #expect(c.findOutcome == .pending, "a cancelled request found nothing out")
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(c.findOutcome == .likely)
    }

    /// commute-model.md "Never towards where you are": indoors in Alameda the fix stays at 65 m, so between close
    /// terminals nothing is located, yet its straight lines already say the
    /// rider is at Seaplane Lagoon's end. `tripFix` hands them to
    /// `chooseTrip`, which turns San Francisco → Seaplane round.
    @Test func anIndoorFixLocatesNothingButTurnsATripTowardsHereRound() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [Self.westAlameda(accuracy: 65, at: screen.now), Self.westAlameda(accuracy: 65, at: screen.now)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(c.located == nil, "an imprecise fix between close terminals is held for nothing")
        let fix = try #require(c.tripFix)
        let seaplane = try #require(fix.crowMm["alameda-seaplane"])
        let sf = try #require(fix.crowMm["sf-ferry-building"])
        #expect(seaplane < sf)
        #expect(fix.onLand, "west Alameda has roads")
        let catalog = TripCatalog(
            terminals: ["sf-ferry-building", "alameda-seaplane"].map { TerminalRef(id: $0, name: $0, shortName: $0) },
            pairs: [
                TripPair(from: "sf-ferry-building", to: "alameda-seaplane"), TripPair(from: "alameda-seaplane", to: "sf-ferry-building"),
            ],
            replacedBy: [:])
        let input = TripChooser.Input(
            catalog: catalog, boards: [], timeZone: "America/Los_Angeles", now: screen.now, trip: nil, pick: nil, located: nil,
            memory: [], seed: TripPair(from: "sf-ferry-building", to: "alameda-seaplane"), fix: fix)
        #expect(TripChooser.choose(input).pair == TripPair(from: "alameda-seaplane", to: "sf-ferry-building"))
        // The same fix with the switch off is no input at all.
        c.setEnabled(false)
        #expect(c.tripFix == nil)
    }

    /// A rougher retry never replaces the first fix.
    @Test func aRougherRetryKeepsTheFirstFix() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [Self.westAlameda(accuracy: 65, at: screen.now), Self.westAlameda(accuracy: 90, at: screen.now)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters, .best])
        #expect(c.fix?.accuracyMeters == 65)
    }

    /// Far from close terminals the first fix decides: a 65 m walk fix (not
    /// rough) gets no retry, so the rider never waits for needless precision.
    @Test func farFromCloseTerminalsAnImpreciseFixGetsNoRetry() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let far = screen.fix(north: 1600, accuracy: 65)
        fake.fixes = [far, screen.fix(north: 1600, accuracy: 8)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        #expect(!c.nearest(far).close, "only San Francisco's walk grid holds the spot")
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters])
        #expect(c.fix?.accuracyMeters == 65)
        #expect(fake.fixes.count == 1, "the 8 m reading was never asked for")
    }

    /// Only finding the terminal waits for precision: a 65 m walk fix near
    /// close terminals, for a typed route's band, is kept with no retry.
    @Test func notFindingTheTerminalAnImpreciseCloseFixGetsNoRetry() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let close = Self.westAlameda(accuracy: 65, at: screen.now)
        fake.fixes = [close, Self.westAlameda(accuracy: 8, at: screen.now)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        #expect(!c.findsTerminal)
        #expect(c.nearest(close).close && !c.nearest(close).precise, "the spot is near close terminals")
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters])
        #expect(c.fix?.accuracyMeters == 65)
        #expect(fake.fixes.count == 1, "the 8 m reading was never asked for")
    }

    /// A single-route companion (Woodstock) judges `close` by its own two
    /// ends (`nearerEnd`), not by every terminal in the table.
    @Test func aCompanionJudgesCloseByItsOwnTwoEnds() async throws {
        let screen = DemoScreen()
        // Between the demo water-shuttle docks, inside both walk grids.
        func between(_ accuracy: Double) -> HereFix {
            HereFix(
                latE6: 37_791_000, lonE6: -122_284_000, accuracyMeters: accuracy, speedMps: nil, observedAt: screen.now,
                injected: false)
        }
        let shuttle = FakeLocationProvider(.granted(precise: true))
        shuttle.fixes = [between(65), between(8)]
        let w = HereController(provider: shuttle, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.waterShuttle) })
        w.findsTerminal = true
        w.onlyBetween = .waterShuttle
        w.confirmDelay = .seconds(3600)  // no confirming fix mid-test on a slow runner
        #expect(w.nearest(between(65)).close)
        w.setEnabled(true)
        w.show()
        await w.settle(until: { w.fix != nil })
        #expect(shuttle.requested == [.nearestTenMeters, .best], "over 30 m between its two close docks")
        #expect(w.fix?.accuracyMeters == 8)

        // West Alameda is near close terminals of the whole table, but Harbor
        // Bay's walk grid doesn't hold it: for a Seaplane–Harbor Bay pair the
        // first fix decides.
        let west = Self.westAlameda(accuracy: 65, at: screen.now)
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [west, Self.westAlameda(accuracy: 8, at: screen.now)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        #expect(c.nearest(west).close, "every terminal: close")
        c.onlyBetween = FixedPair(region: "sfbay", a: "alameda-seaplane", b: "harbor-bay")
        #expect(!c.nearest(west).close, "its own two ends: not close")
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters])
        #expect(c.fix?.accuracyMeters == 65)
    }
}
