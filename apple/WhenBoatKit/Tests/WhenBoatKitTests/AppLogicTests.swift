import Foundation
import Testing

@testable import WhenBoatKit

@Suite("Settings, demo data and local state")
struct AppLogicTests {
    @Test func migratesV1SingleCommuteToV2List() throws {
        let commute = try JSONEncoder.wb.encode(DemoData.commute)
        var v1 = try #require(JSONSerialization.jsonObject(with: commute) as? [String: Any])
        v1 = ["commute": v1, "routineHeadsUp": true]  // no schemaVersion → v1
        let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: v1))
        #expect(s.schemaVersion == UserSettings.currentSchema)
        #expect(s.commutes.map(\.id) == [DemoData.commute.id])
        #expect(s.defaultCommuteId == DemoData.commute.id)
        #expect(s.routineHeadsUp)
    }

    @Test func corruptSettingsFallBackToDefaults() {
        let s = SettingsCodec.decode(Data("not json".utf8))
        #expect(s.commutes.isEmpty)
        #expect(s.shareRouteCounts == false, "route counts are opt-in")
    }

    @Test func roundTripsSettings() {
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.directionOverride = DirectionOverride(direction: .morning, setAt: DemoData.screenshotInstant)
        let back = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(back == s)
    }

    /// A store of its own, removed when the test ends.
    private func withSettingsStore(_ body: (SettingsStore) throws -> Void) throws {
        let suite = "wb-settings-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try body(SettingsStore(defaults: defaults))
    }

    /// Reset puts every choice back to its default, route counts off (they
    /// are opt-in), and stores that at once: the app saves only a change, so
    /// the next load (the app's next activation, the Mac's popover or window)
    /// reads what Reset wrote, never an empty store.
    @Test func resetStoresEveryDefaultAtOnce() throws {
        try withSettingsStore { store in
            var commuter = UserSettings()
            commuter.commutes = [DemoData.commute]
            commuter.defaultCommuteId = DemoData.commute.id
            commuter.browseMarginMinutes = 9
            commuter.shareRouteCounts = true
            store.save(commuter)
            let fresh = store.reset()
            #expect(fresh == UserSettings())
            #expect(fresh.shareRouteCounts == false, "Reset never leaves route counts on")
            #expect(store.load() == UserSettings(), "every choice back to its default")
        }
    }

    /// Builds before 2026-12-06 stored `telemetryEnabled`, on by default. That
    /// key is never read: route counts stay off until the rider turns them on
    /// in a build that offers them, and the next save drops the old key.
    @Test func anEarlierBuildsRouteCountsOnNeverOptsIn() throws {
        var raw = try #require(JSONSerialization.jsonObject(with: SettingsCodec.encode(UserSettings())) as? [String: Any])
        raw.removeValue(forKey: "shareRouteCounts")
        raw["telemetryEnabled"] = true
        let loaded = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
        #expect(loaded.shareRouteCounts == false)
        let saved = try #require(JSONSerialization.jsonObject(with: SettingsCodec.encode(loaded)) as? [String: Any])
        #expect(saved["telemetryEnabled"] == nil, "the old key is gone after the next save")
        #expect(saved["shareRouteCounts"] as? Bool == false)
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

    /// Rows from another day carry the engine's day (`Labels.rowDay`), on
    /// screen and spoken: a Friday evening on a weekday-only route lists
    /// tonight's boat, then Monday's.
    @Test func rowsFromAnotherDaySayWhichDay() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let friday = try #require(WBTime.parse("2026-12-11T18:00:00-08:00"))
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: friday)
        var s = UserSettings()
        s.browsing = true
        s.browseRoute = .init(region: "sfbay", from: "sf-ferry-building", to: "harbor-bay")
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store, now: friday, deviceTimeZone: DemoData.zone))
        let rows = state.rows(limit: 3, armed: [], now: friday)
        #expect(rows.map(\.departure) == ["6:40", "4:40", "5:40"])
        #expect(rows.map(\.day) == [nil, "Mon", "Mon"])
        #expect(rows.map(\.departureDate) == ["2026-12-11", "2026-12-14", "2026-12-14"])
        #expect(rows[1].spoken.hasPrefix("4:40 PM ferry on Mon, leave by "))
        #expect(rows[0].spoken.hasPrefix("6:40 PM ferry, leave by "))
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

    /// The panel's `Remind me to leave` on a day with no more boats (parity
    /// review 2026-12-07, as Android's `NoBoatsTodayPanelTest`): WhenBoat
    /// offers the next boat's on `No more boats today` and `No boats today`,
    /// and on `Timetable unverified` when the engine names a next boat (as
    /// Android's `remindable`; docs/domain/commute-model.md); Woodstock's
    /// quiet day with no trips doesn't; at the gate never.
    @Test(arguments: ["no-more-boats-today", "holiday-no-service", "unverified-next-boat-known"])
    func theNextDaysBoatCanBeRemindedOf(_ id: String) throws {
        let sc = Fixtures.json("scenarios/\(id).json")
        let a = Engine.answer(
            board: Fixtures.decode(DepartureBoard.self, sc["board"]!), now: try #require(Fixtures.date(sc["now"])),
            plan: Fixtures.decode(Plan.self, sc["plan"]!), here: Fixtures.here(sc["here"]),
            deviceTimeZone: sc["deviceTimeZone"] as! String, style: .h12)
        #expect([.noMoreToday, .noServiceToday, .unverified].contains(a.state))
        #expect(a.primary != nil)
        #expect(a.offersReminder(quiet: false), "WhenBoat: the next boat's alert")
        #expect(a.offersReminder(quiet: true) == (a.state != .noServiceToday), "Woodstock: only its quiet no-service day hides it")
        var gate = a
        gate.state = .atTerminal
        #expect(!gate.offersReminder(quiet: false))
        var none = a
        none.primary = nil
        #expect(!none.offersReminder(quiet: false))
    }

    /// After the last boat: the menu bar shows the engine's headline, the
    /// detail names the departure day with AM/PM, and the next refresh is
    /// local midnight, where the first morning boat's leave time appears.
    @Test func afterTheLastBoatTheTextChangesAtMidnight() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        let s = demoSettings()
        let night = try #require(WBTime.parse("2026-12-07T21:00:00-08:00"))
        let state = try #require(ClockState.make(settings: s, store: store, now: night, deviceTimeZone: DemoData.zone))
        #expect(state.answer.state == .noMoreToday)
        #expect(state.caption == "MORNING · OUTSIDE COMMUTE HOURS")
        #expect(state.answer.text.detail == "Next: tomorrow 6:30 AM ferry · leave by 6:13 AM")
        #expect(state.compactTitle(now: night) == "No more boats today")
        let midnight = try #require(WBTime.parse("2026-12-08T00:00:00-08:00"))
        #expect(state.nextChange == midnight)
        #expect(state.nextRefresh(now: night) == midnight)
        let after = try #require(ClockState.make(settings: s, store: store, now: midnight, deviceTimeZone: DemoData.zone))
        #expect(after.answer.state == .leave)
        #expect(after.answer.text.headline == "Leave at 6:13")
        #expect(after.compactTitle(now: midnight) == "Leave 6:13")
    }

    @Test func compactTitleNeverHidesAnExpiredTimetable() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        let later = DemoData.screenshotInstant.addingTimeInterval(30 * 86400)
        let state = try #require(ClockState.make(settings: demoSettings(), store: store, now: later, deviceTimeZone: DemoData.zone))
        #expect(state.compactTitle(now: later) == "Timetable expired")
    }

    @Test func browsingWithoutACommuteIsCaptionedBrowsing() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        var s = UserSettings()
        s.clock = .h12
        s.browseAccessMinutes = 20
        s.browseMarginMinutes = 0
        let state = try #require(ClockState.make(settings: s, store: store, now: DemoData.screenshotInstant, deviceTimeZone: DemoData.zone))
        #expect(state.caption == "BROWSING")
        #expect(state.plan.accessMinutes == 20 && state.plan.marginMinutes == 0)
    }

    @Test func theDemoCommuteIsValid() {
        #expect(DemoData.commute.validationErrors.isEmpty)
    }

    /// Android's semantics: one per window on commute days, ten minutes before
    /// the first boat catchable once the window opens, with the engine's text.
    @Test func routineHeadsUpsFollowTheCommuteWindows() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        let noon = try #require(WBTime.parse("2026-12-07T12:00:00-08:00"))
        let lookup: HeadsUpPlanner.BoardLookup = { store.board(from: $0, to: $1, windowStart: $2, days: $3, now: $4) }
        let all = HeadsUpPlanner.plan(
            commute: DemoData.commute, now: noon, deviceTimeZone: DemoData.zone, style: .h12, armedKeys: [], board: lookup)
        #expect(
            all.map { WBTime.rfc3339($0.fireAt, DemoData.zone) } == [
                "2026-12-07T16:05:00-08:00", "2026-12-08T06:33:00-08:00", "2026-12-08T16:05:00-08:00",
                "2026-12-09T06:33:00-08:00", "2026-12-09T16:05:00-08:00",
            ])
        let first = try #require(all.first)
        #expect(first.title == "Leave in 10 min")
        #expect(first.body == "Leave work by 4:15 · 4:35 ferry")
        #expect(first.identifier == "routine|sfbay|2026-12-07|SEA-sf--1635|sf-ferry-building")
        #expect(all[1].body == "Leave home by 6:43 · 7:00 ferry")
        // Never alongside a one-off reminder for the same sailing.
        let skipped = HeadsUpPlanner.plan(
            commute: DemoData.commute, now: noon, deviceTimeZone: DemoData.zone, style: .h12, armedKeys: [first.key], board: lookup)
        #expect(skipped.count == 4 && !skipped.contains { $0.key == first.key })
        // Saturday and Sunday are not commute days.
        let friday = try #require(WBTime.parse("2026-12-11T20:00:00-08:00"))
        let weekend = HeadsUpPlanner.plan(
            commute: DemoData.commute, now: friday, deviceTimeZone: DemoData.zone, style: .h12, armedKeys: [], board: lookup)
        #expect(weekend.isEmpty)
    }

    @Test func aDelayedSailingStaysListedUntilItLeaves() throws {
        let sc = Fixtures.json("scenarios/missed-with-delay-estimate.json")
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.decode(Plan.self, sc["plan"]!)
        let now = try #require(Fixtures.date(sc["now"]))
        let answer = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: board.timeZone, style: .h12)
        let missed = try #require(answer.missed)
        let state = ClockState(
            route: .init(from: board.from.id, to: board.to.id), direction: nil, caption: nil, from: board.from, to: board.to,
            plan: plan, board: board, answer: answer, style: .h12, synthetic: false, nextChange: Engine.nextTextChange(answer, now: now))
        let row = try #require(state.rows(limit: nil, armed: [], now: now).first { $0.sailing.id == missed.id })
        #expect(row.status == "past leave time")
    }

    @Test func theTimetableCacheIsNotBackedUp() {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        #expect(store.isExcludedFromBackup)
        store.removeAll()
        #expect(store.isExcludedFromBackup)
    }

    @Test func removeDaysDropsLaterFilesOnly() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        store.removeDays(from: "2026-12-10")
        #expect(store.day("2026-12-09") != nil)
        #expect(store.day("2026-12-10") == nil)
        #expect(store.day("2026-12-20") == nil)
    }

    private func demoStore() -> (SnapshotStore, URL) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        return (store, dir)
    }

    private func demoSettings() -> UserSettings {
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        s.clock = .h12
        return s
    }

    @Test func rfc3339UsesTheZoneOffset() {
        #expect(WBTime.rfc3339(DemoData.screenshotInstant, DemoData.zone) == "2026-12-07T16:48:00-08:00")
        #expect(WBTime.rfc3339(WBTime.parse("2026-07-01T12:00:00Z")!, DemoData.zone) == "2026-07-01T05:00:00-07:00")
    }
}
