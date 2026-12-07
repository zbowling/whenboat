import Foundation
import Testing

@testable import WhenBoatKit

/// No telemetry in v1 (owner decision 2026-12-06: "No telemetry in v1; opt-in
/// later"). With the build flag off, `Telemetry` makes no request and writes
/// no marker, whatever the stored settings say; a build that turns the flag
/// on sends only for a rider who turned route counts on.
@Suite("Route counts (telemetry)")
struct TelemetryTests {
    /// A defaults suite of its own, removed when the test ends.
    private func withSuite(_ body: (String, UserDefaults) async throws -> Void) async throws {
        let suite = "wb-telemetry-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try await body(suite, defaults)
    }

    private func markers(in defaults: UserDefaults) -> [String] {
        defaults.dictionaryRepresentation().keys.filter { $0.hasPrefix(Telemetry.markerPrefix) }
    }

    /// Settings as an earlier build stored them: `telemetryEnabled` on.
    private func legacySettingsOn() throws -> Data {
        var raw = try #require(JSONSerialization.jsonObject(with: SettingsCodec.encode(UserSettings())) as? [String: Any])
        raw.removeValue(forKey: "shareRouteCounts")
        raw["telemetryEnabled"] = true
        return try JSONSerialization.data(withJSONObject: raw)
    }

    private func countRoute(_ telemetry: Telemetry, enabled: Bool, today: String = "2026-12-07") async {
        await telemetry.routeUsed(region: "sfbay", between: "sf-ferry-building", and: "alameda-seaplane", today: today, enabled: enabled)
    }

    /// The flag this build ships with. Turning it on is a decision for a
    /// later version, and then only as opt-in (this test changes with it).
    @Test func routeCountsAreOffInThisBuild() {
        #expect(Telemetry.available == false)
    }

    /// The flag off: no request and no marker, with stored settings from an
    /// earlier build that say on, with the current setting on, and even when
    /// the caller passes `enabled: true` outright.
    @Test func noRequestWithTheFlagOffEvenWhenStoredSettingsSayOn() async throws {
        try await withSuite { suite, defaults in
            let service = FakeService()
            let telemetry = Telemetry(
                baseURL: service.baseURL, platform: "ios", appVersion: "1.0", suiteName: suite, session: service.session)

            // An earlier build's settings: `telemetryEnabled: true`.
            defaults.set(try legacySettingsOn(), forKey: "whenboat.settings")
            let legacy = SettingsStore(defaults: defaults).load()
            await countRoute(telemetry, enabled: legacy.shareRouteCounts)

            // The current setting on (as a later build's opt-in would store it).
            var on = UserSettings()
            on.shareRouteCounts = true
            SettingsStore(defaults: defaults).save(on)
            await countRoute(telemetry, enabled: SettingsStore(defaults: defaults).load().shareRouteCounts)
            await countRoute(telemetry, enabled: true, today: "2026-12-08")

            #expect(service.log.isEmpty, "no request: \(service.log)")
            #expect(markers(in: defaults).isEmpty, "no marker, nothing queued")
        }
    }

    /// The opt-in path itself, so the test above can't pass by accident: with
    /// the flag on, nothing is sent until the rider turns route counts on,
    /// then one request per pair per day.
    @Test func withTheFlagOnOnlyARiderWhoOptedInSends() async throws {
        try await withSuite { suite, defaults in
            let service = FakeService()
            let telemetry = Telemetry(
                baseURL: service.baseURL, platform: "ios", appVersion: "1.0", suiteName: suite, session: service.session,
                available: true)

            defaults.set(try legacySettingsOn(), forKey: "whenboat.settings")
            await countRoute(telemetry, enabled: SettingsStore(defaults: defaults).load().shareRouteCounts)
            await countRoute(telemetry, enabled: UserSettings().shareRouteCounts)
            #expect(service.log.isEmpty, "an earlier build's on and the default are both off")
            #expect(markers(in: defaults).isEmpty)

            await countRoute(telemetry, enabled: true)
            await countRoute(telemetry, enabled: true)
            #expect(service.log == ["/v1/telemetry"], "once a day")
            #expect(markers(in: defaults).count == 1)
        }
    }

    /// If route counts return, a count is of the unordered pair with no
    /// source (commute-model.md, Privacy): the way back on the same day is
    /// the same count, and whether location or a pick chose it is never sent.
    @Test func aCountIsOfTheUnorderedPair() async throws {
        try await withSuite { suite, defaults in
            let service = FakeService()
            let telemetry = Telemetry(
                baseURL: service.baseURL, platform: "ios", appVersion: "1.0", suiteName: suite, session: service.session,
                available: true)
            await telemetry.routeUsed(region: "sfbay", between: "sf-ferry-building", and: "alameda-seaplane", today: "d", enabled: true)
            await telemetry.routeUsed(region: "sfbay", between: "alameda-seaplane", and: "sf-ferry-building", today: "d", enabled: true)
            #expect(service.log == ["/v1/telemetry"], "the way back is the same pair")
            #expect(markers(in: defaults) == ["\(Telemetry.markerPrefix)sfbay.alameda-seaplane.sf-ferry-building"])
            #expect(Telemetry.unordered("b", "a") == ("a", "b") && Telemetry.unordered("a", "b") == ("a", "b"))
        }
    }

    /// Launch with the flag off, and Reset, remove an earlier build's
    /// once-a-day markers and nothing else.
    @Test func earlierMarkersAreRemoved() async throws {
        try await withSuite { _, defaults in
            defaults.set("2026-12-05", forKey: "\(Telemetry.markerPrefix)sfbay.sf-ferry-building.alameda-seaplane")
            defaults.set("2026-12-05", forKey: "\(Telemetry.markerPrefix)sfbay.alameda-seaplane.sf-ferry-building")
            defaults.set(Data("{}".utf8), forKey: "whenboat.settings")
            Telemetry.removeMarkers(from: defaults)
            #expect(markers(in: defaults).isEmpty)
            #expect(defaults.data(forKey: "whenboat.settings") != nil, "other keys stay")
        }
    }
}
