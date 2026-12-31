import Foundation
import Testing

@testable import WhenBoatKit

// siri/cases.json: what Siri, Shortcuts and Spotlight say (docs/domain/siri.md).

@Suite("Siri, Shortcuts and Spotlight")
struct VoiceFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("siri/cases.json")

    static func group(_ name: String) -> [[String: Any]] { Fixtures.cases((doc[name] as! [String: Any])["cases"]) }
    static func ids(_ name: String) -> [String] { group(name).map { $0["id"] as! String } }
    static func find(_ name: String, _ id: String) -> [String: Any] { group(name).first { $0["id"] as! String == id }! }

    static func terminal(_ any: Any?) -> TerminalRef { Fixtures.decode(TerminalRef.self, any!) }
    static func dialog(_ c: [String: Any], _ style: ClockStyle) -> VoiceDialog {
        let e = (c["expect"] as! [String: Any])[style.rawValue] as! [String: String]
        return VoiceDialog(full: e["full"]!, supporting: e["supporting"]!)
    }

    /// The scenario's board, now and typed answer (Siri never has location).
    static func scenario(_ id: String, _ style: ClockStyle) throws -> (DepartureBoard, Date, Plan, Answer) {
        let s = Fixtures.json("scenarios/\(id).json")
        let board = Fixtures.decode(DepartureBoard.self, s["board"]!)
        let plan = Fixtures.scenarioPlan(s)
        let now = try #require(Fixtures.date(s["now"]))
        let a = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: s["deviceTimeZone"] as! String, style: style)
        return (board, now, plan, a)
    }

    @Test(arguments: ids("routes"))
    func route(_ id: String) {
        let c = Self.find("routes", id)
        let e = c["expect"] as! [String: String]
        #expect(
            Labels.routeLine(from: Self.terminal(c["from"]), to: Self.terminal(c["to"]))
                == RouteLine(text: e["text"]!, spoken: e["spoken"]!))
    }

    @Test(arguments: StyledCase.all(ids("answers")))
    func answer(_ sc: StyledCase) throws {
        let c = Self.find("answers", sc.id)
        let (board, _, _, a) = try Self.scenario(c["scenario"] as! String, sc.style)
        let d = Voice.answer(a, from: board.from, to: board.to, demo: c["demo"] as! Bool, also: c["also"] as? String)
        #expect(d == Self.dialog(c, sc.style))
    }

    @Test(arguments: StyledCase.all(ids("nextFerries")))
    func nextFerries(_ sc: StyledCase) throws {
        let c = Self.find("nextFerries", sc.id)
        let (board, now, plan, a) = try Self.scenario(c["scenario"] as! String, sc.style)
        let rows = Engine.rows(board: board, now: now, plan: plan, style: sc.style)
        let d = Voice.nextFerries(answer: a, rows: rows, board: board, now: now, style: sc.style, demo: c["demo"] as! Bool)
        #expect(d == Self.dialog(c, sc.style))
    }

    @Test(arguments: ids("terminals"))
    func terminals(_ id: String) {
        let c = Self.find("terminals", id)
        let options = Fixtures.cases(c["options"]).map {
            Voice.Option(terminal: Self.terminal($0["terminal"]), sailings: $0["sailings"] as! Int)
        }
        let r = Voice.terminalChoice(
            fixed: Self.terminal(c["fixed"]), end: Voice.End(rawValue: c["end"] as! String)!, options: options,
            remembered: c["remembered"] as? String)
        let e = c["expect"] as! [String: Any]
        #expect(r.pick?.id == e["pick"] as? String)
        #expect(r.others.map(\.id) == e["others"] as! [String])
        #expect(r.also == e["also"] as? String)
        #expect(r.message == e["message"] as? String)
    }

    @Test(arguments: ids("reminded"))
    func reminded(_ id: String) {
        let c = Self.find("reminded", id)
        #expect(
            Voice.reminded(from: Self.terminal(c["from"]), to: Self.terminal(c["to"]), text: c["text"] as! String) == c["expect"] as! String
        )
    }

    @Test(arguments: StyledCase.all(ids("cancel")))
    func cancel(_ sc: StyledCase) throws {
        let c = Self.find("cancel", sc.id)
        let alerts = Fixtures.cases(c["alerts"]).map {
            Voice.ArmedAlert(
                key: $0["key"] as! String, scheduledDeparture: Fixtures.date($0["scheduledDeparture"])!,
                timeZone: $0["timeZone"] as! String,
                from: Self.terminal($0["from"]), to: Self.terminal($0["to"]))
        }
        let r = Voice.cancelChoice(alerts, now: try #require(Fixtures.date(c["now"])), style: sc.style)
        let e = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        #expect(r.key == e["key"] as? String)
        #expect(r.ask == e["ask"] as? String)
        #expect(r.text == e["text"] as! String)
    }

    @Test(arguments: StyledCase.all(ids("sailingEntities")))
    func sailingEntity(_ sc: StyledCase) throws {
        let c = Self.find("sailingEntities", sc.id)
        let r = Voice.sailingEntity(
            departure: try #require(Fixtures.date(c["departure"])), leaveBy: Fixtures.date(c["leaveBy"]),
            now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String, from: Self.terminal(c["from"]),
            to: Self.terminal(c["to"]), style: sc.style)
        let e = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: String]
        #expect(r.title == e["title"])
        #expect(r.subtitle == e["subtitle"])
    }

    @Test(arguments: ids("missingSailings"))
    func missingSailing(_ id: String) throws {
        let c = Self.find("missingSailings", id)
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        let now = try #require(Fixtures.date(c["now"]))
        #expect(Voice.missingSailing(on: c["serviceDate"] as! String, board: board, now: now) == c["expect"] as! String)
    }

    @Test func messages() {
        let m = Self.doc["messages"] as! [String: Any]
        for c in Fixtures.cases(m["needsTimetable"]) {
            #expect(Voice.needsTimetable(appName: c["appName"] as! String) == c["expect"] as! String)
        }
        for c in Fixtures.cases(m["pickTerminal"]) {
            #expect(Voice.pickTerminal(appName: c["appName"] as! String) == c["expect"] as! String)
        }
        for c in Fixtures.cases(m["minutesNeeded"]) {
            #expect(Voice.minutesNeeded(appName: c["appName"] as! String) == c["expect"] as! String)
        }
        for c in Fixtures.cases(m["notificationsOff"]) {
            #expect(Voice.notificationsOff(appName: c["appName"] as! String) == c["expect"] as! String)
        }
        for c in Fixtures.cases(m["sameTerminal"]) { #expect(Voice.sameTerminal(Self.terminal(c["terminal"])) == c["expect"] as! String) }
        for c in Fixtures.cases(m["noRoute"]) {
            #expect(Voice.noRoute(from: Self.terminal(c["from"]), to: Self.terminal(c["to"])) == c["expect"] as! String)
        }
        #expect(Voice.sailingGone == m["sailingGone"] as! String)
        #expect(Voice.terminalGone == m["terminalGone"] as! String)
        #expect(Voice.whichWay == m["whichWay"] as! String)
        #expect(Voice.noAlert == m["noAlert"] as! String)
        #expect(Voice.demo == m["demo"] as! String)
    }

    @Test(arguments: StyledCase.all(ids("shuttle")))
    func shuttle(_ sc: StyledCase) throws {
        let s = Self.doc["shuttle"] as! [String: Any]
        let c = Self.find("shuttle", sc.id)
        let plan = Fixtures.decode(Plan.self, s["plan"]!)
        let now = try #require(Fixtures.date(c["now"]))
        let boards = s["boards"] as! [String: Any]
        let directions = (c["order"] as! [String]).map { key in
            let b = Fixtures.decode(DepartureBoard.self, boards[key]!)
            let a = Engine.answer(board: b, now: now, plan: plan, deviceTimeZone: s["deviceTimeZone"] as! String, style: sc.style)
            return Voice.ShuttleDirection(answer: a, from: b.from, to: b.to)
        }
        #expect(Voice.shuttle(directions, at: c["at"] as? String, demo: c["demo"] as! Bool) == Self.dialog(c, sc.style))
    }
}
