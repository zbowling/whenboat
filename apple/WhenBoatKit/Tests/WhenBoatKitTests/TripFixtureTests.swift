import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/trip/cases.json: which trip is on screen, the manual
// pick, the trip memory, the default destination, one end picked, the last
// departure, the captions, the spoken announcement and the trips the widgets follow.
// Hand-written; see docs/domain/commute-model.md sections 1 and 2.

extension Fixtures {
    static func pair(_ any: Any?) -> TripPair? {
        guard let p = any as? [String: Any], let from = p["from"] as? String, let to = p["to"] as? String else { return nil }
        return TripPair(from: from, to: to)
    }

    static func tripCatalog(_ key: Any?) -> TripCatalog {
        decode(TripCatalog.self, (TripFixtureTests.doc["catalogs"] as! [String: Any])[key as! String]!)
    }

    static func tripBoards(_ key: Any?) -> [TripBoard] {
        cases((TripFixtureTests.doc["boards"] as! [String: Any])[key as! String]).map { b in
            TripBoard(
                from: b["from"] as! String, to: b["to"] as! String,
                days: cases(b["days"]).map {
                    TripBoardDay(
                        date: $0["date"] as! String, status: DateStatus(rawValue: $0["status"] as! String)!,
                        sailings: $0["sailings"] as? Int ?? 0, lastDeparture: date($0["lastDeparture"]))
                })
        }
    }

    static func tripPick(_ any: Any?) -> TripPick? {
        guard let p = any as? [String: Any] else { return nil }
        return TripPick(
            from: p["from"] as! String, to: p["to"] as! String, setAt: date(p["setAt"])!, lastShownAt: date(p["lastShownAt"])!,
            at: p["at"] as! [String])
    }

    static func tripInput(_ any: Any?) -> TripChooser.Input {
        let i = any as! [String: Any]
        return TripChooser.Input(
            catalog: tripCatalog(i["catalog"]), boards: tripBoards(i["boards"]), timeZone: i["timeZone"] as! String, now: date(i["now"])!,
            trip: pair(i["trip"]), pick: tripPick(i["pick"]), located: located(i["located"]),
            memory: (i["memory"] as! [Any]).map(tripEntry), seed: pair(i["seed"]), fix: tripFix(i["fix"]))
    }

    static func tripFix(_ any: Any?) -> TripChooser.Fix? {
        guard let f = any as? [String: Any] else { return nil }
        return TripChooser.Fix(
            observedAt: date(f["observedAt"])!, accuracyMeters: (f["accuracyMeters"] as! NSNumber).doubleValue,
            speedMps: (f["speedMps"] as? NSNumber)?.doubleValue, onLand: f["onLand"] as! Bool,
            crowMm: (f["crowMm"] as! [String: Any]).mapValues { ($0 as! NSNumber).int64Value }, demo: demo(f["demo"]))
    }

    static func tripChoice(_ any: Any?) -> TripChoice? {
        guard let c = any as? [String: Any] else { return nil }
        return TripChoice(
            from: c["from"] as? String, to: c["to"] as? String, source: TripSource(rawValue: c["source"] as! String)!,
            guessed: c["guessed"] as! Bool, caption: c["caption"] as? String, spokenCaption: c["spokenCaption"] as? String,
            nextChange: date(c["nextChange"]))
    }

    static func expectPick(_ got: TripPick?, _ want: TripPick?) {
        #expect((got == nil) == (want == nil), "pick presence")
        #expect(got?.from == want?.from)
        #expect(got?.to == want?.to)
        #expect(millis(got?.setAt) == millis(want?.setAt))
        #expect(millis(got?.lastShownAt) == millis(want?.lastShownAt))
        #expect(got?.at == want?.at)
    }

    static func expectEntries(_ got: [TripEntry], _ want: [TripEntry]) {
        #expect(got.count == want.count, "count")
        for (i, (g, w)) in zip(got, want).enumerated() {
            #expect(g.date == w.date && g.near == w.near && g.from == w.from && g.to == w.to, "entry \(i) key")
            #expect(g.firstAt == w.firstAt && g.lastAt == w.lastAt && g.boatAt == w.boatAt, "entry \(i) times")
            #expect(g.picked == w.picked && g.guessed == w.guessed && g.seeded == w.seeded, "entry \(i) flags")
            #expect(g.est == w.est, "entry \(i) est")
        }
    }
}

@Suite("Which trip is on screen")
struct TripFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("trip/cases.json")
    static func group(_ name: String) -> Any? { (doc[name] as! [String: Any])["cases"] }

    @Test func constants() {
        let c = Self.doc["constants"] as! [String: Any]
        let weights = c["weights"] as! [String: Int]
        let habit = c["newHabit"] as! [String: Int]
        #expect(TripConstants.memoryShape.rawValue == c["memoryShape"] as! String)
        #expect(TripConstants.keepHours == c["keepHours"] as! Int)
        #expect(TripConstants.pickGraceMinutes == c["pickGraceMinutes"] as! Int)
        #expect(TripConstants.noonMinutes == c["noonMinutes"] as! Int)
        #expect(TripConstants.eveningFloorMinutes == c["eveningFloorMinutes"] as! Int)
        #expect(TripConstants.weightPicked == weights["picked"])
        #expect(TripConstants.weightGuessed == weights["guessed"])
        #expect(TripConstants.weightLooked == weights["looked"])
        #expect(TripConstants.scoreDays == c["scoreDays"] as! Int)
        #expect(TripConstants.memoryMaxEntries == c["memoryMaxEntries"] as! Int)
        #expect(TripConstants.newHabitPicks == habit["picks"])
        #expect(TripConstants.newHabitWithinDates == habit["withinDates"])
        #expect(TripConstants.roundToMinutes == c["roundToMinutes"] as! Int)
        #expect(TripConstants.seededGoAtRealEntries == c["seededGoAtRealEntries"] as! Int)
        let direction = c["direction"] as! [String: NSNumber]
        #expect(TripConstants.directionMarginAccuracyTimes == direction["marginAccuracyTimes"]?.intValue)
        #expect(TripConstants.directionMarginMinMeters == direction["marginMinMeters"]?.intValue)
        #expect(TripConstants.directionNearWithinMeters == direction["nearWithinMeters"]?.intValue)
        #expect(TripConstants.directionFixMaxAgeMinutes == direction["fixMaxAgeMinutes"]?.intValue)
        #expect(TripConstants.directionFutureToleranceSeconds == direction["futureToleranceSeconds"]?.intValue)
        #expect(TripConstants.directionMovingAboveMps == direction["movingAboveMps"]?.doubleValue)
    }

    @Test(arguments: Fixtures.ids(group("captions")))
    func captions(_ id: String) throws {
        let c = Fixtures.find(Self.group("captions"), id)
        let got = TripChooser.caption(
            source: try #require(TripSource(rawValue: c["source"] as! String)), located: Fixtures.located(c["located"]))
        let e = c["expect"] as! [String: Any]
        #expect(got.caption == e["caption"] as? String)
        #expect(got.spokenCaption == e["spokenCaption"] as? String)
    }

    @Test(arguments: Fixtures.ids(group("chooseTrip")))
    func chooseTrip(_ id: String) throws {
        let c = Fixtures.find(Self.group("chooseTrip"), id)
        let got = TripChooser.choose(Fixtures.tripInput(c["input"]))
        let want = try #require(Fixtures.tripChoice(c["expect"]))
        #expect(got.from == want.from)
        #expect(got.to == want.to)
        #expect(got.source == want.source)
        #expect(got.guessed == want.guessed)
        #expect(got.caption == want.caption)
        #expect(got.spokenCaption == want.spokenCaption)
        #expect(Fixtures.millis(got.nextChange) == Fixtures.millis(want.nextChange))
    }

    @Test(arguments: Fixtures.ids(group("settlePick")))
    func settlePick(_ id: String) throws {
        let c = Fixtures.find(Self.group("settlePick"), id)
        let got = TripChooser.settle(
            Fixtures.tripPick(c["pick"]), located: Fixtures.located(c["located"]), now: try #require(Fixtures.date(c["now"])))
        Fixtures.expectPick(got, Fixtures.tripPick(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("pickTrip")))
    func pickTrip(_ id: String) {
        let c = Fixtures.find(Self.group("pickTrip"), id)
        let got = TripChooser.pick(Fixtures.tripInput(c["input"]), choice: Fixtures.pair(c["choice"]))
        let e = c["expect"] as! [String: Any]
        Fixtures.expectPick(got.pick, Fixtures.tripPick(e["pick"]))
        let look = e["look"] as? [String: Any]
        #expect((got.look == nil) == (look == nil))
        guard let look, let g = got.look else { return }
        #expect(g.near == look["near"] as? String)
        #expect(g.from == look["from"] as? String)
        #expect(g.to == look["to"] as? String)
        #expect(g.picked == look["picked"] as? Bool)
        #expect(g.guessed == look["guessed"] as? Bool)
    }

    @Test(arguments: Fixtures.ids(group("recordLook")))
    func recordLook(_ id: String) throws {
        let c = Fixtures.find(Self.group("recordLook"), id)
        let l = c["look"] as! [String: Any]
        let replaces = (l["replaces"] as? [String: Any]).map {
            TripLook.Slot(near: $0["near"] as? String, from: $0["from"] as! String, to: $0["to"] as! String)
        }
        let look = TripLook(
            near: l["near"] as? String, from: l["from"] as! String, to: l["to"] as! String, picked: l["picked"] as! Bool,
            guessed: l["guessed"] as! Bool, boatAt: Fixtures.date(l["boatAt"]), est: Fixtures.tripEstimate(l["est"]), replaces: replaces)
        let got = TripMemory.record(
            (c["memory"] as! [Any]).map(Fixtures.tripEntry), look: look, now: try #require(Fixtures.date(c["now"])),
            timeZone: c["timeZone"] as! String)
        Fixtures.expectEntries(got, (c["expect"] as! [Any]).map(Fixtures.tripEntry))
    }

    @Test(arguments: Fixtures.ids(group("defaultDestination")))
    func defaultDestination(_ id: String) throws {
        let c = Fixtures.find(Self.group("defaultDestination"), id)
        let got = TripChooser.defaultDestination(
            catalog: Fixtures.tripCatalog(c["catalog"]), boards: Fixtures.tripBoards(c["boards"]), terminal: c["terminal"] as! String,
            now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String)
        #expect(got == c["expect"] as? String)
    }

    @Test(arguments: Fixtures.ids(group("pickStop")))
    func pickStop(_ id: String) throws {
        let c = Fixtures.find(Self.group("pickStop"), id)
        let got = TripChooser.pickStop(
            catalog: Fixtures.tripCatalog(c["catalog"]), boards: Fixtures.tripBoards(c["boards"]), shown: Fixtures.pair(c["shown"]),
            stop: c["stop"] as? String == "to" ? .to : .from, terminal: c["terminal"] as! String,
            now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String)
        #expect(got == Fixtures.pair(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("lastDeparture")))
    func lastDeparture(_ id: String) {
        let c = Fixtures.find(Self.group("lastDeparture"), id)
        let got = TripChooser.lastDeparture(
            board: Fixtures.decode(DepartureBoard.self, c["board"]!), serviceDate: c["serviceDate"] as! String)
        let e = c["expect"] as! [String: Any]
        switch got {
        case .unknown: #expect(e["kind"] as? String == "unknown" && e["at"] is NSNull)
        case .none: #expect(e["kind"] as? String == "none" && e["at"] is NSNull)
        case .at(let at):
            #expect(e["kind"] as? String == "at")
            #expect(Fixtures.millis(at) == Fixtures.millis(Fixtures.date(e["at"])))
        }
    }

    @Test(arguments: Fixtures.ids(group("tripAnnouncement")))
    func tripAnnouncement(_ id: String) throws {
        let c = Fixtures.find(Self.group("tripAnnouncement"), id)
        let got = TripChooser.announcement(
            previous: Fixtures.tripChoice(c["previous"]), next: try #require(Fixtures.tripChoice(c["next"])),
            catalog: Fixtures.tripCatalog(c["catalog"]))
        #expect(got == c["expect"] as? String)
    }

    /// The trips the widgets, the watch and Siri follow.
    @Test(arguments: Fixtures.ids(group("decision")))
    func decision(_ id: String) throws {
        let c = Fixtures.find(Self.group("decision"), id)
        let i = c["input"] as! [String: Any]
        let zone = i["timeZone"] as! String, pace = i["pace"] as! String
        let settings = Fixtures.usualSettings(i["settings"])
        let memory = (i["memory"] as! [Any]).map(Fixtures.tripEntry)
        let got = TripChooser.decision(
            .init(
                scene: TripScene(catalog: Fixtures.tripCatalog(i["catalog"]), boards: Fixtures.tripBoards(i["boards"]), timeZone: zone),
                now: try #require(Fixtures.date(i["now"])), pick: Fixtures.tripPick(i["pick"]), memory: memory,
                seed: Fixtures.pair(i["seed"]),
                usual: { Pace.usualMinutes(terminal: $0, settings: settings, memory: memory, pace: pace, now: $1, timeZone: zone) }))
        let want = Fixtures.cases(c["expect"])
        #expect(got.timeline.map { Fixtures.millis($0.at) } == want.map { Fixtures.millis(Fixtures.date($0["at"])) })
        #expect(got.timeline.map(\.pair) == want.map { Fixtures.pair($0) })
        #expect(got.timeline.map(\.minutes) == want.map { $0["minutes"] as! Int })
        #expect(got.timeline.map(\.mode?.rawValue) == want.map { $0["mode"] as? String })
    }

    @Test(arguments: Fixtures.ids(group("setup")))
    func setup(_ id: String) {
        let c = Fixtures.find(Self.group("setup"), id)
        let got = TripChooser.setupState(
            useLocation: c["useLocation"] as! Bool, askedAt: Fixtures.date(c["askedAt"]), granted: c["granted"] as! Bool,
            known: c["known"] as! Bool)
        let e = c["expect"] as! [String: Any]
        #expect(got.ask == e["ask"] as! Bool)
        #expect(got.locationOn == e["locationOn"] as! Bool)
        #expect(got.find == e["find"] as! Bool)
    }

    @Test func locationTypesPrintRedacted() {
        let at = Date(timeIntervalSince1970: 1_796_690_400)
        let entry = TripEntry(
            date: "2026-12-07", near: "oakland-xq", from: "oakland-xq", to: "sf-xq", firstAt: 450, lastAt: 450, boatAt: nil, picked: false,
            guessed: false, est: nil, seeded: false)
        let pick = TripPick(from: "oakland-xq", to: "sf-xq", setAt: at, lastShownAt: at, at: ["oakland-xq"])
        let look = TripLook(near: "oakland-xq", from: "oakland-xq", to: "sf-xq", picked: true, guessed: false)
        let values: [(Any, String)] = [(entry, "TripEntry(redacted)"), (pick, "TripPick(redacted)"), (look, "TripLook(redacted)")]
        for (value, word) in values {
            var dumped = ""
            dump(value, to: &dumped)
            for s in ["\(value)", String(describing: value), String(reflecting: value), dumped] {
                #expect(!s.contains("oakland-xq"), "\(s)")
                #expect(s.contains(word), "\(s)")
            }
            #expect(Mirror(reflecting: value).children.isEmpty)
        }
    }

    /// The memory is stored on the device: it must survive a round trip.
    @Test func memoryRoundTrips() throws {
        let entry = TripEntry(
            date: "2026-12-07", near: nil, from: "a", to: "b", firstAt: 450, lastAt: 465, boatAt: 480, picked: true, guessed: false,
            est: TripEstimate(mode: .walk, hi: 12, floor: 8), seeded: false)
        let back = try JSONDecoder().decode([TripEntry].self, from: JSONEncoder().encode([entry]))
        Fixtures.expectEntries(back, [entry])
    }

    /// A link or an alert opens only a pair with boats, and in Woodstock only the shuttle.
    @Test func aSceneServesOnlyThePairsTheTimetableHas() throws {
        let store = TripWiring.store()
        let all = try #require(TripScene.make(store: store, now: TripWiring.morning))
        func pair(_ from: String, _ to: String) -> TripPair { TripPair(from: from, to: to) }
        #expect(all.serves(pair("sf-ferry-building", "alameda-seaplane")) && all.serves(pair("harbor-bay", "sf-ferry-building")))
        #expect(!all.serves(pair("harbor-bay", "alameda-seaplane")), "no boats between them")
        #expect(!all.serves(pair("gone", "sf-ferry-building")) && !all.serves(pair("sf-ferry-building", "gone")))
        #expect(!all.serves(pair("sf-ferry-building", "sf-ferry-building")))
        let two = FixedPair(region: "sfbay", a: "sf-ferry-building", b: "alameda-seaplane")
        let one = try #require(TripScene.make(store: store, now: TripWiring.morning, only: two))
        #expect(one.serves(pair("alameda-seaplane", "sf-ferry-building")) && !one.serves(pair("harbor-bay", "sf-ferry-building")))
    }
}

@Suite("Commute model: the first run with a trip already known")
struct KnownTripTests {
    /// `Use my location` goes straight to a trip already known: `Finding
    /// your terminal…` shows only when none is (trip/cases.json `setup`).
    @Test func aKnownTripNeedsNoFinding() throws {
        let pair = TripPair(from: TripWiring.home, to: TripWiring.work)
        func finds(_ device: TripDevice, seed: TripPair? = nil) -> Bool {
            TripChooser.setupState(
                useLocation: true, askedAt: TripWiring.morning, granted: true, known: device.knowsTrip(seed: seed)
            ).find
        }
        #expect(finds(TripDevice()))
        #expect(!finds(TripDevice(), seed: pair))
        let entry = TripEntry(
            date: "2026-12-07", near: nil, from: TripWiring.home, to: TripWiring.work, firstAt: 495, lastAt: 510, boatAt: 555,
            picked: false, guessed: false, est: nil, seeded: false)
        #expect(!finds(TripDevice(trips: [entry])))
        let store = TripWiring.store()
        let scene = try #require(TripScene.make(store: store, now: TripWiring.morning))
        let picked = TripChooser.pick(
            TripChooser.Input(
                catalog: scene.catalog, boards: scene.boards, timeZone: scene.timeZone, now: TripWiring.morning, trip: nil, pick: nil,
                located: nil, memory: [], seed: nil), choice: pair)
        #expect(!finds(TripDevice(pick: picked.pick)))
        // The tap decides by the same rule before the prompt is answered, and a fix is still asked for.
        let source = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Location.swift"))
        let tap = try #require(source.range(of: "func setupUseLocation()"))
        let body = source[tap.lowerBound...].prefix(700)
        #expect(body.contains("setupStage = tripDevice.knowsTrip(seed: settings.seed) ? .none : .finding"))
        #expect(body.contains("await location.turnedOn()") && body.contains("location.show()"))
    }
}
