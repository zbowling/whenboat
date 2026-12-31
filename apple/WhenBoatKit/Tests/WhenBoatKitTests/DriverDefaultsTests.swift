import Foundation
import Testing

@testable import WhenBoatKit

/// Driver defaults on the surfaces (docs/domain/travel-time.md "Driver
/// defaults"): the table's parking and line windows, kept in the settings,
/// reach every plan a surface builds. The line windows add no minutes; the
/// rule is pinned by the fixtures (`LineWindowTests`, the `line-*` scenarios).
@Suite("Driver defaults: from the table to every surface's plan")
struct DriverDefaultsTests {
    static let window = LineWindow(minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30")
    static let defaults = DriverDefaults(
        tableVersion: "tt-test", parking: ["alameda-seaplane": 3, "sf-ferry-building": 15, "mare-island": 4],
        line: ["alameda-seaplane": [window]])
    /// A Tuesday before the morning boats.
    static let early = WBTime.parse("2026-12-08T06:00:00-08:00")!

    /// The demo commute as a drive from home whose parking is kept apart:
    /// `Drive 4 min + 12 min parking`, margin 5.
    static var driver: Commute {
        var c = DemoData.commute
        c.morning.mode = .drive
        c.morning.accessMinutes = 16
        c.morning.parkingMinutes = 12
        return c
    }

    static func settings(_ commute: Commute, defaults: DriverDefaults? = defaults) -> UserSettings {
        var s = UserSettings()
        s.commutes = [commute]
        s.defaultCommuteId = commute.id
        s.clock = .h12
        s.driverDefaults = defaults
        return s
    }

    /// The same words and the same leave-by for every row; the footnote the same but for the line note.
    static func expectSame(_ a: ClockState, _ b: ClockState) {
        #expect(a.answer.text == b.answer.text)
        #expect(a.answer.spoken == b.answer.spoken)
        #expect(a.answer.footnote.filter { $0.kind != .line } == b.answer.footnote)
        #expect(a.answer.primary?.leaveBy == b.answer.primary?.leaveBy)
        #expect(a.rows(limit: 6, armed: [], now: early).map(\.statusText) == b.rows(limit: 6, armed: [], now: early).map(\.statusText))
    }

    private func demoStore(_ now: Date = early) -> (SnapshotStore, URL) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: now)
        return (store, dir)
    }

    // MARK: From the table

    @Test func theTablesParkingAndLineAreCopied() throws {
        let d = try #require(DriverDefaults(table: Fixtures.table("synthetic")))
        #expect(d.tableVersion == "tt-261207-00000000")
        #expect(d.parking["t-dock"] == 10)
        #expect(d.line == ["t-dock": [Self.window]])
        let fromTable = Travel.planLine(table: Fixtures.table("synthetic"), terminal: "t-dock", timeZone: "America/Los_Angeles")
        #expect(DriverDefaults.planLine(d, terminal: "t-dock", timeZone: "America/Los_Angeles") == fromTable)
        #expect(DriverDefaults.planLine(d, terminal: "t-shore", timeZone: "America/Los_Angeles") == nil)
        // No table, or a format this reader doesn't know: nothing kept, nothing added.
        #expect(DriverDefaults(table: nil) == nil)
        #expect(DriverDefaults(table: Fixtures.table("futureFormat")) == nil)
        #expect(DriverDefaults.planLine(nil, terminal: "t-dock", timeZone: "America/Los_Angeles") == nil)
    }

    // MARK: A saved commute's parking

    /// A saved drive whose parking outgrew its minutes counts no more than
    /// the minutes; the number is kept for another way there, and not counted.
    @Test func aSavedDrivesParkingIsNeverMoreThanItsMinutes() throws {
        var w = Self.driver.morning
        #expect(w.driveParkingMinutes == 12)
        w = try JSONDecoder().decode(CommuteWindow.self, from: JSONEncoder().encode(w))
        #expect(w == Self.driver.morning)
        w.accessMinutes = 10
        #expect(w.driveParkingMinutes == 10)
        w.parkingMinutes = -3
        #expect(w.driveParkingMinutes == 0)
        w.parkingMinutes = nil
        #expect(w.driveParkingMinutes == nil)
        w = Self.driver.morning
        w.mode = .walk
        #expect(w.driveParkingMinutes == nil && w.parkingMinutes == 12)
    }

    // MARK: A new table and the learned usual time

    @Test func aNewTableDropsTheTripsEstimatesOnce() throws {
        let entry = TripEntry(
            date: "2026-12-08", near: nil, from: "alameda-seaplane", to: "sf-ferry-building", firstAt: 420, lastAt: 420, boatAt: 450,
            picked: false, guessed: false, est: TripEstimate(mode: .drive, hi: 28, floor: 10), seeded: false)
        var d = TripDevice(trips: [entry])
        // A device with no table kept counts as a change.
        let first = d.keepEstimates(fromTable: "tt-new")
        #expect(first)
        #expect(d.trips.count == 1)
        #expect(d.trips[0].est == nil)
        #expect(d.estimatesTable == "tt-new")
        // The same table again changes nothing: a look recorded since keeps its estimate.
        d.trips[0].est = TripEstimate(mode: .drive, hi: 15, floor: 6)
        let again = d.keepEstimates(fromTable: "tt-new")
        #expect(!again)
        #expect(d.trips[0].est?.hi == 15)
        let back = try JSONDecoder().decode(TripDevice.self, from: JSONEncoder().encode(d))
        #expect(back.estimatesTable == "tt-new")
        // A device saved before this read as none kept.
        let old = try JSONDecoder().decode(TripDevice.self, from: Data(#"{"trips": []}"#.utf8))
        #expect(old.estimatesTable == nil)
    }

    // MARK: Settings

    @Test func settingsKeepThemAndOlderOnesReadAsNone() throws {
        let s = Self.settings(Self.driver)
        let back = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(back == s)
        // Never encoded while nil, so settings saved before this are unchanged.
        let plain = try #require(JSONSerialization.jsonObject(with: SettingsCodec.encode(UserSettings())) as? [String: Any])
        #expect(plain["driverDefaults"] == nil)
        // A damaged value costs only itself.
        var raw = try #require(JSONSerialization.jsonObject(with: SettingsCodec.encode(s)) as? [String: Any])
        raw["driverDefaults"] = ["line": "soon"]
        let damaged = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
        #expect(damaged.driverDefaults == nil)
        #expect(damaged.commutes == s.commutes)
    }

    // MARK: The main screen, widgets and the watch (`ClockState.make`)

    @Test func aCommuteHourBoatGetsTheNoteAndNoMinutes() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        let with = try #require(
            ClockState.make(settings: Self.settings(Self.driver), store: store, now: Self.early, deviceTimeZone: DemoData.zone))
        let without = try #require(
            ClockState.make(
                settings: Self.settings(Self.driver, defaults: nil), store: store, now: Self.early, deviceTimeZone: DemoData.zone))
        #expect(with.from.id == "alameda-seaplane")
        #expect(with.answer.footnote.first?.text == "Drive 4 min + 12 min parking + 5 min margin")
        #expect(with.answer.footnote.dropFirst().first?.kind == .line)
        #expect(with.answer.footnote.dropFirst().first?.text == "boarding line may be long at this time")
        #expect(with.answer.footnote.dropFirst().first?.spoken == "The boarding line may be long at this time")
        #expect(without.answer.footnote.first?.text == "Drive 4 min + 12 min parking + 5 min margin")
        #expect(without.answer.footnote.contains { $0.kind == .line } == false)
        // The same leave-by.
        let a = try #require(with.answer.primary), b = try #require(without.answer.primary)
        #expect(a.sailing.id == b.sailing.id)
        #expect(a.leaveBy == b.leaveBy)
        // The reminder sheet starts at the plan's minutes.
        let sheet = ReminderPlanner.sheetAccessMinutes(
            board: with.board, sailingId: a.sailing.id, plan: with.plan, here: nil, armedMinutes: nil, now: Self.early, style: .h12)
        #expect(sheet.minutes == 16)
        #expect(sheet.caption.isEmpty)
        // An alert set without the sheet (Siri, a widget) takes the same minutes.
        #expect(ReminderPlanner.typedAccessMinutes(board: with.board, sailingId: a.sailing.id, plan: with.plan, now: Self.early) == 16)
        let plain = ReminderPlanner.typedAccessMinutes(board: without.board, sailingId: b.sailing.id, plan: without.plan, now: Self.early)
        #expect(plain == 16)
        let alert = ReminderPlanner.plan(
            board: with.board, sailingId: a.sailing.id, now: Self.early, accessMinutes: sheet.minutes, marginMinutes: 5, sound: .horn,
            style: .h12)
        #expect(alert.fireAt == a.leaveBy.addingTimeInterval(-5 * 60))
    }

    @Test func aWalkerAndADriveThatIncludesParkingGetTheNoteToo() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        var own = DemoData.commute
        own.morning.mode = .drive
        for commute in [DemoData.commute, own] {
            let with = try #require(
                ClockState.make(settings: Self.settings(commute), store: store, now: Self.early, deviceTimeZone: DemoData.zone))
            let without = try #require(
                ClockState.make(
                    settings: Self.settings(commute, defaults: nil), store: store, now: Self.early, deviceTimeZone: DemoData.zone))
            Self.expectSame(with, without)
            #expect(with.answer.footnote.contains { $0.kind == .line })
        }
    }

    /// The evening boats leave from a terminal with no line.
    @Test func theOtherTerminalHasNone() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        var c = Self.driver
        c.evening.mode = .drive
        c.evening.accessMinutes = 25
        c.evening.parkingMinutes = 15
        let evening = try #require(WBTime.parse("2026-12-08T16:30:00-08:00"))
        let state = try #require(ClockState.make(settings: Self.settings(c), store: store, now: evening, deviceTimeZone: DemoData.zone))
        #expect(state.from.id == "sf-ferry-building")
        #expect(state.plan.line == nil)
        #expect(state.answer.footnote.first?.text == "Drive 10 min + 15 min parking + 5 min margin")
    }

    /// Browsing carries the windows (the note shows), and adds no minutes.
    @Test func browsingCarriesTheWindowsAndAddsNothingByItself() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        var s = UserSettings()
        s.browsing = true
        s.browseRoute = .init(from: "alameda-seaplane", to: "sf-ferry-building")
        s.clock = .h12
        var plain = s
        s.driverDefaults = Self.defaults
        plain.driverDefaults = nil
        let with = try #require(ClockState.make(settings: s, store: store, now: Self.early, deviceTimeZone: DemoData.zone))
        let without = try #require(ClockState.make(settings: plain, store: store, now: Self.early, deviceTimeZone: DemoData.zone))
        #expect(with.plan.line == PlanLine(timeZone: DemoData.zone, windows: [Self.window]))
        Self.expectSame(with, without)
    }

    /// Woodstock's minutes are the rider's own time to the dock: no line, whatever the settings hold.
    @Test func woodstockTakesNone() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: Self.early, network: .waterShuttle)
        let pair = FixedPair.waterShuttle
        var s = pair.shape(UserSettings())
        s.driverDefaults = DriverDefaults(tableVersion: "tt-test", parking: [:], line: [pair.a: [Self.window], pair.b: [Self.window]])
        let state = try #require(ClockState.make(settings: s, store: store, now: Self.early, deviceTimeZone: DemoData.zone, only: pair))
        #expect(state.plan.line == nil)
    }

    // MARK: App Intents and the routine heads-up

    @Test func anIntentsPlanCarriesTheLine() {
        let s = Self.settings(Self.driver)
        let morning = s.plan(from: "alameda-seaplane", to: "sf-ferry-building", catalog: nil)
        #expect(morning.line == PlanLine(timeZone: DemoData.zone, windows: [Self.window]))
        #expect(morning.parkingMinutes == 12)
        #expect(s.plan(from: "sf-ferry-building", to: "alameda-seaplane", catalog: nil).line == nil)
        // Another pair plans with the browsing minutes and has no windows.
        #expect(s.plan(from: "alameda-seaplane", to: "oakland", catalog: nil).line == nil)
    }

    @Test func theHeadsUpSaysTheSameLeaveByAsTheMainScreen() throws {
        let (store, dir) = demoStore()
        defer { try? FileManager.default.removeItem(at: dir) }
        let lookup: HeadsUpPlanner.BoardLookup = { store.board(from: $0, to: $1, windowStart: $2, days: $3, now: $4) }
        let plans = { (d: DriverDefaults?) in
            HeadsUpPlanner.plan(
                commute: Self.driver, driverDefaults: d, now: Self.early, deviceTimeZone: DemoData.zone, style: .h12, armedKeys: [],
                board: lookup
            ).first { $0.direction == .morning }
        }
        let with = try #require(plans(Self.defaults)), without = try #require(plans(nil))
        #expect(without.body == "Leave home by 6:39 · 7:00 ferry")
        #expect(with.body == "Leave home by 6:39 · 7:00 ferry")
        #expect(with.fireAt == without.fireAt)
    }
}
