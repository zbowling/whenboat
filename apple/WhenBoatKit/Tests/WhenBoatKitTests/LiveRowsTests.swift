import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live-map/rows.json: the Live boats list, a boat's line and
// the status line (docs/flows/live-boats.md).

@Suite("The Live boats list")
struct LiveRowsTests {
    nonisolated(unsafe) static let doc = Fixtures.json("live-map/rows.json")

    static func group(_ key: String) -> [String: Any] { doc[key] as! [String: Any] }
    static func ids(_ key: String) -> [String] { Fixtures.ids(group(key)["cases"]) }
    static func find(_ key: String, _ id: String) -> [String: Any] { Fixtures.find(group(key)["cases"], id) }
    static func cases(_ key: String) -> [[String: Any]] { group(key)["cases"] as! [[String: Any]] }
    static func name(_ id: String?) -> String? { id.flatMap { (doc["names"] as! [String: String])[$0] } }
    static func vessel(_ any: Any?) -> Vessel { Fixtures.decode(Vessel.self, any!) }

    /// The line as the fixtures name it.
    static func parts(_ line: VesselLine) -> (line: String, args: [String: String], gate: String?) {
        switch line {
        case .dockedLeaves(let at, let time, let to): ("dockedLeaves", ["at": at, "time": time, "to": to], nil)
        case .dockedTo(let at, let to): ("dockedTo", ["at": at, "to": to], nil)
        case .arrived(let at): ("arrived", ["at": at], nil)
        case .toVia(let to, let next, let time): ("toVia", ["to": to, "next": next, "time": time], nil)
        case .toDue(let to, let time): ("toDue", ["to": to, "time": time], nil)
        case .to(let to): ("to", ["to": to], nil)
        case .idleAt(let at): ("idleAt", ["at": at], nil)
        case .waiting(let at, let time, let to): ("waiting", ["at": at, "time": time, "to": to], nil)
        case .eventAt(let at): ("eventAt", ["at": at], nil)
        case .eventFrom(let from): ("eventFrom", ["from": from], nil)
        case .idle: ("idle", [:], nil)
        case .atGate(let line, let gate): (parts(line).line, parts(line).args, gate)
        }
    }

    @Test(arguments: ids("lines"))
    func line(_ id: String) throws {
        let c = Self.find("lines", id)
        let want = try #require(c["expect"] as? [String: Any])
        let got = Self.parts(VesselLine.of(Self.vessel(c["vessel"]), name: Self.name, time: { $0 }))
        #expect(got.line == want["line"] as? String)
        #expect(got.args == want["args"] as? [String: String])
        #expect(got.gate == want["gate"] as? String)
    }

    @Test func seen() throws {
        var v = Self.vessel(Self.cases("lines")[0]["vessel"])
        v.observedAt = "2026-12-07T10:15:00-08:00"
        let at = try #require(WBTime.parse(v.observedAt))
        for c in Self.cases("seen") {
            let seconds = c["seconds"] as! Int
            #expect(LivePoll.minutesSinceSeen(v, at: at + Double(seconds)) == c["minutes"] as? Int, "\(seconds) s")
        }
    }

    @Test func ages() {
        let at = Date(timeIntervalSince1970: 1_000)
        for c in Self.cases("ages") {
            let ms = c["milliseconds"] as! Int
            #expect(LivePoll.age(of: at, at: at + Double(ms) / 1000) == c["seconds"] as? Int, "\(ms) ms")
        }
    }

    @Test(arguments: ids("keeps"))
    func keeps(_ id: String) throws {
        let c = Self.find("keeps", id)
        let got = LivePoll.keeps(
            fetchedAt: try #require(Fixtures.date(c["fetchedAt"])), observedAt: Fixtures.date(c["observedAt"]),
            now: try #require(Fixtures.date(c["now"])))
        #expect(got == c["expect"] as? Bool)
    }

    /// A report too old to show leaves its docks, and no boat or age.
    @Test func whatStaysOfAnOldReport() {
        var doc = VesselsDoc(
            status: "live", observedAt: "2026-12-07T10:15:00-08:00", terminals: [LiveTerminal(id: "sf", shortName: "SF", lat: 0, lon: 0)],
            vessels: [Self.vessel(Self.cases("lines")[0]["vessel"])])
        let docks = doc.terminals
        #expect(doc.newest == WBTime.parse("2026-12-07T10:15:00-08:00"))
        doc = doc.cleared
        #expect(!doc.isLive && doc.newest == nil && doc.vessels.isEmpty && doc.terminals == docks)
    }

    @Test(arguments: ids("groups"))
    func groups(_ id: String) throws {
        let c = Self.find("groups", id)
        let want = try #require(c["expect"] as? [String: Any])
        let got = LiveBoatsList.byRoute(
            (c["vessels"] as! [[String: Any]]).map(Self.vessel),
            operators: c["operators"].map { Fixtures.decode([LiveOperator].self, $0) } ?? [])
        let routes = try #require(want["routes"] as? [[String: Any]])
        #expect(got.routes.count == routes.count)
        for (g, w) in zip(got.routes, routes) {
            #expect(g.id == w["id"] as? String && g.name == w["name"] as? String)
            #expect(g.color == w["color"] as? String && g.operator == w["operator"] as? String)
            #expect(g.boats.map(\.id) == w["boats"] as? [String])
        }
        for (rest, key) in [(got.events, "events"), (got.idle, "idle")] {
            let wanted = try #require(want[key] as? [[String: Any]])
            #expect(rest.map(\.operator) == wanted.map { $0["operator"] as? String })
            #expect(rest.map { $0.boats.map(\.id) } == wanted.map { $0["boats"] as? [String] })
        }
    }

    @Test(arguments: ids("shareable"))
    func shareable(_ id: String) throws {
        let c = Self.find("shareable", id)
        let want = try #require(c["expect"] as? [String: Any])
        let got = BoatShare.shareable(Self.vessel(c["vessel"]), name: Self.name, now: try #require(Fixtures.date(c["now"])))
        #expect(got.dock == want["dock"] as? String)
        #expect(got.arrival == (want["arrival"] as? [String: Any]).map { Fixtures.decode(SharedBoat.Arrival.self, $0) })
    }
}
