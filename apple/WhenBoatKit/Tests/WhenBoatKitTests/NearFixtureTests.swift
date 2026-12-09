import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/near/cases.json: at a terminal, the nearer of two
// terminals, the closest terminal, its hysteresis and the constants.
// Hand-written; see docs/domain/commute-model.md section 2.

extension Fixtures {
    static func demo(_ any: Any?) -> TravelDemo {
        let d = any as! [String: Any]
        return TravelDemo(table: d["table"] as! Bool, location: d["location"] as! Bool)
    }

    static func fix(_ any: Any?) -> HereFix {
        let f = any as! [String: Any]
        return HereFix(
            latE6: f["latE6"] as! Int, lonE6: f["lonE6"] as! Int, accuracyMeters: (f["accuracyMeters"] as! NSNumber).doubleValue,
            speedMps: (f["speedMps"] as? NSNumber)?.doubleValue, observedAt: date(f["observedAt"])!, injected: f["injected"] as! Bool)
    }

    static func nearTable(_ name: Any?) -> TravelTable? {
        guard let name = name as? String else { return nil }
        let tables = NearFixtureTests.doc["tables"] as! [String: Any]
        return TravelTable.decode(json: try! JSONSerialization.data(withJSONObject: tables[name]!))
    }

    static func nearest(_ any: Any?) -> Nearest {
        let r = any as! [String: Any]
        return Nearest(
            terminal: r["terminal"] as? String, candidates: r["candidates"] as! [String],
            via: (r["via"] as? String).map { NearVia(rawValue: $0)! }, off: (r["off"] as? String).map { NearOff(rawValue: $0)! },
            close: r["close"] as! Bool, precise: r["precise"] as! Bool, observedAt: date(r["observedAt"]), demo: demo(r["demo"]))
    }

    static func nearHold(_ any: Any?) -> NearHold? {
        guard let h = any as? [String: Any] else { return nil }
        let challenger = (h["challenger"] as? [String: Any]).map {
            NearHold.Challenger(terminal: $0["terminal"] as! String, at: date($0["at"])!)
        }
        return NearHold(
            terminal: h["terminal"] as? String, candidates: h["candidates"] as! [String], lastAt: date(h["lastAt"]),
            confirmed: h["confirmed"] as! Bool, challenger: challenger, demo: demo(h["demo"]))
    }

    static func located(_ any: Any?) -> Located? {
        guard let l = any as? [String: Any] else { return nil }
        return Located(
            terminal: l["terminal"] as? String, candidates: l["candidates"] as? [String] ?? [], confirmed: l["confirmed"] as! Bool,
            demo: demo(l["demo"]))
    }

    /// A hold against its fixture, field by field (the types print redacted).
    static func expectHold(_ got: NearHold?, _ want: NearHold?, _ label: String) {
        #expect((got == nil) == (want == nil), "\(label) presence")
        guard let got, let want else { return }
        #expect(got.terminal == want.terminal, "\(label) terminal")
        #expect(got.candidates == want.candidates, "\(label) candidates")
        #expect(millis(got.lastAt) == millis(want.lastAt), "\(label) lastAt")
        #expect(got.confirmed == want.confirmed, "\(label) confirmed")
        #expect(got.challenger?.terminal == want.challenger?.terminal, "\(label) challenger")
        #expect(millis(got.challenger?.at) == millis(want.challenger?.at), "\(label) challenger at")
        #expect(got.demo == want.demo, "\(label) demo")
    }
}

@Suite("Where you are: the closest terminal")
struct NearFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("near/cases.json")
    static func group(_ name: String) -> Any? { (doc[name] as! [String: Any])["cases"] }

    @Test func constants() {
        let c = Self.doc["constants"] as! [String: Any]
        func sub(_ key: String) -> [String: Any] { c[key] as! [String: Any] }
        func number(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }
        #expect(NearConstants.maxAgeSeconds == c["maxAgeSeconds"] as! Int)
        #expect(NearConstants.futureToleranceSeconds == c["futureToleranceSeconds"] as! Int)
        #expect(NearConstants.movingAboveMps == number(c["movingAboveMps"]))
        #expect(NearConstants.maxRadiusMeters == c["maxRadiusMeters"] as! Int)
        #expect(NearConstants.noNetPadWalkUnits == sub("noNetPad")["walkUnits"] as! Int)
        #expect(NearConstants.noNetPadDriveMinutes == sub("noNetPad")["driveMinutes"] as! Int)
        #expect(NearConstants.atTerminalMaxAccuracyMeters == number(sub("atTerminal")["maxAccuracyMeters"]))
        #expect(NearConstants.atTerminalWithinMeters == sub("atTerminal")["withinMeters"] as! Int)
        #expect(NearConstants.driveFactorNumerator == sub("drive")["factorNumerator"] as! Int)
        #expect(NearConstants.driveFactorDenominator == sub("drive")["factorDenominator"] as! Int)
        #expect(NearConstants.drivePlusMinutes == sub("drive")["plusMinutes"] as! Int)
        #expect(NearConstants.bridgeMaxAccuracyMeters == number(sub("bridge")["maxAccuracyMeters"]))
        #expect(NearConstants.bridgeMaxDriveMinutes == sub("bridge")["maxDriveMinutes"] as! Int)
        #expect(NearConstants.lineRatio == sub("line")["ratio"] as! Int)
        #expect(NearConstants.lineCapMeters == sub("line")["capMeters"] as! Int)
        #expect(NearConstants.walkUnitMeters == sub("line")["walkUnitMeters"] as! Int)
        #expect(NearConstants.candidatesMax == c["candidatesMax"] as! Int)
        #expect(NearConstants.nearYouMax == c["nearYouMax"] as! Int)
        #expect(NearConstants.nearYouReachMinutes == c["nearYouReachMinutes"] as! Int)
        #expect(NearConstants.holdKeepMinutes == sub("nearHold")["keepMinutes"] as! Int)
        #expect(NearConstants.holdConfirmSeconds == sub("nearHold")["confirmSeconds"] as! Int)
    }

    @Test(arguments: Fixtures.ids(group("atTerminal")))
    func atTerminal(_ id: String) throws {
        let c = Fixtures.find(Self.group("atTerminal"), id)
        let got = Travel.atTerminal(
            table: Fixtures.nearTable(c["table"]), fix: Fixtures.fix(c["fix"]),
            grant: try #require(LocationGrant(rawValue: c["grant"] as! String)), now: try #require(Fixtures.date(c["now"])))
        #expect(got == c["expect"] as? String)
    }

    @Test(arguments: Fixtures.ids(group("nearerEnd")))
    func nearerEnd(_ id: String) throws {
        let c = Fixtures.find(Self.group("nearerEnd"), id)
        let got = Travel.nearerEnd(
            table: Fixtures.nearTable(c["table"]), a: c["a"] as! String, b: c["b"] as! String, fix: Fixtures.fix(c["fix"]),
            grant: try #require(LocationGrant(rawValue: c["grant"] as! String)), now: try #require(Fixtures.date(c["now"])))
        let e = c["expect"] as! [String: Any]
        #expect(got.end == e["end"] as? String)
        #expect(got.via?.rawValue == e["via"] as? String)
        #expect(got.off?.rawValue == e["off"] as? String)
        #expect(got.close == e["close"] as! Bool)
        #expect(got.precise == e["precise"] as! Bool)
        #expect(got.demo == Fixtures.demo(e["demo"]))
    }

    @Test(arguments: Fixtures.ids(group("nearestTerminal")))
    func nearestTerminal(_ id: String) throws {
        let c = Fixtures.find(Self.group("nearestTerminal"), id)
        let got = Travel.nearestTerminal(
            table: Fixtures.nearTable(c["table"]), fix: Fixtures.fix(c["fix"]),
            grant: try #require(LocationGrant(rawValue: c["grant"] as! String)), now: try #require(Fixtures.date(c["now"])))
        let want = Fixtures.nearest(c["expect"])
        #expect(got.terminal == want.terminal)
        #expect(got.candidates == want.candidates)
        #expect(got.via == want.via)
        #expect(got.off == want.off)
        #expect(got.close == want.close)
        #expect(got.precise == want.precise)
        #expect(Fixtures.millis(got.observedAt) == Fixtures.millis(want.observedAt))
        #expect(got.demo == want.demo)
    }

    @Test(arguments: Fixtures.ids(group("nearHold")))
    func nearHold(_ id: String) throws {
        let c = Fixtures.find(Self.group("nearHold"), id)
        var held = Fixtures.nearHold(c["start"])
        for (i, step) in Fixtures.cases(c["steps"]).enumerated() {
            let call = step["call"] as! [String: Any]
            let event: NearHold.Call =
                call["event"] as! String == "show"
                ? .show(now: try #require(Fixtures.date(call["now"]))) : .fix(Fixtures.nearest(call["result"]))
            held = NearHold.next(held, event)
            Fixtures.expectHold(held, Fixtures.nearHold(step["expect"]), "step \(i): \(step["why"] as? String ?? "")")
            // Idempotent: the same call again changes nothing.
            Fixtures.expectHold(NearHold.next(held, event), held, "step \(i) again")
        }
    }

    @Test(arguments: Fixtures.ids(group("located")))
    func located(_ id: String) {
        let c = Fixtures.find(Self.group("located"), id)
        let got = NearHold.located(Fixtures.nearHold(c["held"]))
        let want = Fixtures.located(c["expect"])
        #expect((got == nil) == (want == nil))
        #expect(got?.terminal == want?.terminal)
        #expect(got?.candidates == want?.candidates)
        #expect(got?.confirmed == want?.confirmed)
        #expect(got?.demo == want?.demo)
    }

    /// The FROM picker's `Near you` rows (`Travel.nearYou`).
    @Test(arguments: Fixtures.ids(group("nearYou")))
    func nearYou(_ id: String) throws {
        let c = Fixtures.find(Self.group("nearYou"), id)
        let got = Travel.nearYou(
            table: Fixtures.nearTable(c["table"]), fix: c["fix"] is [String: Any] ? Fixtures.fix(c["fix"]) : nil,
            grant: try #require(LocationGrant(rawValue: c["grant"] as! String)), now: try #require(Fixtures.date(c["now"])),
            held: c["held"] as! [String], listed: c["listed"] as! [String])
        #expect(got == c["expect"] as! [String])
    }

    /// Every family ran with the cases it was written with.
    @Test func everyCaseRan() {
        let count = { (g: String) in Fixtures.ids(Self.group(g)).count }
        #expect(
            ["atTerminal", "nearerEnd", "nearestTerminal", "nearHold", "located", "nearYou", "crow", "land"].map(count) == [
                23, 56, 31, 40, 7, 30, 16, 10,
            ])
    }

    /// An accuracy JSON can't carry (NaN, infinity) is `noFix` on every
    /// rule, and nothing builds the geometry from it first.
    @Test(arguments: [Double.nan, Double.infinity, -Double.infinity])
    func nonFiniteAccuracyIsNoFix(_ accuracy: Double) {
        let table = Fixtures.nearTable("shared")
        let now = Date(timeIntervalSince1970: 1_796_690_400)
        let fix = HereFix(latE6: 37_701_000, lonE6: -122_403_862, accuracyMeters: accuracy, speedMps: nil, observedAt: now, injected: false)
        #expect(Travel.atTerminal(table: table, fix: fix, grant: .precise, now: now) == nil)
        #expect(Travel.nearerEnd(table: table, a: "g-dock", b: "h-dock", fix: fix, grant: .precise, now: now).off == .noFix)
        #expect(Travel.nearestTerminal(table: table, fix: fix, grant: .precise, now: now).off == .noFix)
    }

    /// Location-derived values never print what they hold.
    /// The journey line's distance (`Journey.crowMm`).
    @Test(arguments: Fixtures.ids(group("crow")))
    func crow(_ id: String) {
        let c = Fixtures.find(Self.group("crow"), id)
        let got = Journey.crowMm(table: Fixtures.nearTable(c["table"]), terminal: c["terminal"] as! String, fix: Fixtures.fix(c["fix"]))
        #expect(got == (c["expect"] as? NSNumber).map { $0.int64Value })
    }

    /// Whether a fix lies on land (`Travel.onLand`): rule 5 of `TripChooser.choose` reads it.
    @Test(arguments: Fixtures.ids(group("land")))
    func land(_ id: String) {
        let c = Fixtures.find(Self.group("land"), id)
        #expect(Travel.onLand(table: Fixtures.nearTable(c["table"]), fix: Fixtures.fix(c["fix"])) == c["expect"] as! Bool)
    }

    @Test func locationTypesPrintRedacted() {
        let at = Date(timeIntervalSince1970: 1_796_690_400)
        let nearer = NearerEnd(end: "oakland-xq", via: .walk, off: nil, close: true, precise: true, demo: .none)
        let nearest = Nearest(
            terminal: "oakland-xq", candidates: ["oakland-xq"], via: .walk, off: nil, close: true, precise: true, observedAt: at,
            demo: .none)
        let hold = NearHold(terminal: "oakland-xq", candidates: ["oakland-xq"], lastAt: at, confirmed: true, challenger: nil, demo: .none)
        let located = Located(terminal: "oakland-xq", candidates: ["oakland-xq"], confirmed: true, demo: .none)
        let fix = TripChooser.Fix(observedAt: at, accuracyMeters: 65, crowMm: ["oakland-xq": 1_000_000])
        let values: [(Any, String)] = [
            (nearer, "NearerEnd(redacted)"), (nearest, "Nearest(redacted)"), (hold, "NearHold(redacted)"),
            (located, "Located(redacted)"), (fix, "TripChooser.Fix(redacted)"),
        ]
        for (value, word) in values {
            var dumped = ""
            dump(value, to: &dumped)
            let ways = ["\(value)", String(describing: value), String(reflecting: value), dumped]
            for s in ways {
                #expect(!s.contains("oakland-xq"), "\(s)")
                #expect(s.contains(word), "\(s)")
            }
            #expect(Mirror(reflecting: value).children.isEmpty)
        }
    }
}
