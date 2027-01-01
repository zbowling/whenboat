import Foundation
import Testing

@testable import WhenBoatKit

// The terminal picker's rules (docs/flows/terminal-picker.md), against service/fixtures/picker/cases.json.
@Suite("Terminal picker")
struct TerminalPickerTests {
    nonisolated(unsafe) static let doc = Fixtures.json("picker/cases.json")
    nonisolated(unsafe) static let drawing = doc["dots"] as! [String: Any]
    nonisolated(unsafe) static let naming = doc["labels"] as! [String: Any]

    private func number(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }

    @Test func theNumbersAndAreasAreTheFixtures() throws {
        let config = try #require(Self.doc["config"] as? [String: Any])
        #expect(number(config["namesAtMost"]) == Double(TerminalPicker.namesAtMost))
        #expect(number(config["apart"]) == TerminalPicker.apart)
        #expect(TerminalPicker.lanes == config["lanes"] as? [String: [[Double]]])
        #expect(TerminalPicker.southLane == config["south"] as? [[Double]])
        #expect(TerminalPicker.city == config["city"] as? [String])
        let areas = try #require(config["areas"] as? [String: [String]])
        for area in PickerArea.allCases { #expect(area.terminals == areas[area.rawValue] ?? [], "\(area)") }
    }

    @Test(arguments: Fixtures.ids(doc["sections"]))
    func sections(_ id: String) throws {
        let c = Fixtures.find(Self.doc["sections"], id)
        let want = try #require(c["sections"] as? [[Any]]).map {
            PickerSection(try #require(PickerArea(rawValue: $0[0] as! String)), $0[1] as! [String])
        }
        #expect(TerminalPicker.sections(c["ids"] as! [String], near: c["near"] as! [String]) == want)
    }

    @Test(arguments: Fixtures.ids(doc["goes"]))
    func goes(_ id: String) {
        let c = Fixtures.find(Self.doc["goes"], id)
        #expect(TerminalPicker.goes(c["lang"] as! String, c["names"] as! [String]) == c["text"] as? String)
    }

    @Test(arguments: Fixtures.ids(doc["opening"]))
    func opening(_ id: String) {
        let c = Fixtures.find(Self.doc["opening"], id)
        let ids = TerminalPicker.opening(
            near: c["near"] as! [String], from: c["from"] as? String, destinations: c["destinations"] as! [String],
            all: c["all"] as! [String])
        #expect(ids == c["ids"] as? [String])
    }

    @Test(arguments: Fixtures.ids(doc["lane"]))
    func lane(_ id: String) {
        let c = Fixtures.find(Self.doc["lane"], id)
        #expect(TerminalPicker.lane(from: c["from"] as! String, to: c["to"] as! String) == c["bends"] as? [[Double]])
    }

    @Test(arguments: Fixtures.ids(doc["groups"]))
    func groups(_ id: String) {
        let c = Fixtures.find(Self.doc["groups"], id)
        let points = (c["points"] as! [[Any]]).map { TerminalPicker.Point($0[0] as! String, x: number($0[1]), y: number($0[2])) }
        let want = (c["groups"] as! [[String: Any]]).map {
            TerminalPicker.Group(ids: $0["ids"] as! [String], x: number($0["x"]), y: number($0["y"]))
        }
        #expect(TerminalPicker.groups(points) == want)
    }

    @Test(arguments: Fixtures.ids(drawing["cases"]))
    func dots(_ id: String) {
        let c = Fixtures.find(Self.drawing["cases"], id)
        let dots = (c["dots"] as! [[String: Any]]).map {
            TerminalDot(
                id: $0["id"] as! String, lat: number($0["y"]), lon: number($0["x"]), short: $0["short"] as! String,
                reached: $0["reached"] as! Bool)
        }
        let wide = number(Self.drawing["charWidth"])
        let space = TerminalMapSpace(
            width: number(Self.drawing["width"]), height: number(Self.drawing["height"]), at: { lat, lon in (lon, lat) },
            textWidth: { Double($0.count) * wide }, textHeight: number(Self.drawing["textHeight"]))
        let content = TerminalMapContent(dots: dots, selected: c["selected"] as? String, from: c["from"] as? String)
        let you = (c["you"] as? [Any]).map { (lat: number($0[1]), lon: number($0[0])) }
        let drawn = TerminalMapLayout(lang: "en", content: content, space: space).drawn(rider: you)
        let want = c["drawn"] as! [[String: Any]]
        #expect(drawn.map(\.ids) == want.map { $0["ids"] as! [String] })
        #expect(drawn.map(\.many) == want.map { $0["many"] as! Bool })
        #expect(drawn.map(\.open) == want.map { $0["open"] as! Bool })
        #expect(drawn.map(\.name) == want.map { $0["name"] as! String })
        #expect(drawn.map { $0.side?.rawValue } == want.map { $0["side"] as? String })
    }

    @Test(arguments: Fixtures.ids(naming["cases"]))
    func labels(_ id: String) {
        let c = Fixtures.find(Self.naming["cases"], id)
        let marks = (c["marks"] as! [[String: Any]]).map {
            TerminalPicker.Mark(x: number($0["x"]), y: number($0["y"]), w: number($0["w"]), h: number($0["h"]))
        }
        let canvas = TerminalPicker.Canvas(
            dot: number(Self.naming["dot"]), gap: number(Self.naming["gap"]), width: number(Self.naming["width"]),
            height: number(Self.naming["height"]))
        #expect(TerminalPicker.labels(marks, on: canvas).map { $0?.rawValue } == (c["sides"] as! [Any]).map { $0 as? String })
    }
}
