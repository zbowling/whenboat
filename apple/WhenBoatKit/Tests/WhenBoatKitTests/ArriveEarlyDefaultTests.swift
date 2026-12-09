import Foundation
import Testing

@testable import WhenBoatKit

// `Arrive early` defaults to 5 (decision 2026-12-07; commute-model.md
// "Arrive early defaults to 5"). A new install, Reset or a blob without the
// key takes the default. A 0 that build 3 stored (schema 3, default 0)
// becomes the default once (decision 2026-12-08); any other stored
// value, and a 0 chosen since, is the rider's and is kept.
// Woodstock has its own 2 (decision 2026-12-07), chosen by the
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

    /// Build 3's 0 becomes the default; every other stored value is kept.
    @Test func aBuild3ZeroBecomesTheDefaultAndOtherValuesAreKept() throws {
        func decode(_ raw: [String: Any]) throws -> UserSettings { SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw)) }
        #expect(try decode(["schemaVersion": 3, "bufferMinutes": 0]).bufferMinutes == 5)
        for stored in [1, 3, 45] {
            #expect(try decode(["schemaVersion": 3, "bufferMinutes": stored]).bufferMinutes == stored)
        }
        #expect(try decode(["schemaVersion": 3, "pace": "quick"]).bufferMinutes == 5, "no key: the default")
        // Woodstock's default is its own 2, never WhenBoat's 5.
        #expect(
            SettingsCodec.toV4(["bufferMinutes": 0], defaultBuffer: UserSettings.newInstallBufferMinutes(variant: "woodstock"))[
                "bufferMinutes"] as? Int == 2)
        #expect(
            SettingsCodec.toV4(["bufferMinutes": 0], defaultBuffer: UserSettings.newInstallBufferMinutes(variant: nil))["bufferMinutes"]
                as? Int == 5)
        #expect(SettingsCodec.toV4(["bufferMinutes": 3], defaultBuffer: 2)["bufferMinutes"] as? Int == 3)
    }

    /// The reset runs once: the marker is the schema version, written in the
    /// same blob as the value, so a 0 chosen afterwards stays 0. Until the
    /// next save, every reader of the schema 3 blob reads the same default.
    @Test func theResetRunsOnceAndAChosenZeroStays() throws {
        let defaults = UserDefaults(suiteName: "arrive-early-\(UUID().uuidString)")!
        let store = SettingsStore(defaults: defaults)
        defaults.set(
            try JSONSerialization.data(withJSONObject: ["schemaVersion": 3, "bufferMinutes": 0, "pace": "quick"]),
            forKey: "whenboat.settings")
        let first = store.load()
        #expect(first.bufferMinutes == 5 && first.pace == "quick" && first.schemaVersion == UserSettings.currentSchema)
        #expect(store.load().bufferMinutes == 5, "a second reader before any save reads the same")
        store.save(first)
        var s = store.load()
        #expect(s.bufferMinutes == 5)
        s.bufferMinutes = 0
        store.save(s)
        #expect(store.load().bufferMinutes == 0, "a 0 chosen after the reset is kept")
        #expect(store.load().bufferMinutes == 0, "and never reset again")
        // What the phone sends the watch is this encoding: it carries the current schema, so the watch keeps the 0.
        #expect(SettingsCodec.decode(SettingsCodec.encode(store.load())).bufferMinutes == 0)
    }

    /// A rider on schema 1 or 2 (saved commutes) migrates with today's rule
    /// and skips the reset: a 0 there is a margin the rider chose.
    @Test func aMarginMigratedFromCommutesIsNotReset() throws {
        var old = UserSettings()
        old.browseMarginMinutes = 0
        var raw = try #require(try JSONSerialization.jsonObject(with: SettingsCodec.encode(old)) as? [String: Any])
        raw["schemaVersion"] = 2
        for key in [
            "useLocation", "pace", "bufferMinutes", "gettingThere", "gettingThereAsked", "terminals", "seed", "pendingTripMigration",
        ] {
            raw[key] = nil
        }
        let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
        #expect(s.schemaVersion == UserSettings.currentSchema && s.bufferMinutes == 0)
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
