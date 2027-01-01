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
        // At the from-terminal when the case says so.
        let plan = ArriveFixtureTests.plan(sc, sc)
        let now = try #require(Fixtures.date(sc["now"]))
        let here = Fixtures.here(sc["here"])
        let a = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: sc["deviceTimeZone"] as! String, style: style)
        return (a, Engine.track(answer: a, board: board, plan: plan, here: here, now: now, style: style), now)
    }

    /// The answer's state in a case: at the terminal is a state of its own here, for a boat that departs today (the
    /// rail's primary, else the picked one). One for after midnight or another day keeps `leave`.
    static func state(_ any: Any?, _ c: [String: Any]) -> AnswerState? {
        let state = (any as? String).flatMap(AnswerState.init(rawValue:))
        guard c["atFrom"] as? Bool == true, state == .leave || state == .leaveNow else { return state }
        let sailings = (c["board"] as! [String: Any])["sailings"] as! [[String: Any]]
        let boats = ((c["expect"] as? [String: Any])?["rail"] as? [String: Any])?["boats"] as? [[String: Any]]
        let about = boats?.first { $0["role"] as? String == "primary" }?["sailingId"] ?? c["picked"]
        let boat = sailings.first { $0["id"] as? String == about as? String }
        let departs = boat?["scheduledDeparture"] as? String ?? c["now"] as! String
        return departs.prefix(10) == (c["now"] as! String).prefix(10) ? .atTerminal : state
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
        let wave = TrackConstants.waveMotionWords("en")
        #expect(wave.label == s["waveMotionLabel"] && wave.footer == s["waveMotionFooter"])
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
        #expect(a.state == TrackFixture.state(e["state"], sc))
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
            answer: a, board: board, plan: Fixtures.scenarioPlan(sc), here: Fixtures.here(sc["here"]), now: now, style: .h12)
        #expect(t.mode == .countdown && t.boats.isEmpty && t.departing.isEmpty)
        #expect(t.leaveMarkMinutes == nil && t.leaveMark == nil && t.boarding == nil)
        #expect(t.panelSpoken == a.spoken && t.nextChange == nil)
    }
}
