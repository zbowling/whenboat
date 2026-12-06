import Foundation
import Testing

@testable import WhenBoatKit

@Suite("Settings, demo data and local state")
struct AppLogicTests {
    @Test func migratesV1SingleCommuteToV2List() throws {
        let commute = try JSONEncoder.wb.encode(DemoData.commute)
        var v1 = try #require(JSONSerialization.jsonObject(with: commute) as? [String: Any])
        v1 = ["commute": v1, "telemetryEnabled": false]  // no schemaVersion → v1
        let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: v1))
        #expect(s.schemaVersion == UserSettings.currentSchema)
        #expect(s.commutes.map(\.id) == [DemoData.commute.id])
        #expect(s.defaultCommuteId == DemoData.commute.id)
        #expect(s.telemetryEnabled == false)
    }

    @Test func corruptSettingsFallBackToDefaults() {
        let s = SettingsCodec.decode(Data("not json".utf8))
        #expect(s.commutes.isEmpty)
        #expect(s.telemetryEnabled)
    }

    @Test func roundTripsSettings() {
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.directionOverride = DirectionOverride(direction: .morning, setAt: DemoData.screenshotInstant)
        let back = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(back == s)
    }

    /// The demo timetable reproduces the canonical answer at the screenshot instant.
    @Test func demoDataAnswersTheCanonicalScreenshot() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store, now: DemoData.screenshotInstant, deviceTimeZone: DemoData.zone))
        #expect(state.synthetic)
        #expect(state.caption == "EVENING · AUTOMATIC")
        #expect(state.from.id == "sf-ferry-building")
        #expect(state.to.id == "alameda-seaplane")
        #expect(state.answer.text.headline == "Leave in 12 min")
        #expect(state.answer.text.detail == "Leave work by 5:00 · 5:20 ferry")
        #expect(state.answer.text.next == "Next option: leave 5:45")
        #expect(state.compactTitle(now: DemoData.screenshotInstant) == "12 min")
        #expect(state.absoluteTitle == "Leave 5:00")
        let rows = state.rows(limit: 3, armed: [], now: DemoData.screenshotInstant)
        #expect(rows.map(\.departure) == ["5:20", "6:05", "7:00"])
        #expect(rows.first?.selected == true)
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func flippingTheDemoCommuteShowsTheMorningTrip() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.directionOverride = DirectionOverride(direction: .morning, setAt: DemoData.screenshotInstant)
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store, now: DemoData.screenshotInstant, deviceTimeZone: DemoData.zone))
        #expect(state.caption == "MORNING · UNTIL 7:30")
        #expect(state.from.id == "alameda-seaplane")
        #expect(state.answer.text.headline == "Leave in 20 min")
        #expect(state.answer.text.detail == "Leave home by 5:08 · 5:25 ferry")
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func expiredCacheSaysExpiredNotNoService() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        // Three weeks later with no sync: the cached window has run out.
        let later = DemoData.screenshotInstant.addingTimeInterval(30 * 86400)
        let state = try #require(ClockState.make(settings: s, store: store, now: later, deviceTimeZone: DemoData.zone))
        #expect(state.answer.state == .expired)
        #expect(state.answer.text.headline == "Timetable expired")
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func rfc3339UsesTheZoneOffset() {
        #expect(WBTime.rfc3339(DemoData.screenshotInstant, DemoData.zone) == "2026-12-07T16:48:00-08:00")
        #expect(WBTime.rfc3339(WBTime.parse("2026-07-01T12:00:00Z")!, DemoData.zone) == "2026-07-01T05:00:00-07:00")
    }
}
