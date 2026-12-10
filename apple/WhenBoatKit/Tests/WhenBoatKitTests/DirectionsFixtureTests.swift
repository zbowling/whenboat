import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/directions/cases.json: directions to the terminal
// (docs/design/directions.md). `web` is the web board's and isn't run here.
// The Swift engine never formats numbers through a locale, so a case's
// `locale` needs no setup.

@Suite("Directions")
struct DirectionsFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("directions/cases.json")
    static func section(_ name: String) -> [String: Any] { doc[name] as! [String: Any] }
    static func group(_ name: String) -> Any? { section(name)["cases"] }

    static func points(_ any: Any?) -> [[Int]] {
        ((any as? [[NSNumber]]) ?? []).map { $0.map(\.intValue) }
    }

    static func layers(_ any: Any?) -> DirectionsLayers? {
        guard let l = any as? [String: Any] else { return nil }
        return DirectionsLayers(walk: points(l["walk"]), drive: points(l["drive"]), bike: points(l["bike"]))
    }

    static func point(_ any: Any?) -> DirectionsPoint? {
        guard let p = any as? [NSNumber], p.count == 2 else { return nil }
        return DirectionsPoint(latE6: p[0].intValue, lonE6: p[1].intValue)
    }

    static func apps(_ any: Any?) -> [DirectionsApp]? {
        (any as? [String]).map { $0.map { DirectionsApp(rawValue: $0)! } }
    }

    @Test(arguments: Fixtures.ids(group("points")))
    func point(_ id: String) {
        let c = Fixtures.find(Self.group("points"), id)
        #expect(Directions.point(Self.layers(c["layers"]), gettingThere: c["gettingThere"] as! String) == Self.point(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("coordinates")))
    func coordinate(_ id: String) {
        let c = Fixtures.find(Self.group("coordinates"), id)
        let got = Directions.coordinate(latE6: (c["latE6"] as! NSNumber).intValue, lonE6: (c["lonE6"] as! NSNumber).intValue)
        #expect(got == c["expect"] as! String)
    }

    @Test(arguments: Fixtures.ids(group("links")))
    func link(_ id: String) throws {
        let c = Fixtures.find(Self.group("links"), id)
        let app = try #require(DirectionsApp(rawValue: c["app"] as! String))
        let point = try #require(Self.point(c["point"]))
        let got = Directions.link(app: app, gettingThere: c["gettingThere"] as! String, point: point, name: c["name"] as! String)
        guard let e = c["expect"] as? [String: Any] else {
            #expect(got == nil)
            return
        }
        let link = try #require(got)
        #expect(link.app.rawValue == e["app"] as! String)
        #expect(link.mode?.rawValue == e["mode"] as? String)
        #expect(link.coordinate == e["coordinate"] as! String)
        #expect(link.url == e["url"] as? String)
        #expect(link.name == e["name"] as? String)
        #expect(link.point == point)
    }

    @Test(arguments: Fixtures.ids(section("choices")["tap"]))
    func tap(_ id: String) {
        let c = Fixtures.find(Self.section("choices")["tap"], id)
        let way = c["gettingThere"] as! String
        let google = c["googleMaps"] as! Bool
        let waze = c["waze"] as! Bool
        let e = c["expect"] as! [String: Any]
        #expect(Directions.choices(gettingThere: way, googleMaps: google, waze: waze) == Self.apps(e["choices"]))
        let tap = e["tap"] as! [String: Any]
        let want: DirectionsTap =
            if let open = tap["open"] as? String { .open(DirectionsApp(rawValue: open)!) } else { .ask(Self.apps(tap["ask"])!) }
        #expect(Directions.tap(saved: c["saved"] as? String, gettingThere: way, googleMaps: google, waze: waze) == want)
    }

    @Test(arguments: Fixtures.ids(section("choices")["settings"]))
    func settings(_ id: String) {
        let c = Fixtures.find(Self.section("choices")["settings"], id)
        let got = Directions.settingsChoices(googleMaps: c["googleMaps"] as! Bool, waze: c["waze"] as! Bool)
        #expect(got == Self.apps(c["expect"]))
    }

    @Test(arguments: Fixtures.ids(group("hidden")))
    func hidden(_ id: String) {
        let c = Fixtures.find(Self.group("hidden"), id)
        let got = Directions.hidden(
            gettingThere: c["gettingThere"] as! String, location: YouLocation(rawValue: c["location"] as! String)!,
            hereBand: c["hereBand"] as! Bool)
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("words")))
    func words(_ id: String) {
        let c = Fixtures.find(Self.group("words"), id)
        let app = (c["app"] as? String).flatMap(DirectionsApp.init(rawValue:))
        let got = Directions.words(terminal: c["terminal"] as! String, app: app, lang: c["lang"] as! String)
        let e = c["expect"] as! [String: String]
        #expect(got.label == e["label"])
        #expect(got.hint == e["hint"])
    }

    @Test func everyGroupHasCases() {
        for name in ["points", "coordinates", "links", "words", "hidden"] { #expect(!Fixtures.ids(Self.group(name)).isEmpty) }
        #expect(Fixtures.ids(Self.section("choices")["tap"]).count >= 10)
    }
}
