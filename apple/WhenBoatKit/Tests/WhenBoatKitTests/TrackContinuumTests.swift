import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/track/continuum.json: the track continuum, the stable rail.

enum ContinuumFixture {
    nonisolated(unsafe) static let doc = Fixtures.json("track/continuum.json")
    static func list(_ key: String) -> [[String: Any]] { doc[key] as! [[String: Any]] }
    static var cases: [[String: Any]] { list("cases") }
    static func byId(_ id: String) -> [String: Any] { cases.first { $0["id"] as! String == id }! }

    static func run(_ c: [String: Any], _ style: ClockStyle, lang: String = "en") throws -> (Answer, Rail) {
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        // At the from-terminal, and with a boat picked, when the case says so.
        let plan = ArriveFixtureTests.plan(c, c)
        let now = try #require(Fixtures.date(c["now"]))
        let here = Fixtures.here(c["here"])
        let a = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: c["deviceTimeZone"] as! String, style: style, lang: lang,
            picked: c["picked"] as? String)
        let rail = Engine.continuum(
            answer: a, board: board, plan: plan, here: here, now: now, style: style, lang: lang,
            noun: L10n.noun(c["noun"] as! String), slowestMinutes: c["slowestMinutes"] as? Int)
        return (a, rail)
    }

    static func widest(_ lang: String, _ noun: String) -> [RailCaption] {
        let w = list("captionWidest").first { $0["lang"] as! String == lang && $0["noun"] as! String == noun }!
        return (w["expect"] as! [[String: String]]).map { RailCaption(title: $0["title"]!, status: $0["status"]!) }
    }

    static func check(_ r: Rail, _ e: [String: Any], _ style: ClockStyle, lang: String, noun: String) {
        #expect(r.mode.rawValue == e["mode"] as! String)
        #expect(r.windowMinutes == e["windowMinutes"] as! Int)
        #expect(r.typicalHeadwayMinutes == e["typicalHeadwayMinutes"] as? Int)
        #expect(r.buoyMinutes == e["buoyMinutes"] as? Int)
        let boats = e["boats"] as! [[String: Any]]
        #expect(r.boats.map(\.sailingId) == boats.map { $0["sailingId"] as! String })
        for (b, w) in zip(r.boats, boats) {
            #expect(b.role.rawValue == w["role"] as! String, "\(b.sailingId)")
            #expect(b.next == w["next"] as! Bool, "\(b.sailingId)")
            #expect(b.reach?.rawValue == w["reach"] as? String, "\(b.sailingId)")
            #expect(b.phase.rawValue == w["phase"] as! String, "\(b.sailingId)")
            #expect(b.look.rawValue == w["look"] as! String, "\(b.sailingId)")
            #expect(b.minutesToDock == w["minutesToDock"] as! Int, "\(b.sailingId)")
            #expect(Fixtures.millis(b.dockAt) == Fixtures.millis(Fixtures.date(w["dockAt"])), "\(b.sailingId)")
            #expect(Fixtures.millis(b.boardingEnd) == Fixtures.millis(Fixtures.date(w["boardingEnd"])), "\(b.sailingId)")
            #expect(Fixtures.millis(b.departsAt) == Fixtures.millis(Fixtures.date(w["departsAt"])), "\(b.sailingId)")
            #expect(b.minutesSinceDeparture == w["minutesSinceDeparture"] as? Int, "\(b.sailingId)")
        }
        let marks = (e["marks"] as! [String: Any])[style.rawValue] as! [[String: String]]
        #expect(r.marks == marks.map { RailMark(id: $0["id"]!, title: $0["title"]!, status: $0["status"]!, spoken: $0["spoken"]!) })
        #expect(r.groupLabel == (doc["groupLabels"] as! [String: String])[lang])
        #expect(r.captionWidest == widest(lang, noun))
        #expect(Fixtures.millis(r.nextChange) == Fixtures.millis(Fixtures.date(e["nextChange"])))
    }
}

struct ContinuumCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
}

struct ContinuumLanguageCase: CustomTestStringConvertible, Sendable {
    let index: Int
    let style: ClockStyle
    var testDescription: String {
        let l = ContinuumFixture.list("languages")[index]
        return "\(l["case"]!) \(l["lang"]!) \(l["id"]!) [\(style.rawValue)]"
    }
}

@Suite("The track continuum")
struct TrackContinuumTests {
    @Test func constants() {
        let k = ContinuumFixture.doc["constants"] as! [String: Any]
        let c = ContinuumConstants.self
        #expect(TrackConstants.lingerMinutes == k["TRACK_LINGER_MINUTES"] as! Int)
        #expect(c.windowMinMinutes == k["TRACK_WINDOW_MIN_MINUTES"] as! Int)
        #expect(c.windowMaxMinutes == k["TRACK_WINDOW_MAX_MINUTES"] as! Int)
        #expect(c.windowLeadRoomMinutes == k["TRACK_WINDOW_LEAD_ROOM_MINUTES"] as! Int)
        #expect(c.windowHeadways == k["TRACK_WINDOW_HEADWAYS"] as! Double)
        #expect(c.windowBuoyRoomMinutes == k["TRACK_WINDOW_BUOY_ROOM_MINUTES"] as! Int)
        #expect(c.narrowRailPoints == k["TRACK_NARROW_RAIL_POINTS"] as! Int)
        #expect(c.overlap == (k["TRACK_OVERLAP"] as! NSNumber).doubleValue)
        #expect(c.berthInset == (k["TRACK_BERTH_INSET"] as! NSNumber).doubleValue)
        #expect(c.startBow == (k["TRACK_START_BOW"] as! NSNumber).doubleValue)
        #expect(c.bowToCenter == (k["TRACK_BOW_TO_CENTER"] as! NSNumber).doubleValue)
        #expect(c.buoyFloat == (k["TRACK_BUOY_FLOAT"] as! NSNumber).doubleValue)
        #expect(c.buoyPierClearance == (k["TRACK_BUOY_PIER_CLEARANCE"] as! NSNumber).doubleValue)
        #expect(c.departedOut == (k["TRACK_DEPARTED_OUT"] as! NSNumber).doubleValue)
        #expect(c.departedOpacity == (k["TRACK_DEPARTED_OPACITY"] as! [NSNumber]).map(\.doubleValue))
        #expect(c.beadToCenter == (k["TRACK_BEAD_TO_CENTER"] as! NSNumber).doubleValue)
        #expect(c.beadHullClearance == (k["TRACK_BEAD_HULL_CLEARANCE"] as! NSNumber).doubleValue)
        #expect(c.beadGap == (k["TRACK_BEAD_GAP"] as! NSNumber).doubleValue)
        #expect(c.beadStartBow == (k["TRACK_BEAD_START_BOW"] as! NSNumber).doubleValue)
        #expect(TrackConstants.minWidth == (k["TRACK_MIN_WIDTH"] as! NSNumber).doubleValue)
        let m = ContinuumFixture.doc["motion"] as! [String: Any]
        #expect(c.buoySlideSeconds == m["BUOY_SLIDE_SECONDS"] as! Double)
        #expect(c.lookLeadSeconds == m["LOOK_LEAD_SECONDS"] as! Double)
        #expect(c.slideMinPoints == m["SLIDE_MIN_POINTS"] as! Double)
    }

    @Test func headwaysAndWindows() {
        for h in ContinuumFixture.list("headways") {
            let board = Fixtures.decode(DepartureBoard.self, h["board"]!)
            #expect(Engine.typicalHeadwayMinutes(board, date: h["date"] as! String) == h["expect"] as? Int, "\(h["id"]!)")
        }
        for w in ContinuumFixture.list("windows") {
            let got = Engine.continuumWindow(
                headway: w["headway"] as? Int, slowestMinutes: w["slowestMinutes"] as! Int, boardingLead: w["boardingLead"] as! Int)
            let e = w["expect"] as! [String: Any]
            #expect(
                got == RailWindow(want: e["want"] as! Int, fit: e["fit"] as? Int, floor: e["floor"] as! Int, window: e["W"] as! Int),
                "\(w["id"]!)")
        }
    }

    @Test(
        arguments: ContinuumFixture.cases.flatMap { c in ClockStyle.allCases.map { ContinuumCase(id: c["id"] as! String, style: $0) } })
    func rail(_ k: ContinuumCase) throws {
        let c = ContinuumFixture.byId(k.id)
        let e = c["expect"] as! [String: Any]
        let (a, r) = try ContinuumFixture.run(c, k.style)
        let answer = e["answer"] as! [String: Any]
        #expect(a.state == TrackFixture.state(answer["state"], c))
        #expect(a.text.headline == (answer["headline"] as! [String: String])[k.style.rawValue])
        ContinuumFixture.check(r, e["rail"] as! [String: Any], k.style, lang: "en", noun: c["noun"] as! String)
    }

    /// The notes, the next line, the spoken answer, the rows and the footnote of the answer the rail is for, in the
    /// cases that list them.
    @Test func notesRowsAndFootnotes() throws {
        var checked = Set<String>()
        for c in ContinuumFixture.cases {
            let e = c["expect"] as! [String: Any]
            for style in ClockStyle.allCases {
                let name = ContinuumCase(id: c["id"] as! String, style: style).testDescription
                func want<T>(_ part: String, _ source: [String: Any]) -> [T]? {
                    guard let found = (source[part] as? [String: Any])?[style.rawValue] else { return nil }
                    checked.insert(part)
                    return found as? [T]
                }
                let (a, _) = try ContinuumFixture.run(c, style)
                if let notes: [String] = want("notes", e["answer"] as! [String: Any]) { #expect(a.text.notes == notes, "\(name)") }
                for (part, got) in [("next", a.text.next), ("spoken", a.spoken)] {
                    guard let words = (e["answer"] as! [String: Any])[part] as? [String: String] else { continue }
                    checked.insert(part)
                    #expect(got == words[style.rawValue], "\(name)")
                }
                if let rows: [[String: Any]] = want("rows", e) {
                    let got = Engine.rows(
                        board: Fixtures.decode(DepartureBoard.self, c["board"]!), now: try #require(Fixtures.date(c["now"])),
                        plan: ArriveFixtureTests.plan(c, c), here: Fixtures.here(c["here"]), style: style)
                    #expect(
                        got.map { [$0.sailingId, $0.text, $0.spoken, $0.arrival, $0.arrivalSpoken] }
                            == rows.map { r in ["sailingId", "status", "spoken", "arrival", "arrivalSpoken"].map { r[$0] as? String } },
                        "\(name)")
                }
                if let spoken: [Any] = want("footnoteSpoken", e) {
                    let segments: [Any]? = want("footnoteSegments", e)
                    Fixtures.expectSegments(a.footnote, segments, spoken: spoken, name)
                }
            }
        }
        #expect(checked == ["notes", "next", "spoken", "rows", "footnoteSegments", "footnoteSpoken"])
    }

    /// 11:25 PM with the 11:20 still in port, and a walking estimate from here: the answer counts to the 12:30 AM, and
    /// its note about the 11:20 has reach words. They come from the travel table, so the footnote credits it, also at
    /// the terminal, where the 11:20's row has none.
    @Test(arguments: [true, false])
    func reachWordsInTheNoteAreCredited(atFrom: Bool) throws {
        let c = ContinuumFixture.byId("at-the-terminal-after-midnight-2300")
        let id = ((c["board"] as! [String: Any])["sailings"] as! [[String: Any]])[0]["id"] as! String
        let now = WBTime.parse("2026-12-07T23:25:00-08:00")!
        let late = ["predictedDeparture": "2026-12-07T23:35:00-08:00", "predictionObservedAt": "2026-12-07T23:24:00-08:00"]
        let board = ArriveFixtureTests.board(["sailings": [id: late]], c)
        var plan = ArriveFixtureTests.plan(c, c)
        plan.trip?.atFrom = atFrom
        func answer(_ here: Here?) -> Answer {
            Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: board.timeZone, style: .h12)
        }
        let band = TravelBand(loMinutes: 1, hiMinutes: 2, reachMinutes: 1, observedAt: now, confident: true)
        let here = Here(mode: .walk, status: .band, band: band)
        let found = answer(here)
        #expect(found.state == .leave)
        #expect(found.text.notes == ["Might make the 11:20 ferry if you leave now · est. 11:35"])
        #expect(
            Engine.rows(board: board, now: now, plan: plan, here: here, style: .h12)[0].text
                == (atFrom ? "arrives 11:45" : "leave now · might make it"))
        #expect(found.footnote.map(\.kind) == [.plan, .operator, .attribution])
        #expect(answer(nil).footnote.map(\.kind) == [.plan, .operator], "with no estimate from here nothing is from the table")
    }

    @Test(
        arguments: ContinuumFixture.cases.filter { $0["expect"].flatMap { ($0 as! [String: Any])["layout"] } != nil }.map {
            $0["id"] as! String
        })
    func layout(_ id: String) throws {
        let c = ContinuumFixture.byId(id)
        let (_, r) = try ContinuumFixture.run(c, .h12)
        for l in (c["expect"] as! [String: Any])["layout"] as! [[String: Any]] {
            let width = (l["width"] as! NSNumber).doubleValue
            let got = Engine.continuumLayout(r, width: width)
            #expect(got.still == l["still"] as! Bool, "\(id) at \(width)")
            #expect(got.xBerth == width - 53)
            if let want = (l["buoyX"] as? NSNumber)?.doubleValue {
                #expect(abs((got.buoyX ?? -1) - want) < 0.005, "\(id) at \(width)")
            } else {
                #expect(got.buoyX == nil, "\(id) at \(width)")
            }
            let glyphs = l["glyphs"] as! [[String: Any]]
            #expect(got.glyphs.map(\.sailingId) == glyphs.map { $0["sailingId"] as! String }, "\(id) at \(width)")
            for (g, w) in zip(got.glyphs, glyphs) {
                #expect(g.look.rawValue == w["look"] as! String, "\(id) \(g.sailingId) at \(width)")
                #expect(g.drawn == w["drawn"] as! Bool, "\(id) \(g.sailingId) at \(width)")
                #expect(g.opacity == (w["opacity"] as! NSNumber).doubleValue, "\(id) \(g.sailingId) at \(width)")
                #expect(abs(g.bow - (w["bow"] as! NSNumber).doubleValue) < 0.005, "\(id) \(g.sailingId) bow at \(width)")
                #expect(abs(g.x - (w["x"] as! NSNumber).doubleValue) < 0.005, "\(id) \(g.sailingId) x at \(width)")
            }
        }
    }

    @Test func modeInvariance() throws {
        let ids = (ContinuumFixture.doc["invariance"] as! [String: Any])["cases"] as! [String]
        let rails = try ids.map { try ContinuumFixture.run(ContinuumFixture.byId($0), .h12).1 }
        func same(_ r: Rail) -> [String] { r.boats.map { "\($0.sailingId) \($0.minutesToDock) \($0.dockAt) \($0.departsAt)" } }
        for r in rails { #expect(same(r) == same(rails[0])) }
        for width in [288.0, 308, 358, 398, 448] {
            func places(_ r: Rail) -> [String] {
                Engine.continuumLayout(r, width: width).glyphs.map { "\($0.sailingId) \($0.x) \($0.bow) \($0.drawn)" }
            }
            for r in rails { #expect(places(r) == places(rails[0]), "at \(width)") }
        }
    }

    /// Every instant of each sweep, every pair of plans: no boat moves, appears, vanishes or changes size,
    /// except that the boat lit in one plan is always a full hull (fixture `invariance.description`).
    @Test(arguments: ((ContinuumFixture.doc["invariance"] as! [String: Any])["sweeps"] as! [[String: Any]]).map { $0["id"] as! String })
    func modeInvarianceSweep(_ id: String) throws {
        let sweeps = (ContinuumFixture.doc["invariance"] as! [String: Any])["sweeps"] as! [[String: Any]]
        let sw = try #require(sweeps.first { $0["id"] as! String == id })
        let board = Fixtures.decode(DepartureBoard.self, sw["board"]!)
        let plans = (sw["plans"] as! [Any]).map { Fixtures.decode(Plan.self, $0) }
        let zone = sw["deviceTimeZone"] as! String
        let noun = L10n.noun(sw["noun"] as! String)
        let slowest = sw["slowestMinutes"] as? Int
        let widths = (sw["widths"] as! [NSNumber]).map(\.doubleValue)
        let from = try #require(Fixtures.date(sw["from"]))
        let to = try #require(Fixtures.date(sw["to"]))
        let step = (sw["stepSeconds"] as! NSNumber).doubleValue
        func time(_ b: RailBoat) -> String {
            "\(b.sailingId) \(b.minutesToDock) \(b.dockAt) \(String(describing: b.boardingEnd)) \(b.departsAt) \(b.phase) "
                + "\(String(describing: b.minutesSinceDeparture))"
        }
        func size(_ look: GlyphLook) -> String { look == .bead || look == .ring ? "small" : "hull" }
        var failures: [String] = []
        var swaps = 0
        var instants = 0
        var now = from
        while now < to {
            instants += 1
            let rails = plans.map { plan in
                Engine.continuum(
                    answer: Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: zone, style: .h12), board: board, plan: plan,
                    now: now, style: .h12, noun: noun, slowestMinutes: slowest)
            }
            let at = "\(now)"
            for r in rails.dropFirst() {
                if r.mode != rails[0].mode || r.windowMinutes != rails[0].windowMinutes
                    || r.typicalHeadwayMinutes != rails[0].typicalHeadwayMinutes || r.boats.map(time) != rails[0].boats.map(time)
                {
                    failures.append("\(at): the rails differ")
                }
            }
            for width in widths {
                let layouts = rails.map { Engine.continuumLayout($0, width: width) }
                for (k, l) in layouts.enumerated() {
                    for (i, b) in rails[k].boats.enumerated() where b.role == .primary {
                        let g = l.glyphs[i]
                        if !g.drawn || g.look != .solid || g.x != g.bow - ContinuumConstants.bowToCenter {
                            failures.append("\(at) \(width): the primary isn't a solid hull")
                        }
                    }
                }
                for p in layouts.indices {
                    for q in layouts.indices where q > p {
                        let (a, b) = (layouts[p], layouts[q])
                        if a.still != b.still || a.xBerth != b.xBerth || a.glyphs.count != b.glyphs.count {
                            failures.append("\(at) \(width): the layouts differ")
                            continue
                        }
                        for (i, (g, h)) in zip(a.glyphs, b.glyphs).enumerated() {
                            let place = "\(at) \(width) \(g.sailingId)"
                            if g.opacity != h.opacity { failures.append("\(place): opacity") }
                            let litP = rails[p].boats[i].role == .primary
                            let litQ = rails[q].boats[i].role == .primary
                            if !litP && !litQ {
                                if g.bow != h.bow || g.drawn != h.drawn || g.x != h.x || size(g.look) != size(h.look) {
                                    failures.append("\(place): moved or drawn differently")
                                }
                            } else if g.bow != h.bow {
                                // The one exception: the parked boat, lit in one plan, is the bead at the rail's start in the other.
                                let unlit = litP ? h : g
                                let parked = rails[p].boats[i].minutesToDock == rails[p].windowMinutes
                                let startBead = unlit.bow == ContinuumConstants.beadStartBow && size(unlit.look) == "small"
                                if (litP && litQ) || !startBead || !parked {
                                    failures.append("\(place): the lit boat moved")
                                }
                                swaps += 1
                            }
                        }
                    }
                }
            }
            now = now.addingTimeInterval(step)
        }
        #expect(instants > 400)
        #expect(failures.isEmpty, "\(failures.count) differences, first: \(failures.prefix(5))")
        #expect((swaps > 0) == (sw["startBeadSwaps"] as! Bool), "startBeadSwaps")
    }

    @Test(
        arguments: ContinuumFixture.list("languages").indices.flatMap { i in
            ClockStyle.allCases.map { ContinuumLanguageCase(index: i, style: $0) }
        })
    func language(_ k: ContinuumLanguageCase) throws {
        let l = ContinuumFixture.list("languages")[k.index]
        let lang = l["lang"] as! String
        let (_, r) = try ContinuumFixture.run(ContinuumFixture.byId(l["case"] as! String), k.style, lang: lang)
        let m = try #require(r.marks.first { $0.id == l["id"] as! String })
        let e = (l["expect"] as! [String: Any])[k.style.rawValue] as! [String: String]
        #expect(m.title == e["title"])
        #expect(m.status == e["status"])
        #expect(m.spoken == e["spoken"])
        #expect(r.groupLabel == (ContinuumFixture.doc["groupLabels"] as! [String: String])[lang])
    }

    /// The lane is reserved for a drive's buoy with its parking before the
    /// rider switches to Drive, whatever the current way (finding: rows used
    /// to jump on that switch). A line window adds nothing to a caption.
    @Test func theBuoyCaptionsReserveADrivesParking() {
        let plan = Fixtures.decode(Plan.self, ContinuumFixture.byId("line-buoy-0448")["plan"]!)
        let ways = Engine.buoyCaptionWidest(plan: plan).map(\.status)
        #expect(ways.contains("Drive 88 min + 88 min parking + 5 min margin"), "\(ways)")
        var walking = plan
        walking.mode = .walk
        #expect(Engine.buoyCaptionWidest(plan: walking) == Engine.buoyCaptionWidest(plan: plan), "the same lane in every way")
    }

    /// `buoyCaptionWidest` (continuum.json): every buoy a plan can show, the
    /// same set on Apple, Android and the web.
    @Test func buoyCaptionWidest() {
        let cases = (ContinuumFixture.doc["buoyCaptionWidest"] as! [String: Any])["cases"] as! [[String: Any]]
        #expect(!cases.isEmpty)
        for c in cases {
            let plan = Fixtures.decode(Plan.self, c["plan"]!)
            let want = (c["expect"] as! [[String: String]]).map { RailCaption(title: $0["title"]!, status: $0["status"]!) }
            #expect(Engine.buoyCaptionWidest(plan: plan, lang: c["lang"] as! String) == want, "\(c["id"]!)")
        }
    }

    @Test func captionWidest() {
        for w in ContinuumFixture.list("captionWidest") {
            let lang = w["lang"] as! String
            let noun = w["noun"] as! String
            #expect(Engine.captionWidest(lang: lang, noun: L10n.noun(noun)) == ContinuumFixture.widest(lang, noun), "\(lang) \(noun)")
        }
    }

    @Test func motion() {
        let m = ContinuumFixture.doc["motion"] as! [String: Any]
        for c in m["lookDelays"] as! [[String: Any]] {
            let got = Engine.continuumLookDelay(
                fromX: (c["fromX"] as! NSNumber).doubleValue, toX: (c["toX"] as! NSNumber).doubleValue,
                bow: (c["bow"] as! NSNumber).doubleValue)
            if let want = (c["expect"] as? NSNumber)?.doubleValue {
                #expect(abs((got ?? -1) - want) < 0.00005, "\(c["id"]!)")
            } else {
                #expect(got == nil, "\(c["id"]!)")
            }
        }
        for c in m["lightHops"] as! [[String: Any]] {
            let got = Engine.continuumLightHop(
                fromX: (c["fromX"] as! NSNumber).doubleValue, toX: (c["toX"] as! NSNumber).doubleValue,
                oldBow: (c["oldBow"] as! NSNumber).doubleValue, newBow: (c["newBow"] as! NSNumber).doubleValue)
            #expect(abs(got - (c["expect"] as! NSNumber).doubleValue) < 0.00005, "\(c["id"]!)")
        }
    }
}
