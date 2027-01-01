import Foundation
import Testing

@testable import WhenBoatKit

/// The boat that gets there by a time (docs/domain/arrive-by.md), against arrive/cases.json.
@Suite("Arrive by a time")
struct ArriveFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("arrive/cases.json")
    static func group(_ name: String) -> [[String: Any]] { (doc[name] as! [String: Any])["cases"] as! [[String: Any]] }
    static var all: [ScenarioCase] {
        (doc["cases"] as! [[String: Any]]).map { $0["id"] as! String }
            .flatMap { id in ClockStyle.allCases.map { ScenarioCase(id: id, style: $0) } }
    }

    /// The scenario's board with the case's patches.
    static func board(_ c: [String: Any], _ sc: [String: Any]) -> DepartureBoard {
        var b = sc["board"] as! [String: Any]
        let drop = Set(c["drop"] as? [String] ?? [])
        let patches = c["sailings"] as? [String: [String: Any]] ?? [:]
        let dates = c["dates"] as? [String: String] ?? [:]
        b["sailings"] = (b["sailings"] as! [[String: Any]]).filter { !drop.contains($0["id"] as! String) }
            .map { $0.merging(patches[$0["id"] as! String] ?? [:]) { $1 } }
        b["dates"] = (b["dates"] as! [[String: Any]]).map { d in
            dates[d["date"] as! String].map { d.merging(["status": $0]) { $1 } } ?? d
        }
        return Fixtures.decode(DepartureBoard.self, b)
    }

    /// The scenario's plan. A case with `atFrom`, `usual` or `heldEstimate` has a trip: the rider is at the
    /// from-terminal only where it says so. `usual` says where the plan's minutes came from (typed when absent), and
    /// `heldEstimate` is both what the plan holds and the estimate from here now.
    static func plan(_ c: [String: Any], _ sc: [String: Any]) -> Plan {
        var plan = Fixtures.scenarioPlan(sc)
        guard ["atFrom", "usual", "heldEstimate"].contains(where: { c[$0] != nil }) else { return plan }
        var usual = UsualTime(minutes: plan.accessMinutes, source: .typed, mode: nil)
        if let u = c["usual"] as? [String: Any] {
            usual.source = UsualTime.Source(rawValue: u["source"] as! String)!
            usual.mode = (u["mode"] as? String).map { TravelMode(rawValue: $0)! }
            usual.pastDate = u["pastDate"] as! Bool
        }
        var trip = TripPlan(usual: usual, pace: "usual", atFrom: c["atFrom"] as? Bool == true)
        if let h = c["heldEstimate"] as? [String: Any] {
            let from = (sc["board"] as! [String: Any])["from"] as! [String: Any]
            let band = Fixtures.paceBand(h["band"])!
            let key = PaceHoldKey(
                terminal: from["id"] as! String, mode: TravelMode(rawValue: h["mode"] as! String)!, usualMinutes: plan.accessMinutes,
                pace: h["pace"] as! String)
            trip.mode = key.mode
            trip.held = PaceHold(key: key, minutes: h["minutes"] as! Int, source: .band, band: band)
            trip.hereBand = band
        }
        plan.trip = trip
        return plan
    }

    static func words(_ any: Any?, _ style: ClockStyle) -> Said? {
        ((any as? [String: Any])?[style.rawValue] as? [String: String]).map { Said(text: $0["text"]!, spoken: $0["spoken"]!) }
    }

    @Test(arguments: all)
    func arrive(_ c: ScenarioCase) throws {
        let item = try #require((Self.doc["cases"] as! [[String: Any]]).first { $0["id"] as? String == c.id })
        let sc = Fixtures.json("scenarios/\(item["scenario"] as! String).json")
        let board = Self.board(item, sc)
        let plan = Self.plan(item, sc)
        let here = Fixtures.here(sc["here"])
        let now = try #require(Fixtures.date(item["now"] ?? sc["now"]))
        let by = item["arriveBy"] as! [String: Any]
        let arriveBy = ArriveBy(
            at: try #require(Fixtures.date(by["at"])), setAt: try #require(Fixtures.date(by["setAt"])),
            afterMinutes: by["afterMinutes"] as! Int)
        let zone = sc["deviceTimeZone"] as! String
        let got = Engine.arriving(
            board: board, now: now, plan: plan, arriveBy: arriveBy, here: here, deviceTimeZone: zone, style: c.style,
            lang: item["lang"] as? String ?? "en", picked: item["picked"] as? String)
        guard let e = item["expect"] as? [String: Any] else {
            let plain = Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: zone, style: c.style)
            #expect(got.arrive == nil)
            #expect(got.answer.text == plain.text)
            #expect(got.answer.primary?.sailing.id == plain.primary?.sailing.id)
            return
        }
        let a = try #require(got.arrive)
        #expect(a.by == Self.words(e["by"], c.style))
        #expect(a.kind.rawValue == e["kind"] as? String)
        #expect(a.reason?.rawValue == e["reason"] as? String)
        #expect(a.sailingId == e["sailingId"] as? String)
        #expect(a.thereAt == Fixtures.date(e["thereAt"]))
        #expect(a.there == Self.words(e["there"], c.style))
        #expect(a.next == Self.words(e["next"], c.style))
        let problem = e["problem"] as? [String: Any]
        #expect(a.problem?.title == Self.words(problem?["title"], c.style))
        #expect(a.problem?.aboard == Self.words(problem?["aboard"], c.style))
        #expect(a.problem?.soonest == Self.words(problem?["soonest"], c.style))
        #expect(a.problem?.row == Self.words(problem?["row"], c.style))
        if let listed = e["listed"] as? [String] { #expect(a.listed == listed) }
        if let rows = e["rows"] as? [[String: Any]] {
            let want = rows.map { r in
                Arrive.Row(
                    sailingId: r["sailingId"] as! String, kind: Arrive.Kind(rawValue: r["kind"] as! String)!,
                    time: (r["time"] as! [String: String])[c.style.rawValue]!, diff: r["diff"] as! String,
                    spoken: (r["spoken"] as! [String: String])[c.style.rawValue]!)
            }
            #expect(a.rows == want)
        }
        // The answer and the lines beside it are always about one boat.
        if let id = a.sailingId { #expect(got.answer.primary?.sailing.id == id) }
        if let answer = e["answer"] as? [String: Any] {
            // At the terminal is a state of its own here.
            let state = item["atFrom"] == nil ? answer["state"] as? String : AnswerState.atTerminal.rawValue
            #expect(got.answer.state.rawValue == state)
            #expect(got.answer.primary?.sailing.id == answer["primary"] as? String)
            #expect(got.answer.text.headline == (answer["headline"] as? [String: String])?[c.style.rawValue])
        }
    }

    @Test("Minutes to and from a place")
    func minutes() throws {
        let tables = Fixtures.json("travel/cases.json")["tables"] as! [String: Any]
        for c in Self.group("minutes") {
            let table = try (c["table"] as? String).map { name in
                try #require(TravelTable.decode(json: JSONSerialization.data(withJSONObject: tables[name]!)))
            }
            let point = c["point"] as! [Int]
            let got = Engine.placeMinutes(
                table: table, terminal: c["terminal"] as! String, mode: AccessMode(rawValue: c["mode"] as! String)!,
                latE6: point[0], lonE6: point[1], leg: PlaceLeg(rawValue: c["leg"] as! String)!, pace: c["pace"] as! String,
                parking: c["parking"] as? Int)
            let e = c["expect"] as! [String: Any]
            let want: PlaceMinutes =
                (e["minutes"] as? Int).map { .minutes($0) } ?? .off(TravelOffReason(rawValue: e["off"] as! String)!)
            #expect(got == want, "\(c["id"] as! String)")
        }
    }

    @Test("Minutes from the router's answer")
    func routed() throws {
        let tables = Fixtures.json("travel/cases.json")["tables"] as! [String: Any]
        for c in Self.group("routed") {
            let table = try (c["table"] as? String).map { name in
                try #require(TravelTable.decode(json: JSONSerialization.data(withJSONObject: tables[name]!)))
            }
            let paths = (c["routed"] as? [String: Any]).map { Fixtures.decode(RoutedPaths.self, $0) }
            let got = Engine.routedMinutes(
                table: table, terminal: c["terminal"] as! String, mode: AccessMode(rawValue: c["mode"] as! String)!, routed: paths,
                leg: PlaceLeg(rawValue: c["leg"] as! String)!, pace: c["pace"] as! String, parking: c["parking"] as? Int)
            let e = c["expect"] as! [String: Any]
            let want: PlaceMinutes =
                (e["minutes"] as? Int).map { .minutes($0) } ?? .off(TravelOffReason(rawValue: e["off"] as! String)!)
            #expect(got == want, "\(c["id"] as! String)")
        }
    }

    @Test("The point a question carries")
    func question() {
        for c in Self.group("question") {
            let point = c["point"] as! [Int]
            #expect(Engine.routerPoint(latE6: point[0], lonE6: point[1]) == c["expect"] as? String, "\(c["id"] as! String)")
        }
    }

    @Test("Leaving from a place the rider set")
    func origin() throws {
        for c in Self.group("origin") {
            let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
            var plan = Fixtures.scenarioPlan(sc)
            plan.placeLabel = c["placeLabel"] as? String
            plan.origin = true
            let a = Engine.answer(
                board: Fixtures.decode(DepartureBoard.self, sc["board"]!), now: try #require(Fixtures.date(sc["now"])), plan: plan,
                deviceTimeZone: sc["deviceTimeZone"] as! String, style: .h12)
            let headline = try #require(c["headline"] as? String)
            #expect(a.text.headline == headline)
            // The panel sets the number apart, and the pieces join back to the engine's words.
            if headline != "Leave now" { #expect(a.headlineParts(lang: "en")?.joined == headline) }
            if let spoken = c["spoken"] as? String { #expect(a.spoken == spoken) }
        }
    }

    @Test("The sheet's line names the day")
    func dayLine() throws {
        for c in Self.group("dayLine") {
            let said = Engine.arriveByLabel(
                try #require(Fixtures.date(c["at"])), now: try #require(Fixtures.date(c["now"])), zone: "America/Los_Angeles", style: .h12,
                lang: c["lang"] as? String ?? "en", always: true)
            let want = c["expect"] as! String
            #expect(said == Said(text: want, spoken: want), "\(c["id"] as! String)")
        }
    }

    @Test("The time offered instead")
    func instead() throws {
        for c in Self.group("instead") {
            let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
            let board = Self.board(c, sc)
            let now = try #require(Fixtures.date(c["now"]))
            let by = ArriveBy(at: try #require(Fixtures.date(c["at"])), setAt: now, afterMinutes: c["afterMinutes"] as! Int)
            let at = Engine.useInstead(
                board: board, now: now, plan: Self.plan(c, sc), arriveBy: by, deviceTimeZone: sc["deviceTimeZone"] as! String)
            #expect(at == Fixtures.date(c["expect"]), "\(c["id"] as! String)")
            let label = at.map { Engine.useLabel($0, now: now, zone: board.timeZone, style: .h12).text }
            #expect(label == c["label"] as? String, "\(c["id"] as! String)")
        }
    }

    @Test("The time a new setting starts at")
    func firstTime() throws {
        for c in Self.group("firstTime") {
            let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
            let got = Engine.firstTime(
                board: Self.board(c, sc), now: try #require(Fixtures.date(c["now"])), plan: Self.plan(c, sc),
                afterMinutes: c["afterMinutes"] as! Int, deviceTimeZone: sc["deviceTimeZone"] as! String)
            #expect(got == Fixtures.date(c["expect"]), "\(c["id"] as! String)")
        }
    }

    @Test("The time a rider means")
    func nextTime() throws {
        for c in Self.group("nextTime") {
            let time = (c["time"] as! String).split(separator: ":").map { Int($0)! }
            let now = try #require(Fixtures.date(c["now"]))
            let got = Engine.nextTimeOfDay(hour: time[0], minute: time[1], now: now, zone: "America/Los_Angeles")
            #expect(got == Fixtures.date(c["expect"]), "\(c["id"] as! String)")
        }
    }

    @Test("− and + move the clock, or do nothing")
    func step() throws {
        for c in Self.group("step") {
            let got = Engine.stepTime(
                try #require(Fixtures.date(c["at"])), minutes: c["minutes"] as! Int, now: try #require(Fixtures.date(c["now"])),
                zone: "America/Los_Angeles")
            #expect(got == Fixtures.date(c["expect"]), "\(c["id"] as! String)")
        }
    }

    @Test("The way a place starts on")
    func likelyWay() {
        for c in Self.group("likelyWay") {
            let got = Engine.likelyWay(walk: c["walk"] as? Int, bike: c["bike"] as? Int, drive: c["drive"] as? Int)
            #expect(got?.rawValue == c["expect"] as? String, "\(c["id"] as! String)")
        }
    }
}
