import Foundation
import Testing

@testable import WhenBoatKit

// Where Apple, Android and the web board were made to agree
// (docs/domain/commute-model.md "Cross-platform parity"): the hint under the
// route and the one-time note after the move from commutes. Expectations are
// the page's words and rules, the same ones Android's and the web's tests
// hold.

@Suite("Commute model: the same on every platform")
struct TripParityTests {
    static func choice(_ source: TripSource, pair: Bool = true) -> TripChoice {
        TripChoice(
            from: pair ? "sf-ferry-building" : nil, to: pair ? "alameda-seaplane" : nil, source: source, guessed: false, caption: nil,
            spokenCaption: nil, nextChange: nil)
    }

    static func entry(seeded: Bool) -> TripEntry {
        TripEntry(
            date: "2026-12-07", near: nil, from: "sf-ferry-building", to: "alameda-seaplane", firstAt: 1020, lastAt: 1020, boatAt: nil,
            picked: false, guessed: false, est: nil, seeded: seeded)
    }

    /// `Not your trip? Tap to change.`: only under a trip the app picked
    /// (by location, or from what it learned), until the first pick or the
    /// third visit, and a counted visit keeps it to its end.
    @Test func theHintShowsOnlyUnderATripTheAppPicked() {
        let learned = [Self.entry(seeded: false)]
        let hint = TripDevice.Hint()
        #expect(hint.shows(Self.choice(.near), memory: []))
        #expect(hint.shows(Self.choice(.recent), memory: learned))
        #expect(!hint.shows(Self.choice(.pick), memory: learned), "never under the rider's own pick")
        #expect(!hint.shows(Self.choice(.trip), memory: learned), "nor while On my way runs: a tap changes nothing")
        #expect(!hint.shows(Self.choice(.usual), memory: []), "never under the seed alone")
        #expect(!hint.shows(Self.choice(.usual), memory: [Self.entry(seeded: true)]), "nor a migrated commute")
        #expect(!hint.shows(Self.choice(.none, pair: false), memory: learned), "never without a trip")
        #expect(!TripDevice.Hint(visits: 3).shows(Self.choice(.near), memory: []))
        #expect(TripDevice.Hint(visits: 3).shows(Self.choice(.near), memory: [], counted: true), "the third visit keeps it")
        #expect(!TripDevice.Hint(done: true).shows(Self.choice(.near), memory: []))
    }

    @Test func theHintSurvivesASaveAndAnOlderFileReadsAsNone() throws {
        let saved = TripDevice(hint: TripDevice.Hint(visits: 2, done: true))
        let back = try JSONDecoder().decode(TripDevice.self, from: try JSONEncoder().encode(saved))
        #expect(back.hint == saved.hint)
        let older = try JSONDecoder().decode(TripDevice.self, from: Data(#"{"trips":[]}"#.utf8))
        #expect(older.hint == TripDevice.Hint())
    }

    /// The note's words are Android's and the web board's.
    @Test func theMigrationNoteListsWhatWasNotCarriedOver() throws {
        let names = ["oakland": "Oakland", "sf-ferry-building": "San Francisco"]
        let pending = TripSetup.Pending(
            entries: [], setupShown: false, notes: [TripSetup.headsUpRetired],
            dropped: ["name", "days", "windows", "labels", "commute oakland ⇄ sf-ferry-building", "walkSamples"])
        let note = try #require(TripSetup.Note.make(pending, woodstock: false) { names[$0] ?? $0 })
        #expect(note.title == "Commutes are now trips")
        #expect(
            note.message
                == "WhenBoat now picks your trip for you, so saved commutes are gone. Your minutes to each terminal were kept (the longer one where you had two), and your largest boarding margin is now Arrive early. The routine heads-up is retired. Leave alerts you set for a boat work as before. Not carried over: commute windows, commute days, place names, timed walks, your commute between Oakland and San Francisco."
        )
        let quiet = TripSetup.Pending(entries: [], setupShown: false, notes: [], dropped: [])
        #expect(TripSetup.Note.make(quiet, woodstock: false) { $0 } == nil, "nothing to say: no note")
    }

    @Test func theMigrationListsOtherCommutesByTheirTerminals() {
        func leg(_ from: String) -> LegacyCommuteSettings.Leg {
            .init(from: from, minutes: 10, marginMinutes: 0, mode: .walk, start: "07:00", end: "09:00")
        }
        let legacy = LegacyCommuteSettings(
            commutes: [
                .init(
                    id: "a", home: "alameda-seaplane", work: "sf-ferry-building", morning: leg("alameda-seaplane"),
                    evening: leg("sf-ferry-building")),
                .init(id: "b", home: "oakland", work: "sf-ferry-building", morning: leg("oakland"), evening: leg("sf-ferry-building")),
            ], defaultCommuteId: "a", browse: nil, browsing: false, browseMinutes: 10, browseMarginMinutes: 0, dockMinutes: nil,
            headsUp: false, locationOn: false)
        #expect(TripSetup.migrate(legacy).pending.dropped.contains("commute oakland ⇄ sf-ferry-building"))
    }

    /// Every decision leg, typed or learned, takes the
    /// longer of its minutes and the usual time now (as Android's `tripSide`),
    /// so a typed time lowered since the decision never makes a widget's
    /// leave-by later until the app writes the decision again.
    @Test func aTypedLegKeepsTheLongerMinutes() {
        var s = DemoData.tripSettings(UserSettings())
        let decision = TripDecision(
            madeAt: TripWiring.morning,
            timeline: [TripLeg(at: TripWiring.morning, from: TripWiring.home, to: TripWiring.work, minutes: 12, mode: nil)])
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 5)
        #expect(TripSurface.leg(settings: s, decision: decision, now: TripWiring.morning).minutes == 12)
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 20)
        #expect(TripSurface.leg(settings: s, decision: decision, now: TripWiring.morning).minutes == 20)
    }
}
