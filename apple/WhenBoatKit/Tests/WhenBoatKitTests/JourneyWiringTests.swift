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
        you: YouLocation = .fresh, crowMm: Int64? = 66_000_000, atFrom: Bool = false, atTo: Bool = false, ownWay: Bool = false
    ) -> TripHere {
        TripHere(
            here: nil, mode: nil, held: nil, hereBand: nil, driveFloor: nil, atFrom: atFrom, suppressReach: atFrom, askMode: false,
            est: nil, you: you, crowMm: crowMm, atTo: atTo, ownWay: ownWay)
    }

    static func located(_ found: TripHere?, units: DistanceUnits = .mi) throws -> ClockState {
        try typed().tripLocated(found, now: TripWiring.morning, deviceTimeZone: TripWiring.zone, units: units)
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

    /// `fresh` only while the travel lookup would still take the fix.
    @Test func whatIsKnownAboutTheFix() {
        let now = TripWiring.morning
        func fix(accuracy: Double = 10, age: TimeInterval = 5) -> HereFix {
            HereFix(latE6: 0, lonE6: 0, accuracyMeters: accuracy, speedMps: nil, observedAt: now.addingTimeInterval(-age), injected: false)
        }
        #expect(HereController.youLocation(fix(), mode: .walk, now: now) == .fresh)
        #expect(HereController.youLocation(fix(accuracy: 65), mode: .walk, now: now) == .approximate)
        #expect(HereController.youLocation(fix(age: 121), mode: .walk, now: now) == .old)
        #expect(HereController.youLocation(fix(age: 100), mode: .drive, now: now) == .old)
        #expect(HereController.youLocation(fix(age: -30), mode: .walk, now: now) == .old, "from the future")
    }

    /// The phone's measurement system picks the units.
    @Test func unitsFollowTheRegion() {
        #expect(DistanceUnits(locale: Locale(identifier: "en_US")) == .mi)
        #expect(DistanceUnits(locale: Locale(identifier: "en_GB")) == .mi)
        #expect(DistanceUnits(locale: Locale(identifier: "de_DE")) == .km)
        #expect(DistanceUnits(locale: Locale(identifier: "en_AU")) == .km)
    }
}
