import Foundation
import Testing

@testable import WhenBoatKit

// The rider's choice to help improve WhenBoat (docs/flows/sharing.md), against service/fixtures/sharing/cases.json.
@Suite("Sharing choice")
struct SharingRuleTests {
    nonisolated(unsafe) static let doc = Fixtures.json("sharing/cases.json")

    private func state(_ any: Any?) throws -> SharingChoice {
        let object = try #require(any as? [String: Any])
        let data = try JSONSerialization.data(withJSONObject: object)
        return try JSONDecoder().decode(SharingChoice.self, from: data)
    }

    private func group(_ any: Any?) throws -> AgeGroup {
        let name = try #require(any as? String)
        return try #require(AgeGroup(rawValue: name))
    }

    private func action(_ any: Any?) throws -> SharingAction {
        let o = try #require(any as? [String: Any])
        switch o["kind"] as? String {
        case "recommended": return .recommended
        case "nothing": return .nothing
        case "custom": return .custom(try #require(o["kinds"] as? [String]))
        case "close": return .close
        case "add": return .add
        case "decline": return .decline
        default:
            #expect(o["kind"] as? String == "minor")
            return .minor
        }
    }

    @Test func theSetsAreTheFixtures() throws {
        let config = try #require(Self.doc["config"] as? [String: Any])
        #expect(config["sets"] as? [[String]] == SharingChoice.sets)
        #expect(config["screenShowsAtMost"] as? Int == SharingChoice.screenShowsAtMost)
        #expect(SharingChoice.sets.joined().sorted() == SharedKind.allCases.map(\.rawValue).sorted())
    }

    @Test func whatACountCanSay() throws {
        let config = try #require(Self.doc["config"] as? [String: Any])
        #expect(config["features"] as? [String] == SharedFeature.allCases.map(\.rawValue))
        for c in try #require(Self.doc["miles"] as? [[String: Any]]) {
            let meters = try #require(c["meters"] as? Int)
            #expect(SharedMiles.range(meters: Int64(meters)) == c["range"] as? String, "\(meters) m")
        }
    }

    @Test(arguments: Fixtures.ids(doc["send"]))
    func send(_ id: String) throws {
        let c = Fixtures.find(Self.doc["send"], id)
        let sets = try #require(c["sets"] as? [[String]])
        #expect(try state(c["state"]).sends(try group(c["group"]), sets: sets) == c["kinds"] as? [String])
    }

    @Test(arguments: Fixtures.ids(doc["ask"]))
    func ask(_ id: String) throws {
        let c = Fixtures.find(Self.doc["ask"], id)
        let ask = try state(c["state"]).ask(
            try group(c["group"]), setUp: c["setUp"] as! Bool, ordinary: c["ordinary"] as! Bool,
            onTrip: c["onTrip"] as! Bool, sets: try #require(c["sets"] as? [[String]]))
        #expect(ask.rawValue == c["ask"] as? String)
    }

    @Test(arguments: Fixtures.ids(doc["apply"]))
    func apply(_ id: String) throws {
        let c = Fixtures.find(Self.doc["apply"], id)
        let after = try state(c["state"]).applying(
            try action(c["action"]), sets: try #require(c["sets"] as? [[String]]))
        #expect(after == (try state(c["after"])))
    }
}
