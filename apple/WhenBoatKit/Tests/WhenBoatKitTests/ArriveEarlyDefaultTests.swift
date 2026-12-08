import Foundation
import Testing

@testable import WhenBoatKit

// `Arrive early` defaults to 5 (owner decision 2026-12-07; commute-model.md
// "Arrive early defaults to 5"). A new install, Reset or a blob without the
// key takes the default; a stored value, 0 included, is the rider's and is
// kept, because a saved blob can't tell an untouched 0 from a chosen one.
// Woodstock has its own 2 (owner decision 2026-12-07), chosen by the
// bundle's `WBVariant` (the test bundle has none, so it reads as WhenBoat).

@Suite("Arrive early's default")
struct ArriveEarlyDefaultTests {
    @Test func aNewInstallAndResetStartAtFive() {
        #expect(PaceConstants.bufferDefaultMinutes == 5)
        #expect(PaceConstants.woodstockBufferDefaultMinutes == 2)
        #expect(UserSettings.newInstallBufferMinutes == 5)
        #expect(UserSettings().bufferMinutes == 5)
        let store = SettingsStore(defaults: UserDefaults(suiteName: "arrive-early-\(UUID().uuidString)")!)
        #expect(store.load().bufferMinutes == 5)
        var s = store.load()
        s.bufferMinutes = 0
        store.save(s)
        #expect(store.load().bufferMinutes == 0, "a chosen 0 is kept")
        #expect(store.reset().bufferMinutes == 5)
    }

    /// The bundle's `WBVariant` picks the default: only `woodstock` (the
    /// Woodstock app and its widgets) reads Woodstock's 2.
    @Test func woodstockStartsAtTwo() {
        #expect(UserSettings.newInstallBufferMinutes(variant: "woodstock") == 2)
        #expect(UserSettings.newInstallBufferMinutes(variant: "whenboat") == 5)
        #expect(UserSettings.newInstallBufferMinutes(variant: nil) == 5)
        #expect(UserSettings.newInstallBufferMinutes(variant: "Woodstock") == 5, "the key is matched exactly, as WhenBoatUI reads it")
    }

    @Test func aStoredBufferIsKeptEvenZero() throws {
        for stored in [0, 3, 45] {
            let raw: [String: Any] = ["schemaVersion": 3, "bufferMinutes": stored]
            #expect(SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw)).bufferMinutes == stored)
        }
        let without: [String: Any] = ["schemaVersion": 3, "pace": "quick"]
        #expect(SettingsCodec.decode(try JSONSerialization.data(withJSONObject: without)).bufferMinutes == 5)
    }

    /// A rider migrated from saved commutes keeps their largest margin, 0
    /// included; with no margin stored anywhere, the default.
    @Test func aMigratedMarginIsKeptAndNoneIsTheDefault() {
        func legacy(_ browseMargin: Int?) -> LegacyCommuteSettings {
            LegacyCommuteSettings(
                commutes: [], defaultCommuteId: nil, browse: nil, browsing: false, browseMinutes: 10,
                browseMarginMinutes: browseMargin, dockMinutes: nil, headsUp: false, locationOn: false)
        }
        #expect(TripSetup.migrate(legacy(0)).bufferMinutes == 0)
        #expect(TripSetup.migrate(legacy(2)).bufferMinutes == 2)
        #expect(TripSetup.migrate(legacy(nil)).bufferMinutes == 5)
    }
}
