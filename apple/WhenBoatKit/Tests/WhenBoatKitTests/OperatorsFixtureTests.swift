import Foundation
import Testing

@testable import WhenBoatKit

// Several operators in one region, against the shared golden fixture
// service/fixtures/operators/cases.json (docs/domain/leave-time.md "Several
// operators"): pair operators, per-pair coverage, carried-forward dates,
// realtime per operator, and the footnote's operator words.

@Suite("Several operators")
struct OperatorsFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("operators/cases.json")

    @Test(arguments: Fixtures.ids(doc["boards"]))
    func board(_ id: String) throws {
        let c = Fixtures.find(Self.doc["boards"], id)
        let world = (Self.doc["worlds"] as! [String: Any])[c["world"] as! String] as! [String: Any]
        let terminals = Fixtures.decode([BoardBuilder.PairTerminal].self, world["terminals"]!)
        let days = Fixtures.decode([String: DayFile].self, world["days"]!)
        let operators = world["operators"] is NSNull ? nil : Fixtures.decode([ScheduleOperator].self, world["operators"]!)
        let window = c["window"] as! [String: Any]
        let board = BoardBuilder.build(
            .init(
                region: "sfbay", timeZone: "America/Los_Angeles",
                from: terminals.first { $0.id == c["from"] as! String }!, to: terminals.first { $0.id == c["to"] as! String }!,
                feedCoverage: Fixtures.decode(Coverage.self, world["feedCoverage"]!), operators: operators,
                cached: Fixtures.decode(Coverage.self, c["cached"]!),
                days: days, windowStart: window["start"] as! String, windowDays: window["days"] as! Int,
                realtime: (c["useRealtime"] as! Bool) ? Fixtures.decode(RealtimeDoc.self, world["realtime"]!) : nil,
                now: try #require(Fixtures.date(c["now"]))))
        var expected = Fixtures.decode(DepartureBoard.self, c["expect"]!)
        #expect(WBTime.parse(board.generatedAt) == WBTime.parse(expected.generatedAt))
        expected.generatedAt = board.generatedAt
        #expect(board == expected)
    }

    @Test(arguments: Fixtures.ids((doc["pairOperators"] as! [String: Any])["cases"]))
    func pairOperators(_ id: String) {
        let c = Fixtures.find((Self.doc["pairOperators"] as! [String: Any])["cases"], id)
        let from = Fixtures.decode(BoardBuilder.PairTerminal.self, c["from"]!)
        let to = Fixtures.decode(BoardBuilder.PairTerminal.self, c["to"]!)
        #expect(BoardBuilder.pairOperators(from, to) == c["expect"] as? [String])
    }

    @Test(arguments: Fixtures.ids((doc["locationEstimates"] as! [String: Any])["cases"]))
    func locationApplies(_ id: String) {
        let c = Fixtures.find((Self.doc["locationEstimates"] as! [String: Any])["cases"], id)
        let from = Fixtures.decode(BoardBuilder.PairTerminal.self, c["from"]!)
        let to = Fixtures.decode(BoardBuilder.PairTerminal.self, c["to"]!)
        #expect(BoardBuilder.locationApplies(from, to) == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids((doc["operatorWords"] as! [String: Any])["cases"]))
    func operatorWords(_ id: String) {
        let c = Fixtures.find((Self.doc["operatorWords"] as! [String: Any])["cases"], id)
        let words = Labels.operatorWords(
            names: c["names"] as! [String], synthetic: c["synthetic"] as! Bool, carriedForward: c["carriedForward"] as! Bool)
        #expect(words == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids((doc["operatorLine"] as! [String: Any])["cases"]))
    func operatorLine(_ id: String) {
        let c = Fixtures.find((Self.doc["operatorLine"] as! [String: Any])["cases"], id)
        let board = Fixtures.decode(DepartureBoard.self, c["board"]!)
        #expect(Labels.operatorLine(board: board, date: c["date"] as! String) == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids((doc["pairHere"] as! [String: Any])["cases"]))
    func pairHere(_ id: String) {
        let c = Fixtures.find((Self.doc["pairHere"] as! [String: Any])["cases"], id)
        let got = Here.forPair(Fixtures.here(c["here"]), applies: c["applies"] as! Bool)
        #expect(got == Fixtures.here(c["expect"]))
    }

    @Test(arguments: Fixtures.ids((doc["operatorRanges"] as! [String: Any])["cases"]))
    func operatorRanges(_ id: String) {
        let c = Fixtures.find((Self.doc["operatorRanges"] as! [String: Any])["cases"], id)
        let schedule = c["schedule"] as! [String: Any]
        let operators = schedule["operators"].map { Fixtures.decode([ScheduleOperator].self, $0) }
        let got = Labels.operatorRanges(operators: operators, synthetic: schedule["synthetic"] as! Bool)
        #expect(got == c["expect"] as! [String])
    }

    @Test(arguments: Fixtures.ids((doc["operatorAlerts"] as! [String: Any])["cases"]))
    func operatorAlerts(_ id: String) {
        let c = Fixtures.find((Self.doc["operatorAlerts"] as! [String: Any])["cases"], id)
        let e = c["expect"] as! [String: Any]
        let got = BoardBuilder.operatorAlerts(Fixtures.decode(DepartureBoard.self, c["board"]!))
        #expect(got.show == e["show"] as! Bool)
        #expect(got.name == e["name"] as? String)
    }
}
