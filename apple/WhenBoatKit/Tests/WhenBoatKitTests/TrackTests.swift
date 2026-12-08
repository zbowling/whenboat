import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/track/cases.json: boat progress on the answer panel's track.

enum TrackFixture {
    nonisolated(unsafe) static let doc = Fixtures.json("track/cases.json")
    static func list(_ key: String) -> [[String: Any]] { doc[key] as! [[String: Any]] }
    static var cases: [[String: Any]] { list("cases") }

    /// A scenario or a track case: the answer, then its track.
    static func run(_ sc: [String: Any], _ style: ClockStyle) throws -> (Answer, Track, Date) {
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.decode(Plan.self, sc["plan"]!)
        let now = try #require(Fixtures.date(sc["now"]))
        let here = Fixtures.here(sc["here"])
        let a = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: sc["deviceTimeZone"] as! String, style: style)
        return (a, Engine.track(answer: a, board: board, plan: plan, here: here, now: now, style: style), now)
    }

    /// Integers and instants exactly; fractions within 0.00005.
    static func check(_ t: Track, _ e: [String: Any], _ style: ClockStyle, spoken: String) {
        #expect(t.mode.rawValue == e["mode"] as! String)
        #expect(t.windowMinutes == e["windowMinutes"] as! Int)
        #expect(t.leaveMarkMinutes == e["leaveMarkMinutes"] as? Int)
        if let mark = e["leaveMark"] as? Double {
            #expect(abs((t.leaveMark ?? -1) - mark) < 0.00005)
        } else {
            #expect(t.leaveMark == nil)
        }
        let boats = e["boats"] as! [[String: Any]]
        #expect(t.boats.map(\.sailingId) == boats.map { $0["sailingId"] as! String })
        for (b, w) in zip(t.boats, boats) {
            #expect(b.role.rawValue == w["role"] as! String, "\(b.sailingId)")
            #expect(b.noted == w["noted"] as! Bool, "\(b.sailingId)")
            #expect(b.reach?.rawValue == w["reach"] as? String, "\(b.sailingId)")
            #expect(b.phase.rawValue == w["phase"] as! String, "\(b.sailingId)")
            #expect(b.minutesToDock == w["minutesToDock"] as! Int, "\(b.sailingId)")
            #expect(abs(b.progress - (w["progress"] as! Double)) < 0.00005, "\(b.sailingId)")
            #expect(Fixtures.millis(b.dockAt) == Fixtures.millis(Fixtures.date(w["dockAt"])), "\(b.sailingId)")
            #expect(Fixtures.millis(b.boardingEnd) == Fixtures.millis(Fixtures.date(w["boardingEnd"])), "\(b.sailingId)")
            #expect(Fixtures.millis(b.departsAt) == Fixtures.millis(Fixtures.date(w["departsAt"])), "\(b.sailingId)")
        }
        let departing = e["departing"] as! [[String: Any]]
        #expect(t.departing.map(\.sailingId) == departing.map { $0["sailingId"] as! String })
        for (d, w) in zip(t.departing, departing) {
            #expect(Fixtures.millis(d.departedAt) == Fixtures.millis(Fixtures.date(w["departedAt"])), "\(d.sailingId)")
            #expect(Fixtures.millis(d.lingerUntil) == Fixtures.millis(Fixtures.date(w["lingerUntil"])), "\(d.sailingId)")
            // A lingering boat has left: it is never one of the boats, and never the one the label names.
            #expect(!t.boats.contains { $0.sailingId == d.sailingId }, "\(d.sailingId)")
            #expect(t.boarding?.sailingId != d.sailingId, "\(d.sailingId)")
        }
        let boarding = e["boarding"] as? [String: Any]
        #expect(t.boarding?.sailingId == boarding?["sailingId"] as? String)
        #expect(t.boarding?.glyph.rawValue == boarding?["glyph"] as? String)
        #expect(t.boarding?.label == (boarding?["label"] as? [String: String])?[style.rawValue])
        #expect(t.boarding?.spoken == (boarding?["spoken"] as? [String: String])?[style.rawValue])
        #expect(t.panelSpoken == (e["panelSpoken"] as? [String: String])?[style.rawValue] ?? spoken)
        #expect(Fixtures.millis(t.nextChange) == Fixtures.millis(Fixtures.date(e["nextChange"])))
    }
}

struct TrackCase: CustomTestStringConvertible, Sendable {
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
}

@Suite("Boat progress: the track")
struct TrackTests {
    @Test func constantsAndStrings() {
        let c = TrackFixture.doc["constants"] as! [String: Any]
        #expect(TrackConstants.boardingLeadMinutes == c["BOARDING_LEAD_MINUTES"] as! Int)
        let byRoute = c["BOARDING_LEAD_MINUTES_BY_ROUTE"] as! [String: Any]
        #expect(Set(TrackConstants.boardingLeadMinutesByRoute.keys) == Set(byRoute.keys))
        for (route, lead) in byRoute { #expect(TrackConstants.boardingLeadMinutesByRoute[route]! == lead as? Int) }
        #expect(TrackConstants.minWindowMinutes == c["TRACK_MIN_WINDOW_MINUTES"] as! Int)
        #expect(TrackConstants.leadRoomMinutes == c["TRACK_LEAD_ROOM_MINUTES"] as! Int)
        #expect(TrackConstants.lingerMinutes == c["TRACK_LINGER_MINUTES"] as! Int)
        let s = TrackFixture.doc["strings"] as! [String: String]
        #expect(TrackConstants.waveMotionLabel == s["waveMotionLabel"])
        #expect(TrackConstants.waveMotionFooter == s["waveMotionFooter"])
        for l in TrackFixture.list("leads") {
            #expect(Engine.boardingLeadMinutes(l["routeId"] as! String) == l["expect"] as? Int)
        }
        for w in TrackFixture.list("windows") {
            #expect(Engine.trackWindowMinutes(w["T"] as! Int) == w["expect"] as! Int)
        }
    }

    @Test(arguments: TrackFixture.list("phases").map { $0["id"] as! String })
    func phase(_ id: String) throws {
        let c = TrackFixture.list("phases").first { $0["id"] as! String == id }!
        let s = Fixtures.decode(Sailing.self, c["sailing"]!)
        let plan = Plan(accessMinutes: 15, marginMinutes: 5, placeLabel: nil)
        let now = try #require(Fixtures.date(c["now"]))
        #expect(Engine.boatPhase(s, plan: plan, now: now)?.rawValue == c["expect"] as? String)
    }

    @Test func everyScenarioIsPinnedOrPending() {
        let listed =
            TrackFixture.list("scenarios").map { $0["scenario"] as! String }
            + TrackFixture.list("pending").map { $0["scenario"] as! String }
        #expect(listed.sorted() == Fixtures.scenarioIds.sorted())
    }

    @Test(
        arguments: TrackFixture.list("scenarios").flatMap { s in
            ClockStyle.allCases.map { TrackCase(id: s["scenario"] as! String, style: $0) }
        })
    func scenario(_ c: TrackCase) throws {
        let e = TrackFixture.list("scenarios").first { $0["scenario"] as! String == c.id }!["expect"] as! [String: Any]
        let (a, t, _) = try TrackFixture.run(Fixtures.json("scenarios/\(c.id).json"), c.style)
        TrackFixture.check(t, e, c.style, spoken: a.spoken)
    }

    @Test(
        arguments: TrackFixture.cases.flatMap { s in ClockStyle.allCases.map { TrackCase(id: s["id"] as! String, style: $0) } })
    func trackCase(_ c: TrackCase) throws {
        let sc = TrackFixture.cases.first { $0["id"] as! String == c.id }!
        let e = sc["expect"] as! [String: Any]
        let (a, t, now) = try TrackFixture.run(sc, c.style)
        #expect(a.state.rawValue == e["state"] as! String)
        #expect(a.text.headline == (e["headline"] as! [String: String])[c.style.rawValue])
        #expect(a.spoken == (e["spoken"] as! [String: String])[c.style.rawValue])
        // The track never changes the answer's own refresh instant.
        #expect(Fixtures.millis(Engine.nextTextChange(a, now: now)) == Fixtures.millis(Fixtures.date(e["nextTextChange"])))
        TrackFixture.check(t, e["track"] as! [String: Any], c.style, spoken: a.spoken)
    }

    /// The answer always comes from the same board; a caller that mixes two must get a track, not a crash.
    @Test func anAnswerAndABoardThatDisagreeListNoBoatForAMissingSailing() throws {
        let sc = try #require(TrackFixture.cases.first { $0["id"] as! String == "boarding-short-walk-primary" })
        let (a, whole, now) = try TrackFixture.run(sc, .h12)
        #expect(whole.boats.map(\.role) == [.primary, .next])
        #expect(whole.boarding != nil)
        var board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        board.sailings = []
        let t = Engine.track(
            answer: a, board: board, plan: Fixtures.decode(Plan.self, sc["plan"]!), here: Fixtures.here(sc["here"]), now: now, style: .h12)
        #expect(t.mode == .countdown && t.boats.isEmpty && t.departing.isEmpty)
        #expect(t.leaveMarkMinutes == nil && t.leaveMark == nil && t.boarding == nil)
        #expect(t.panelSpoken == a.spoken && t.nextChange == nil)
    }

    @Test func layout() throws {
        let layout = TrackFixture.doc["layout"] as! [String: Any]
        for l in layout["cases"] as! [[String: Any]] {
            let sc = TrackFixture.cases.first { $0["id"] as! String == l["case"] as! String }!
            let (_, t, _) = try TrackFixture.run(sc, .h12)
            let variant = try #require(TrackVariant(rawValue: l["variant"] as! String))
            for w in l["widths"] as! [[String: Any]] {
                let width = Double(w["width"] as! Int)
                let got = Engine.trackLayout(t, width: width, variant: variant)
                #expect(got.xDock == width - 72)
                #expect(got.boats.filter(\.drawn).map(\.sailingId) == w["drawn"] as! [String], "\(l["case"]!) at \(width)")
                #expect((got.buoyX != nil) == w["buoy"] as! Bool, "\(l["case"]!) at \(width)")
                if let want = (w["buoyX"] as? NSNumber)?.doubleValue {
                    #expect(abs((got.buoyX ?? -1) - want) < 0.005, "\(l["case"]!) at \(width)")
                } else {
                    #expect(got.buoyX == nil, "\(l["case"]!) at \(width)")
                }
                let xs = (w["xs"] as! [NSNumber]).map(\.doubleValue)
                #expect(got.boats.count == xs.count, "\(l["case"]!) at \(width)")
                for (b, want) in zip(got.boats, xs) {
                    #expect(abs(b.x - want) < 0.005, "\(l["case"]!) \(b.sailingId) at \(width)")
                }
            }
        }
    }
}
