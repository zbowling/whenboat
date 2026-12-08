import Foundation
import Testing

@testable import WhenBoatKit

// The journey line on the main screen (docs/domain/commute-model.md "The
// journey line"): `ClockState.tripLocated` hands the engine's `youLine` the
// answer's own basis and `atFrom`, and the estimate's fix. The strings are
// pinned by `JourneyFixtureTests`; this checks the wiring.

@Suite("Journey line: the main screen's wiring")
struct JourneyWiringTests {
    static func typed() throws -> ClockState { try TripAnswerTests.state(DemoData.tripSettings(UserSettings())) }

    /// No estimate from here (the typed time), a fresh fix: what `tripHere` gives far away.
    static func found(
        you: YouLocation = .fresh, youUntil: Date? = nil, crowMm: Int64? = 66_000_000, atFrom: Bool = false, atTo: Bool = false,
        ownWay: Bool = false, hereBand: PaceBand? = nil
    ) -> TripHere {
        TripHere(
            here: nil, mode: nil, held: nil, hereBand: hereBand, driveFloor: nil, atFrom: atFrom, suppressReach: atFrom, askMode: false,
            est: nil, you: you, youUntil: youUntil, crowMm: crowMm, atTo: atTo, ownWay: ownWay)
    }

    static func located(_ found: TripHere?, units: DistanceUnits = .mi, now: Date = TripWiring.morning) throws -> ClockState {
        try typed().tripLocated(found, now: now, deviceTimeZone: TripWiring.zone, units: units)
    }

    /// Far away: the distance and no leg, so nothing ties the rider to the typed time the answer used.
    @Test func farAwayIsTheDistanceOnly() throws {
        let s = try Self.located(Self.found())
        let you = s.youLine()
        #expect(you.line?.text == "You · 41 mi away")
        #expect(you.spokenFrom == "From \(s.from.name), 41 miles away in a straight line")
        #expect(try Self.located(Self.found(), units: .km).youLine().line?.text == "You · 66 km away")
    }

    /// The rider's own way: the answer's own minutes, as the footnote says them.
    @Test func ownWayIsTheFootnotesMinutes() throws {
        let s = try Self.located(Self.found(crowMm: 965_606, ownWay: true))
        #expect(s.youLine().line?.text == "You · 0.6 mi away · 12 min to the terminal")
        #expect(TripAnswerTests.footnote(s).hasPrefix("12 min to the terminal"))
    }

    /// Today's route, unchanged: at the terminal (the answer's own test), at
    /// the other end, an old or rough fix, no distance, and location off.
    @Test func hiddenStates() throws {
        for found in [
            Self.found(atFrom: true), Self.found(atTo: true), Self.found(you: .old), Self.found(you: .approximate), Self.found(crowMm: nil),
        ] {
            let s = try Self.located(found)
            #expect(s.youLine().line == nil)
            #expect(s.youLine().spokenFrom == "From \(s.from.name)")
        }
        #expect(try Self.located(nil).youLine().line == nil, "location off: no estimate in hand")
        #expect(try Self.typed().youLine().line == nil, "a surface that plans without location")
    }

    /// Woodstock speaks its own FROM wording.
    @Test func theScreensFromWording() throws {
        let you = try Self.located(Self.found()).youLine(from: "Alameda Landing, Alameda Bohol Circle Dock")
        #expect(you.spokenFrom == "From Alameda Landing, Alameda Bohol Circle Dock, 41 miles away in a straight line")
    }

    /// The screen is worked out again just after the fix stops counting,
    /// so the line goes with it even with no band or gate to expire.
    @Test func theLineGoesWithItsFix() throws {
        // 20 s into the minute: the countdown's own next change is the next minute.
        let now = TripWiring.morning.addingTimeInterval(20)
        let until = now.addingTimeInterval(10)
        // No line, nothing to wake for: the answer's own next change stands.
        let base = try Self.located(Self.found(you: .old), now: now).nextChange
        #expect(base > until.addingTimeInterval(0.001))
        let s = try Self.located(Self.found(youUntil: until), now: now)
        #expect(s.youLine().line != nil)
        #expect(Fixtures.millis(s.nextChange) == Fixtures.millis(until.addingTimeInterval(0.001)))
    }

    /// The same fix's band keeps the leg on a usual time the answer kept
    /// (labels/cases.json `typed-usual-with-a-band-from-here`).
    @Test func aBandFromHereKeepsTheLeg() throws {
        let band = PaceBand(
            loMinutes: 8, hiMinutes: 12, reachMinutes: 0, floorMinutes: 8, precise: true, agrees: false, observedAt: TripWiring.morning)
        let s = try Self.located(Self.found(crowMm: 965_606, hereBand: band))
        #expect(s.youLine().line?.text == "You · 0.6 mi away · 12 min to the terminal")
    }

    /// The phone's measurement system picks the units.
    @Test func unitsFollowTheRegion() {
        #expect(DistanceUnits(locale: Locale(identifier: "en_US")) == .mi)
        #expect(DistanceUnits(locale: Locale(identifier: "en_GB")) == .mi)
        #expect(DistanceUnits(locale: Locale(identifier: "de_DE")) == .km)
        #expect(DistanceUnits(locale: Locale(identifier: "en_AU")) == .km)
    }
}
