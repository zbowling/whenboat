import Foundation
import Testing

@testable import WhenBoatKit

@Suite struct VesselsTests {
    private func boat(_ state: String, at: String?, trip: VesselTrip?) -> Vessel {
        Vessel(
            id: "1", name: "Pyxis", lat: 37.8, lon: -122.4, bearing: 90, speedKnots: 20, state: state, at: at, trip: trip,
            observedAt: "2026-12-19T17:00:00Z")
    }

    private func trip(to: String? = "ala") -> VesselTrip {
        VesselTrip(from: "sf", to: to, scheduledDeparture: "2026-12-19T17:20:00Z")
    }

    @Test func fleetHulls() throws {
        let hulls = try #require(Fixtures.json("fleet/cases.json")["hulls"] as? [String: [String]])
        var vessel = boat("docked", at: "sf", trip: nil)
        for (expected, names) in hulls {
            for name in names {
                vessel.name = name
                #expect(vessel.hull == expected, "Vessel \(name)")
            }
        }
    }

    @Test func theStatusCountsDownToTheNextPoll() {
        let t = Date(timeIntervalSince1970: 1_000)
        #expect(LivePoll.wait(until: t + 15, at: t) == 15)
        #expect(LivePoll.wait(until: t + 15, at: t + 14.2) == 1)
        #expect(LivePoll.wait(until: t + 15, at: t + 15) == nil)
        #expect(LivePoll.wait(until: nil, at: t) == nil)
    }

    @Test func aTerminalWithNoNameIsNotSaid() {
        #expect(VesselLine.of(boat("docked", at: nil, trip: trip(to: "nowhere")), name: { _ in nil }, time: { $0 }) == .idle)
    }

    @Test func aScopeKeepsItsDocksItsBoatAndBoatsOnItsRoute() {
        let scope = LiveBoatsScope(terminals: ["a", "b"], boatName: "Woodstock")
        var own = boat("stopped", at: nil, trip: nil)
        own.name = "MV Woodstock"
        var crossing = boat("underway", at: nil, trip: trip())
        crossing.name = "Stand-in"
        crossing.trip?.from = "a"
        crossing.trip?.to = "b"
        var tiedUp = boat("docked", at: "b", trip: nil)
        tiedUp.name = "At the dock"
        var other = boat("underway", at: nil, trip: trip())
        other.name = "Zalophus"
        other.trip?.from = "a"
        other.trip?.to = "sf"
        var elsewhere = boat("docked", at: "sf", trip: nil)
        elsewhere.name = "Pisces"
        #expect(scope.boats([own, crossing, tiedUp, other, elsewhere]).map(\.name) == ["MV Woodstock", "Stand-in", "At the dock"])
        let all = [
            LiveTerminal(id: "a", shortName: "A", lat: 0, lon: 0), LiveTerminal(id: "sf", shortName: "SF", lat: 0, lon: 0),
            LiveTerminal(id: "b", shortName: "B", lat: 0, lon: 0),
        ]
        #expect(scope.terminals(all).map(\.id) == ["a", "b"])
    }

    @Test func positionsNeverComeFromTheSystemsCache() throws {
        let request = VesselsClient.request(base: try #require(URL(string: "https://example.com")), region: "sfbay")
        #expect(request.cachePolicy == .reloadIgnoringLocalCacheData)
        #expect(request.url?.path == "/v1/regions/sfbay/vessels")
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
