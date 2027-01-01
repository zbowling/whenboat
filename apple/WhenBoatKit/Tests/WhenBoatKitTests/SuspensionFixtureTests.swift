import Foundation
import Testing

@testable import WhenBoatKit

// Boats an operator's alert calls suspended (docs/domain/suspensions.md),
// against service/fixtures/suspensions: the marks, the answer, the rows and
// the reminder; then what the device keeps of a list as received.

private struct SuspensionCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
}

@Suite("Suspended boats")
struct SuspensionFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("suspensions/cases.json")
    static func cases(_ key: String) -> [[String: Any]] { doc[key] as! [[String: Any]] }
    fileprivate static var answers: [SuspensionCase] {
        cases("answers").flatMap { c in ClockStyle.allCases.map { SuspensionCase(id: c["id"] as! String, style: $0) } }
    }

    static func board(_ sc: [String: Any], _ c: [String: Any]) -> DepartureBoard {
        var board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let routes = c["routes"] as? [String: String] ?? [:]
        for i in board.sailings.indices { board.sailings[i].routeId = routes[board.sailings[i].tripId] ?? board.sailings[i].routeId }
        let list = Fixtures.decode([JSONValue].self, c["suspensions"]!)
        let read = Suspension.read(list)
        #expect(read.count == list.count)
        return board.marked(read)
    }

    @Test(arguments: answers)
    fileprivate func answer(_ k: SuspensionCase) throws {
        let c = Self.cases("answers").first { $0["id"] as! String == k.id }!
        let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
        let like = c["like"] as? Bool ?? false
        let e = (like ? sc : c)["expect"] as! [String: Any]
        let now = try #require(Fixtures.date(c["now"] ?? sc["now"]))
        let board = Self.board(sc, c)
        let plan = ArriveFixtureTests.plan(c, sc)
        for (state, ids) in c["marked"] as! [String: [String]] {
            #expect(board.sailings.filter { $0.suspension?.state.rawValue == state }.map(\.id) == ids)
        }
        let a = Engine.answer(
            board: board, now: now, plan: plan, deviceTimeZone: sc["deviceTimeZone"] as! String, style: k.style,
            picked: c["picked"] as? String)
        #expect(a.state.rawValue == e["state"] as! String)
        #expect(a.picked == (e["picked"] as? Bool ?? false))
        let p = e["primary"] as? [String: Any]
        #expect(a.primary?.sailing.id == p?["sailingId"] as? String)
        #expect(a.primary?.leaveBy == Fixtures.date(p?["leaveBy"]))
        #expect(a.primary?.secondsRemaining == p?["secondsRemaining"] as? Int)
        let n = e["next"] as? [String: Any]
        #expect(a.next?.sailing.id == n?["sailingId"] as? String)
        #expect(a.next?.leaveBy == Fixtures.date(n?["leaveBy"]))
        let t = (e["text"] as! [String: Any])[k.style.rawValue] as! [String: Any]
        #expect(a.text.lead == t["lead"] as? String)
        #expect(a.text.headline == t["headline"] as! String)
        #expect(a.text.detail == t["detail"] as! String)
        #expect(a.text.next == t["next"] as? String)
        #expect(a.text.notes == t["notes"] as! [String])
        #expect(a.text.zoneNote == t["zoneNote"] as? String)
        #expect(a.spoken == (e["spoken"] as! [String: String])[k.style.rawValue])
        if let change = Fixtures.date(e["nextChange"]) {
            #expect(Fixtures.millis(Engine.nextTextChange(a, now: now)) == Fixtures.millis(change))
        }
        // A widget has no countdown to redraw, so only a suspended answer changes at the same instant as the app's.
        if a.state == .suspended { #expect(a.glanceNextChange(after: now) == Engine.nextTextChange(a, now: now)) }
        if !like, let segments = (e["footnoteSegments"] as? [String: [Any]])?[k.style.rawValue] {
            let spoken = (e["footnoteSpoken"] as! [String: [Any]])[k.style.rawValue]!
            Fixtures.expectSegments(a.footnote, segments, spoken: spoken, k.id)
        }
        guard !like, k.style == .h12 else { return }
        let rows = Engine.rows(board: board, now: now, plan: plan, style: .h12)
        for (id, status) in e["rows"] as! [String: String] {
            #expect(rows.first { $0.sailingId == id }?.text == status, "\(id)")
        }
    }

    static func reminder(_ s: Sailing, _ board: DepartureBoard, fireAt: Date, lead: Int = 0) -> ArmedReminder {
        ArmedReminder(
            key: "k", region: board.region, sailingId: s.id, serviceDate: s.serviceDate, tripId: s.tripId, from: board.from,
            to: board.to, scheduledDeparture: WBTime.parse(s.scheduledDeparture)!, fireAt: fireAt, accessMinutes: 15,
            marginMinutes: 5, sound: .horn, timeZone: board.timeZone, body: "as armed", leadMinutes: lead)
    }

    @Test(arguments: cases("reminders").map { $0["id"] as! String })
    func reminder(_ id: String) throws {
        let c = Self.cases("reminders").first { $0["id"] as! String == id }!
        let sc = Fixtures.json("scenarios/evening-12-min.json")
        let board = Self.board(sc, c)
        let now = try #require(Fixtures.date(c["now"]))
        let r = Self.reminder(board.sailings.first { $0.id == c["sailing"] as! String }!, board, fireAt: now)
        let want = c["body"] as! [String: String]
        #expect(ReminderPlanner.reconcile(r, board: board, now: now, style: .h12).action == .keep)
        for style in ClockStyle.allCases {
            let d = ReminderPlanner.deliver(r, board: board, now: now, style: style)
            #expect(d.action == .show)
            #expect(d.text.body == want[style.rawValue])
            // The alert waiting in the OS gets the same words, once.
            let reworded = try #require(ReminderPlanner.reworded(r, board: board, style: style))
            #expect(reworded.body == want[style.rawValue])
            #expect(ReminderPlanner.reworded(reworded, board: board, style: style) == nil)
        }
    }

    @Test("The pending alert's words follow the alert, both ways")
    func reworded() throws {
        let sc = Fixtures.json("scenarios/evening-12-min.json")
        let marked = Self.board(sc, Self.cases("reminders")[0])
        let plain = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let s = try #require(marked.sailings.first { $0.suspension != nil && $0.tripId == "T1720" })
        let r = Self.reminder(s, marked, fireAt: WBTime.parse(s.scheduledDeparture)!.addingTimeInterval(-25 * 60), lead: 5)
        #expect(ReminderPlanner.reworded(r, board: plain, style: .h12) == nil)
        #expect(ReminderPlanner.reworded(r, board: nil, style: .h12) == nil)
        let on = try #require(ReminderPlanner.reworded(r, board: marked, style: .h12))
        #expect(on.body == "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane. This boat may not run.")
        #expect(on.fireAt == r.fireAt)
        let off = try #require(ReminderPlanner.reworded(on, board: plain, style: .h12))
        #expect(off.body == "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.")
        #expect(off.mayNotRun == nil)
    }

    /// The Live Activity and On my way keep following the boat the rider chose:
    /// with the marks its boat would read as cancelled and the countdown would
    /// move to another for good.
    @Test func aLiveActivityFollowsASuspendedBoat() throws {
        let sc = Fixtures.json("scenarios/evening-12-min.json")
        let marked = Self.board(sc, Self.cases("reminders")[0])
        #expect(marked.unmarked == Fixtures.decode(DepartureBoard.self, sc["board"]!))
        let boat = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        let content = { (board: DepartureBoard) in
            LiveContent.make(
                board: board, follow: LiveFollow(picked: boat), now: WBTime.parse("2026-12-07T16:48:00-08:00")!,
                settings: LiveSettings(
                    accessMinutes: 15, marginMinutes: 5, mode: .walk, pace: "usual", variant: .whenboat, noun: "ferry",
                    deviceZone: board.timeZone, style: .h12))
        }
        let followed = content(marked.unmarked)
        #expect(followed.status == .show)
        #expect(followed.follow.sailingId == boat && followed.follow.rolls.isEmpty)
        #expect(content(marked).follow.sailingId != boat)

        // Whatever board a screen hands over, its marks go before the activity is evaluated.
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Live.swift"))
        #expect(model.contains("key: key, board: board.unmarked, sailingId: sailingId"))
        let trips = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/LiveTripController.swift"))
        #expect(trips.components(separatedBy: "let board = board.unmarked").count == 3)
        let alerts = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/LiveActivities.swift"))
        #expect(alerts.contains("windowStart: r.serviceDate, days: 2, now: moment.now, marked: false"))
    }

    @Test("Keeps the well-formed entries, and none from an older server")
    func received() {
        let good = #"{"route":"FX","service":"ferry","start":null,"until":"2026-12-07T19:10:00-08:00","state":"suspended"}"#
        let bad = [
            good.replacingOccurrences(of: #""FX""#, with: "77075"), good.replacingOccurrences(of: "19:10", with: "soon"),
            good.replacingOccurrences(of: #""suspended""#, with: #""over""#),
            good.replacingOccurrences(of: #""start":null"#, with: #""start":"soon""#), "null",
        ]
        let body = { (list: String) in Data(#"{"region":"sfbay","alerts":[]\#(list)}"#.utf8) }
        let read = { (d: Data) in
            AdvisoryFeed.read(d, region: "sfbay", etag: nil, fetchedAt: .now).map { Suspension.read($0.suspensions) }
        }
        #expect(read(body(#","suspensions":[\#(([good] + bad).joined(separator: ","))]"#))?.map(\.route) == ["FX"])
        #expect(read(body("")) == [])
    }
}
