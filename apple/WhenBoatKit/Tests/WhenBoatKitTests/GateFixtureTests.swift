import Foundation
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// The gate a boat leaves from (docs/domain/leave-time.md "The gate"), against gates/cases.json.
@Suite("The gate")
struct GateFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("gates/cases.json")
    static func cases(_ family: String) -> [[String: Any]] { Fixtures.cases((doc[family] as! [String: Any])["cases"]!) }

    static func gated(_ board: DepartureBoard, _ gates: Any?) -> DepartureBoard {
        let gates = gates as! [String: String]
        var board = board
        for i in board.sailings.indices { board.sailings[i].gate = gates[board.sailings[i].tripId] ?? gates["*"] }
        return board
    }

    static func want(_ c: [String: Any], _ field: String, _ style: ClockStyle) -> String {
        Fixtures.styled((c["expect"] as! [String: Any])[field], style)!
    }

    @Test func labels() {
        for l in Self.doc["labels"] as! [[String: String]] {
            #expect(L10n.gateLabel(l["gate"]!, lang: l["lang"]!) == l["expect"])
        }
    }

    @Test(arguments: ClockStyle.allCases)
    func answers(_ style: ClockStyle) throws {
        for c in Self.cases("answers") {
            let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
            let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
            let now = try #require(Fixtures.date(sc["now"]))
            func answer(_ board: DepartureBoard) -> Answer {
                Engine.answer(
                    board: board, now: now, plan: Fixtures.scenarioPlan(sc), here: Fixtures.here(sc["here"]),
                    deviceTimeZone: sc["deviceTimeZone"] as! String, style: style, picked: c["picked"] as? String)
            }
            let a = answer(Self.gated(board, c["gates"]))
            #expect(a.text.detail == Self.want(c, "detail", style), "\(c["id"]!)")
            #expect(a.spoken == Self.want(c, "spoken", style), "\(c["id"]!)")
            // Nothing but the detail and what's heard changes.
            let plain = answer(board)
            #expect(a.state == plain.state && a.text.headline == plain.text.headline, "\(c["id"]!)")
            #expect(a.text.next == plain.text.next && a.text.notes == plain.text.notes, "\(c["id"]!)")
        }
    }

    @Test(arguments: ClockStyle.allCases)
    func atTerminal(_ style: ClockStyle) throws {
        for c in Self.cases("atTerminal") {
            let next = c["next"] as! [String: Any]
            let got = Pace.atTerminalText(
                now: try #require(Fixtures.date(c["now"])), departure: try #require(Fixtures.date(c["departure"])),
                ferry: try #require(Fixtures.date(c["ferry"])),
                next: Pace.NextFerry(ferry: try #require(Fixtures.date(next["ferry"])), arrival: Fixtures.date(next["arrival"])),
                accessTo: try #require(AccessTarget(rawValue: c["accessTo"] as! String)), timeZone: c["timeZone"] as! String,
                style: style, gate: c["gate"] as? String)
            #expect(got.detail == Self.want(c, "detail", style))
            #expect(got.next == Self.want(c, "next", style))
            #expect(got.spoken == Self.want(c, "spoken", style))
        }
    }

    @Test(arguments: ClockStyle.allCases)
    func live(_ style: ClockStyle) throws {
        for c in Self.cases("live") {
            let source = try #require(LiveFixture.cases(c["group"] as! String).first { $0["id"] as? String == c["case"] as? String })
            let face = try #require(LiveFixture.make(source, style) { Self.gated($0, c["gates"]) }.content).face
            let lines = ((c["expect"] as! [String: Any])["lines"] as! [Any]).map { Fixtures.styled($0, style) }
            #expect(face.lines.map { $0?.text } == lines, "\(c["id"]!)")
            #expect(face.spoken == Self.want(c, "spoken", style), "\(c["id"]!)")
        }
    }

    /// The row's gate is heard after the ferry, so it can't be taken for the arrival's.
    @Test func theRowIsHeardWithItsGate() {
        let row = SailingRowModel(
            id: "s", departure: "5:20", leaveBy: "5:00", status: nil, selected: false, armed: false, spokenDeparture: "5:20 PM",
            spokenLeaveBy: "5:00 PM", armedAt: nil, arrival: "arrives 5:45", spokenArrival: "arrives at 5:45 PM", gate: "Gate G")
        #expect(row.spokenLabel == "5:20 PM ferry, Gate G, leave by 5:00 PM, arrives at 5:45 PM")
    }
}
