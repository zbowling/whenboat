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

    @Test func theWavesAreLevelOnAverageAndNoneIsCutOff() {
        let tile = BayWaves.tile()
        for side in 0...1 {
            let slopes = stride(from: side, to: tile.count, by: 4).map { Int(tile[$0]) }
            #expect(slopes.allSatisfy { $0 > 0 && $0 < 255 })
            #expect(abs(Double(slopes.reduce(0, +)) / Double(slopes.count) / 255 - 0.5) < 0.005)
        }
    }
}
