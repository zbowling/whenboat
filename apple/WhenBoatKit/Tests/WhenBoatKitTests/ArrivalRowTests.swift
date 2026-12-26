import Foundation
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// Arrivals on the app's rows (docs/domain/commute-model.md section 4): the
/// engine's `arrives 5:45` after each row's words, the boat you're on as
/// `departed · arrives 5:00` until its timetable arrival, one accessibility
/// element per row, and only on the main rows and the timetable.
@Suite("Arrival rows")
struct ArrivalRowTests {
    /// The row model as the app's `SailingRowData.model` builds it (ClockScreen.swift).
    static func model(_ r: SailingRowData) -> SailingRowModel {
        SailingRowModel(
            id: r.id, departure: r.departure, day: r.day, leaveBy: r.leaveBy, status: r.status, statusText: r.statusText,
            spokenStatus: r.spokenStatus, selected: r.selected, armed: r.armed, spokenDeparture: r.spokenDeparture, spokenRow: r.spoken,
            spokenLeaveBy: r.spokenLeaveBy, armedAt: nil, arrival: r.arrival, spokenArrival: r.spokenArrival)
    }

    static func demoState(at now: Date, clock: UserSettings.ClockPreference = .h12) throws -> (ClockState, URL) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-test-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: now)
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        s.clock = clock
        return (try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone)), dir)
    }

    /// The demo at 4:48 PM (SF → Alameda Seaplane, a 25-minute ride): the
    /// spec's board B0 rows, h12 and h24, shown and heard.
    @Test func theDemoRowsCarryTheirArrival() throws {
        let now = DemoData.screenshotInstant
        let (state, dir) = try Self.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let rows = state.rows(limit: 3, armed: [], now: now)
        #expect(rows.map(\.departure) == ["5:20", "6:05", "7:00"])
        #expect(rows.map(\.arrival) == ["arrives 5:45", "arrives 6:30", "arrives 7:25"])
        #expect(rows.map(\.spokenArrival) == ["arrives at 5:45 PM", "arrives at 6:30 PM", "arrives at 7:25 PM"])
        let first = Self.model(rows[0])
        #expect(first.words == "leave 5:00 · arrives 5:45")
        #expect(first.spokenLabel == "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM")

        let (h24, dir24) = try Self.demoState(at: now, clock: .h24)
        defer { try? FileManager.default.removeItem(at: dir24) }
        let rows24 = h24.rows(limit: 3, armed: [], now: now)
        #expect(
            rows24.map { Self.model($0).words } == [
                "leave 17:00 · arrives 17:45", "leave 17:45 · arrives 18:30", "leave 18:40 · arrives 19:25",
            ])
        #expect(Self.model(rows24[0]).spokenLabel == "17:20 ferry, leave by 17:00, arrives at 17:45")
        #expect(Self.model(try #require(h24.departedRow(now: now))).words == "departed · arrives 17:00")
    }

    /// A row's `Reminder set for …` says when the alert sounds. The 5:20's
    /// leave-by is 5:00 with the plan's minutes; armed from the sheet with 25
    /// minutes, its alert is at 4:50, so the row says 4:50, as the panel's
    /// button does, not the leave-by's 5:00.
    @Test func anArmedRowSaysWhenItsAlertSounds() throws {
        let now = DemoData.screenshotInstant
        let (state, dir) = try Self.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let first = try #require(state.rows(limit: 1, armed: [], now: now).first)
        #expect(first.spokenLeaveBy == "5:00 PM" && first.armedAt == nil)
        let alert = WBTime.parse("2026-12-07T16:50:00-08:00")!
        let rows = state.rows(limit: 3, armed: [first.reminderKey], alerts: [first.reminderKey: alert], now: now)
        #expect(rows.map(\.armedAt) == ["4:50 PM", nil, nil])
        #expect(rows[0].spokenLeaveBy == "5:00 PM", "the leave-by is still the plan's")
        // Armed, with no alert time known (a widget's keys only): the leave-by, as before.
        #expect(state.rows(limit: 1, armed: [first.reminderKey], now: now)[0].armedAt == "5:00 PM")
        // The app's rows read the alert's time.
        let built = HereSourceChecks.code(try HereSourceChecks.read("WhenBoatKit/Sources/WhenBoatUI/Rows.swift"))
        #expect(built.contains("armedAt: armed ? armedAt ?? spokenLeaveBy : nil"))
        let main = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockRows.swift"))
        #expect(main.contains("alerts: model.armedAlerts"))
        #expect(
            HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/TimetableView.swift")).contains("alerts: model.armedAlerts"))
    }

    /// The boat you're on: the 4:35 left at 4:35 and arrives at 5:00, so at
    /// 4:48 it reads `departed · arrives 5:00` above the rows, with no
    /// reminder; at 5:00 it is gone.
    @Test func theBoatYoureOnStaysUntilItArrives() throws {
        let now = DemoData.screenshotInstant
        let (state, dir) = try Self.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let d = try #require(state.departedRow(now: now))
        #expect(d.departure == "4:35")
        #expect(d.day == nil)
        #expect(d.kind == .departed)
        #expect(d.statusText == "departed")
        #expect(d.arrival == "arrives 5:00")
        #expect(!d.armed && !d.selected)
        #expect(Self.model(d).words == "departed · arrives 5:00")
        #expect(Self.model(d).spokenLabel == "4:35 PM ferry, departed, arrives at 5:00 PM")
        #expect(!state.rows(limit: nil, armed: [], now: now).contains { $0.id == d.id }, "never both a row and the departed row")

        let justBefore = now.addingTimeInterval(11 * 60 + 59)  // 4:59:59
        #expect(state.departedRow(now: justBefore)?.departure == "4:35")
        #expect(state.nextRefresh(now: justBefore) <= now.addingTimeInterval(12 * 60))
        #expect(state.departedRow(now: now.addingTimeInterval(12 * 60)) == nil, "gone at its timetable arrival, 5:00")
    }

    /// The row's one element: time, status, arrival, then the reminder; a
    /// connection line after them as a sentence. A row without an arrival
    /// reads as before.
    @Test func theRowIsHeardWithItsArrival() {
        func row(arrival: Bool, armed: Bool = false, status: String? = nil, connection: Bool = false) -> SailingRowModel {
            SailingRowModel(
                id: "r", departure: "5:20", leaveBy: "5:00", status: status, selected: true, armed: armed, spokenDeparture: "5:20 PM",
                spokenLeaveBy: "5:00 PM", armedAt: armed ? "5:00 PM" : nil,
                connection: connection ? "For the 5:40 ferry to San Francisco" : nil,
                spokenConnection: connection ? "For the 5:40 PM ferry to San Francisco" : nil,
                arrival: arrival ? "arrives 5:45" : nil, spokenArrival: arrival ? "arrives at 5:45 PM" : nil)
        }
        #expect(row(arrival: false).words == "leave 5:00")
        #expect(row(arrival: false).spokenLabel == "5:20 PM ferry, leave by 5:00 PM")
        #expect(row(arrival: true).words == "leave 5:00 · arrives 5:45")
        #expect(
            row(arrival: true, armed: true).spokenLabel == "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, Reminder set for 5:00 PM")
        #expect(row(arrival: true, status: "past leave time").words == "past leave time · arrives 5:45")
        #expect(
            row(arrival: true, connection: true).spokenLabel
                == "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM. For the 5:40 PM ferry to San Francisco")
    }

    /// Arrivals and the boat you're on show on the app's main rows and the
    /// timetable only: never on widgets, complications, the watch, intents,
    /// notifications or the menu bar's title, and Woodstock leaves them out by
    /// layout (a 7-minute ride). The Live Activity is the one other surface:
    /// it draws the engine's `Arrives 5:45` (`LiveContent`'s `arrival`, only
    /// when reachable; docs/domain/live-activity.md), never a row's. The sheet that shares a boat
    /// names the stop that boat is due at (docs/flows/share-a-boat.md), never a row's arrival either.
    @Test func onlyTheMainRowsAndTheTimetableShowArrivals() throws {
        let word = try NSRegularExpression(pattern: #"departedRow|departed\(|spokenArrival|\.arrival\b|showsArrivals|Labels\.arrival"#)
        var mentioning: [String] = []
        for dir in [
            "WhenBoat", "Shared", "Woodstock", "WoodstockWidgets", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets",
        ] {
            for f in HereSourceChecks.swiftFiles(under: dir) {
                let text = HereSourceChecks.code(try HereSourceChecks.read(f))
                if word.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil { mentioning.append(f) }
            }
        }
        #expect(
            mentioning == [
                "WhenBoat/App/AppModel+Boats.swift", "WhenBoat/Views/ClockRows.swift", "WhenBoat/Views/ClockScreen.swift",
                "WhenBoat/Views/ShareBoatView.swift", "WhenBoat/Views/TimetableView.swift", "Shared/Widgets/CatchLiveActivity.swift",
            ])
        let live = HereSourceChecks.code(try HereSourceChecks.read("Shared/Widgets/CatchLiveActivity.swift"))
        #expect(!live.contains("departedRow") && !live.contains("showsArrivals") && !live.contains("Labels.arrival"))
        let clock = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockScreen.swift"))
        #expect(clock.contains("#if WOODSTOCK\n    static let showsArrivals = false"), "Woodstock's rows leave arrivals out")
        #expect(clock.contains("arrivals: arrivals && Self.showsArrivals"))
        let rows = HereSourceChecks.code(try HereSourceChecks.read("WhenBoatKit/Sources/WhenBoatUI/Rows.swift"))
        #expect(rows.contains("arrival: arrivals ? arrival : nil"))
        #expect(rows.contains("spokenArrival: arrivals ? spokenArrival : nil"))
        // The Siri/Shortcuts snippet is a glanceable surface: its rows leave arrivals out.
        let snippet = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Intents/Snippets.swift"))
        #expect(snippet.contains("SailingRow($0.model(arrivals: false))"))
        #expect(clock.contains("showsArrivals ? s.departedRow(now: now) : nil"))
    }
}
