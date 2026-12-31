import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live-map/berths.json: where a boat lies at each dock on the 3D Bay.

@Suite struct BayBerthsTests {
    nonisolated(unsafe) static let doc = Fixtures.json("live-map/berths.json")
    nonisolated(unsafe) static let placing = doc["place"] as! [String: Any]
    nonisolated(unsafe) static let mooring = doc["moor"] as! [String: Any]
    nonisolated(unsafe) static let clearing = doc["clear"] as! [String: Any]
    nonisolated(unsafe) static let piloting = doc["pilot"] as! [String: Any]

    static func number(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }

    static func floats(_ any: Any?) -> [BayBerths.Float] {
        (any as! [[String: Any]]).map {
            BayBerths.Float(
                at: $0["at"] as! String, lat: number($0["lat"]), lon: number($0["lon"]), way: number($0["way"]),
                half: number($0["half"]), length: number($0["length"]), sides: $0["sides"] as! [Int], end: $0["end"] as! Bool,
                reach: number($0["reach"]), rows: $0["rows"] as? [Int])
        }
    }

    static func berths(_ any: Any?) -> [String: BayBerths.Berth] {
        ((any as? [String: Any]) ?? [:]).compactMapValues { ($0 as? [String: Any]).map(berth) }
    }

    static func berth(_ c: [String: Any]) -> BayBerths.Berth {
        BayBerths.Berth(float: c["float"] as! Int, side: c["side"] as! Int, row: c["row"] as! Int)
    }

    @Test(arguments: Fixtures.ids(placing["cases"]))
    func place(_ id: String) {
        let c = Fixtures.find(Self.placing["cases"], id)
        let expect = c["expect"] as! [String: Any]
        let at = BayBerths.place(
            Self.berth(c), hull: BayBerths.Hull(length: Self.number(c["length"]), beam: Self.number(c["beam"])),
            in: Self.floats(Self.placing["floats"]))
        #expect(abs(at.lat - Self.number(expect["lat"])) < 5e-6)
        #expect(abs(at.lon - Self.number(expect["lon"])) < 5e-6)
    }

    @Test(arguments: Fixtures.ids(clearing["cases"]))
    func clear(_ id: String) {
        let c = Fixtures.find(Self.clearing["cases"], id)
        let expect = c["expect"] as! [String: Any]
        let at = BayPilot.clear(
            lat: Self.number(c["lat"]), lon: Self.number(c["lon"]), bearing: Self.number(c["bearing"]),
            hull: BayBerths.Hull(length: Self.number(c["length"]), beam: Self.number(c["beam"])),
            of: Self.floats(c["floats"] ?? Self.clearing["floats"]))
        #expect(abs(at.lat - Self.number(expect["lat"])) < 5e-6)
        #expect(abs(at.lon - Self.number(expect["lon"])) < 5e-6)
    }

    static func fix(_ any: Any?) -> BayScene.Fix {
        let c = any as! [String: Any]
        return BayScene.Fix(lat: number(c["lat"]), lon: number(c["lon"]), bearing: number(c["bearing"]), symbol: 1)
    }

    @Test(arguments: Fixtures.ids(piloting["cases"]))
    func pilot(_ id: String) {
        let c = Fixtures.find(Self.piloting["cases"], id)
        let expect = c["expect"] as! [String: Any]
        let at = BayPilot.pilot(
            from: Self.fix(c["from"]), to: Self.fix(c["to"]), fraction: Self.number(c["fraction"]), bearing: Self.number(c["bearing"]),
            hull: BayBerths.Hull(length: Self.number(c["length"]), beam: Self.number(c["beam"])),
            among: Self.floats(c["floats"] ?? Self.piloting["floats"]))
        #expect(abs(at.lat - Self.number(expect["lat"])) < 5e-6)
        #expect(abs(at.lon - Self.number(expect["lon"])) < 5e-6)
    }

    @Test(arguments: Fixtures.ids(mooring["cases"]))
    func moor(_ id: String) {
        let c = Fixtures.find(Self.mooring["cases"], id)
        let boats = (c["boats"] as! [[String: Any]]).map { boat in
            var b = Vessel(
                id: boat["name"] as! String, name: boat["name"] as! String, lat: Self.number(boat["lat"]), lon: Self.number(boat["lon"]),
                bearing: nil, state: boat["state"] as! String, observedAt: "2026-12-20T16:29:00-08:00")
            b.at = boat["at"] as? String
            b.speedKnots = Self.number(boat["speedKnots"])
            return b
        }
        let got = BayBerths.moor(boats, held: Self.berths(c["held"]), in: Self.floats(Self.mooring["floats"]))
        #expect(got == Self.berths(c["expect"]))
    }
}

// How the scene draws a boat at its berth.
extension BayTests {
    @Test func aDockedBoatIsItsOwnSizeAtEveryZoom() {
        // Argo is 41 m long and Woodstock 13.7 m; the table is 36 km to the metre, and boats are 1.35 times that.
        for (name, at, lat, lon, metres) in [
            ("Argo", "mare-island", 38.10139, -122.26899, 41.0), ("Woodstock", "jack-london-water-shuttle", 37.79407, -122.27781, 13.7),
        ] {
            var there = boat(name, lat: lat, lon: lon, state: "docked")
            there.at = at
            var s = scene([there])
            for zoom in [1.0, 4, 24, 128, 1536] {
                s.camera.zoom = zoom
                #expect(close(s.instances()[0].scale, metres * 1.35 / 36_000))
            }
        }
    }

    @Test func thePickedBoatIsRingedAndNeighborsShrink() {
        // About 9 m apart, in open water.
        var s = scene([boat("Argo"), boat("Karl", lat: 37.89008), boat("Vela", lat: 37.7)])
        let least = 12 / s.camera.scale
        #expect(close(s.instances()[0].scale, least))
        #expect(close(s.drawn(s.boats[2]).length, 18))
        s.pick("Argo")
        let i = s.instances()
        #expect(i.map(\.model) == ["selection", "hydrus", "karl", "pyxis"])
        #expect(close(i[1].scale, least))
        #expect(close(i[0].scale, 30 / s.camera.scale / 0.056))
        // The ring goes under every boat, not only its own.
        s.pick("Vela")
        #expect(s.instances().map(\.model) == ["selection", "hydrus", "karl", "pyxis"])
    }

    @Test func aPickAtADockGoesInClose() {
        var there = boat("Argo", lat: 38.10139, lon: -122.26899, state: "docked")
        there.at = "mare-island"
        var s = scene([there])
        s.pick("Argo")
        s.focus(at: nil)
        #expect(abs(s.drawn(s.boats[0]).length - 110) < 0.01)
        // Boats side by side in open water too.
        s = scene([boat("Argo"), boat("Karl", lat: 37.89018)])
        s.pick("Argo")
        s.focus(at: nil)
        #expect(abs(s.drawn(s.boats[0]).length - 110) < 0.01)
    }

    // A link that starts the app picks its boat before the map has a size and its models.
    @Test(arguments: [true, false], [nil, 1.0]) func anEarlyPickIsFramedOnceTheMapIsReady(modelsFirst: Bool, time: Double?) {
        var there = boat("Argo", lat: 38.10139, lon: -122.26899, state: "docked")
        there.at = "mare-island"
        var s = BayScene()
        s.update(terminals: [], boats: [there], at: nil)
        s.pick("Argo")
        s.focus(at: time)
        let steps: [(inout BayScene) -> Void] = [
            { $0.use(Self.pack) },
            {
                $0.resize {
                    $0.width = 440
                    $0.height = 956
                }
            },
        ]
        for step in modelsFirst ? steps : steps.reversed() { step(&s) }
        let drawn = s.drawn(s.boats[0])
        #expect(abs(drawn.length - 110) < 0.01)
        // The middle of the hull is a little above the water.
        #expect(abs(drawn.at.x - 220) < 1 && abs(drawn.at.y - 478) < 4)
        // From here the view is the rider's: a new size leaves it alone.
        let framed = s.camera
        s.resize { $0.height = 900 }
        #expect(s.camera.zoom == framed.zoom && s.camera.target == framed.target)
    }

    @Test func aMoveBeforeTheMapIsReadyDropsAnEarlyPick() {
        var s = BayScene()
        s.update(terminals: [], boats: [boat("Argo")], at: nil)
        s.pick("Argo")
        s.focus(at: nil)
        s.reset(at: nil)
        s.use(Self.pack)
        s.resize {
            $0.width = 440
            $0.height = 956
        }
        #expect(s.camera == s.camera.home())
    }

    @Test func aBoatAtADockLiesOnTheWaterBesideItsFloat() {
        var there = boat("Intintoli", lat: 38.10139, lon: -122.26899, state: "docked")
        there.at = "mare-island"
        var s = scene([there])
        s.camera.zoom = 96
        let i = s.instances()[0]
        let float = Self.pack.docks.firstIndex { $0.at == "mare-island" }!
        let hull = Self.pack.hull(of: "Intintoli")
        let berth = BayBerths.place(BayBerths.Berth(float: float, side: -1, row: 0), hull: hull, in: Self.pack.docks)
        let at = BayPoint(lat: berth.lat, lon: berth.lon)
        #expect(close(i.position.x, at.x) && close(i.position.z, at.z))
        #expect(close(i.position.y, i.scale * 0.036))
        // Along the float's 141.6 degrees, whatever it reported.
        #expect(s.fix(there).bearing.truncatingRemainder(dividingBy: 180) == 141.6)
        // The picked one's ring still circles it on screen.
        s.pick("Intintoli")
        let ring = s.camera.project(s.instances()[0].position)
        let boat = s.camera.project(BayPoint(s.instances()[1].position.x, 0, s.instances()[1].position.z))
        #expect(close(ring.x, boat.x, 1e-6) && close(ring.y, boat.y, 1e-6))
    }

    @Test func aBoatStillComingInKeepsClearOfTheDock() {
        // Woodstock 80 m off Bohol Circle's float, then where it really docks: under the float as drawn.
        let off = boat("Woodstock", lat: 37.7931, lon: -122.2787)
        var near = boat("Woodstock", lat: 37.79208, lon: -122.27845, at: 15)
        near.speedKnots = 9
        var s = scene([off])
        s.update(terminals: [], boats: [near], at: 100)
        let float = Self.pack.docks[0]
        let hull = Self.pack.hull(of: "Woodstock")
        for t in stride(from: 100.0, through: 116, by: 0.5) {
            s.tick(t)
            let at = s.fix(near)
            let north = (at.lat - float.lat) * 3090, east = (at.lon - float.lon) * 2440
            let way = float.way * .pi / 180
            // North of the float, by half its width and half the boat's beam at least.
            #expect(-(east * cos(way) - north * sin(way)) > float.half + hull.beam * hull.length / 2)
        }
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
