import Foundation
import Testing

@testable import WhenBoatKit

@Suite struct VesselsTests {
    private let names = ["sf": "SF Ferry Building", "ala": "Alameda Main St", "oak": "Oakland"]
    private func name(_ id: String?) -> String? { id.flatMap { names[$0] } }
    private func time(_ iso: String?) -> String? { iso.map { _ in "5:20" } }

    private func boat(_ state: String, at: String?, trip: VesselTrip?) -> Vessel {
        Vessel(
            id: "1", name: "Pyxis", lat: 37.8, lon: -122.4, bearing: 90, speedKnots: 20, state: state, at: at, trip: trip,
            observedAt: "2026-12-19T17:00:00Z")
    }

    private func trip(from: String? = "sf", to: String? = "ala", next: String? = nil, due: String? = nil) -> VesselTrip {
        VesselTrip(from: from, to: to, scheduledDeparture: "2026-12-19T17:20:00Z", nextStop: next, nextStopScheduled: due)
    }

    private func line(_ v: Vessel) -> VesselLine { VesselLine.of(v, name: name, time: time) }

    @Test func docked() {
        #expect(line(boat("docked", at: "sf", trip: trip())) == .dockedLeaves(at: "SF Ferry Building", time: "5:20", to: "Alameda Main St"))
        #expect(line(boat("docked", at: "oak", trip: trip())) == .dockedTo(at: "Oakland", to: "Alameda Main St"))
        #expect(line(boat("docked", at: "ala", trip: trip())) == .arrived(at: "Alameda Main St"))
    }

    @Test func underway() {
        let t = "2026-12-19T17:40:00Z"
        #expect(
            line(boat("underway", at: nil, trip: trip(next: "oak", due: t))) == .toVia(to: "Alameda Main St", next: "Oakland", time: "5:20")
        )
        #expect(line(boat("underway", at: nil, trip: trip(next: "ala", due: t))) == .toDue(to: "Alameda Main St", time: "5:20"))
        #expect(line(boat("underway", at: nil, trip: trip())) == .to("Alameda Main St"))
    }

    @Test func notOnASailing() {
        #expect(line(boat("docked", at: "sf", trip: nil)) == .idleAt("SF Ferry Building"))
        #expect(line(boat("stopped", at: nil, trip: nil)) == .idle)
        #expect(line(boat("docked", at: nil, trip: trip(to: "nowhere"))) == .idle)
    }

    @Test func decodesTheAPIDocument() throws {
        let json = """
            {"apiVersion":1,"region":"sfbay","status":"off","fetchedAt":null,"observedAt":null,
             "attribution":"Boat positions from San Francisco Bay Ferry via Swiftly.",
             "terminals":[{"id":"sf","shortName":"SF","lat":37.79,"lon":-122.39}],"vessels":[]}
            """
        let doc = try JSONDecoder().decode(VesselsDoc.self, from: Data(json.utf8))
        #expect(doc.status == "off" && !doc.isLive)
        #expect(doc.terminals.first?.shortName == "SF")
        #expect(doc.vessels.isEmpty)
    }
}
