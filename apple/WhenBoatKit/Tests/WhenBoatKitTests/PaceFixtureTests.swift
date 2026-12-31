import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/pace/cases.json: the pace, the floor, getting there, the
// usual time, the hold and the basis, the buffer, and the footnote and
// at-the-terminal strings. Hand-written; see docs/domain/commute-model.md
// section 3.

extension Fixtures {
    static func paceMinutes(_ any: Any?) -> PaceMinutes? {
        guard let b = any as? [String: Any] else { return nil }
        return PaceMinutes(hiMinutes: b["hiMinutes"] as! Int, floorMinutes: b["floorMinutes"] as? Int ?? 0)
    }

    static func paceBand(_ any: Any?) -> PaceBand? {
        guard let b = any as? [String: Any] else { return nil }
        var band = PaceBand(
            loMinutes: b["loMinutes"] as! Int, hiMinutes: b["hiMinutes"] as! Int, reachMinutes: b["reachMinutes"] as! Int,
            floorMinutes: b["floorMinutes"] as! Int, precise: b["precise"] as! Bool, agrees: b["agrees"] as! Bool,
            observedAt: date(b["observedAt"])!)
        band.exact = b["exact"] as? Bool ?? false
        return band
    }

    static func paceKey(_ any: Any?) -> PaceHoldKey {
        let k = any as! [String: Any]
        return PaceHoldKey(
            terminal: k["terminal"] as! String, mode: TravelMode(rawValue: k["mode"] as! String)!, usualMinutes: k["T"] as! Int,
            pace: k["pace"] as! String)
    }

    static func paceHold(_ any: Any?) -> PaceHold? {
        guard let h = any as? [String: Any] else { return nil }
        return PaceHold(
            key: paceKey(h["key"]), minutes: h["minutes"] as! Int, source: PaceHold.Source(rawValue: h["source"] as! String)!,
            band: paceBand(h["band"])!)
    }

    static func expectPaceBand(_ got: PaceBand?, _ want: PaceBand?, _ label: String) {
        #expect(got?.loMinutes == want?.loMinutes, "\(label) lo")
        #expect(got?.hiMinutes == want?.hiMinutes, "\(label) hi")
        #expect(got?.reachMinutes == want?.reachMinutes, "\(label) reach")
        #expect(got?.floorMinutes == want?.floorMinutes, "\(label) floor")
        #expect(got?.precise == want?.precise, "\(label) precise")
        #expect(got?.agrees == want?.agrees, "\(label) agrees")
        #expect(got?.exact == want?.exact, "\(label) exact")
        #expect(millis(got?.observedAt) == millis(want?.observedAt), "\(label) observedAt")
    }

    static func expectPaceHold(_ got: PaceHold?, _ want: PaceHold?, _ label: String) {
        #expect((got == nil) == (want == nil), "\(label) presence")
        guard let got, let want else { return }
        #expect(got.key == want.key, "\(label) key")
        #expect(got.minutes == want.minutes, "\(label) minutes")
        #expect(got.source == want.source, "\(label) source")
        expectPaceBand(got.band, want.band, label)
    }

    /// `{h12, h24}` for a style.
    static func styled(_ any: Any?, _ style: ClockStyle) -> String? { (any as? [String: Any])?[style.rawValue] as? String }

    static func expectSaid(_ got: Said?, _ want: Any?, _ style: ClockStyle) {
        let want = want as? [String: Any]
        #expect((got == nil) == (want == nil))
        #expect(got?.text == styled(want?["text"], style))
        #expect(got?.spoken == styled(want?["spoken"], style))
    }

    static func tripEstimate(_ any: Any?) -> TripEstimate? {
        guard let e = any as? [String: Any] else { return nil }
        return TripEstimate(mode: TravelMode(rawValue: e["mode"] as! String)!, hi: e["hi"] as! Int, floor: e["floor"] as! Int)
    }

    static func usualSettings(_ any: Any?) -> UsualSettings {
        let s = any as! [String: Any]
        let terminals = (s["terminals"] as! [String: [String: Any]]).mapValues {
            UsualSettings.Terminal(
                typedMinutes: $0["typedMinutes"] as? Int, ownTime: $0["ownTime"] as? Bool ?? false,
                gettingThere: $0["gettingThere"] as? String)
        }
        return UsualSettings(locationOn: s["locationOn"] as! Bool, gettingThere: s["gettingThere"] as! String, terminals: terminals)
    }

    static func tripEntry(_ any: Any) -> TripEntry {
        let e = any as! [String: Any]
        return TripEntry(
            date: e["date"] as! String, near: e["near"] as? String, from: e["from"] as! String, to: e["to"] as! String,
            firstAt: e["firstAt"] as! Int, lastAt: e["lastAt"] as! Int, boatAt: e["boatAt"] as? Int, picked: e["picked"] as! Bool,
            guessed: e["guessed"] as! Bool, est: tripEstimate(e["est"]), seeded: e["seeded"] as! Bool)
    }
}

@Suite("The time to the terminal: pace, usual time and hold")
struct PaceFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("pace/cases.json")
    static func group(_ name: String) -> Any? { (doc[name] as! [String: Any])["cases"] }

    @Test func constants() {
        let c = Self.doc["constants"] as! [String: Any]
        let buffer = c["buffer"] as! [String: Any]
        #expect(PaceConstants.agePadMinutes == c["agePadMinutes"] as! Int)
        #expect(c["autoWalkMaxMinutes"] == nil, "`Walk or drive` and its 25-minute line went in 1.1")
        #expect(PaceConstants.defaultMinutes == c["defaultMinutes"] as! Int)
        #expect(PaceConstants.typedChoices == c["typedChoices"] as! [Int])
        #expect(PaceConstants.usualDates == c["usualDates"] as! Int)
        #expect(PaceConstants.bufferDefaultMinutes == buffer["default"] as! Int)
        #expect(PaceConstants.woodstockBufferDefaultMinutes == buffer["woodstockDefault"] as! Int)
        #expect(PaceConstants.bufferMinMinutes == buffer["min"] as! Int)
        #expect(PaceConstants.bufferMaxMinutes == buffer["max"] as! Int)
        #expect(PaceConstants.hereHorizonMinutes == c["hereHorizonMinutes"] as! Int)
        #expect(PaceConstants.holdKeepMinutes == c["holdKeepMinutes"] as! Int)
    }

    /// The open choices, each in one table.
    @Test func labelTables() {
        let steps = Fixtures.cases((Self.doc["paces"] as! [String: Any])["steps"])
        #expect(Pace.steps.map(\.id) == steps.map { $0["id"] as! String })
        #expect(Pace.steps.map(\.percent) == steps.map { $0["percent"] as! Int })
        #expect(Pace.steps.map(\.label) == steps.map { $0["label"] as! String })
        #expect(Pace.steps.map(\.line) == steps.map { $0["line"] as? String })
        #expect(Pace.steps.map(\.isDefault) == steps.map { $0["default"] as! Bool })
        let options = Fixtures.cases((Self.doc["gettingThere"] as! [String: Any])["options"])
        #expect(Pace.gettingThere.map(\.id.rawValue) == options.map { $0["id"] as! String })
        #expect(Pace.gettingThere.map(\.label) == options.map { $0["label"] as! String })
        #expect(Pace.gettingThere.map(\.line) == options.map { $0["line"] as? String })
        #expect(Pace.gettingThere.map(\.isDefault) == options.map { $0["default"] as! Bool })
    }

    @Test(arguments: Fixtures.ids(group("floor")))
    func floor(_ id: String) throws {
        let c = Fixtures.find(Self.group("floor"), id)
        let got = Pace.bandFloor(
            mode: try #require(TravelMode(rawValue: c["mode"] as! String)), loMinutes: c["loMinutes"] as! Int,
            hiMinutes: c["hiMinutes"] as! Int, reachMinutes: c["reachMinutes"] as! Int,
            crossingDelayMinutes: c["crossingDelayMinutes"] as! Int, approachDelayMinutes: c["approachDelayMinutes"] as! Int,
            parkingMinutes: c["parkingMinutes"] as? Int, bikeBoardingMinutes: c["bikeBoardingMinutes"] as? Int)
        #expect(got == c["expect"] as! Int)
    }

    @Test(arguments: Fixtures.ids(group("percent")))
    func percent(_ id: String) throws {
        let c = Fixtures.find(Self.group("percent"), id)
        let band = try #require(Fixtures.paceMinutes(c["band"]))
        for (percent, want) in c["expect"] as! [String: Int] {
            #expect(Pace.scaleMinutes(band, percent: try #require(Int(percent))) == want, "\(percent)%")
        }
    }

    @Test(arguments: Fixtures.ids(group("pace")))
    func pace(_ id: String) throws {
        let c = Fixtures.find(Self.group("pace"), id)
        #expect(Pace.pacedMinutes(try #require(Fixtures.paceMinutes(c["band"])), pace: c["pace"] as! String) == c["expect"] as! Int)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(group("paceEffect"))))
    func paceEffect(_ sc: StyledCase) {
        let c = Fixtures.find(Self.group("paceEffect"), sc.id)
        Fixtures.expectSaid(Pace.paceEffect(band: Fixtures.paceMinutes(c["band"]), pace: c["pace"] as! String), c["expect"], sc.style)
    }

    @Test(arguments: Fixtures.ids(group("mode")))
    func mode(_ id: String) {
        let c = Fixtures.find(Self.group("mode"), id)
        let got = Pace.chooseMode(
            setting: c["setting"] as! String, walkHiMinutes: Fixtures.paceMinutes(c["walkBand"])?.hiMinutes,
            driveHiMinutes: Fixtures.paceMinutes(c["driveBand"])?.hiMinutes,
            bikeHiMinutes: Fixtures.paceMinutes(c["bikeBand"])?.hiMinutes)
        let e = c["expect"] as! [String: Any]
        #expect((got.mode?.rawValue ?? "none") == e["mode"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("beyondWalk")))
    func beyondWalk(_ id: String) throws {
        let c = Fixtures.find(Self.group("beyondWalk"), id)
        let got = Pace.beyondWalkBasis(
            usual: c["usual"] as! Int, driveBand: try #require(Fixtures.paceMinutes(c["driveBand"])), pace: c["pace"] as! String)
        let e = c["expect"] as! [String: Any]
        #expect(got.minutes == e["minutes"] as! Int)
        #expect(got.source.rawValue == e["source"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("untimed")))
    func untimed(_ id: String) throws {
        let c = Fixtures.find(Self.group("untimed"), id)
        let source = try #require(UsualTime.Source(rawValue: c["source"] as! String))
        let got = Pace.untimed(canLocate: c["canLocate"] as! Bool, locationOn: c["locationOn"] as! Bool, source: source)
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("unplaced")))
    func unplaced(_ id: String) throws {
        let c = Fixtures.find(Self.group("unplaced"), id)
        let got = Pace.unplaced(
            estimates: c["estimates"] as! Bool, source: try #require(UsualTime.Source(rawValue: c["source"] as! String)),
            way: try #require(GettingThere(rawValue: c["way"] as! String)), placed: c["placed"] as! Bool, straight: c["straight"] as! Bool)
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("neverTimed")))
    func neverTimed(_ id: String) throws {
        let c = Fixtures.find(Self.group("neverTimed"), id)
        let got = Pace.neverTimed(
            estimates: c["estimates"] as! Bool, terminal: c["terminal"] as! String,
            source: try #require(UsualTime.Source(rawValue: c["source"] as! String)),
            way: try #require(GettingThere(rawValue: c["way"] as! String)), memory: (c["memory"] as! [Any]).map(Fixtures.tripEntry))
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("usual")))
    func usual(_ id: String) {
        let c = Fixtures.find(Self.group("usual"), id)
        let got = Pace.usualMinutes(
            terminal: c["terminal"] as! String,
            settings: Fixtures.usualSettings(c["settings"]),
            memory: (c["memory"] as! [Any]).map(Fixtures.tripEntry), pace: c["pace"] as! String, now: Fixtures.date(c["now"])!,
            timeZone: c["timeZone"] as! String)
        let e = c["expect"] as! [String: Any]
        #expect(got.minutes == e["minutes"] as! Int)
        #expect(got.source.rawValue == e["source"] as! String)
        #expect(got.mode?.rawValue == e["mode"] as? String)
        #expect(got.pastDate == e["pastDate"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("gettingThereFor")))
    func gettingThereFor(_ id: String) {
        let c = Fixtures.find(Self.group("gettingThereFor"), id)
        let s = c["settings"] as! [String: Any]
        let own = (s["terminals"] as! [String: [String: Any]])[c["terminal"] as! String]?["gettingThere"] as? String
        #expect(GettingThere(own: own, default: s["gettingThere"] as! String).rawValue == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("gettingThereFrom")))
    func gettingThereFrom(_ id: String) {
        let c = Fixtures.find(Self.group("gettingThereFrom"), id)
        #expect(Pace.gettingThereFrom(c["name"] as! String, lang: c["lang"] as! String) == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("candidate")))
    func candidate(_ id: String) throws {
        let c = Fixtures.find(Self.group("candidate"), id)
        let got = PaceHold.candidate(band: try #require(Fixtures.paceBand(c["band"])), usual: c["T"] as! Int, pace: c["pace"] as! String)
        let e = c["expect"] as! [String: Any]
        #expect(got.minutes == e["minutes"] as! Int)
        #expect(got.source.rawValue == e["source"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("hold")))
    func hold(_ id: String) throws {
        let c = Fixtures.find(Self.group("hold"), id)
        var held = Fixtures.paceHold(c["start"])
        for (i, step) in Fixtures.cases(c["steps"]).enumerated() {
            let call = step["call"] as! [String: Any]
            let key = Fixtures.paceKey(call["key"])
            let event: PaceHold.Call =
                call["event"] as! String == "show"
                ? .show(key: key, now: try #require(Fixtures.date(call["now"])))
                : .fix(key: key, near: call["near"] as! Bool, band: Fixtures.paceBand(call["band"]))
            held = PaceHold.next(held, event)
            Fixtures.expectPaceHold(held, Fixtures.paceHold(step["expect"]), "step \(i): \(step["why"] as? String ?? "")")
            Fixtures.expectPaceHold(PaceHold.next(held, event), held, "step \(i) again")
        }
    }

    @Test(arguments: Fixtures.ids(group("basis")))
    func basis(_ id: String) {
        let c = Fixtures.find(Self.group("basis"), id)
        let got = PaceHold.basis(
            near: c["near"] as! Bool, held: Fixtures.paceHold(c["held"]), usual: c["T"] as! Int, hereBand: Fixtures.paceBand(c["hereBand"]))
        let e = c["expect"] as! [String: Any]
        #expect(got.basis == e["basis"] as! Int)
        #expect(got.fromBand == e["fromBand"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("unbanded")))
    func unbanded(_ id: String) {
        let c = Fixtures.find(Self.group("unbanded"), id)
        let got = PaceHold.unbandedBasis(
            near: c["near"] as! Bool, held: Fixtures.paceHold(c["held"]), usual: c["T"] as! Int, pace: c["pace"] as! String,
            driveBand: Fixtures.paceMinutes(c["driveBand"]), straight: c["straight"] as? Int)
        let e = c["expect"] as! [String: Any]
        #expect(got.basis == e["basis"] as! Int)
        #expect(got.source.rawValue == e["source"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("rowBasis")))
    func rowBasis(_ id: String) throws {
        let c = Fixtures.find(Self.group("rowBasis"), id)
        let got = Pace.rowBasis(
            basis: c["basis"] as! Int, usual: c["T"] as! Int, effectiveDeparture: try #require(Fixtures.date(c["effectiveDeparture"])),
            now: try #require(Fixtures.date(c["now"])))
        #expect(got == c["expect"] as! Int)
    }

    @Test(arguments: Fixtures.ids(group("leaveBy")))
    func leaveBy(_ id: String) throws {
        let c = Fixtures.find(Self.group("leaveBy"), id)
        let got = Pace.leaveBy(
            effectiveDeparture: try #require(Fixtures.date(c["effectiveDeparture"])), travelMinutes: c["travelMinutes"] as! Int,
            bufferMinutes: c["bufferMinutes"] as? Int)
        #expect(Fixtures.millis(got) == Fixtures.millis(Fixtures.date(c["expect"])))
    }

    static func footnoteBasis(_ any: Any?) -> FootnoteBasis {
        let b = any as! [String: Any]
        switch b["kind"] as! String {
        case "band":
            return .band(
                mode: TravelMode(rawValue: b["mode"] as! String)!, band: Fixtures.paceMinutes(b["band"])!, pace: b["pace"] as! String,
                from: Fixtures.date(b["from"]))
        case "usual":
            return .usual(
                UsualTime(
                    minutes: b["minutes"] as! Int, source: UsualTime.Source(rawValue: b["source"] as! String)!,
                    mode: (b["mode"] as? String).map { TravelMode(rawValue: $0)! }, pastDate: b["pastDate"] as! Bool))
        case "driveFloor": return .driveFloor(minutes: b["minutes"] as! Int)
        default: return .atTerminal
        }
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(group("footnote"))))
    func footnote(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.group("footnote"), sc.id)
        let basis = c["basis"] as! [String: Any]
        #expect(["band", "usual", "driveFloor", "atTerminal"].contains(basis["kind"] as! String))
        let got = Pace.travelFootnote(
            basis: Self.footnoteBasis(basis), bufferMinutes: c["bufferMinutes"] as? Int,
            accessTo: try #require(AccessTarget(rawValue: c["accessTo"] as! String)), timeZone: c["timeZone"] as! String, style: sc.style)
        Fixtures.expectSaid(got, c["expect"], sc.style)
    }

    @Test(arguments: Fixtures.ids(group("lookEstimate")))
    func lookEstimate(_ id: String) {
        let c = Fixtures.find(Self.group("lookEstimate"), id)
        let got = Pace.lookEstimate(
            atFrom: c["atFrom"] as! Bool, mode: TravelMode(rawValue: c["mode"] as! String), band: Fixtures.paceMinutes(c["band"]))
        let e = c["expect"] as? [String: Any]
        #expect(got?.mode.rawValue == e?["mode"] as? String)
        #expect(got?.hi == e?["hi"] as? Int)
        #expect(got?.floor == e?["floor"] as? Int)
    }

    @Test(arguments: Fixtures.ids(group("atFrom")))
    func atFrom(_ id: String) {
        let c = Fixtures.find(Self.group("atFrom"), id)
        let band = (c["band"] as? [String: Any]).map {
            PaceBand(
                loMinutes: $0["loMinutes"] as! Int, hiMinutes: 0, reachMinutes: $0["reachMinutes"] as! Int, floorMinutes: 0,
                precise: $0["precise"] as! Bool, agrees: $0["agrees"] as! Bool, observedAt: Date(timeIntervalSince1970: 0))
        }
        let got = Pace.atFrom(
            mode: TravelMode(rawValue: c["mode"] as! String), band: band, atTerminal: c["atTerminal"] as? String, from: c["from"] as! String
        )
        let e = c["expect"] as! [String: Any]
        #expect(got.atFrom == e["atFrom"] as! Bool)
        #expect(got.suppressReach == e["suppressReach"] as! Bool)
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(group("atTerminalText"))))
    func atTerminalText(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.group("atTerminalText"), sc.id)
        let next = try (c["next"] as? [String: Any]).map {
            Pace.NextFerry(ferry: try #require(Fixtures.date($0["ferry"])), arrival: Fixtures.date($0["arrival"]))
        }
        let got = Pace.atTerminalText(
            now: try #require(Fixtures.date(c["now"])), departure: try #require(Fixtures.date(c["departure"])),
            ferry: try #require(Fixtures.date(c["ferry"])), next: next,
            accessTo: try #require(AccessTarget(rawValue: c["accessTo"] as! String)),
            timeZone: c["timeZone"] as! String, style: sc.style)
        let e = c["expect"] as! [String: Any]
        #expect(got.headline == Fixtures.styled(e["headline"], sc.style))
        #expect(got.detail == Fixtures.styled(e["detail"], sc.style))
        #expect(got.next == Fixtures.styled(e["next"], sc.style))
        #expect(got.spoken == Fixtures.styled(e["spoken"], sc.style))
        #expect(Fixtures.millis(got.nextChange) == Fixtures.millis(Fixtures.date(e["nextChange"])))
    }

    @Test func locationTypesPrintRedacted() {
        let band = PaceBand(
            loMinutes: 11, hiMinutes: 21, reachMinutes: 6, floorMinutes: 14, precise: true, agrees: true,
            observedAt: Date(timeIntervalSince1970: 1_796_690_400))
        let hold = PaceHold(
            key: PaceHoldKey(terminal: "oakland-xq", mode: .walk, usualMinutes: 10, pace: "usual"), minutes: 21, source: .band, band: band)
        let values: [(Any, String)] = [(band, "PaceBand(redacted)"), (band.minutes, "PaceMinutes(redacted)"), (hold, "PaceHold(redacted)")]
        for (value, word) in values {
            var dumped = ""
            dump(value, to: &dumped)
            for s in ["\(value)", String(describing: value), String(reflecting: value), dumped] {
                #expect(!s.contains("oakland-xq") && !s.contains("21"), "\(s)")
                #expect(s.contains(word), "\(s)")
            }
            #expect(Mirror(reflecting: value).children.isEmpty)
        }
    }
}
