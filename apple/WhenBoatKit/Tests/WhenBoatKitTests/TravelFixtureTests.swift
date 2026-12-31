import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/travel/cases.json (decode, lookup, labels, hold and the
// constants) and the location inputs the scenarios and reminder sheet take.
// Hand-written; see docs/domain/travel-time.md.

extension Fixtures {
    static func band(_ any: Any?) -> TravelBand? {
        guard let b = any as? [String: Any] else { return nil }
        return TravelBand(
            loMinutes: b["loMinutes"] as! Int, hiMinutes: b["hiMinutes"] as! Int, reachMinutes: b["reachMinutes"] as! Int,
            observedAt: date(b["observedAt"])!, confident: b["confident"] as! Bool)
    }

    static func holdKey(_ any: Any?) -> HereHoldKey {
        let k = any as! [String: Any]
        return HereHoldKey(
            terminal: k["terminal"] as! String, mode: TravelMode(rawValue: k["mode"] as! String)!, typedMinutes: k["T"] as! Int)
    }

    static func hold(_ any: Any?) -> HereHold? {
        guard let h = any as? [String: Any] else { return nil }
        return HereHold(key: holdKey(h["key"]), basisMinutes: h["basisMinutes"] as! Int, band: band(h["band"])!)
    }

    /// A scenario's or sheet case's `here`, or nil (no location).
    static func here(_ any: Any?) -> Here? {
        guard let h = any as? [String: Any] else { return nil }
        let demo = h["demo"] as! [String: Any]
        return Here(
            mode: TravelMode(rawValue: h["mode"] as! String)!, status: Here.Status(rawValue: h["status"] as! String)!,
            offReason: (h["offReason"] as? String).map { TravelOffReason(rawValue: $0)! }, band: band(h["band"]),
            other: band(h["other"]), held: hold(h["held"]),
            demo: TravelDemo(table: demo["table"] as! Bool, location: demo["location"] as! Bool),
            ways: (h["ways"] as? [[String: Any]] ?? []).map(way))
    }

    /// One of `here.ways`: another way's paced minutes and when it was estimated.
    static func way(_ w: [String: Any]) -> OtherWay {
        let mode = TravelMode(rawValue: w["mode"] as! String)!
        return OtherWay(mode: mode, minutes: w["minutes"] as! Int, observedAt: date(w["observedAt"])!)
    }

    static func table(_ name: Any?) -> TravelTable? {
        guard let name = name as? String else { return nil }
        let tables = TravelFixtureTests.doc["tables"] as! [String: Any]
        return TravelTable.decode(json: try! JSONSerialization.data(withJSONObject: tables[name]!))
    }

    /// A footnote (or caption) against `{kind, text, url}` and the heard list.
    static func expectSegments(_ got: [FootnoteSegment], _ want: Any?, spoken: Any?, _ label: String) {
        let want = cases(want)
        let heard = spoken as! [Any]
        #expect(got.map(\.kind.rawValue) == want.map { $0["kind"] as! String }, "\(label) kinds")
        #expect(got.map(\.text) == want.map { $0["text"] as? String }, "\(label) text")
        #expect(got.map(\.url) == want.map { $0["url"] as? String }, "\(label) url")
        #expect(got.map(\.spoken) == heard.map { $0 as? String }, "\(label) spoken")
    }
}

@Suite("Travel time from where you are")
struct TravelFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("travel/cases.json")
    static var decodeCases: Any? { (doc["decode"] as! [String: Any])["cases"] }
    static var lookupCases: Any? { (doc["lookup"] as! [String: Any])["cases"] }
    static var labelCases: Any? { (doc["labels"] as! [String: Any])["cases"] }
    static var holdSequences: Any? { (doc["hold"] as! [String: Any])["sequences"] }

    @Test func constants() {
        let c = Self.doc["constants"] as! [String: Any]
        for (mode, k) in [("walk", TravelConstants.walk), ("drive", TravelConstants.drive)] {
            let w = c[mode] as! [String: Any]
            #expect(k.maxAgeSeconds == w["maxAgeSeconds"] as! Int)
            #expect(k.agePadMinutes == w["agePadMinutes"] as! Int)
            #expect(k.futureToleranceSeconds == w["futureToleranceSeconds"] as! Int)
            #expect(k.movingAboveMps == (w["movingAboveMps"] as? NSNumber)?.doubleValue)
            #expect(k.maxRadiusMeters == w["maxRadiusMeters"] as! Int)
            #expect(k.maxSpread == (w["maxSpreadUnits"] ?? w["maxSpreadMinutes"]) as! Int)
            #expect(k.noNetPad == (w["noNetPadUnits"] ?? w["noNetPadMinutes"]) as! Int)
        }
        let conf = c["confident"] as! [String: Any]
        #expect(TravelConstants.preciseAccuracyMeters == (conf["preciseAccuracyMeters"] as! NSNumber).doubleValue)
        #expect(TravelConstants.agreeOlderSeconds == conf["agreeOlderSeconds"] as! Int)
        #expect(TravelConstants.agreeReachMinutes == conf["agreeReachMinutes"] as! Int)
        #expect(TravelConstants.barrierCrowMeters == conf["barrierCrowMeters"] as! Int)
        #expect(TravelConstants.barrierReachFactor == conf["barrierReachFactor"] as! Int)
        #expect(TravelConstants.hereHorizonMinutes == c["hereHorizonMinutes"] as! Int)
        #expect(TravelConstants.holdKeepMinutes == c["holdKeepMinutes"] as! Int)
        #expect(TravelConstants.lastBoatSlackMinutes == c["lastBoatSlackMinutes"] as! Int)
        let a = c["attribution"] as! [String: String]
        #expect(TravelConstants.attributionText == a["text"])
        #expect(TravelConstants.attributionUrl == a["url"])
        #expect(TravelConstants.attributionSpoken == a["spoken"])
    }

    @Test(arguments: Fixtures.ids(decodeCases))
    func decode(_ id: String) throws {
        let c = Fixtures.find(Self.decodeCases, id)
        let table = try #require(Fixtures.table(c["table"]))
        let terminal = try #require(table.terminals[c["terminal"] as! String])
        let layer = try #require(terminal.layer(TravelMode(rawValue: c["mode"] as! String)!))
        let e = c["expect"] as! [String: Any]
        #expect(layer.rows == e["rows"] as! Int)
        #expect(layer.cols == e["cols"] as! Int)
        // Rows of `cols` bytes, row 0 first.
        func grid(_ b: [UInt8]) -> [[Int]] { (0..<layer.rows).map { r in (0..<layer.cols).map { Int(b[r * layer.cols + $0]) } } }
        #expect(grid(layer.lo) == e["lo"] as! [[Int]])
        #expect(grid(layer.hi) == e["hi"] as! [[Int]])
    }

    @Test(arguments: Fixtures.ids(lookupCases))
    func lookup(_ id: String) throws {
        let c = Fixtures.find(Self.lookupCases, id)
        let f = c["fix"] as! [String: Any]
        let fix = HereFix(
            latE6: f["latE6"] as! Int, lonE6: f["lonE6"] as! Int, accuracyMeters: (f["accuracyMeters"] as! NSNumber).doubleValue,
            speedMps: (f["speedMps"] as? NSNumber)?.doubleValue, observedAt: try #require(Fixtures.date(f["observedAt"])),
            injected: f["injected"] as! Bool)
        let got = Travel.band(
            table: Fixtures.table(c["table"]), terminal: c["terminal"] as! String, mode: AccessMode(rawValue: c["mode"] as! String)!,
            fix: fix, now: try #require(Fixtures.date(c["now"])), parking: c["parking"] as? Int, previous: Fixtures.band(c["previous"]))
        let e = c["expect"] as! [String: Any]
        #expect(got.offReason?.rawValue == e["off"] as? String)
        guard let want = e["band"] as? [String: Any] else {
            #expect(got.band == nil)
            return
        }
        guard case .band(let b, let demo) = got else {
            Issue.record("expected a band, got \(got)")
            return
        }
        #expect(b.loMinutes == want["loMinutes"] as! Int)
        #expect(b.hiMinutes == want["hiMinutes"] as! Int)
        #expect(b.reachMinutes == want["reachMinutes"] as! Int)
        #expect(Fixtures.millis(b.observedAt) == Fixtures.millis(Fixtures.date(want["observedAt"])))
        #expect(b.confident == want["confident"] as! Bool)
        let d = want["demo"] as! [String: Bool]
        #expect(demo == TravelDemo(table: d["table"]!, location: d["location"]!))
    }

    static var straightCases: Any? { (doc["straight"] as! [String: Any])["cases"] }

    @Test(arguments: Fixtures.ids(straightCases))
    func straight(_ id: String) throws {
        let c = Fixtures.find(Self.straightCases, id)
        let f = c["fix"] as! [String: Any]
        let fix = HereFix(
            latE6: f["latE6"] as! Int, lonE6: f["lonE6"] as! Int, accuracyMeters: (f["accuracyMeters"] as! NSNumber).doubleValue,
            speedMps: (f["speedMps"] as? NSNumber)?.doubleValue, observedAt: try #require(Fixtures.date(f["observedAt"])),
            injected: f["injected"] as! Bool)
        let got = Travel.straightFromHere(
            table: Fixtures.table(c["table"]), terminal: c["terminal"] as! String, mode: AccessMode(rawValue: c["mode"] as! String)!,
            fix: fix, now: try #require(Fixtures.date(c["now"])))
        guard let want = c["expect"] as? [String: Any] else {
            #expect(got == nil)
            return
        }
        let s = try #require(got)
        #expect(s.minutes == want["minutes"] as! Int)
        #expect(s.tooFar == want["tooFar"] as! Bool)
        #expect(Fixtures.millis(s.observedAt) == Fixtures.millis(Fixtures.date(want["observedAt"])))
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(labelCases)))
    func label(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.labelCases, sc.id)
        let l = Travel.label(
            loMinutes: c["loMinutes"] as! Int, hiMinutes: c["hiMinutes"] as! Int, mode: TravelMode(rawValue: c["mode"] as! String)!,
            from: Fixtures.date(c["from"]), timeZone: c["timeZone"] as! String, style: sc.style)
        let e = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: String]
        #expect(l.text == e["text"])
        #expect(l.spoken == e["spoken"])
    }

    @Test(arguments: Fixtures.ids(holdSequences))
    func hold(_ id: String) throws {
        let seq = Fixtures.find(Self.holdSequences, id)
        var held = Fixtures.hold(seq["start"])
        for (i, step) in Fixtures.cases(seq["steps"]).enumerated() {
            let call = step["call"] as! [String: Any]
            held = Travel.holdBasis(
                held, band: Fixtures.band(call["band"]), key: Fixtures.holdKey(call["key"]),
                ownMinutes: call["ownMinutes"] as? Bool ?? false, near: call["near"] as? Bool ?? false,
                now: try #require(Fixtures.date(call["now"])), event: Travel.HoldEvent(rawValue: call["event"] as! String)!)
            let want = Fixtures.hold(step["expect"])
            #expect(held?.key == want?.key, "step \(i)")
            #expect(held?.basisMinutes == want?.basisMinutes, "step \(i)")
            #expect(held?.band == want?.band, "step \(i)")
        }
    }

    /// Location never reaches a log: every location type prints redacted.
    @Test func locationTypesPrintRedacted() {
        let at = Date(timeIntervalSince1970: 1_796_690_400)
        let band = TravelBand(loMinutes: 11, hiMinutes: 21, reachMinutes: 6, observedAt: at, confident: true)
        let fix = HereFix(latE6: 37_812_345, lonE6: -122_276_543, accuracyMeters: 12, speedMps: nil, observedAt: at, injected: false)
        let hold = HereHold(key: HereHoldKey(terminal: "oakland", mode: .walk, typedMinutes: 10), basisMinutes: 21, band: band)
        let here = Here(mode: .walk, status: .band, band: band, held: hold)
        func everyWay(_ v: Any) -> [String] {
            var dumped = ""
            dump(v, to: &dumped)
            return ["\(v)", String(describing: v), String(reflecting: v), dumped, "\(Mirror(reflecting: v).children.map(\.value))"]
        }
        for (value, word) in [(fix as Any, "Fix(redacted)"), (band, "Band(redacted)"), (hold, "Hold(redacted)"), (here, "Here(redacted)")] {
            for s in everyWay(value) {
                #expect(!s.contains("812345") && !s.contains("37812345") && !s.contains("276543"), "\(s)")
                #expect(!s.contains("21") || s.contains("redacted"), "\(s)")
            }
            #expect("\(value)" == word)
        }
        #expect("\(TravelLookup.band(band, demo: .none))" == "Band(redacted)")
    }
}

@Suite("Reminder sheet defaults with location")
struct ReminderSheetTests {
    nonisolated(unsafe) static let doc = Fixtures.json("reminders/cases.json")
    static var sheetCases: Any? { (doc["sheet"] as! [String: Any])["cases"] }
    static var targetCases: Any? { (doc["remindTarget"] as! [String: Any])["cases"] }
    static var cannotCases: Any? { (doc["sheetCannot"] as! [String: Any])["cases"] }

    /// The sheet's cannot line: a row saying `can't walk there in time`
    /// must not open a sheet saying `Time to leave now`.
    @Test(arguments: StyledCase.all(Fixtures.ids(cannotCases)))
    func cannotLine(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.cannotCases, sc.id)
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        let plan = Fixtures.scenarioPlan(c)
        let here = Fixtures.here(c["here"])
        let now = try #require(Fixtures.date(c["now"]))
        let sailingId = c["sailingId"] as! String
        let line = ReminderPlanner.sheetCannotLine(board: board, sailingId: sailingId, plan: plan, here: here, now: now, style: sc.style)
        let expected = ((c["expect"] as! [String: Any])["line"] as! [String: Any])[sc.style.rawValue] as? String
        #expect(line == expected)
        if line != nil {
            let row = Engine.rows(board: board, now: now, plan: plan, here: here, style: sc.style).first { $0.sailingId == sailingId }
            #expect(row?.kind == (plan.tooFar == nil ? .cannot : .noLeaveTime))
        }
        #expect(
            ReminderPlanner.sheetCannotLine(board: board, sailingId: "no-such-sailing", plan: plan, here: here, now: now, style: sc.style)
                == nil)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(sheetCases)))
    func sheet(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.sheetCases, sc.id)
        let d = ReminderPlanner.sheetAccessMinutes(
            board: Fixtures.decode(DepartureBoard.self, c["board"]!), sailingId: c["sailingId"] as! String,
            plan: Fixtures.decode(Plan.self, c["plan"]!), here: Fixtures.here(c["here"]),
            armedMinutes: (c["armed"] as? [String: Any])?["accessMinutes"] as? Int, now: try #require(Fixtures.date(c["now"])),
            style: sc.style)
        let e = c["expect"] as! [String: Any]
        #expect(d.minutes == e["minutes"] as! Int)
        Fixtures.expectSegments(
            d.caption, (e["caption"] as! [String: Any])[sc.style.rawValue],
            spoken: (e["captionSpoken"] as! [String: Any])[sc.style.rawValue],
            "caption")
    }

    @Test(arguments: Fixtures.ids(targetCases))
    func remindTarget(_ id: String) throws {
        let c = Fixtures.find(Self.targetCases, id)
        let armed = (c["armed"] as? [String: Any])?["accessMinutes"] as? Int
        let now = try #require(Fixtures.date(c["now"]))
        let t = try #require(
            ReminderPlanner.remindTarget(
                board: Fixtures.decode(DepartureBoard.self, c["board"]!), plan: Fixtures.decode(Plan.self, c["plan"]!),
                here: Fixtures.here(c["here"]), armedMinutes: { _ in armed }, now: now, style: .h12))
        let e = c["expect"] as! [String: Any]
        #expect(t.sailingId == e["sailingId"] as! String)
        #expect(t.minutes == e["minutes"] as! Int)
    }
}

@Suite("Footnote plan segments")
struct FootnotePlanTests {
    nonisolated(unsafe) static let doc = Fixtures.json("labels/cases.json")
    static var planCases: Any? { (doc["footnotePlans"] as! [String: Any])["cases"] }

    @Test(arguments: Fixtures.ids(planCases))
    func plan(_ id: String) {
        let c = Fixtures.find(Self.planCases, id)
        let seg = Engine.planSegment(Fixtures.decode(Plan.self, c["plan"]!))
        let e = c["expect"] as! [String: String]
        #expect(seg.kind == .plan)
        #expect(seg.text == e["text"])
        #expect(seg.spoken == e["spoken"])
    }
}

/// The boarding-line windows (travel-time.md "Driver defaults").
@Suite("Driver defaults: the line windows")
struct LineWindowTests {
    nonisolated(unsafe) static let labels = Fixtures.json("labels/cases.json")
    static var lineCases: Any? { (labels["lineNote"] as! [String: Any])["cases"] }
    static var planLineCases: Any? { (TravelFixtureTests.doc["line"] as! [String: Any])["cases"] }

    @Test(arguments: Fixtures.ids(lineCases))
    func lineNote(_ id: String) throws {
        let c = Fixtures.find(Self.lineCases, id)
        let line = (c["line"] as? [String: Any]).map { Fixtures.decode(PlanLine.self, $0) }
        let got = Engine.inLineWindow(line, scheduledDeparture: try #require(Fixtures.date(c["scheduledDeparture"])))
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(planLineCases))
    func planLine(_ id: String) {
        let c = Fixtures.find(Self.planLineCases, id)
        let got = Travel.planLine(table: Fixtures.table(c["table"]), terminal: c["terminal"] as! String, timeZone: c["timeZone"] as! String)
        let want = (c["expect"] as? [String: Any]).map { Fixtures.decode(PlanLine.self, $0) }
        #expect(got == want)
    }
}

/// The optional bike layer (travel-time.md "Format (bike)"): a table built
/// before bike reads as before, and a half pair or a layer not in minutes is
/// refused like any other malformed table, never read as a walk or drive.
@Suite("The travel table's bike layer")
struct TravelBikeLayerTests {
    static func synthetic() -> [String: Any] { (TravelFixtureTests.doc["tables"] as! [String: Any])["synthetic"] as! [String: Any] }

    static func decoded(_ change: (inout [String: Any]) -> Void) -> TravelTable? {
        var table = synthetic()
        var terminals = table["terminals"] as! [String: Any]
        var dock = terminals["t-dock"] as! [String: Any]
        change(&dock)
        terminals["t-dock"] = dock
        table["terminals"] = terminals
        return TravelTable.decode(json: try! JSONSerialization.data(withJSONObject: table))
    }

    @Test func readsTheLayerWithItsBoardingMinutes() throws {
        let table = try #require(Self.decoded { _ in })
        #expect(table.terminals["t-dock"]?.bikeBoardingMinutes == 1)
        #expect(table.terminals["t-dock"]?.layer(.bike) != nil)
        #expect(table.terminals["t-shore"]?.layer(.bike) == nil, "a terminal built before bike")
        #expect(
            Self.decoded {
                $0["bike"] = nil
                $0["bikeBoardingMinutes"] = nil
            } != nil)
    }

    @Test func refusesHalfThePairOrALayerNotInMinutes() {
        #expect(Self.decoded { $0["bikeBoardingMinutes"] = nil } == nil)
        #expect(Self.decoded { $0["bike"] = nil } == nil)
        #expect(Self.decoded { $0["bikeBoardingMinutes"] = -1 } == nil)
        #expect(
            Self.decoded {
                var bike = $0["bike"] as! [String: Any]
                bike["unit"] = 50
                $0["bike"] = bike
            } == nil)
    }
}
