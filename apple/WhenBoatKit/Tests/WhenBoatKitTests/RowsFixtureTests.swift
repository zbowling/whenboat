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
            route: .init(region: board.region, from: board.from.id, to: board.to.id), caption: nil, from: board.from,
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

    /// A row with no words (no leave time, and no arrival in the timetable) is heard as the ferry, with its gate, its
    /// estimate and its day when it has them, and nothing after the last one: in the lists, a widget and Siri's answer.
    @Test func aRowWithNoWordsIsHeardAsTheFerry() throws {
        let c = Fixtures.find(Self.estimates, "at-the-terminal-no-arrival")
        let (s, now) = try Self.state(c, .h12)
        var rows = s.rows(limit: 2, armed: [], now: now)
        #expect(rows.map(\.kind) == [.atTerminal, .atTerminal] && rows.map(\.statusText) == ["", ""])
        #expect(rows.map(\.spoken) == ["5:20 PM ferry", "6:05 PM ferry"], "a widget's row")
        rows[0].gate = "Gate G"
        #expect(rows[0].rowModel(day: nil, arrivals: true).spokenLabel == "5:20 PM ferry, Gate G, estimated 5:30 PM")
        let heard = Voice.nextFerries(
            answer: s.answer, rows: Engine.rows(board: s.board, now: now, plan: s.plan, style: .h12), board: s.board, now: now, style: .h12,
            demo: false)
        #expect(heard.supporting.hasSuffix(". 5:20 PM ferry."), "\(heard.supporting)")

        // With no time to the terminal, on another day too.
        var later = rows[0]
        later.kind = .noLeaveTime
        func sentence(_ now: String, _ lang: String = "en", gate: String? = nil) -> String {
            Voice.rowSentence(
                departure: WBTime.parse("2026-12-07T17:20:00-08:00")!, now: WBTime.parse(now)!, timeZone: s.board.timeZone, style: .h12,
                spokenStatus: "", lang: lang, gate: gate)
        }
        later.spoken = sentence("2026-12-06T23:50:00-08:00")
        #expect(later.spoken == "tomorrow 5:20 PM ferry")
        #expect(later.rowModel(day: "tomorrow", arrivals: true).spokenLabel == "tomorrow 5:20 PM ferry, estimated 5:30 PM")
        #expect(sentence("2026-12-04T12:00:00-08:00") == "Mon 5:20 PM ferry")
        #expect(sentence("2026-12-07T12:00:00-08:00", gate: "Gate G") == "5:20 PM ferry, Gate G")
        for lang in engineLanguages {
            for day in ["04", "06", "07"] {
                let said = sentence("2026-12-\(day)T12:00:00-08:00", lang)
                #expect(!said.hasSuffix(L10n.tr(lang, "punct.spokenSeparator")) && !said.contains("{"), "\(lang) \(said)")
            }
        }
    }

    /// At the terminal the day a boat departs decides its row (docs/domain/commute-model.md "At the terminal"): today's
    /// give their arrivals, whatever boat is picked, and one after midnight or on another day keeps its leave time.
    @Test func atTheTerminalOnlyTodaysBoatsLoseTheirLeaveTime() throws {
        func words(_ id: String, here: Here? = nil) throws -> [String] {
            let c = ContinuumFixture.byId(id)
            let now = try #require(Fixtures.date(c["now"]))
            let plan = ArriveFixtureTests.plan(c, c)
            #expect(plan.trip?.atFrom == true)
            let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
            return Engine.rows(board: board, now: now, plan: plan, here: here, style: .h12).map(\.text)
        }
        // The 12:30 AM less the usual 14 + 5 and 24 + 5 minutes, also while it is the boat picked.
        #expect(try words("at-the-terminal-after-midnight-2300") == ["arrives 11:45", "leave 12:11"])
        #expect(try words("at-the-terminal-after-midnight-picked-2300") == ["arrives 11:45", "leave 12:01"])
        let morning = ["arrives 11:43", "arrives 12:28", "arrives 1:13", "leave 6:41"]
        #expect(try words("at-the-terminal-tomorrows-boat-picked-1115") == morning)
        // The 11:18 past its time, still in port: nobody there is late to leave, with or without a walking time.
        let late = "at-the-terminal-tomorrows-boat-picked-late-boat-1120"
        #expect(try words(late) == morning)
        let now = try #require(Fixtures.date(ContinuumFixture.byId(late)["now"]))
        let band = TravelBand(loMinutes: 1, hiMinutes: 2, reachMinutes: 1, observedAt: now, confident: true)
        #expect(try words(late, here: Here(mode: .walk, status: .band, band: band)) == morning)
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
