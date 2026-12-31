import Foundation
import Testing

@testable import WhenBoatKit

// The remaining golden fixture families: reminder reconcile and delivery,
// timetable date lines, alternatives and row days, glance strings and
// advisories. Hand-written; see service/fixtures/README.md.

struct StyledCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
    static func all(_ ids: [String]) -> [Self] { ids.flatMap { id in ClockStyle.allCases.map { Self(id: id, style: $0) } } }
}

extension Fixtures {
    static func cases(_ list: Any?) -> [[String: Any]] { list as! [[String: Any]] }
    static func find(_ list: Any?, _ id: String, key: String = "id") -> [String: Any] {
        cases(list).first { $0[key] as! String == id }!
    }
    static func ids(_ list: Any?, key: String = "id") -> [String] { cases(list).map { $0[key] as! String } }

    /// A departed row against its fixture (`{ sailingId, status, spoken, arrival, arrivalSpoken }` or null).
    static func expectDeparted(_ row: RowStatus?, _ want: Any?, _ id: String) {
        guard let w = want as? [String: Any] else {
            #expect(row == nil, "\(id): no departed row")
            return
        }
        #expect(row?.kind == .departed, "\(id)")
        #expect(row?.sailingId == w["sailingId"] as? String, "\(id)")
        #expect(row?.text == w["status"] as? String, "\(id)")
        #expect(row?.spoken == w["spoken"] as? String, "\(id)")
        #expect(row?.arrival == w["arrival"] as? String, "\(id)")
        #expect(row?.arrivalSpoken == w["arrivalSpoken"] as? String, "\(id)")
    }
}

extension Fixtures {
    /// A fixture's saved reminder, with the board's terminals when it has one.
    static func reminder(_ c: [String: Any], board: DepartureBoard?) throws -> ArmedReminder {
        let r = c["reminder"] as! [String: Any]
        func terminal(_ id: String, _ ref: TerminalRef?) -> TerminalRef {
            ref?.id == id ? ref! : TerminalRef(id: id, name: id, shortName: id)
        }
        return ArmedReminder(
            key: r["key"] as! String, region: board?.region ?? "sfbay", sailingId: r["sailingId"] as! String,
            serviceDate: r["serviceDate"] as! String, tripId: r["tripId"] as! String,
            from: terminal(r["from"] as! String, board?.from), to: terminal(r["to"] as! String, board?.to),
            scheduledDeparture: try #require(date(r["scheduledDeparture"])), fireAt: try #require(date(r["fireAt"])),
            accessMinutes: r["accessMinutes"] as! Int, marginMinutes: r["marginMinutes"] as! Int,
            sound: ReminderSound(rawValue: r["sound"] as! String)!, timeZone: board?.timeZone ?? "America/Los_Angeles",
            leadMinutes: r["leadMinutes"] as? Int)
    }

    static func board(_ c: [String: Any]) -> DepartureBoard? {
        (c["board"] is NSNull) ? nil : decode(DepartureBoard.self, c["board"]!)
    }

    /// `rekey` is `{tripId, sailingId, key}` or null.
    static func expectRekey(_ got: ReminderRekey?, _ want: Any?) {
        guard let want = want as? [String: String] else {
            #expect(got == nil)
            return
        }
        #expect(got == ReminderRekey(tripId: want["tripId"]!, sailingId: want["sailingId"]!, key: want["key"]!))
    }

    /// Every text field, in the clock style of the case.
    static func expectText(_ got: ReminderReconcile.Text, _ e: [String: Any], _ style: ClockStyle) {
        let t = (e["text"] as! [String: Any])[style.rawValue] as! [String: Any]
        #expect(got.title == t["title"] as? String)
        #expect(got.body == t["body"] as? String)
        #expect(got.confirmation == t["confirmation"] as? String)
        #expect(got.summary == t["summary"] as? String)
        #expect(got.message == t["message"] as? String)
        #expect(got.alternatives == t["alternatives"] as! [String])
    }
}

@Suite("Reminder reconcile")
struct ReconcileTests {
    nonisolated(unsafe) static let doc = (Fixtures.json("reminders/cases.json")["reconcile"] as! [String: Any])
    static var all: [StyledCase] { StyledCase.all(Fixtures.ids(doc["cases"])) }

    @Test(arguments: all)
    func reconcile(_ rc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["cases"], rc.id)
        let board = Fixtures.board(c)
        let reminder = try Fixtures.reminder(c, board: board)
        let out = ReminderPlanner.reconcile(reminder, board: board, now: try #require(Fixtures.date(c["now"])), style: rc.style)
        let e = c["expect"] as! [String: Any]
        #expect(out.action.rawValue == e["action"] as! String)
        Fixtures.expectRekey(out.rekey, e["rekey"])
        #expect(Fixtures.millis(out.fireAt) == Fixtures.millis(Fixtures.date(e["fireAt"])))
        #expect(out.alternatives == e["alternatives"] as! [String])
        Fixtures.expectText(out.text, e, rc.style)
    }

    /// Every case states `rekey`, so a re-key is never left unchecked.
    @Test func everyCaseStatesTheRekey() {
        for c in Fixtures.cases(Self.doc["cases"]) {
            #expect((c["expect"] as! [String: Any]).keys.contains("rekey"), "\(c["id"]!)")
        }
    }
}

@Suite("Reminder delivery")
struct DeliverTests {
    nonisolated(unsafe) static let doc = (Fixtures.json("reminders/cases.json")["deliver"] as! [String: Any])
    static var all: [StyledCase] { StyledCase.all(Fixtures.ids(doc["cases"])) }

    @Test(arguments: all)
    func deliver(_ dc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["cases"], dc.id)
        let board = Fixtures.board(c)
        let reminder = try Fixtures.reminder(c, board: board)
        let out = ReminderPlanner.deliver(reminder, board: board, now: try #require(Fixtures.date(c["now"])), style: dc.style)
        let e = c["expect"] as! [String: Any]
        #expect(out.action.rawValue == e["action"] as! String)
        Fixtures.expectRekey(out.rekey, e["rekey"])
        #expect(out.alternatives == e["alternatives"] as! [String])
        Fixtures.expectText(out.text, e, dc.style)
    }
}

@Suite("An open reminder sheet's sailing")
struct SheetSailingTests {
    @Test func aSheetFollowsItsSailingOrOffersTheBoatsAfterIt() throws {
        let cases = Fixtures.cases((Fixtures.json("reminders/cases.json")["sheetSailing"] as! [String: Any])["cases"])
        #expect(!cases.isEmpty)
        for c in cases {
            let id = c["id"] as! String
            let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
            let seen = c["seen"] as! [String: Any], minutes = c["plan"] as! [String: Any], e = c["expect"] as! [String: Any]
            let last = SeenSailing(
                sailingId: seen["sailingId"] as! String, serviceDate: seen["serviceDate"] as? String,
                scheduledDeparture: Fixtures.date(seen["scheduledDeparture"]))
            let sailing = ReminderPlanner.sameSailing(last, board: board)
            #expect(sailing?.id == e["sailingId"] as? String, "\(id)")
            let plan = Plan(
                accessMinutes: minutes["accessMinutes"] as! Int, marginMinutes: minutes["marginMinutes"] as! Int, placeLabel: nil)
            let now = try #require(Fixtures.date(c["now"]))
            let said = sailing == nil ? ReminderPlanner.unlisted(last, board: board, now: now, plan: plan) : nil
            #expect(said?.message == e["message"] as? String, "\(id)")
            #expect(said?.alternatives ?? [] == e["alternatives"] as! [String], "\(id)")
        }
    }

    /// The trip on screen can change under an open sheet: the 5:20 the other
    /// way is another boat, and the sheet offers none of that way's.
    @Test func aBoardTheOtherWayHasNoneOfItsBoats() throws {
        let cases = (Fixtures.json("reminders/cases.json")["sheetSailing"] as! [String: Any])["cases"]
        let board = Fixtures.decode(DepartureBoard.self, Fixtures.find(cases, "open-sheet-renamed")["board"]!)
        let way = SeenSailing(
            sailingId: "fx:2026-12-07:T1720:alameda-seaplane:sf-ferry-building", serviceDate: "2026-12-07",
            scheduledDeparture: WBTime.parse("2026-12-07T17:20:00-08:00"))
        #expect(ReminderPlanner.sameSailing(way, board: board) == nil)
        let now = try #require(WBTime.parse("2026-12-07T16:10:00-08:00"))
        let plan = Plan(accessMinutes: 15, marginMinutes: 5, placeLabel: nil)
        #expect(ReminderPlanner.unlisted(way, board: board, now: now, plan: plan).alternatives.isEmpty)
    }
}

@Suite("Timetable date lines, alternatives and row days")
struct LabelTests {
    nonisolated(unsafe) static let doc = Fixtures.json("labels/cases.json")
    static var dateLines: Any? { (doc["dateLines"] as! [String: Any])["cases"] }
    static var alternatives: Any? { (doc["alternatives"] as! [String: Any])["cases"] }
    static var rowDays: Any? { (doc["rowDays"] as! [String: Any])["cases"] }
    static var arrivals: Any? { (doc["arrivals"] as! [String: Any])["cases"] }
    static var tableDays: Any? { (doc["tableDays"] as! [String: Any])["cases"] }
    static var tableCells: Any? { (doc["tableCells"] as! [String: Any])["cases"] }
    static var boatFactCases: Any? { (doc["boatFacts"] as! [String: Any])["cases"] }
    static var boats: Any? { (doc["boats"] as! [String: Any])["cases"] }
    static var boatFinds: Any? { (doc["boatFinds"] as! [String: Any])["cases"] }
    static var departedRows: Any? { (doc["departedRows"] as! [String: Any])["cases"] }

    @Test(arguments: StyledCase.all(Fixtures.ids(arrivals)))
    func arrival(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.arrivals, sc.id)
        let sailing = Fixtures.decode(Sailing.self, c["sailing"]!)
        let now = try #require(Fixtures.date(c["now"]))
        for style in [Labels.ArrivalStyle.row, .line] {
            let got = Labels.arrival(sailing, now: now, timeZone: c["timeZone"] as! String, clock: sc.style, style: style)
            let want = ((c["expect"] as? [String: Any])?[style.rawValue] as? [String: Any])?[sc.style.rawValue] as? [String: String]
            #expect(got?.text == want?["text"], "\(style)")
            #expect(got?.spoken == want?["spoken"], "\(style)")
            #expect((got == nil) == (want == nil), "\(style)")
        }
        let cell = Labels.arrivalCell(sailing, now: now, timeZone: c["timeZone"] as! String, clock: sc.style)
        let want = ((c["expect"] as? [String: Any])?["cell"] as? [String: Any])?[sc.style.rawValue] as? [String: Any]
        #expect(cell?.time == want?["time"] as? String)
        #expect(cell?.day == want?["day"] as? String)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(departedRows)))
    func departedRow(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.departedRows, sc.id)
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        let row = Engine.departedRow(board: board, now: try #require(Fixtures.date(c["now"])), style: sc.style)
        Fixtures.expectDeparted(row, (c["expect"] as! [String: Any])[sc.style.rawValue], sc.id)
    }

    @Test(arguments: Fixtures.ids(dateLines))
    func dateLine(_ id: String) {
        let c = Fixtures.find(Self.dateLines, id)
        let line = Labels.dateLine(
            date: c["date"] as! String, status: DateStatus(rawValue: c["status"] as! String)!, today: c["today"] as! String)
        #expect(line == c["expect"] as? String)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(alternatives)))
    func alternative(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.alternatives, sc.id)
        let label = Labels.alternative(
            departure: try #require(Fixtures.date(c["departure"])), now: try #require(Fixtures.date(c["now"])),
            timeZone: c["timeZone"] as! String, style: sc.style)
        #expect(label == (c["expect"] as! [String: String])[sc.style.rawValue])
    }

    @Test(arguments: Fixtures.ids(tableDays))
    func tableDay(_ id: String) throws {
        let c = Fixtures.find(Self.tableDays, id)
        let day = Labels.tableDay(
            departure: try #require(Fixtures.date(c["departure"])), now: try #require(Fixtures.date(c["now"])),
            timeZone: c["timeZone"] as! String)
        #expect(day == c["expect"] as? String)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(tableCells)))
    func tableCell(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.tableCells, sc.id)
        let row = (c["rows"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        let want = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        let got = Labels.tableCells(
            status: row["status"] as! String, arrival: row["arrival"] as? String,
            leaveBy: try #require(Fixtures.date(c["leaveBy"])), sailing: Fixtures.decode(Sailing.self, c["sailing"]!),
            now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String, clock: sc.style)
        let arrives = want["arrives"] as? [String: Any]
        #expect(got.leave == want["leave"] as? String)
        #expect(got.words == want["words"] as? String)
        #expect(got.arrives?.time == arrives?["time"] as? String)
        #expect(got.arrives?.day == arrives?["day"] as? String)
    }

    @Test(arguments: Fixtures.ids(boats))
    func boat(_ id: String) {
        let c = Fixtures.find(Self.boats, id)
        let b = c["boat"] as! [String: Any]
        let e = c["expect"] as! [String: Any]
        let got = Labels.boat(name: b["name"] as! String, people: b["people"] as? Int, bikes: b["bikes"] as? Int)
        #expect(got.name == e["name"] as? String)
        #expect(got.people == e["people"] as? String)
        #expect(got.bikes == e["bikes"] as? String)
        #expect(got.spoken == e["spoken"] as? String)
        #expect(got.line == e["line"] as? String)
        #expect(got.silent == e["silent"] as? String)
    }

    @Test(arguments: Fixtures.ids(boatFinds))
    func boatFind(_ id: String) {
        let c = Fixtures.find(Self.boatFinds, id)
        #expect(Labels.findBoat(c["reports"] as! [String], name: c["name"] as! String) == c["index"] as? Int)
    }

    @Test(arguments: Fixtures.ids(boatFactCases))
    func boatFacts(_ id: String) throws {
        let c = Fixtures.find(Self.boatFactCases, id)
        let e = c["expect"] as! [String: Any]
        let facts = try JSONDecoder().decode(BoatFacts.self, from: JSONSerialization.data(withJSONObject: c["facts"]!))
        let got = Labels.boatFacts(facts, lang: c["lang"] as? String ?? "en")
        #expect(got.line == e["line"] as? String)
        #expect(got.figures.map { ["id": $0.id, "value": $0.value, "unit": $0.unit] } == e["figures"] as? [[String: String]])
        #expect(got.about == e["about"] as? String)
        #expect(got.name == e["name"] as? String)
    }

    @Test(arguments: Fixtures.ids(rowDays))
    func rowDay(_ id: String) throws {
        let c = Fixtures.find(Self.rowDays, id)
        let day = Labels.rowDay(
            departure: try #require(Fixtures.date(c["departure"])), now: try #require(Fixtures.date(c["now"])),
            timeZone: c["timeZone"] as! String)
        #expect(day == c["expect"] as? String)
    }
}

@Suite("Glance strings")
struct GlanceFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("glance/cases.json")

    @Test(arguments: StyledCase.all(Fixtures.ids(doc["answers"], key: "scenario")))
    func answer(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["answers"], sc.id, key: "scenario")
        let s = Fixtures.json("scenarios/\(sc.id).json")
        let now = try #require(Fixtures.date(s["now"]))
        let a = Engine.answer(
            board: Fixtures.decode(DepartureBoard.self, s["board"]!), now: now, plan: Fixtures.scenarioPlan(s),
            deviceTimeZone: s["deviceTimeZone"] as! String, style: sc.style)
        let e = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        Self.check(a, sc.style, e)
        #expect(a.glanceDetail(style: sc.style) == e["detail"] as? String)
        if let third = e["third"] as? String { #expect(a.glanceThird(style: sc.style) == third) }
        if let next = Fixtures.date(c["nextChange"]) {
            #expect(Fixtures.millis(a.glanceNextChange(after: now)) == Fixtures.millis(next))
        }
    }

    /// The title, the ferry and what a screen reader hears, in `lang` (l10n/cases.json `glance` too).
    static func check(_ a: Answer, _ style: ClockStyle, lang: String = "en", _ e: [String: Any]) {
        #expect(a.absoluteTitle(style: style, lang: lang) == e["title"] as! String)
        #expect(a.ferry(style: style, lang: lang) == e["ferry"] as? String)
        let heard = a.spokenGlance(style: style, lang: lang)
        let spoken = e["spoken"] as! [String: Any]
        #expect(
            heard == SpokenGlance(title: spoken["title"] as! String, detail: spoken["detail"] as! String, next: spoken["next"] as? String))
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(doc["live"])))
    func live(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["live"], sc.id)
        let p = c["plan"] as! [String: Any]
        let now = try #require(Fixtures.date(c["now"]))
        let g = try #require(
            CatchGlance.make(
                board: Fixtures.decode(DepartureBoard.self, c["board"]!), sailingId: c["sailingId"] as! String,
                plan: Plan(accessMinutes: p["accessMinutes"] as! Int, marginMinutes: p["marginMinutes"] as! Int, placeLabel: nil),
                now: now, style: sc.style))
        let e = c["expect"] as! [String: Any]
        #expect(Fixtures.millis(g.leaveBy) == Fixtures.millis(Fixtures.date(e["leaveBy"])))
        let t = e[sc.style.rawValue] as! [String: String]
        #expect(g.line == t["line"])
        #expect(g.route == t["route"])
    }
}

@Suite("Advisories")
struct AdvisoryTests {
    nonisolated(unsafe) static let doc = Fixtures.json("advisories/cases.json")

    @Test func labels() {
        let l = Self.doc["labels"] as! [String: String]
        #expect(Advisories.moreLink == l["moreLink"])
        #expect(Advisories.dismiss == l["dismiss"])
        #expect(Advisories.listTitle == l["listTitle"])
        #expect(Advisories.noServiceGlyph == l["noServiceGlyph"])
    }

    @Test func hashVectors() {
        for v in Fixtures.cases(Self.doc["hashVectors"]) {
            #expect(Advisories.fnv1a32(v["input"] as! String) == v["fnv1a32"] as! String, "\(v["note"] ?? "")")
        }
    }

    @Test func dismissKeys() {
        for v in Fixtures.cases(Self.doc["dismissKeys"]) {
            let key = Advisories.dismissKey(
                region: v["region"] as! String, source: AdvisorySource(rawValue: v["source"] as! String)!, id: v["id"] as! String,
                header: v["header"] as! String, description: v["description"] as? String)
            #expect(key == v["expect"] as! String)
            #expect(Advisories.sourceAndId(ofKey: key) == "\(v["source"]!)|\(v["id"]!)")
        }
    }

    static var routeIdCases: Any? { (doc["routeIds"] as! [String: Any])["cases"] }

    @Test(arguments: Fixtures.ids(routeIdCases))
    func routeIds(_ id: String) {
        let r = Self.doc["routeIds"] as! [String: Any]
        let days = Fixtures.decode([String: DayFile].self, r["days"]!)
        let c = Fixtures.find(Self.routeIdCases, id)
        let ids = Advisories.pairRouteIds(days: days.values, from: c["from"] as! String, to: c["to"] as! String)
        #expect(ids == c["expect"] as! [String])
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(doc["cases"])))
    func selection(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["cases"], sc.id)
        let v = c["view"] as! [String: Any]
        let alerts = try JSONDecoder().decode([JSONValue].self, from: JSONSerialization.data(withJSONObject: c["alerts"]!))
        let sel = Advisories.select(
            .init(
                now: try #require(Fixtures.date(c["now"])), timeZone: Self.doc["timeZone"] as! String, style: sc.style,
                operatorName: Self.doc["operatorName"] as! String,
                view: AdvisoryView(
                    region: v["region"] as! String, from: v["from"] as! String, to: v["to"] as! String,
                    routeIds: v["routeIds"] as! [String], operatorAlerts: v["operatorAlerts"] as? Bool ?? true),
                fetchedAt: Fixtures.date(c["fetchedAt"]), alerts: alerts, dismissed: c["dismissed"] as! [String]))
        let e = c["expect"] as! [String: Any]
        #expect(sel.banner?.id == e["banner"] as? String)
        #expect(sel.more == e["more"] as! Int)
        #expect(sel.moreLabel == e["moreLabel"] as? String)
        #expect(Fixtures.millis(sel.nextChange) == Fixtures.millis(Fixtures.date(e["nextChange"])))
        let list = Fixtures.cases(e["list"])
        #expect(sel.list.count == list.count)
        for (item, x) in zip(sel.list, list) {
            #expect(item.source.rawValue == x["source"] as! String)
            #expect(item.id == x["id"] as! String)
            #expect(item.glyph.rawValue == x["glyph"] as! String)
            #expect(item.header == x["header"] as! String)
            #expect(item.description == x["description"] as? String)
            #expect(item.url == x["url"] as? String)
            #expect(item.attribution == (x["attribution"] as! [String: String])[sc.style.rawValue])
            #expect(item.dismissKey == x["dismissKey"] as! String)
        }
    }
}
