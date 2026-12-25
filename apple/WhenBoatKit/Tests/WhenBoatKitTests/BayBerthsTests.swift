import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live-map/berths.json: where a boat lies at each dock on the 3D Bay.

@Suite struct BayBerthsTests {
    nonisolated(unsafe) static let doc = Fixtures.json("live-map/berths.json")
    nonisolated(unsafe) static let placing = doc["place"] as! [String: Any]
    nonisolated(unsafe) static let mooring = doc["moor"] as! [String: Any]

    static func number(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }

    static func floats(_ any: Any?) -> [BayBerths.Float] {
        (any as! [[String: Any]]).map {
            BayBerths.Float(
                $0["at"] as! String, number($0["lat"]), number($0["lon"]), way: number($0["way"]), half: number($0["half"]),
                length: number($0["length"]), sides: $0["sides"] as! [Int], end: $0["end"] as! Bool, reach: number($0["reach"]))
        }
    }

    static func berths(_ any: Any?) -> [String: BayBerths.Berth] {
        ((any as? [String: Any]) ?? [:]).compactMapValues { ($0 as? [String: Any]).map(berth) }
    }

    static func berth(_ c: [String: Any]) -> BayBerths.Berth {
        BayBerths.Berth(float: c["float"] as! Int, side: c["side"] as! Int, row: c["row"] as! Int)
    }

    @Test func floatsAreTheFixtures() {
        #expect(BayBerths.floats == Self.floats(Self.doc["floats"]))
        #expect(Set(BayBerths.floats.map(\.at)) == Set(BayCourse.berths.keys))
    }

    @Test(arguments: Fixtures.ids(placing["cases"]))
    func place(_ id: String) {
        let c = Fixtures.find(Self.placing["cases"], id)
        let expect = c["expect"] as! [String: Any]
        let at = BayBerths.place(Self.berth(c), length: Self.number(c["length"]), in: Self.floats(Self.placing["floats"]))
        #expect(abs(at.lat - Self.number(expect["lat"])) < 5e-6)
        #expect(abs(at.lon - Self.number(expect["lon"])) < 5e-6)
    }

    @Test(arguments: Fixtures.ids(mooring["cases"]))
    func moor(_ id: String) {
        let c = Fixtures.find(Self.mooring["cases"], id)
        let boats = (c["boats"] as! [[String: Any]]).map {
            var b = Vessel(
                id: $0["name"] as! String, name: $0["name"] as! String, lat: Self.number($0["lat"]), lon: Self.number($0["lon"]),
                bearing: nil, state: $0["state"] as! String, observedAt: "2026-12-20T16:29:00-08:00")
            b.at = $0["at"] as? String
            b.speedKnots = Self.number($0["speedKnots"])
            return b
        }
        let got = BayBerths.moor(boats, held: Self.berths(c["held"]), in: Self.floats(Self.mooring["floats"]))
        #expect(got == Self.berths(c["expect"]))
    }
}

// How the scene draws a boat at its berth.
extension BayTests {
    @Test func aBoatAtADockLiesOnTheWaterBesideItsFloat() {
        var there = boat("Intintoli", lat: 38.10139, lon: -122.26899, state: "docked")
        there.at = "mare-island"
        var s = scene([there])
        s.camera.zoom = 96
        let i = s.instances()[0]
        let berth = BayBerths.place(BayBerths.Berth(float: 8, side: -1, row: 0), length: i.scale * 1000)
        let at = BayPoint(lat: berth.lat, lon: berth.lon)
        #expect(close(i.position.x, at.x) && close(i.position.z, at.z))
        #expect(close(i.position.y, i.scale * 0.036))
        // Along the float's 142 degrees, whatever it reported.
        #expect(s.fix(there).bearing.truncatingRemainder(dividingBy: 180) == 142)
        // The picked one's ring still circles it on screen.
        s.pick("Intintoli")
        let ring = s.camera.project(s.instances()[0].position)
        let boat = s.camera.project(BayPoint(s.instances()[1].position.x, 0, s.instances()[1].position.z))
        #expect(close(ring.x, boat.x, 1e-6) && close(ring.y, boat.y, 1e-6))
    }

    @Test func twoBoatsAtOneDockLieApart() {
        let boats = ["Argo", "Vela"].map { name in
            var b = boat(name, lat: 37.79487, lon: -122.39104, state: "docked")
            b.at = "sf-ferry-building"
            return b
        }
        var s = scene(boats)
        s.camera.zoom = 96
        let i = s.instances()
        #expect(hypot(i[0].position.x - i[1].position.x, i[0].position.z - i[1].position.z) > 0.3 * i[0].scale)
    }

    @Test func aBoatGlidesIntoItsBerthHoweverShortTheStep() {
        let coming = boat("Argo", lat: 38.10139, lon: -122.26899)
        var docked = boat("Argo", lat: 38.10139, lon: -122.26899, state: "docked", at: 15)
        docked.at = "mare-island"
        #expect(BayScene.glides(from: coming, to: docked))
        #expect(!BayScene.glides(from: coming, to: boat("Argo", lat: 38.10139, lon: -122.26899, at: 15)))
    }
}
