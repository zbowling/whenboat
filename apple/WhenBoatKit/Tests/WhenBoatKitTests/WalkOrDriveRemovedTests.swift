import Foundation
import Testing

@testable import WhenBoatKit

/// `Walk or drive` (`auto`) was removed in 1.1 (owner decision 2026-12-08):
/// four explicit choices, and a stored `auto` becomes the walk once.
@Suite("Getting there: Walk or drive removed")
struct WalkOrDriveRemovedTests {
    /// Schema 5 (owner decision 2026-12-08, 1.1): `Walk or drive` is gone. A
    /// stored `auto` (schema 3 or 4) becomes the walk once, the rider stays
    /// `asked`, every other value is kept, and an `auto` written by any
    /// build reads as the walk, never a crash.
    @Test func aStoredWalkOrDriveBecomesWalkOnce() throws {
        for version in [3, 4] {
            let s = SettingsCodec.decode(
                try JSONSerialization.data(withJSONObject: [
                    "schemaVersion": version, "gettingThere": "auto", "gettingThereAsked": true, "pace": "quick", "bufferMinutes": 7,
                ]))
            #expect(s.schemaVersion == 5 && s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked, "schema \(version)")
            #expect(s.pace == "quick" && s.bufferMinutes == 7)
        }
        for way in GettingThere.allCases {
            let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: ["schemaVersion": 4, "gettingThere": way.rawValue]))
            #expect(s.gettingThere == way.rawValue)
        }
        #expect(GettingThere.allCases == [.walk, .bike, .drive, .other])
        #expect(GettingThere(setting: "auto") == .walk && GettingThere(rawValue: "auto") == nil)
        // A rolled-back newer blob keeps its value; the engine still reads `auto` as the walk.
        let newer = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: ["schemaVersion": 6, "gettingThere": "auto"]))
        #expect(GettingThere(setting: newer.gettingThere) == .walk)
    }
}
