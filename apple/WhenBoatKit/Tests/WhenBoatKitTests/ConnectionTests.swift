import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/connections/cases.json: shuttle-to-ferry connection rows
// (`cases`, `operator`) and their text (`labels`), in 12 h and 24 h.

@Suite("Shuttle-to-ferry connections")
struct ConnectionTests {
    nonisolated(unsafe) static let doc = Fixtures.json("connections/cases.json")
    static var edges: Any? { doc["cases"] }
    static var operatorCases: Any? { (doc["operator"] as! [String: Any])["cases"] }
    static var labels: [String: Any] { doc["labels"] as! [String: Any] }

    /// A row as the fixtures write it, with `departure` as an instant in whole milliseconds.
    struct Row: Equatable {
        var sailingId: String
        var connections: [[String?]]
        var departures: [Int64?]
        var label: String?
        var spoken: String?
    }

    static func expected(_ c: [String: Any], _ style: ClockStyle) -> [Row] {
        ((c["expect"] as! [String: Any])[style.rawValue] as! [[String: Any]]).map { r in
            let list = r["connections"] as! [[String: Any]]
            return Row(
                sailingId: r["sailingId"] as! String,
                connections: list.map { [$0["sailingId"] as? String, $0["terminal"] as? String] },
                departures: list.map { Fixtures.millis(Fixtures.date($0["departure"])) },
                label: r["label"] as? String, spoken: r["spoken"] as? String)
        }
    }

    static func actual(_ c: [String: Any], _ style: ClockStyle) -> [Row] {
        let rows = Connections.rows(
            shown: Fixtures.decode(DepartureBoard.self, c["shown"]!),
            ferries: (c["ferries"] as! [Any]).map { Fixtures.decode(DepartureBoard.self, $0) },
            rule: Fixtures.decode(ConnectionRule.self, c["rule"]!), style: style)
        return rows.map { r in
            Row(
                sailingId: r.sailingId,
                connections: r.connections.map { [$0.sailingId, $0.terminal] },
                departures: r.connections.map { Fixtures.millis(WBTime.parse($0.departure)) },
                label: r.label, spoken: r.spoken)
        }
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(edges)))
    func edge(_ sc: StyledCase) {
        let c = Fixtures.find(Self.edges, sc.id)
        #expect(Self.actual(c, sc.style) == Self.expected(c, sc.style))
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(operatorCases)))
    func againstTheOperatorsMarks(_ sc: StyledCase) {
        let c = Fixtures.find(Self.operatorCases, sc.id)
        #expect(Self.actual(c, sc.style) == Self.expected(c, sc.style))
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(labels["cases"])))
    func text(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.labels["cases"], sc.id)
        let ferries = try (c["ferries"] as! [[String: Any]]).map {
            ConnectionPlace(place: $0["place"] as! String, departure: try #require(Fixtures.date($0["departure"])))
        }
        let text = Connections.text(
            kind: ConnectionKind(rawValue: c["kind"] as! String)!, ferries: ferries, timeZone: c["timeZone"] as! String,
            style: sc.style)
        let e = (c["expect"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        #expect(text.label == e["label"] as? String)
        #expect(text.spoken == e["spoken"] as? String)
    }

    @Test func note() {
        #expect(Connections.note == Self.labels["note"] as? String)
    }

    @Test func configIsTheRuleTheCasesUse() {
        let config = (Self.doc["config"] as! [String: Any])["connections"] as! [Any]
        let rules = config.map { Fixtures.decode(ConnectionRule.self, $0) }
        #expect(rules == [Fixtures.decode(ConnectionRule.self, Fixtures.cases(Self.edges)[0]["rule"]!)])
    }
}
