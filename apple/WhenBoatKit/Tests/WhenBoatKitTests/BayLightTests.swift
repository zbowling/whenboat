import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live-map/sun.json: where the sun stands over the Bay.

@Suite struct BayLightTests {
    nonisolated(unsafe) static let doc = Fixtures.json("live-map/sun.json")

    @Test(arguments: Fixtures.ids(doc["cases"]))
    func sun(_ id: String) throws {
        let c = Fixtures.find(Self.doc["cases"], id)
        let at = try #require(WBTime.parse(c["at"] as! String))
        let sun = BayLight.sun(at: at)
        if let height = c["height"] as? NSNumber { #expect(abs(sun.height - height.doubleValue) < 0.25) }
        if let way = c["way"] as? NSNumber { #expect(abs(sun.way - way.doubleValue) < 2) }
    }

    @Test func aPickedLightStaysAtAnyHour() throws {
        let lights = try #require(Self.doc["lights"] as? [[String: Any]])
        #expect(MapLight.allCases.map(\.rawValue) == ["hour"] + lights.compactMap { $0["id"] as? String })
        for hour in [0.0, 9, 20] {
            let at = Date(timeIntervalSince1970: 1_798_243_200 + hour * 3600)
            for light in lights {
                let sun = try #require(MapLight(rawValue: light["id"] as! String)).sun(at: at)
                #expect(sun.height == (light["height"] as! NSNumber).doubleValue)
                #expect(sun.way == (light["way"] as! NSNumber).doubleValue)
            }
            #expect(MapLight.hour.sun(at: at) == BayLight.sun(at: at))
        }
    }

    @Test func aLightThisBuildDoesNotKnowIsDaylight() throws {
        var settings = UserSettings()
        settings.mapLight = .dusk
        let stored = try #require(String(bytes: JSONEncoder().encode(settings), encoding: .utf8))
        let read = { try JSONDecoder().decode(UserSettings.self, from: Data(($0 as String).utf8)).mapLight }
        #expect(try read(stored) == .dusk)
        #expect(try read(stored.replacingOccurrences(of: "\"dusk\"", with: "\"eclipse\"")) == .day)
        // What a build before 1.4 stored for a rider who never chose.
        #expect(try read(#"{"mapLight":"auto"}"#) == .day)
        #expect(try read(#"{"mapLight":"hour"}"#) == .hour)
        #expect(try read("{}") == .day)
    }

    @Test func aHighSunHasTheLastStepsLightAndNightTheFirsts() throws {
        let steps = BayTests.pack.light
        let last = try #require(steps.last)
        let noon = BayLight(at: try #require(WBTime.parse("2026-06-21T20:11:00Z")), steps: steps)
        let night = BayLight(at: try #require(WBTime.parse("2026-12-26T08:00:00Z")), steps: steps)
        #expect(noon.high == BayLight.color(last.high) && noon.lamps == 0)
        #expect(night.high == BayLight.color(steps[0].high) && night.lamps == 1)
        #expect(noon.toward.y > 0.3 && night.toward.y > 0.3)
    }

    @Test func aPackWithNoStepsIsLitAsByDay() {
        let light = BayLight(at: Date(timeIntervalSince1970: 0), steps: [])
        #expect(light.lamps == 0 && light.key.x > 1)
    }

    @Test func theLampsOfAModel() {
        let bay = BayTests.pack.lights(of: "bay")
        #expect(bay.count > 8 && bay.count.isMultiple(of: 8))
        #expect(stride(from: 0, to: bay.count, by: 8).allSatisfy { abs(bay[$0]) < 0.6 && bay[$0 + 1] >= 0 && bay[$0 + 7] > 0 })
        #expect(BayTests.pack.lights(of: "selection").isEmpty)
    }
}
