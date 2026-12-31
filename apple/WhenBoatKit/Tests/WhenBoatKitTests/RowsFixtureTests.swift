import Foundation
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// The rows under the answer and the days of the full timetable
/// (docs/design/components.md "Rows" and "Timetable"), against rows/cases.json.
@Suite("Rows and timetable days")
struct RowsFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("rows/cases.json")
    nonisolated(unsafe) static let days = (doc["timetableDates"] as! [String: Any])["cases"]!
    nonisolated(unsafe) static let estimates = (doc["estimates"] as! [String: Any])["cases"]!

    /// The scenario's board with the case's `sailings`, `routes` and `suspensions`.
    static func board(_ c: [String: Any], _ sc: [String: Any]) -> DepartureBoard {
        var board = ArriveFixtureTests.board(c, sc)
        let routes = c["routes"] as? [String: String] ?? [:]
        for i in board.sailings.indices { board.sailings[i].routeId = routes[board.sailings[i].tripId] ?? board.sailings[i].routeId }
        return board.marked(Suspension.read(Fixtures.decode([JSONValue].self, c["suspensions"] ?? [])))
    }

    static func state(
        _ board: DepartureBoard, _ plan: Plan, here: Here? = nil, now: Date, zone: String, style: ClockStyle, picked: String? = nil
    ) -> ClockState {
        let answer = Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: zone, style: style, picked: picked)
        return ClockState(
            route: .init(region: board.region, from: board.from.id, to: board.to.id), direction: nil, caption: nil, from: board.from,
            to: board.to, plan: plan, board: board, answer: answer, style: style, synthetic: board.schedule.synthetic,
            nextChange: Engine.nextTextChange(answer, now: now), here: here)
    }

    @Test(arguments: Fixtures.ids(doc["cases"]), ClockStyle.allCases)
    func rows(_ id: String, _ style: ClockStyle) throws {
        let c = Fixtures.find(Self.doc["cases"], id)
        let (s, now) = try Self.state(c, style)
        let e = c["expect"] as! [String: Any]
        let all = s.rows(limit: nil, armed: [], now: now)
        #expect(s.rows(limit: 3, armed: [], now: now).map(\.id) == e["listed"] as! [String])
        #expect(all.filter(\.selected).map(\.id) == [e["selected"] as? String].compactMap { $0 })
        #expect(all.filter { s.canShow($0) }.map(\.id) == e["shows"] as! [String])
    }

    /// The case's state: its scenario, patched.
    static func state(_ c: [String: Any], _ style: ClockStyle) throws -> (ClockState, now: Date) {
        let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
        let now = try #require(Fixtures.date(c["now"] ?? sc["now"]))
        let s = state(
            board(c, sc), ArriveFixtureTests.plan(c, sc), here: Fixtures.here(sc["here"]), now: now,
            zone: sc["deviceTimeZone"] as! String, style: style, picked: c["picked"] as? String)
        return (s, now)
    }

    /// A row's `est. 5:30`, and the whole row as VoiceOver hears it.
    @Test(arguments: Fixtures.ids(estimates), ClockStyle.allCases)
    func estimate(_ id: String, _ style: ClockStyle) throws {
        let c = Fixtures.find(Self.estimates, id)
        let (s, now) = try Self.state(c, style)
        let listed = [s.departedRow(now: now)].compactMap { $0 } + s.rows(limit: nil, armed: [], now: now)
        for e in c["expect"] as! [[String: Any]] {
            let r = try #require(listed.first { $0.id == e["sailingId"] as! String })
            let row = r.rowModel(day: r.day, arrivals: true)
            #expect(row.estimate == (e["estimate"] as? [String: String])?[style.rawValue])
            #expect(row.spokenLabel == (e["heard"] as! [String: String])[style.rawValue])
        }
    }

    /// Where the arrival is the row's status, the estimate comes before it: at
    /// the terminal, and in the sentence that names the day. Woodstock has no
    /// arrivals, and Siri's list no estimates.
    @Test func theEstimateIsHeardBeforeTheArrival() throws {
        func row(_ name: String, atFrom: Bool = false) throws -> SailingRowData {
            var c = Fixtures.find(Self.estimates, name)
            if atFrom { c["atFrom"] = true }
            let (s, now) = try Self.state(c, .h12)
            return try #require(s.rows(limit: 1, armed: [], now: now).first)
        }
        let late = "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM"
        let there = try row("a-late-boat", atFrom: true)
        #expect(there.kind == .atTerminal)
        #expect(there.rowModel(day: nil, arrivals: true).spokenLabel == late)
        let untimed = try row("no-leave-time")
        #expect(untimed.kind == .noLeaveTime)
        #expect(untimed.rowModel(day: "Mon", arrivals: true).spokenLabel == late)
        #expect(untimed.rowModel(day: nil, arrivals: false).spokenLabel == "5:20 PM ferry, estimated 5:30 PM")
        let snippet = try row("a-late-boat").rowModel(day: nil, arrivals: false, estimates: false)
        #expect(snippet.estimate == nil && snippet.spokenLabel == "5:20 PM ferry, leave by 5:00 PM")
    }

    @Test(arguments: Fixtures.ids(days))
    func timetableDates(_ id: String) throws {
        let c = Fixtures.find(Self.days, id)
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        let now = try #require(Fixtures.date(c["now"]))
        let plan = Plan(accessMinutes: 15, marginMinutes: 5, placeLabel: nil)
        let s = Self.state(board, plan, now: now, zone: board.timeZone, style: .h12)
        let listed = [s.departedRow(now: now)].compactMap { $0 } + s.rows(limit: nil, armed: [], now: now)
        #expect(s.timetableDates(listed, now: now) == c["expect"] as! [String])
    }
}
