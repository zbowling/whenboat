import Foundation
import Testing

@testable import WhenBoatKit

/// `Walk or drive` (`auto`) was removed in 1.1 and the way of getting there
/// is remembered per terminal (decisions 2026-12-08): four explicit
/// choices, and a stored `auto` becomes per-terminal choices once.
@Suite("Getting there: Walk or drive removed, remembered per terminal")
struct WalkOrDriveRemovedTests {
    static func decode(_ object: [String: Any]) throws -> UserSettings {
        SettingsCodec.decode(try JSONSerialization.data(withJSONObject: object))
    }

    /// Schema 6: a stored `auto` (schema 3 or 4) becomes the default walk, a
    /// `drove` terminal gets its own Drive, the memory's part is left pending
    /// for the app, the rider stays `asked`, and every other value is kept.
    @Test func aStoredWalkOrDriveBecomesPerTerminalChoices() throws {
        for version in [3, 4] {
            let s = try Self.decode([
                "schemaVersion": version, "gettingThere": "auto", "gettingThereAsked": true, "pace": "quick", "bufferMinutes": 7,
                "terminals": [
                    "alameda-seaplane": ["typedMinutes": 25, "ownTime": false, "drove": true],
                    "sf-ferry-building": ["typedMinutes": 18, "ownTime": false],
                ],
            ])
            #expect(s.schemaVersion == 6 && s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked, "schema \(version)")
            #expect(s.pace == "quick" && s.bufferMinutes == 7)
            #expect(s.pendingGettingThereMigration)
            #expect(s.terminals["alameda-seaplane"] == TerminalTime(typedMinutes: 25, drove: true, gettingThere: "drive"))
            #expect(s.terminals["sf-ferry-building"] == TerminalTime(typedMinutes: 18))
            #expect(s.gettingThere(from: "alameda-seaplane") == .drive && s.gettingThere(from: "sf-ferry-building") == .walk)
        }
        // Every other choice is the default as it was, nothing per terminal and nothing pending.
        for way in GettingThere.allCases {
            let s = try Self.decode([
                "schemaVersion": 4, "gettingThere": way.rawValue,
                "terminals": ["alameda-seaplane": ["typedMinutes": 25, "ownTime": false, "drove": true]],
            ])
            #expect(s.gettingThere == way.rawValue && !s.pendingGettingThereMigration)
            #expect(s.terminals["alameda-seaplane"]?.gettingThere == nil)
        }
        #expect(GettingThere.allCases == [.walk, .bike, .drive, .other])
        #expect(GettingThere(setting: "auto") == .walk && GettingThere(rawValue: "auto") == nil)
        // A rolled-back newer blob keeps its values; the engine reads `auto`, app-wide or a terminal's own, as the walk.
        let newer = try Self.decode([
            "schemaVersion": 7, "gettingThere": "auto", "terminals": ["vallejo": ["ownTime": false, "gettingThere": "auto"]],
        ])
        #expect(GettingThere(setting: newer.gettingThere) == .walk && newer.gettingThere(from: "vallejo") == .walk)
    }

    /// The app's half (`AppModel.startTrips`): the memory's drives, once, and
    /// driving on one side and walking on the other, end to end.
    @Test func theMemorysDrivesAreAppliedOnceByTheApp() throws {
        var s = try Self.decode(["schemaVersion": 4, "gettingThere": "auto"])
        #expect(s.pendingGettingThereMigration && s.terminals.isEmpty)
        func look(_ from: String, _ mode: TravelMode) -> TripEntry {
            TripEntry(
                date: "2026-12-04", near: from, from: from, to: from == "sf-ferry-building" ? "alameda-seaplane" : "sf-ferry-building",
                firstAt: 480, lastAt: 480, boatAt: nil, picked: false, guessed: false, est: TripEstimate(mode: mode, hi: 14, floor: 9),
                seeded: false)
        }
        let memory = [look("alameda-seaplane", .drive), look("sf-ferry-building", .walk)]
        s.terminals = TripSetup.gettingThereMigration(gettingThere: "auto", terminals: s.terminals, memory: memory).terminals
        s.pendingGettingThereMigration = false
        #expect(s.gettingThere(from: "alameda-seaplane") == .drive)
        #expect(s.gettingThere(from: "sf-ferry-building") == .walk)
        // Saved and read again: the choices stay, nothing is pending, and a second run changes nothing.
        let again = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(again.terminals == s.terminals && !again.pendingGettingThereMigration && again.schemaVersion == 6)
        #expect(TripSetup.gettingThereMigration(gettingThere: "auto", terminals: again.terminals, memory: memory).terminals == s.terminals)
    }

    /// A choice in the row or Settings is the trip's FROM's own: the default
    /// and every other terminal stay as they were, and Bus or another way's
    /// own time is cleared only by another way.
    @Test func aChoiceIsForOneTerminal() {
        var s = UserSettings()
        s.terminals["alameda-seaplane"] = TerminalTime(typedMinutes: 12, ownTime: true)
        s.setGettingThere(.drive, from: "sf-ferry-building")
        #expect(s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked)
        #expect(s.gettingThere(from: "sf-ferry-building") == .drive && s.gettingThere(from: "alameda-seaplane") == .walk)
        s.setGettingThere(.other, from: "alameda-seaplane")
        #expect(s.terminals["alameda-seaplane"] == TerminalTime(typedMinutes: 12, ownTime: true, gettingThere: "other"))
        s.setGettingThere(.walk, from: "alameda-seaplane")
        #expect(s.terminals["alameda-seaplane"] == TerminalTime(typedMinutes: 12, ownTime: false, gettingThere: "walk"))
        // The usual time reads the terminal's own way: Drive takes the line on a typed time.
        let usual = s.usualTime(terminal: "sf-ferry-building", locationOn: true)
        #expect(ClockState.takesLine(settings: s, from: "sf-ferry-building", usual: usual))
        #expect(
            !ClockState.takesLine(settings: s, from: "alameda-seaplane", usual: s.usualTime(terminal: "alameda-seaplane", locationOn: true))
        )
    }
}
