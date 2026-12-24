import Foundation
import Testing

@testable import WhenBoatKit

// Every case in service/fixtures must pass. The fixtures are hand-written;
// see service/fixtures/README.md.

enum Fixtures {
    static let root: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("service/fixtures")

    static func data(_ rel: String) -> Data { try! Data(contentsOf: root.appendingPathComponent(rel)) }
    static func json(_ rel: String) -> [String: Any] { try! JSONSerialization.jsonObject(with: data(rel)) as! [String: Any] }
    static func decode<T: Decodable>(_ type: T.Type, _ any: Any) -> T {
        try! JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: any))
    }
    static var scenarioIds: [String] { json("scenarios/index.json")["scenarios"] as! [String] }
    /// A scenario's plan with its `tooFar` input, `untimed` and `unplaced` (the engine's in-memory fields, never decoded from the plan itself).
    static func scenarioPlan(_ sc: [String: Any]) -> Plan {
        var plan = decode(Plan.self, sc["plan"]!)
        plan.untimed = (sc["plan"] as! [String: Any])["untimed"] as? Bool ?? false
        plan.unplaced = (sc["plan"] as! [String: Any])["unplaced"] as? Bool ?? false
        if let t = sc["tooFar"] as? [String: Any] {
            let demo = t["demo"] as! [String: Any]
            plan.tooFar = TooFar(
                mode: TravelMode(rawValue: t["mode"] as! String)!, until: date(t["until"])!,
                demo: TravelDemo(table: demo["table"] as! Bool, location: demo["location"] as! Bool))
        }
        return plan
    }
    static func date(_ any: Any?) -> Date? { (any as? String).flatMap(WBTime.parse) }
    /// Whole milliseconds since 1970: instants compared at the fixtures' precision.
    static func millis(_ d: Date?) -> Int64? { d.map { Int64(($0.timeIntervalSince1970 * 1000).rounded()) } }
}

struct ScenarioCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
    static var all: [Self] { Fixtures.scenarioIds.flatMap { id in ClockStyle.allCases.map { Self(id: id, style: $0) } } }
}

@Suite("Golden leave-time scenarios")
struct ScenarioTests {
    @Test(arguments: ScenarioCase.all)
    func scenario(_ c: ScenarioCase) throws {
        let sc = Fixtures.json("scenarios/\(c.id).json")
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.scenarioPlan(sc)
        let now = try #require(Fixtures.date(sc["now"]))
        let here = Fixtures.here(sc["here"])
        let a = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: sc["deviceTimeZone"] as! String, style: c.style)
        let e = sc["expect"] as! [String: Any]

        #expect(a.state.rawValue == e["state"] as! String)
        if let p = e["primary"] as? [String: Any] {
            #expect(a.primary?.sailing.id == p["sailingId"] as? String)
            #expect(a.primary?.leaveBy == Fixtures.date(p["leaveBy"]))
            #expect(a.primary?.secondsRemaining == p["secondsRemaining"] as? Int)
        } else {
            #expect(a.primary == nil)
        }
        if let n = e["next"] as? [String: Any] {
            #expect(a.next?.sailing.id == n["sailingId"] as? String)
            #expect(a.next?.leaveBy == Fixtures.date(n["leaveBy"]))
        } else {
            #expect(a.next == nil)
        }
        #expect(a.missed?.id == (e["missed"] as? [String: Any])?["sailingId"] as? String)
        #expect(a.estimate.rawValue == e["estimate"] as! String)

        let t = (e["text"] as! [String: Any])[c.style.rawValue] as! [String: Any]
        #expect(a.text.headline == t["headline"] as! String)
        #expect(a.text.detail == t["detail"] as! String)
        #expect(a.text.next == t["next"] as? String)
        #expect(a.text.notes == t["notes"] as! [String])
        #expect(a.text.zoneNote == t["zoneNote"] as? String)

        let nextChange = try #require(Fixtures.date(e["nextChange"]), "every scenario pins expect.nextChange")
        #expect(Fixtures.millis(Engine.nextTextChange(a, now: now)) == Fixtures.millis(nextChange))

        // The engine strings every surface renders unchanged: the spoken
        // answer, the footnote and, where listed, the row words.
        #expect(a.spoken == (e["spoken"] as! [String: String])[c.style.rawValue])
        Fixtures.expectSegments(
            a.footnote, (e["footnoteSegments"] as! [String: Any])[c.style.rawValue],
            spoken: (e["footnoteSpoken"] as! [String: Any])[c.style.rawValue], "footnote")
        if let rows = (e["rows"] as? [String: Any])?[c.style.rawValue] {
            let got = Engine.rows(board: board, now: now, plan: plan, here: here, style: c.style)
            let want = Fixtures.cases(rows)
            #expect(got.map(\.sailingId) == want.map { $0["sailingId"] as! String })
            #expect(got.map(\.text) == want.map { $0["status"] as! String })
            #expect(got.map(\.spoken) == want.map { $0["spoken"] as! String })
            #expect(got.map(\.arrival) == want.map { $0["arrival"] as? String })
            #expect(got.map(\.arrivalSpoken) == want.map { $0["arrivalSpoken"] as? String })
            let departed = Engine.departedRow(board: board, now: now, style: c.style)
            Fixtures.expectDeparted(departed, (e["departed"] as! [String: Any])[c.style.rawValue], c.id)
        }
    }
}

@Suite("Direction selection")
struct DirectionTests {
    nonisolated(unsafe) static let doc = Fixtures.json("direction/cases.json")
    static var ids: [String] { (doc["cases"] as! [[String: Any]]).map { $0["id"] as! String } }

    @Test(arguments: ids)
    func direction(_ id: String) throws {
        let c = (Self.doc["cases"] as! [[String: Any]]).first { $0["id"] as! String == id }!
        var commuteJSON = Self.doc["commute"] as! [String: Any]
        commuteJSON["region"] = "sfbay"
        let commute = Fixtures.decode(Commute.self, commuteJSON)
        let override = (c["override"] as? [String: Any]).map {
            DirectionOverride(direction: Direction(rawValue: $0["direction"] as! String)!, setAt: Fixtures.date($0["setAt"])!)
        }
        let r = DirectionChooser.choose(commute, now: try #require(Fixtures.date(c["now"])), override: override)
        let e = c["expect"] as! [String: Any]
        #expect(r.direction.rawValue == e["direction"] as! String)
        #expect(r.from == e["from"] as! String)
        #expect(r.to == e["to"] as! String)
        #expect(r.inWindow == e["inWindow"] as! Bool)
        #expect(r.overridden == e["overridden"] as! Bool)
        #expect(r.overrideExpiresAt == Fixtures.date(e["overrideExpiresAt"]))
        #expect(r.nextAutoChange == Fixtures.date(e["nextAutoChange"]))
        let caption = try #require(e["caption"] as? [String: String])
        #expect(DirectionChooser.caption(r, zone: commute.timeZone, style: .h12) == caption["h12"])
        #expect(DirectionChooser.caption(r, zone: commute.timeZone, style: .h24) == caption["h24"])
    }
}

@Suite("Commute validation")
struct CommuteValidationTests {
    nonisolated(unsafe) static let doc = Fixtures.json("direction/cases.json")
    static var ids: [String] { (doc["validation"] as! [[String: Any]]).map { $0["id"] as! String } }

    @Test(arguments: ids)
    func validation(_ id: String) {
        let v = (Self.doc["validation"] as! [[String: Any]]).first { $0["id"] as! String == id }!
        let c = v["commute"] as! [String: Any]
        let errors = DirectionChooser.validateCommute(
            days: c["days"] as! [Int], home: c["home"] as! String, work: c["work"] as! String,
            morning: Fixtures.decode(CommuteWindow.self, c["morning"]!), evening: Fixtures.decode(CommuteWindow.self, c["evening"]!))
        #expect(errors == v["expect"] as! [String])
    }
}

struct ReminderCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
}

@Suite("Catch-this-boat reminders")
struct ReminderTests {
    nonisolated(unsafe) static let doc = Fixtures.json("reminders/cases.json")
    static var all: [ReminderCase] {
        (doc["cases"] as! [[String: Any]]).flatMap { c in ClockStyle.allCases.map { ReminderCase(id: c["id"] as! String, style: $0) } }
    }

    @Test(arguments: all)
    func reminder(_ rc: ReminderCase) throws {
        let c = (Self.doc["cases"] as! [[String: Any]]).first { $0["id"] as! String == rc.id }!
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        let plan = c["plan"] as! [String: Any]
        let r = ReminderPlanner.plan(
            board: board, sailingId: c["sailingId"] as! String, now: try #require(Fixtures.date(c["now"])),
            accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int,
            sound: ReminderSound(rawValue: c["sound"] as! String)!, style: rc.style)
        let e = c["expect"] as! [String: Any]
        #expect(r.result.rawValue == e["result"] as! String)
        #expect(r.key == e["key"] as! String)
        #expect(r.fireAt == Fixtures.date(e["fireAt"]))
        #expect(r.leadMinutes == e["leadMinutes"] as! Int)
        #expect(r.alternatives == e["alternatives"] as! [String])
        let t = (e["text"] as! [String: Any])[rc.style.rawValue] as! [String: Any]
        #expect(r.text.title == t["title"] as? String)
        #expect(r.text.body == t["body"] as? String)
        #expect(r.text.confirmation == t["confirmation"] as? String)
        #expect(r.text.summary == t["summary"] as? String)
        #expect(r.text.message == t["message"] as? String)
    }
}

@Suite("Access estimates")
struct EstimateTests {
    nonisolated(unsafe) static let doc = Fixtures.json("estimates/cases.json")

    @Test(arguments: (doc["walk"] as! [[String: Any]]).map { $0["id"] as! String })
    func walk(_ id: String) {
        let c = (Self.doc["walk"] as! [[String: Any]]).first { $0["id"] as! String == id }!
        let i = c["input"] as! [String: Any]
        let r = AccessEstimator.walk(
            pathMeters: i["pathMeters"] as? Int, paceKmh: i["paceKmh"] as? Int, straightLineMeters: i["straightLineMeters"] as? Int)
        let e = c["expect"] as! [String: Any]
        #expect(r.kind.rawValue == e["kind"] as! String)
        #expect(r.minMinutes == e["minMinutes"] as? Int)
        #expect(r.maxMinutes == e["maxMinutes"] as? Int)
        #expect(r.text == e["text"] as! String)
    }

    @Test(arguments: (doc["access"] as! [[String: Any]]).map { $0["id"] as! String })
    func access(_ id: String) {
        let c = (Self.doc["access"] as! [[String: Any]]).first { $0["id"] as! String == id }!
        let i = c["input"] as! [String: Any]
        let r = AccessEstimator.total(
            mode: AccessMode(rawValue: i["mode"] as! String)!, minutes: i["minutes"] as! Int,
            includesParkingAndWalk: i["includesParkingAndWalk"] as? Bool, parkingAndWalkMinutes: i["parkingAndWalkMinutes"] as? Int)
        let e = c["expect"] as! [String: Any]
        #expect(r.totalMinutes == e["totalMinutes"] as! Int)
        #expect(r.needsParkingAnswer == (e["needsParkingAnswer"] as? Bool ?? false))
    }
}

@Suite("Offline board building")
struct BoardTests {
    nonisolated(unsafe) static let doc = Fixtures.json("boards/cases.json")

    @Test(arguments: (doc["cases"] as! [[String: Any]]).map { $0["id"] as! String })
    func board(_ id: String) throws {
        let c = (Self.doc["cases"] as! [[String: Any]]).first { $0["id"] as! String == id }!
        let terminals = Fixtures.decode([TerminalRef].self, Self.doc["terminals"]!)
        let days = Fixtures.decode([String: DayFile].self, Self.doc["days"]!)
        let realtime = Fixtures.decode(RealtimeDoc.self, Self.doc["realtime"]!)
        let window = c["window"] as! [String: Any]
        let board = BoardBuilder.build(
            .init(
                region: "sfbay", timeZone: "America/Los_Angeles",
                from: terminals.first { $0.id == c["from"] as! String }!, to: terminals.first { $0.id == c["to"] as! String }!,
                feedCoverage: days["2026-12-07"]!.schedule.coverage, cached: Fixtures.decode(Coverage.self, c["cached"]!),
                days: days, windowStart: window["start"] as! String, windowDays: window["days"] as! Int,
                realtime: (c["useRealtime"] as! Bool) ? realtime : nil, now: try #require(Fixtures.date(c["now"]))))
        var expected = Fixtures.decode(DepartureBoard.self, c["expect"]!)
        #expect(WBTime.parse(board.generatedAt) == WBTime.parse(expected.generatedAt))
        expected.generatedAt = board.generatedAt
        #expect(board == expected)
    }
}

@Suite("Time helpers")
struct TimeTests {
    @Test func parsesOffsetsAndZulu() {
        #expect(WBTime.parse("2026-12-07T17:20:00-08:00") == WBTime.parse("2026-12-08T01:20:00Z"))
        #expect(WBTime.parse("2026-12-08T01:20:00.500Z")!.timeIntervalSince1970.truncatingRemainder(dividingBy: 1) == 0.5)
        #expect(WBTime.parse("nonsense") == nil)
    }
    @Test func dateMath() {
        #expect(WBTime.addDays("2026-12-31", 1) == "2027-01-01")
        #expect(WBTime.addDays("2027-03-01", -1) == "2027-02-28")
        #expect(WBTime.isoWeekday("2026-12-07") == 1)
        #expect(WBTime.isoWeekday("2026-12-06") == 7)
        #expect(WBTime.absoluteDate("2026-12-06") == "Sun Dec 6")
    }
    @Test func stopwatchSuggestionRoundsUp() {
        #expect(AccessEstimator.suggestion(fromSamples: [900, 1020, 960]) == 16)
        #expect(AccessEstimator.suggestion(fromSamples: []) == nil)
    }
    @Test func spokenSummaryNamesAllThreeLevels() throws {
        let sc = Fixtures.json("scenarios/evening-12-min.json")
        let a = Engine.answer(
            board: Fixtures.decode(DepartureBoard.self, sc["board"]!), now: try #require(Fixtures.date(sc["now"])),
            plan: Fixtures.scenarioPlan(sc), deviceTimeZone: "America/Los_Angeles", style: .h12)
        // The engine's spoken answer (Kotlin's wording): the place word, as on screen.
        #expect(a.spoken == "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.")
        let now = try #require(Fixtures.date(sc["now"]))
        let change = Engine.nextTextChange(a, now: now)
        #expect(abs(change.timeIntervalSince(WBTime.parse("2026-12-07T16:48:00-08:00")!) - 0.001) < 0.0001)
    }
}
