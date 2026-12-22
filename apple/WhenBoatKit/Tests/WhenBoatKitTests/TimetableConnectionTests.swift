import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// The full timetable's connection lines (docs/domain/connections.md, Where
/// it shows): the rules this build applies, the ferry boards they ask for,
/// the rows on the real bundled timetable, and the row's one line and one
/// accessibility element.
@Suite("Timetable connections")
struct TimetableConnectionTests {
    static var doc: [String: Any] { ConnectionTests.doc }
    static var operatorCases: [[String: Any]] { Fixtures.cases((doc["operator"] as! [String: Any])["cases"]) }

    @Test func theRulesAreTheFixturesConfig() {
        let config = (Self.doc["config"] as! [String: Any])["connections"] as! [Any]
        #expect(Connections.rules == config.map { Fixtures.decode(ConnectionRule.self, $0) })
        #expect(Connections.rules.allSatisfy { $0.kind == .toFerry }, "towards Alameda is off in v1 (Q5)")
    }

    /// Each operator case through the timetable's glue: it asks for exactly
    /// the rule's ferry pairs (hub → terminal, in order) and keeps the rows
    /// with a label, as the engine gives them.
    @Test(arguments: ["operator-tue-thu", "operator-sat-sun", "operator-friday", "operator-monday"])
    func asksForTheRulesFerryBoardsAndKeepsTheLabelledRows(_ id: String) throws {
        let c = Fixtures.find(Self.operatorCases, id)
        let shown = Fixtures.decode(DepartureBoard.self, c["shown"]!)
        let ferries = (c["ferries"] as! [Any]).map { Fixtures.decode(DepartureBoard.self, $0) }
        for style in ClockStyle.allCases {
            var asked: [String] = []
            let lines = Connections.timetable(shown: shown, style: style) { from, to in
                asked.append("\(from)→\(to)")
                return ferries.first { $0.from.id == from && $0.to.id == to }
            }
            #expect(asked == ["oakland→sf-ferry-building", "oakland→south-san-francisco"])
            let expected = ConnectionTests.expected(c, style).filter { $0.label != nil }
            #expect(lines.count == expected.count)
            for e in expected {
                let row = try #require(lines[e.sailingId], "\(e.sailingId)")
                #expect(row.label == e.label)
                #expect(row.spoken == e.spoken)
                #expect(row.connections.map { [$0.sailingId, $0.terminal] as [String?] } == e.connections)
            }
        }
    }

    /// A ferry pair without a board (the catalog lacks the terminal, or no
    /// day file holds it) gives that terminal no labels; the other keeps its own.
    @Test func aMissingFerryBoardGivesItsTerminalNoLabels() throws {
        let c = Fixtures.find(Self.operatorCases, "operator-tue-thu")
        let shown = Fixtures.decode(DepartureBoard.self, c["shown"]!)
        let ferries = (c["ferries"] as! [Any]).map { Fixtures.decode(DepartureBoard.self, $0) }
        let lines = Connections.timetable(shown: shown, style: .h12) { from, to in
            to == "south-san-francisco" ? nil : ferries.first { $0.from.id == from && $0.to.id == to }
        }
        #expect(!lines.isEmpty)
        #expect(lines.values.allSatisfy { $0.connections.allSatisfy { $0.terminal == "sf-ferry-building" } })
        #expect(lines.values.allSatisfy { !($0.label ?? "").contains("South San Francisco") })
        let both = Connections.timetable(shown: shown, style: .h12) { from, to in ferries.first { $0.from.id == from && $0.to.id == to } }
        #expect(both.values.contains { ($0.label ?? "").contains("South San Francisco") })
    }

    /// Every other pair asks for nothing and gets nothing: the shuttle towards
    /// Alameda (off in v1) and a ferry pair.
    @Test func noOtherPairHasLines() {
        let c = Fixtures.find(Self.operatorCases, "operator-tue-thu")
        var reverse = Fixtures.decode(DepartureBoard.self, c["shown"]!)
        swap(&reverse.from, &reverse.to)
        let ferry = Fixtures.decode(DepartureBoard.self, (c["ferries"] as! [Any])[0])
        for board in [reverse, ferry] {
            var asked = 0
            let lines = Connections.timetable(shown: board, style: .h12) { _, _ in
                asked += 1
                return nil
            }
            #expect(lines.isEmpty)
            #expect(asked == 0)
        }
    }

    /// The real bundled timetable, on the first ordinary Tuesday it holds:
    /// the store builds the ferry boards over the shuttle board's own dates,
    /// so the shuttle towards Oakland has labels (named in San Francisco or
    /// South San Francisco, the catalog's short names), and every other pair
    /// none. Dates come from the sidecar, so this survives a new bundle.
    @Test func theBundledTimetableLabelsTheShuttleTowardsOaklandOnly() throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let store = BundledTimetableTests.tempStore()
        _ = BundledTimetable.installIfNeeded(
            into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
        let start = WBTime.addDays(WBTime.localDate(now, "America/Los_Angeles"), -1)
        func board(_ from: String, _ to: String) throws -> DepartureBoard {
            try #require(store.board(from: from, to: to, windowStart: start, days: 9, now: now))
        }
        let shuttle = try board("alameda-bohol-circle", "jack-london-water-shuttle")
        let lines = Connections.timetable(shown: shuttle, store: store, style: .h12, now: now)
        let today = WBTime.localDate(now, "America/Los_Angeles")
        #expect(lines.values.contains { r in shuttle.sailings.contains { $0.id == r.sailingId && $0.serviceDate == today } })
        for row in lines.values {
            let label = try #require(row.label)
            #expect(label.hasPrefix("For the "))
            #expect(label.hasSuffix(" ferry to San Francisco") || label.hasSuffix(" to South San Francisco"))
            #expect(row.spoken?.contains(" AM ") == true || row.spoken?.contains(" PM ") == true)
            #expect(shuttle.sailings.contains { $0.id == row.sailingId })
        }
        // The same rows as the engine on boards built over the same window.
        let direct = Connections.rows(
            shown: shuttle, ferries: [try board("oakland", "sf-ferry-building"), try board("oakland", "south-san-francisco")],
            rule: Connections.rules[0], style: .h12
        ).filter { $0.label != nil }
        #expect(Set(lines.values) == Set(direct))
        for (from, to) in [
            ("jack-london-water-shuttle", "alameda-bohol-circle"), ("oakland", "sf-ferry-building"),
            ("sf-ferry-building", "alameda-seaplane"),
        ] {
            #expect(Connections.timetable(shown: try board(from, to), store: store, style: .h12, now: now).isEmpty, "\(from) → \(to)")
        }
    }

    /// The boat you're on keeps its connection line. A rider who has just
    /// boarded the shuttle opens the timetable to see which Oakland ferry it
    /// meets, and connections.md lists every boat of the date, past ones
    /// included, so the `departed` row has its line (and the note). On
    /// the real bundled timetable, a minute after a shuttle with a connection
    /// leaves: that boat is the departed row, and its line is there for it.
    @Test func theBoatYoureOnKeepsItsConnection() throws {
        let s = try BundledTimetableTests.sidecar()
        let morning = BundledTimetableTests.ordinaryMorning(s)
        let store = BundledTimetableTests.tempStore()
        _ = BundledTimetable.installIfNeeded(
            into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: morning)
        var settings = UserSettings()
        settings.browsing = true
        settings.browseRoute = .init(from: "alameda-bohol-circle", to: "jack-london-water-shuttle")
        settings.clock = .h12
        let zone = "America/Los_Angeles"
        let before = try #require(ClockState.make(settings: settings, store: store, now: morning, deviceTimeZone: zone))
        let lines = Connections.timetable(shown: before.board, store: store, style: .h12, now: morning)
        let today = WBTime.localDate(morning, zone)
        let boat = try #require(
            before.board.sailings.first { $0.serviceDate == today && lines[$0.id] != nil && WBTime.parse($0.scheduledDeparture)! > morning }
        )
        let aboard = WBTime.parse(boat.scheduledDeparture)!.addingTimeInterval(60)
        let state = try #require(ClockState.make(settings: settings, store: store, now: aboard, deviceTimeZone: zone))
        let departed = try #require(state.departedRow(now: aboard))
        #expect(departed.id == boat.id)
        #expect(!state.rows(limit: nil, armed: [], now: aboard).contains { $0.id == boat.id }, "listed only as the boat you're on")
        let line = try #require(Connections.timetable(shown: state.board, store: store, style: .h12, now: aboard)[departed.id])
        #expect(line.label == lines[boat.id]?.label, "the same line it had before it left")
        // The timetable gives the departed row its line, and counts it for the note.
        let view = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/TimetableView.swift"))
        #expect(view.contains("connection: connections[d.id]"))
        #expect(view.contains("let listed = [departed].compactMap { $0 } + rows"))
        #expect(view.contains("listed.contains(where: { connections[$0.id] != nil })"))
        // As heard: the status and arrival, then the line.
        let heard = SailingRowModel(
            id: departed.id, departure: departed.departure, leaveBy: departed.leaveBy, status: departed.status,
            statusText: departed.statusText, spokenStatus: departed.spokenStatus, selected: false, armed: false,
            spokenDeparture: departed.spokenDeparture, spokenLeaveBy: departed.spokenLeaveBy, armedAt: nil, connection: line.label,
            spokenConnection: line.spoken, arrival: departed.arrival, spokenArrival: departed.spokenArrival
        ).spokenLabel
        #expect(heard.contains(", departed, arrives at "))
        #expect(heard.hasSuffix(". \(try #require(line.spoken))"))

        // Woodstock, the app this rider is using, lists the departed row too, so the boat and
        // its line stay after it sails. It is built as Woodstock builds every row: no arrival,
        // shown or heard.
        let woodstock = departed.rowModel(day: nil, connection: line, arrivals: false)
        #expect(woodstock.statusText == "departed" && woodstock.arrival == nil && woodstock.spokenArrival == nil)
        #expect(woodstock.connection == line.label)
        #expect(woodstock.spokenLabel == "\(departed.spokenDeparture) ferry, departed. \(try #require(line.spoken))")
        #expect(!woodstock.spokenLabel.contains("arrives"))
        // WhenBoat's row is the same with its arrival.
        let whenboat = departed.rowModel(day: nil, connection: line, arrivals: true)
        #expect(whenboat.arrival == departed.arrival && whenboat.spokenLabel == heard)
        // The timetable asks the state, not the gate the main screen's rows use
        // (`SailingRowData.departed`, nil in Woodstock); the main screen keeps its gate.
        #expect(view.contains("let departed = s.departedRow(now: model.now)"))
        #expect(!view.contains("SailingRowData.departed("))
        let clock = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockScreen.swift"))
        let main = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockRows.swift"))
        #expect(main.contains("let departed = SailingRowData.departed(state, now: model.now)"))
        #expect(clock.contains("rowModel(day: day, connection: connection, arrivals: arrivals && Self.showsArrivals)"))
    }

    /// The rules are San Francisco Bay's (their terminal ids are that
    /// region's): a board of any other region gets none and asks for no
    /// ferry boards, even with the same terminal ids (as on Android).
    @Test func anotherRegionHasNoRules() {
        #expect(Connections.rules(for: "sfbay") == Connections.rules)
        #expect(Connections.rules(for: "puget").isEmpty)
        let c = Fixtures.find(Self.operatorCases, "operator-tue-thu")
        var shown = Fixtures.decode(DepartureBoard.self, c["shown"]!)
        #expect(shown.region == "sfbay")
        let ferries = (c["ferries"] as! [Any]).map { Fixtures.decode(DepartureBoard.self, $0) }
        #expect(
            !Connections.timetable(shown: shown, style: .h12) { from, to in ferries.first { $0.from.id == from && $0.to.id == to } }.isEmpty
        )
        shown.region = "puget"
        var asked = 0
        let lines = Connections.timetable(shown: shown, style: .h12) { from, to in
            asked += 1
            return ferries.first { $0.from.id == from && $0.to.id == to }
        }
        #expect(lines.isEmpty)
        #expect(asked == 0)
    }

    /// Timetables only (connections.md, Where it shows): no surface but the
    /// timetable reads the lines. Widgets, complications, the watch, the
    /// Live Activity, notifications and reminders, App Intents, the menu bar
    /// and the main screen never mention them; in the app, only the model that
    /// computes them, the timetable and the row model helper do.
    @Test func onlyTheTimetableShowsConnections() throws {
        let word = try NSRegularExpression(pattern: #"Connection|connections\b|spokenConnection|\.connection\b"#)
        var mentioning: [String] = []
        for dir in [
            "WhenBoat", "Shared", "Woodstock", "WoodstockWidgets", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets",
        ] {
            for f in HereSourceChecks.swiftFiles(under: dir) {
                let text = HereSourceChecks.code(try HereSourceChecks.read(f))
                if word.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil { mentioning.append(f) }
            }
        }
        #expect(mentioning == ["WhenBoat/App/AppModel.swift", "WhenBoat/Views/ClockScreen.swift", "WhenBoat/Views/TimetableView.swift"])
        // ClockScreen only carries the row model helper; its own rows pass no connection.
        let clock = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockScreen.swift"))
        let main = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/ClockRows.swift"))
        #expect(main.contains("var row = r.model\n"), "the main screen's rows, with no connection")
        #expect(!clock.contains("connections"), "the main screen never reads the lines")
    }

    // MARK: The row

    static func row(connection: String? = nil, spoken: String? = nil, armed: Bool = false, row: String? = nil) -> SailingRowModel {
        SailingRowModel(
            id: "r", departure: "7:42", leaveBy: "7:32", status: nil, selected: false, armed: armed, spokenDeparture: "7:42 AM",
            spokenRow: row, spokenLeaveBy: "7:32 AM", armedAt: armed ? "7:32 AM" : nil, connection: connection,
            spokenConnection: spoken)
    }

    static let twoFerries = (
        "For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco",
        "For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco"
    )

    /// One element per row, as before; the connection is heard after the
    /// time and status and before the reminder (connections.md, Screen readers).
    @Test func theRowIsOneElementWithTheConnectionInItsPlace() {
        #expect(Self.row().spokenLabel == "7:42 AM ferry, leave by 7:32 AM")
        #expect(Self.row(armed: true).spokenLabel == "7:42 AM ferry, leave by 7:32 AM, Reminder set for 7:32 AM")
        #expect(Self.row(row: "7:42 AM ferry tomorrow, leave by 7:32 AM").spokenLabel == "7:42 AM ferry tomorrow, leave by 7:32 AM")
        let (label, spoken) = Self.twoFerries
        #expect(
            Self.row(connection: label, spoken: spoken).spokenLabel
                == "7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco")
        #expect(
            Self.row(connection: label, spoken: spoken, armed: true).spokenLabel
                == "7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco. "
                + "Reminder set for 7:32 AM")
    }

    /// Rendered at a 393 pt phone's width (345 inside the gutters): a row
    /// without a connection is still 48 pt; the row grows by the one-ferry
    /// line, and the two-ferry line wraps to a second one, never truncated.
    @MainActor
    @Test func aConnectionAddsItsLinesUnderTheRow() {
        func height(_ row: SailingRowModel) -> CGFloat {
            let r = ImageRenderer(content: SailingRow(row).frame(width: 345))
            return r.nsImage?.size.height ?? 0
        }
        let plain = height(Self.row())
        let one = height(Self.row(connection: "For the 8:40 ferry to San Francisco", spoken: "For the 8:40 AM ferry to San Francisco"))
        let two = height(Self.row(connection: Self.twoFerries.0, spoken: Self.twoFerries.1))
        #expect(plain == WB.Metric.rowHeight)
        #expect(one > plain && one < plain + 20, "one line (\(plain) → \(one))")
        #expect(two - one > 10 && two - one < 20, "a second line (\(one) → \(two))")
    }
}
