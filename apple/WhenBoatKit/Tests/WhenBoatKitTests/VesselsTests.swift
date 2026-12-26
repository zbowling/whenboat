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

    @Test func theStatusCountsUpFromTheReportAndDownToTheNextPoll() {
        let t = Date(timeIntervalSince1970: 1_000)
        #expect(LivePoll.age(of: t, at: t + 11.9) == 11)
        #expect(LivePoll.age(of: t, at: t - 3) == 0)
        #expect(LivePoll.wait(until: t + 15, at: t) == 15)
        #expect(LivePoll.wait(until: t + 15, at: t + 14.2) == 1)
        #expect(LivePoll.wait(until: t + 15, at: t + 15) == nil)
        #expect(LivePoll.wait(until: nil, at: t) == nil)
    }

    @Test func anOldReportSaysItsAge() throws {
        let v = boat("underway", at: nil, trip: nil)
        let seen = try #require(WBTime.parse(v.observedAt))
        #expect(LivePoll.minutesSinceSeen(v, at: seen + 119) == nil)
        #expect(LivePoll.minutesSinceSeen(v, at: seen + 120) == 2)
        #expect(LivePoll.minutesSinceSeen(v, at: seen + 299) == 4)
        #expect(LivePoll.minutesSinceSeen(v, at: seen - 5) == nil)
    }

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

    @Test func aLineAboutReachingATerminalEndsWithItsGate() {
        var home = trip(from: "ala", to: "sf", next: "sf", due: "2026-12-19T17:40:00Z")
        home.nextStopGate = "F"
        let due = VesselLine.toDue(to: "SF Ferry Building", time: "5:20")
        #expect(line(boat("underway", at: nil, trip: home)) == .atGate(due, gate: "F"))
        #expect(line(boat("docked", at: "sf", trip: home)) == .atGate(.arrived(at: "SF Ferry Building"), gate: "F"))
        #expect(
            line(boat("docked", at: "ala", trip: home))
                == .dockedLeaves(at: "Alameda Main St", time: "5:20", to: "SF Ferry Building"))
        home.to = "oak"
        #expect(
            line(boat("underway", at: nil, trip: home))
                == .atGate(.toVia(to: "Oakland", next: "SF Ferry Building", time: "5:20"), gate: "F"))
    }

    @Test func notOnASailing() {
        #expect(line(boat("docked", at: "sf", trip: nil)) == .idleAt("SF Ferry Building"))
        #expect(line(boat("stopped", at: nil, trip: nil)) == .idle)
        #expect(line(boat("docked", at: nil, trip: trip(to: "nowhere"))) == .idle)
    }

    @Test func specialEventServiceSaysSoUnderItsOwnHeading() {
        let pier = { (docked: Bool) in EventService(dock: "pier-48", name: "Pier 48", docked: docked) }
        var carina = boat("stopped", at: nil, trip: nil)
        (carina.name, carina.event) = ("Carina", pier(true))
        #expect(line(carina) == .eventAt("Pier 48"))
        var home = boat("underway", at: nil, trip: nil)
        home.event = pier(false)
        #expect(line(home) == .eventFrom("Pier 48"))
        var landed = boat("docked", at: "ala", trip: nil)
        landed.event = pier(false)
        #expect(line(landed) == .idleAt("Alameda Main St"))
        var argo = boat("docked", at: nil, trip: nil)
        argo.name = "Argo"
        let (routes, events, idle) = LiveBoatsList.byRoute([argo, carina])
        #expect(routes.isEmpty)
        #expect(events.map { $0.boats.map(\.name) } == [["Carina"]])
        #expect(idle.map { $0.boats.map(\.name) } == [["Argo"]])
    }

    @Test func listsBoatsByRouteThenTheBoatsOnNoRoute() {
        var on = boat("underway", at: nil, trip: trip())
        on.trip?.routeId = "r1"
        on.trip?.routeName = "Richmond – San Francisco"
        on.name = "Zalophus"
        var waiting = boat("docked", at: "ala", trip: nil)
        waiting.name = "Pisces"
        waiting.nextSailing = NextSailing(
            routeId: "r2", routeName: "Alameda – San Francisco", to: "sf", scheduledDeparture: "2026-12-19T22:10:00-08:00")
        var idle = boat("docked", at: nil, trip: nil)
        idle.name = "Argo"
        let (routes, _, rest) = LiveBoatsList.byRoute([on, waiting, idle])
        #expect(routes.map(\.name) == ["Alameda – San Francisco", "Richmond – San Francisco"])
        #expect(routes.map { $0.boats.map(\.name) } == [["Pisces"], ["Zalophus"]])
        #expect(rest.map { $0.boats.map(\.name) } == [["Argo"]])
        #expect(line(waiting) == .waiting(at: "Alameda Main St", time: "5:20", to: "SF Ferry Building"))
    }

    @Test func namesEachGroupsOperatorOnlyWhenThereAreSeveral() {
        let bay = LiveOperator(id: "bay", name: "San Francisco Bay Ferry")
        let gate = LiveOperator(id: "gate", name: "Golden Gate Ferry")
        var sonoma = boat("docked", at: nil, trip: nil)
        (sonoma.name, sonoma.operator) = ("Sonoma", "gate")
        var marin = boat("underway", at: nil, trip: trip())
        (marin.name, marin.operator) = ("Marin", "gate")
        marin.trip?.routeId = "r1"
        var argo = boat("docked", at: nil, trip: nil)
        (argo.name, argo.operator) = ("Argo", "bay")
        let both = LiveBoatsList.byRoute([sonoma, marin, argo], operators: [bay, gate])
        #expect(both.routes.map(\.operator) == [gate.name])
        #expect(both.idle.map(\.operator) == [bay.name, gate.name])
        #expect(both.idle.map { $0.boats.map(\.name) } == [["Argo"], ["Sonoma"]])
        let one = LiveBoatsList.byRoute([sonoma, marin, argo], operators: [gate])
        #expect(one.routes.map(\.operator) == [nil])
        #expect(one.idle.map { $0.boats.map(\.name) } == [["Sonoma", "Argo"]])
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
