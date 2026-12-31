import Foundation
import Testing

@testable import WhenBoatKit

/// The tabletop Bay's rules, with the numbers `BaySceneTest` (Android) also checks.
@Suite struct BayTests {
    /// The committed models (web/brand/bay) and their index.
    static let models = {
        var root = URL(fileURLWithPath: #filePath)
        for _ in 0..<5 { root.deleteLastPathComponent() }
        return root.appendingPathComponent("web/brand/bay")
    }()
    static let bundled = {
        let app = models.appendingPathComponent("../../../apple/WhenBoat/Resources/Bay").standardizedFileURL
        return BayStore(bundle: app, saved: app.appendingPathComponent("none")).loadBundled()!
    }()
    static let pack = BayPack.read(try! Data(contentsOf: Self.models.appendingPathComponent("bay.json")))!

    func boat(
        _ id: String, lat: Double = 37.89, lon: Double = -122.35, bearing: Double? = 0, state: String = "underway", at second: Int = 0
    ) -> Vessel {
        Vessel(
            id: id, name: id, lat: lat, lon: lon, bearing: bearing, state: state,
            observedAt: "2026-12-20T16:29:\(second < 10 ? "0" : "")\(second)-08:00")
    }

    func scene(_ boats: [Vessel] = [], terminals: [LiveTerminal] = [], width: Double = 400, height: Double = 500) -> BayScene {
        var s = BayScene(pack: Self.pack)
        s.camera.width = width
        s.camera.height = height
        s.update(terminals: terminals, boats: boats, at: nil)
        return s
    }

    func close(_ a: Double, _ b: Double, _ within: Double = 1e-9) -> Bool { abs(a - b) <= within }

    // MARK: Camera

    @Test func projectionPutsNorthUpAndEastRight() {
        let p = BayPoint(lat: 37.99, lon: -122.25)
        #expect(close(p.x, 0.244) && close(p.z, -0.309))
        var c = BayCamera()
        c.width = 400
        c.height = 500
        c.turn = 0
        #expect(c.project(BayPoint(0, 0, 0)) == (200, 250))
        #expect(c.project(p).x > 200)
        #expect(c.project(p).y < 250)
        // 0.71 × 500 / 400 is more than 0.82, so the width sets the frame.
        #expect(close(c.scale, 500 / (2 * 0.8875)))
    }

    @Test func theListAndTheStatusBarMoveTheCentre() {
        var c = BayCamera()
        c.width = 1000
        c.height = 800
        c.sidebar = 400
        c.header = 60
        let p = c.project(BayPoint(0, 0, 0))
        #expect(p == (700, 430))
        // The bars of a phone that opens sit at the side.
        c.trailing = 80
        c.footer = 40
        #expect(c.project(BayPoint(0, 0, 0)) == (660, 410))
        #expect(close(c.scale, 700 / (2 * 0.71 * 700 / 520)))
    }

    @Test func groundUndoesProject() {
        var c = BayCamera()
        c.width = 400
        c.height = 500
        c.zoom = 7
        c.turn = 0.8
        c.look(at: BayPoint(0.1, 0, -0.2))
        let g = c.ground(x: 60, y: 410)
        let p = c.project(g)
        #expect(close(p.x, 60) && close(p.y, 410))
    }

    @Test func aGestureKeepsThePlaceUnderTheFingers() {
        var c = BayCamera()
        c.width = 400
        c.height = 500
        c.zoom = 5
        let held = c.ground(x: 120, y: 200)
        c.zoom(by: 1.5, x: 120, y: 200)
        c.turn(by: 0.3, x: 120, y: 200)
        var p = c.project(held)
        #expect(close(p.x, 120, 1e-6) && close(p.y, 200, 1e-6))
        c.pan(dx: 15, dy: -25, x: 135, y: 175)
        p = c.project(held)
        #expect(close(p.x, 135, 1e-6) && close(p.y, 175, 1e-6))
    }

    @Test func aClockwiseTwistTurnsTheTableClockwise() {
        var c = BayCamera()
        c.width = 400
        c.height = 500
        c.turn = 0
        let north = BayPoint(0, 0, -0.3)
        #expect(close(c.project(north).x, 200))
        c.turn(by: 0.2, x: 200, y: 250)
        #expect(c.project(north).x > 200)
    }

    @Test func limits() {
        var c = BayCamera()
        c.width = 400
        c.height = 500
        c.zoom(by: 10_000)
        #expect(c.zoom == 1536)
        c.zoom(by: 0.00001)
        #expect(c.zoom == 0.75)
        c.tilt(by: 9)
        #expect(c.tilt == BayCamera.maxTilt)
        c.tilt(by: -9)
        #expect(c.tilt == 0)
        c.pan(dx: -100_000, dy: -100_000, x: c.centerX, y: c.centerY)
        #expect(c.target == BayPoint(0.56, 0, 0.895))
        #expect(!c.target.onTable)
    }

    @Test func theWholeBayIsFramedAroundTheTerminals() {
        for (width, height, footer) in [(393.0, 760.0, 320.0), (320, 520, 220), (834, 1100, 0)] {
            var s = BayScene(pack: Self.pack)
            s.resize {
                $0.width = width
                $0.height = height
                $0.footer = footer
            }
            #expect(s.camera.zoom > 1 && s.camera.zoom <= 1.65)
            for place in BayCamera.corners {
                let p = s.camera.project(place)
                #expect(p.x >= 27.9 && p.x <= width - 27.9)
                #expect(p.y >= 71.9 && p.y <= height - footer - 23.9)
            }
            // A hand on the map keeps the view when the viewport changes.
            s.zoom(by: 1)
            s.camera.zoom = 5
            s.resize { $0.height += 40 }
            #expect(s.camera.zoom == 5)
        }
    }

    @Test func theRiderIsCentredCloseEnoughToSeeTheStreets() {
        var s = scene()
        let me = BayPoint(lat: 37.79, lon: -122.29)
        s.focus(on: me, at: nil)
        #expect(s.camera.target == me && s.camera.zoom == 16)
        s.camera.zoom = 40
        s.focus(on: me, at: nil)
        #expect(s.camera.zoom == 40)
    }

    // MARK: Boats

    @Test func boatsOffTheTableAreLeftOut() {
        let s = scene([boat("Karl"), boat("Argo", lon: -122.6), boat("Vela", lat: 38.2)])
        #expect(s.boats.map(\.id) == ["Karl"])
    }

    @Test func aBoatGlidesToItsNextReportAndStopsThere() {
        var s = scene([boat("Karl", bearing: 350)])
        s.update(terminals: [], boats: [boat("Karl", lat: 37.892, bearing: 10, at: 15)], at: 100)
        #expect(s.moving)
        #expect(s.fix(s.boats[0]).lat == 37.89)
        s.tick(101.5)
        // It moves at a steady speed, and turns onto its new course early.
        #expect(close(s.fix(s.boats[0]).lat, 37.8902) && close(s.fix(s.boats[0]).bearing.remainder(dividingBy: 360), 0, 1e-6))
        s.tick(107.5)
        #expect(close(s.fix(s.boats[0]).lat, 37.891) && close(s.fix(s.boats[0]).bearing, 10, 1e-6))
        s.tick(115)
        #expect(!s.moving)
        #expect(s.fix(s.boats[0]) == BayScene.Fix(lat: 37.892, lon: -122.35, bearing: 10))
        s.tick(120)
        #expect(s.fix(s.boats[0]).lat == 37.892)
    }

    @Test func aNewReportDuringAGlideGoesOnFromWhereTheBoatIsDrawn() {
        var s = scene([boat("Karl"), boat("Vela", lat: 37.8)])
        s.update(terminals: [], boats: [boat("Karl", lat: 37.892, at: 15), boat("Vela", lat: 37.802, at: 15)], at: 100)
        s.tick(107.5)
        // Karl has a newer report; Vela has not, and finishes its glide.
        s.update(terminals: [], boats: [boat("Karl", lat: 37.894, at: 25), boat("Vela", lat: 37.802, at: 15)], at: 107.5)
        #expect(close(s.fix(s.boats[0]).lat, 37.891) && close(s.fix(s.boats[1]).lat, 37.801))
        s.tick(115)
        #expect(s.moving && s.fix(s.boats[1]).lat == 37.802)
        s.tick(122.5)
        #expect(!s.moving && s.fix(s.boats[0]).lat == 37.894)
    }

    @Test func onlyAShortStepGlides() {
        let from = boat("Karl")
        #expect(BayScene.glides(from: from, to: boat("Karl", lat: 37.892, at: 15)))
        // The same report again, a drift at the dock, a jump and a gap over a minute.
        #expect(!BayScene.glides(from: from, to: boat("Karl", lat: 37.892)))
        #expect(!BayScene.glides(from: from, to: boat("Karl", lat: 37.89001, at: 15)))
        #expect(!BayScene.glides(from: from, to: boat("Karl", lat: 37.91, at: 15)))
        var late = boat("Karl", lat: 37.892)
        late.observedAt = "2026-12-20T16:30:01-08:00"
        #expect(!BayScene.glides(from: from, to: late))
        #expect(!BayScene.glides(from: boat("Karl", state: "docked"), to: boat("Karl", lat: 37.892, state: "docked", at: 15)))
    }

    @Test func withoutMotionOrAfterAPauseABoatIsPlacedAtOnce() {
        let next = [boat("Karl", lat: 37.892, at: 15)]
        var still = scene([boat("Karl")])
        still.update(terminals: [], boats: next, at: nil)
        #expect(!still.moving && still.fix(still.boats[0]).lat == 37.892)
        var back = scene([boat("Karl")])
        back.pause()
        back.update(terminals: [], boats: next, at: 100)
        #expect(!back.moving && back.fix(back.boats[0]).lat == 37.892)
    }

    @Test func aDockedBoatLiesTheSameWayWhicheverLoadsFirst() {
        var there = boat("Woodstock", lat: 37.79377, lon: -122.27797, bearing: nil, state: "docked")
        there.at = "jack-london-water-shuttle"
        var late = BayScene()
        late.camera = scene().camera
        late.update(terminals: [], boats: [there], at: nil)
        late.use(Self.pack)
        #expect(late.instances() == scene([there]).instances())
    }

    @Test func aBoatUnderwayKeepsTheWayItMovedWhenTheModelsLoad() {
        let from = boat("Karl", bearing: nil)
        let to = boat("Karl", lat: 37.892, bearing: nil, at: 15)
        var late = BayScene()
        late.camera = scene().camera
        late.update(terminals: [], boats: [from], at: nil)
        late.update(terminals: [], boats: [to], at: nil)
        late.use(Self.pack)
        var early = scene([from])
        early.update(terminals: [], boats: [to], at: nil)
        #expect(late.instances() == early.instances() && late.instances() != scene([to]).instances())
    }

    @Test func turningMotionOffStopsWhatIsMoving() {
        var s = scene([boat("Karl")])
        s.pick("Karl")
        s.update(terminals: [], boats: [boat("Karl", lat: 37.892, at: 15)], at: 100)
        s.focus(at: 100)
        s.tick(100.3)
        s.calm(camera: false)
        #expect(s.fix(s.boats[0]).lat == 37.892)
        #expect(s.moving && s.camera.zoom < 24)
        s.calm(camera: true)
        #expect(!s.moving && abs(s.drawn(s.boats[0]).length - 64) < 0.01)
        #expect(s.camera.target == BayPoint(lat: 37.892, lon: -122.35))
    }

    @Test func aBoatPointsWhereItGoes() {
        var s = scene([boat("Argo", bearing: 90), boat("Karl", bearing: nil)])
        let i = s.instances()
        #expect(i.map(\.model) == ["hydrus", "karl"])
        #expect(close(i[0].turn, -Double.pi / 2))
        // With no course and no berth near, east; spinning the map never turns a boat.
        #expect(close(i[1].turn, -Double.pi / 2))
        s.camera.turn += 1
        #expect(s.instances().map(\.turn) == i.map(\.turn))
    }

    @Test func aBoatWithNoBearingLiesAlongItsBerthOrTheWayItMoved() {
        let docks = [LiveTerminal(id: "oakland", shortName: "Oakland", lat: 37.795, lon: -122.28)]
        func course(_ b: Vessel, last: Vessel? = nil, held: Double? = nil) -> Double {
            BayCourse.of(b, last: last, held: held, terminals: docks, berths: Self.pack.headings)
        }
        var docked = boat("Karl", bearing: nil, state: "docked")
        docked.at = "oakland"
        #expect(course(docked) == 26)
        // It turns as little as it can from the way it came in.
        #expect(course(docked, held: 100) == 26)
        #expect(course(docked, held: 200) == 206)
        // A report's bearing doesn't turn a docked boat.
        docked.bearing = 300
        #expect(course(docked) == 26)
        // Under way with no bearing: east, by the last two reports; then held while it is still.
        let last = boat("Karl", lon: -122.351, bearing: nil)
        #expect(close(course(boat("Karl", bearing: nil, at: 15), last: last, held: 26), 90))
        #expect(course(boat("Karl", bearing: nil, at: 15), last: boat("Karl"), held: 26) == 26)
        // Stopped by a dock it isn't reported at.
        #expect(course(boat("Karl", lat: 37.796, lon: -122.28, bearing: nil, state: "stopped")) == 26)
    }

    @Test func aBoatInOpenWaterIsBigEnoughToSeeAndItsOwnSizeCloseIn() {
        var s = scene([boat("Argo", lat: 37.79306, lon: -122.27809)])
        let alameda = BayPoint(lat: 37.79195, lon: -122.27845)
        let oakland = BayPoint(lat: 37.79417, lon: -122.27773)
        let channel = hypot(alameda.x - oakland.x, alameda.z - oakland.z)
        for zoom in [10.0, 16, 24, 48, 128, 1536] {
            s.camera.zoom = zoom
            #expect(s.instances()[0].scale < channel)
        }
        #expect(close(s.instances()[0].scale, 41 * 1.35 / 36_000))
        s.camera.look(at: BayPoint(lat: 37.79306, lon: -122.27809))
        for zoom in [1.0, 4, 8, 12] {
            s.camera.zoom = zoom
            #expect(close(s.drawn(s.boats[0]).length, 18))
        }
    }

    @Test func aTapFindsTheNearestBoatWithinAFingertip() {
        let s = scene([boat("Argo"), boat("Vela", lat: 37.7)])
        let p = s.camera.project(BayPoint(lat: 37.89, lon: -122.35))
        #expect(s.boat(x: p.x + 15, y: p.y) == "Argo")
        #expect(s.boat(x: p.x + 40, y: p.y) == nil)
    }

    @Test func aPickZoomsInFromTheWholeBayAndKeepsACloserZoom() {
        var s = scene([boat("Argo", lat: 37.8, lon: -122.3)])
        s.pick("Argo")
        s.focus(at: nil)
        #expect(s.camera.zoom > 24 && abs(s.drawn(s.boats[0]).length - 64) < 0.01)
        #expect(s.camera.target == BayPoint(lat: 37.8, lon: -122.3))
        s.camera.zoom = 26
        s.focus(at: nil)
        #expect(s.camera.zoom == 26)
        s.reset(at: 5)
        s.tick(5.3)
        #expect(s.moving && s.camera.zoom < 26)
        s.tick(6.2)
        #expect(!s.moving && s.camera == s.camera.home() && s.camera.width == 400)
    }

    @Test func theEstuaryOpensOnBothDocksAndGoesBackToThem() {
        let docks = [
            LiveTerminal(id: "alameda-bohol-circle", shortName: "Alameda", lat: 37.79195, lon: -122.27845),
            LiveTerminal(id: "jack-london-water-shuttle", shortName: "Jack London Square", lat: 37.79417, lon: -122.27773),
        ]
        var s = BayScene(home: .estuary, pack: Self.pack)
        s.camera.width = 400
        s.camera.height = 500
        s.update(terminals: docks, boats: [boat("Woodstock", lat: 37.792, lon: -122.27846)], at: nil)
        let opening = s.camera
        for d in docks {
            let p = s.camera.project(BayPoint(lat: d.lat, lon: d.lon))
            #expect(abs(p.x - 200) < 60 && abs(p.y - 250) < 60)
        }
        #expect(labels(s).map(\.text) == ["Alameda", "Jack London Square"])
        // A pick there centres the boat and keeps the zoom.
        s.pick("Woodstock")
        s.focus(at: nil)
        #expect(s.camera.zoom == opening.zoom && s.camera.target != opening.target)
        s.camera.zoom = 1
        #expect(labels(s).contains { $0.text == "Alameda" || $0.text == "Jack London Square" })
        s.reset(at: nil)
        #expect(s.camera == opening)
    }

    @Test func detailsAppearOnTheWayIn() {
        var s = scene()
        #expect(["bay", "blocks", "buildings", "trees"].filter(s.shows(land:)) == ["bay"])
        s.camera.zoom = 5
        #expect(["bay", "blocks", "buildings", "trees"].filter(s.shows(land:)) == ["bay", "blocks", "buildings"])
    }

    // MARK: Names

    private let terminals = [
        LiveTerminal(id: "sf-ferry-building", shortName: "San Francisco", lat: 37.7955, lon: -122.3917),
        LiveTerminal(id: "vallejo", shortName: "Vallejo", lat: 38.1, lon: -122.2625),
        LiveTerminal(id: "oakland", shortName: "Oakland", lat: 37.7949, lon: -122.2797),
        LiveTerminal(id: "richmond", shortName: "Richmond", lat: 37.9095, lon: -122.3594),
        LiveTerminal(id: "main-street-alameda", shortName: "Main Street Alameda", lat: 37.7905, lon: -122.2945),
    ]
    private let events = ["oracle-park": "Oracle Park", "pier-48": "Pier 48"]

    private func labels(_ s: BayScene, controls: [BayRect] = []) -> [BayLabel] {
        s.labels(events: events, controls: controls) { Double($0.count) * 6 }
    }

    @Test func theWholeBayNamesFourPlaces() {
        let l = labels(scene(terminals: terminals))
        #expect(l.map(\.text) == ["San Francisco", "Vallejo", "Oakland", "Richmond"])
        for (i, a) in l.enumerated() {
            #expect(a.rect.x > 0 && a.rect.maxX < 400)
            #expect(!l[(i + 1)...].contains { $0.rect.overlaps(a.rect) })
        }
    }

    @Test func aPickedBoatsStopsComeFirstAndNamesStayOffTheControls() {
        var karl = boat("Karl", lat: 37.793, lon: -122.285)
        karl.trip = VesselTrip(from: "main-street-alameda", to: "oakland")
        var s = scene([karl], terminals: terminals)
        s.pick("Karl")
        s.focus(at: nil)
        // From here both docks are in view.
        s.camera.zoom = 24
        let l = labels(s)
        #expect(l.filter { $0.kind == .stop }.map(\.text) == ["Oakland", "Main Street Alameda"])
        #expect(l.last?.kind == .boat && l.last?.text == "Karl")
        let all = BayRect(x: 0, y: 0, width: 400, height: 500)
        #expect(labels(s, controls: [all]).isEmpty)
        s.camera.trailing = 90
        s.camera.footer = 60
        s.focus(at: nil)
        #expect(labels(s).allSatisfy { $0.rect.maxX <= 310 && $0.rect.maxY <= 440 })
    }

    @Test func aNamesLineStartsClearOfABoatOverItsPlace() throws {
        // The boat lies off its dock, towards the name.
        var s = scene([boat("Karl", lat: 37.7952, lon: -122.2797)], terminals: terminals)
        s.camera.look(at: BayPoint(lat: 37.7949, lon: -122.2797))
        s.camera.zoom = 16
        let karl = try #require(s.instances().first)
        let c = s.camera.project(karl.position)
        let radius = max(10, karl.scale * 0.5 * s.camera.scale) + 3
        let line = try #require(labels(s).first { $0.text == "Oakland" }?.line)
        #expect(abs(hypot(line[0] - c.x, line[1] - c.y) - radius) < 1e-6)
    }

    private func callouts(_ s: BayScene, controls: [BayRect] = []) -> [BayCallout] {
        s.callouts(around: labels(s, controls: controls), controls: controls) { Double($0.count) * 6 }
    }

    @Test func smallBoatsHaveCalloutsAndThoseAtOneDockShareACount() {
        var argo = boat("Argo", lat: 38.10139, lon: -122.26899, state: "docked")
        argo.at = "mare-island"
        var lyra = argo
        lyra.id = "Lyra"
        lyra.name = "Lyra"
        var s = scene([argo, boat("Karl", lat: 37.85, lon: -122.40), lyra], terminals: terminals)
        let c = callouts(s)
        #expect(c.map(\.text) == ["Karl", "2"])
        #expect(c.map(\.boats) == [["Karl"], ["Argo", "Lyra"]])
        #expect(c.map(\.dot) == [false, true])
        let rects = c.compactMap(\.rect)
        #expect(rects.count == 2)
        #expect(!labels(s).contains { l in rects.contains { $0.overlaps(l.rect) } })
        // With no room for words, only the dot is left.
        #expect(callouts(s, controls: [BayRect(x: 0, y: 0, width: 400, height: 500)]).allSatisfy { $0.rect == nil })
        // The count goes in on its boats, where each has its own size and needs no callout.
        s.focus(on: ["Argo", "Lyra"], at: nil)
        #expect(s.camera.zoom == 48)
        s.pick("Karl")
        s.camera.zoom = 1
        #expect(callouts(s).map(\.text) == ["2"])
        // Two stopped by neighboring docks, with no terminal reported, don't share one.
        s = scene([
            boat("Argo", lat: 37.792309, lon: -122.278663, state: "stopped"),
            boat("Lyra", lat: 37.793768, lon: -122.277968, state: "stopped"),
        ])
        #expect(callouts(s).allSatisfy { $0.boats.count == 1 } && callouts(s).count == 2)
    }

    @Test func eventLandingsAreNamedCloseInUnlessTheFeedHasThem() {
        var s = scene(terminals: terminals)
        s.camera.look(at: BayPoint(lat: 37.777, lon: -122.3866))
        s.camera.zoom = 8
        #expect(!labels(s).contains { $0.kind == .event })
        s.camera.zoom = 16
        #expect(labels(s).filter { $0.kind == .event }.map(\.text) == ["Oracle Park", "Pier 48"])
        s.update(terminals: [LiveTerminal(id: "pier-48", shortName: "Pier 48 Ferry", lat: 37.7751, lon: -122.3865)], boats: [], at: nil)
        #expect(labels(s).map(\.text) == ["Pier 48 Ferry", "Oracle Park"])
    }
}

// The model files.
extension BayTests {
    @Test func everyModelReads() throws {
        let models = Self.bundled
        let city = try #require(models.pack.city)
        #expect(Set(models.land.map { $0.name.prefix { $0 != " " } }) == ["bay", "blocks", "buildings", "trees", "bridge"])
        let whole = Set(models.land.map(\.name)).intersection(["bay", "blocks", "buildings", "trees", "bridge"])
        #expect(whole.count == 5 && models.land.count == city.land.count && models.ground != nil)
        let block = city.blocks[0]
        let pieces = [BayCity.Piece(file: block.file, part: 0), .init(file: block.file, part: block.tiles[0].far)]
        let read = try (pieces + city.bridge.indices.map { .init(file: BayCity.bridge, part: $0) }).map { try #require(models.piece($0)) }
        #expect(read[0].indices.count == block.triangles * 3 && read[1].indices.count == block.tiles[0].triangles[0] * 3)
        // Normals and colors are packed. They come back as unit vectors and fractions.
        for part in models.land + read {
            for i in stride(from: 0, to: part.vertices.count, by: BayMesh.floatsPerVertex) {
                let normal = part.vertices[i + 3..<i + 6]
                let length: Float = normal.reduce(0) { $0 + $1 * $1 }
                guard abs(length - 1) < 0.05, part.vertices[i + 6..<i + 9].allSatisfy({ $0 >= 0 && $0 <= 1 }) else {
                    Issue.record("\(part.name) has a bad vertex")
                    break
                }
            }
        }
        for hull in [
            "breeze", "delnorte", "dorado", "ferry", "gemini", "hydrus", "intintoli", "karl",
            "mendocino", "napa", "peralta", "pyxis", "spaulding", "woodstock", "selection",
        ] {
            let mesh = try #require(BayMesh.read(Data(contentsOf: Self.models.appendingPathComponent("\(hull).glb"))))
            #expect(mesh.map(\.name) == [hull])
        }
    }

    @Test func aDamagedModelIsRefused() throws {
        let good = try Data(contentsOf: Self.models.appendingPathComponent("selection.glb"))
        #expect(BayMesh.read(Data()) == nil)
        #expect(BayMesh.read(good.prefix(good.count / 2)) == nil)
        #expect(BayMesh.read(Data(repeating: 7, count: 200)) == nil)
        // Counts and offsets past the file, up to the largest an integer holds.
        let text = String(decoding: good, as: Unicode.ASCII.self)
        for (field, digits) in [("\"count\":", 960), ("\"byteOffset\":", 11520)] {
            let old = "\(field)\(digits)"
            #expect(text.contains(old))
            var file = good
            let big = Data("\(field)9223372036854775807".utf8)
            let at = try #require(file.range(of: Data(old.utf8)))
            file.replaceSubrange(at, with: big)
            let grown = UInt32(big.count - old.utf8.count)
            for i in [8, 12] {
                let n = file[i..<i + 4].enumerated().reduce(UInt32(0)) { $0 | UInt32($1.element) << (8 * UInt32($1.offset)) } + grown
                file.replaceSubrange(i..<i + 4, with: (0..<4).map { UInt8(truncatingIfNeeded: n >> (8 * UInt32($0))) })
            }
            #expect(BayMesh.read(file) == nil)
        }
    }
}

// Where the map opens with the rider on it.
extension BayTests {
    @Test func theMapOpensOnTheRiderAndTheirDock() {
        var s = scene(terminals: terminals)
        let whole = s.camera.home()
        let me = BayPoint(lat: 37.8044, lon: -122.2712)
        let oakland = LiveOpening(docks: ["oakland"], lat: 37.7949, lon: -122.2797, reachKm: 2)
        s.open(oakland, me: me, at: nil)
        #expect(s.camera.zoom > 1.65 && s.camera.zoom <= 16)
        for place in [me, BayPoint(lat: 37.7949, lon: -122.2797)] {
            let p = s.camera.project(place)
            // Clear of the zoom buttons on the right.
            #expect(p.x >= 27.9 && p.x <= 320.1 && p.y >= 71.9 && p.y <= 476.1)
        }
        // At the dock itself, no closer than the streets around it.
        s.open(oakland, me: BayPoint(lat: 37.7949, lon: -122.2797), at: nil)
        #expect(s.camera.zoom == 16)
        // With the rider too far from every dock, or off the table, the whole bay.
        s.open(nil, me: me, at: nil)
        #expect(s.camera == whole)
        s.open(oakland, me: BayPoint(lat: 37.3, lon: -121.9), at: nil)
        #expect(s.camera == whole)
        // It is framed again in a new viewport, and the tab's close drops it.
        s.open(oakland, me: me, at: nil)
        s.resize { $0.height = 700 }
        #expect(s.camera.zoom > 1.65)
        s.me = me
        s.leave(closed: true)
        #expect(s.me == nil && s.camera.zoom <= 1.65)
    }

    @Test func theOpeningNeverTakesTheMapFromTheRider() {
        var s = scene([boat("Argo", lat: 37.8, lon: -122.3)], terminals: terminals)
        let me = BayPoint(lat: 37.8044, lon: -122.2712)
        let oakland = LiveOpening(docks: ["oakland"], lat: 37.7949, lon: -122.2797, reachKm: 2)
        s.open(oakland, me: me, at: nil)
        // A pick zooms in as from the whole bay.
        s.pick("Argo")
        s.focus(at: nil)
        #expect(s.camera.zoom > 24)
        s.drag(dx: 5, dy: 0)
        let held = s.camera
        s.open(oakland, me: me, at: nil)
        #expect(s.camera == held)
        // `Whole bay` stays until the tab opens again.
        s.reset(at: nil)
        s.open(oakland, me: me, at: nil)
        #expect(s.camera == s.camera.home())
        s.leave(closed: false)
        s.open(oakland, me: me, at: nil)
        #expect(s.camera == s.camera.home())
        s.leave(closed: true)
        s.open(oakland, me: me, at: nil)
        #expect(s.camera != s.camera.home())
    }

    @Test func aMapTheRiderMovedOpensNearThemOnTheNextVisit() {
        let me = BayPoint(lat: 37.8044, lon: -122.2712)
        let oakland = LiveOpening(docks: ["oakland"], lat: 37.7949, lon: -122.2797, reachKm: 2)
        let moves: [(inout BayScene) -> Void] = [
            { $0.drag(dx: 0, dy: 0) }, { $0.focus(on: me, at: nil) },
            {
                $0.pick("Argo")
                $0.focus(at: nil)
            },
        ]
        for theirs in moves {
            var s = scene([boat("Argo", lat: 37.8, lon: -122.3)], terminals: terminals)
            s.open(oakland, me: me, at: nil)
            let near = s.camera
            theirs(&s)
            let held = s.camera
            // Location off and on again in one visit.
            s.leave(closed: false)
            s.open(oakland, me: me, at: nil)
            #expect(s.camera == held)
            // Too far from every dock on the next visit: their view stays.
            s.leave(closed: true)
            s.open(nil, me: me, at: nil)
            #expect(s.camera == held)
            s.open(oakland, me: me, at: nil)
            #expect(s.camera == near)
        }
    }
}
