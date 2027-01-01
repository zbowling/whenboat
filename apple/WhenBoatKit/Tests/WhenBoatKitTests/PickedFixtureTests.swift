import Foundation
import Testing

@testable import WhenBoatKit

/// A sailing picked from the rows (docs/domain/leave-time.md "A picked sailing"), against picked/cases.json.
@Suite("A picked sailing")
struct PickedFixtureTests {
    nonisolated(unsafe) static let cases = Fixtures.cases(Fixtures.json("picked/cases.json")["cases"]!)
    static var all: [ScenarioCase] {
        cases.map { $0["id"] as! String }.flatMap { id in ClockStyle.allCases.map { ScenarioCase(id: id, style: $0) } }
    }

    @Test(arguments: all)
    func picked(_ c: ScenarioCase) throws {
        let item = try #require(Self.cases.first { $0["id"] as? String == c.id })
        let sc = Fixtures.json("scenarios/\(item["scenario"] as! String).json")
        let board = ArriveFixtureTests.board(item, sc)
        let plan = ArriveFixtureTests.plan(item, sc)
        let here = Fixtures.here(sc["here"])
        let now = try #require(Fixtures.date(item["now"] ?? sc["now"]))
        func answer(_ picked: String?) -> Answer {
            Engine.answer(
                board: board, now: now, plan: plan, here: here, deviceTimeZone: sc["deviceTimeZone"] as! String, style: c.style,
                picked: picked)
        }
        let a = answer(item["picked"] as? String)
        let base = answer(nil)
        func said(_ o: Any?) -> Said? {
            (o as? [String: String]).map { Said(text: $0["text"]!, spoken: $0["spoken"]!) }
        }
        let back = item["back"] as? [String: Any]
        #expect(Engine.wayBack(from: a, to: base, now: now, style: c.style) == said(back?[c.style.rawValue]))
        if back != nil { #expect(base.primary?.sailing.id == back?["sailingId"] as? String) }
        if c.style == .h12 {
            for (lang, expected) in item["backIn"] as? [String: Any] ?? [:] {
                #expect(Engine.wayBack(from: a, to: base, now: now, style: c.style, lang: lang) == said(expected), "\(lang)")
            }
        }
        if let answer = item["answer"] as? [String: Any] {
            // At the terminal is a state of its own here.
            let state = answer["state"] as? String == "leave" ? AnswerState.atTerminal.rawValue : answer["state"] as? String
            #expect(!a.picked)
            #expect(a.state.rawValue == state)
            #expect(a.primary?.sailing.id == answer["primary"] as? String)
            #expect(a.text.headline == (answer["headline"] as? [String: String])?[c.style.rawValue])
            #expect(a.text == base.text)
            return
        }
        // `like`: the scenario's own answer, as without the pick.
        let e = (item["expect"] ?? sc["expect"]) as! [String: Any]

        #expect(a.picked == (e["picked"] as? Bool ?? false))
        #expect(a.state.rawValue == e["state"] as! String)
        let primary = e["primary"] as? [String: Any]
        #expect(a.primary?.sailing.id == primary?["sailingId"] as? String)
        #expect(a.primary?.leaveBy == Fixtures.date(primary?["leaveBy"]))
        #expect(a.primary?.secondsRemaining == primary?["secondsRemaining"] as? Int)
        let next = e["next"] as? [String: Any]
        #expect(a.next?.sailing.id == next?["sailingId"] as? String)
        #expect(a.next?.leaveBy == Fixtures.date(next?["leaveBy"]))
        let t = (e["text"] as! [String: Any])[c.style.rawValue] as! [String: Any]
        #expect(a.text.headline == t["headline"] as! String)
        #expect(a.text.detail == t["detail"] as! String)
        #expect(a.text.next == t["next"] as? String)
        #expect(a.text.notes == t["notes"] as! [String])
        #expect(a.text.zoneNote == t["zoneNote"] as? String)
        #expect(a.spoken == (e["spoken"] as! [String: String])[c.style.rawValue])
        // The countdown's next step is the picked boat's own.
        #expect(Engine.nextTextChange(a, now: now) > now)

        guard let expected = item["rail"] as? [String: Any] else { return }
        let rail = Engine.continuum(answer: a, board: board, plan: plan, here: here, now: now, style: c.style)
        #expect(rail.boats.first { $0.role == .primary }?.sailingId == expected["lit"] as? String)
        #expect(rail.boats.first { $0.next }?.sailingId == expected["next"] as? String)
        if let listed = expected["listed"] as? [String] {
            #expect(rail.boats.filter { $0.role != .departed }.map(\.sailingId) == listed)
        }
    }

    /// The line about a later boat past its leave time ends with an arrival: in Spanish the day period's own mark ends
    /// the sentence too.
    @Test func aLaterBoatsArrivalEndsTheSentenceOnce() throws {
        let item = try #require(Self.cases.first { $0["id"] as? String == "a-late-pick-with-a-later-boat-past-its-leave-time" })
        let sc = Fixtures.json("scenarios/\(item["scenario"] as! String).json")
        let a = Engine.answer(
            board: ArriveFixtureTests.board(item, sc), now: try #require(Fixtures.date(item["now"])),
            plan: ArriveFixtureTests.plan(item, sc),
            deviceTimeZone: sc["deviceTimeZone"] as! String, style: .h12, lang: "es", picked: item["picked"] as? String)
        #expect(a.spoken.hasSuffix(" Luego, el ferry de las 8:10 p. m., que llega a las 8:35 p. m."))
    }
}
