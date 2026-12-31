import Foundation
import Testing

@testable import WhenBoatKit

// The first launch, the sheet after an update and Your ferries (docs/flows/welcome.md), against service/fixtures/welcome/cases.json.
@Suite("Welcome")
struct WelcomeTests {
    nonisolated(unsafe) static let doc = Fixtures.json("welcome/cases.json")
    nonisolated(unsafe) static let pins = doc["pins"] as! [String: Any]

    private func state(_ any: Any?) throws -> WelcomeState {
        let object = try #require(any as? [String: Any])
        return try JSONDecoder().decode(WelcomeState.self, from: JSONSerialization.data(withJSONObject: object))
    }

    private func offer(_ any: Any?) throws -> WelcomeOffer {
        let o = try #require(any as? [String: Bool])
        return WelcomeOffer(oneRoute: o["oneRoute"]!, alerts: o["alerts"]!, sharing: o["sharing"]!, clips: o["clips"]!)
    }

    private func pairs(_ any: Any?) throws -> [RoutePair] {
        try #require(any as? [[String]]).map { RoutePair($0[0], $0[1]) }
    }

    @Test func theNumbersAreTheFixtures() throws {
        let config = try #require(Self.doc["config"] as? [String: Int])
        #expect(config["news"] == WelcomeState.news)
        #expect(config["newsShowsAtMost"] == WelcomeState.newsShowsAtMost)
        #expect(config["offerAtMost"] == YourFerries.offerAtMost)
        #expect(try state((Self.doc["start"] as? [String: Any])?["after"]) == .started)
    }

    @Test(arguments: Fixtures.ids(doc["steps"]))
    func steps(_ id: String) throws {
        let c = Fixtures.find(Self.doc["steps"], id)
        #expect(try offer(c["offer"]).steps.map(\.rawValue) == c["steps"] as? [String])
    }

    @Test(arguments: Fixtures.ids(doc["at"]))
    func at(_ id: String) throws {
        let c = Fixtures.find(Self.doc["at"], id)
        #expect(try state(c["state"]).at(try offer(c["offer"]))?.rawValue == c["step"] as? String)
    }

    @Test(arguments: Fixtures.ids(doc["move"]))
    func move(_ id: String) throws {
        let c = Fixtures.find(Self.doc["move"], id)
        let before = try state(c["state"])
        let after = c["by"] as? String == "next" ? before.next(try offer(c["offer"])) : before.back(try offer(c["offer"]))
        #expect(after == WelcomeState(step: c["step"] as? String, news: before.news, shown: before.shown))
    }

    @Test(arguments: Fixtures.ids(doc["news"]))
    func news(_ id: String) throws {
        let c = Fixtures.find(Self.doc["news"], id)
        let shows = try state(c["state"]).hasNews(
            setUp: c["setUp"] as! Bool, ordinary: c["ordinary"] as! Bool, onTrip: c["onTrip"] as! Bool,
            asked: c["asked"] as! Bool, nothingNew: c["nothingNew"] as! Bool)
        #expect(shows == c["ask"] as? Bool)
    }

    @Test func leftAndDone() throws {
        for id in Fixtures.ids(Self.doc["left"]) {
            let c = Fixtures.find(Self.doc["left"], id)
            #expect(try state(c["state"]).newsLeft == state(c["after"]), "\(id)")
        }
        for id in Fixtures.ids(Self.doc["done"]) {
            let c = Fixtures.find(Self.doc["done"], id)
            #expect(try state(c["state"]).newsDone == state(c["after"]), "\(id)")
        }
    }

    @Test(arguments: Fixtures.ids(pins["absorb"]))
    func absorb(_ id: String) throws {
        let c = Fixtures.find(Self.pins["absorb"], id)
        #expect(YourFerries.absorbing(try pairs(c["picks"]), into: try pairs(c["pins"])) == (try pairs(c["after"])))
    }

    @Test(arguments: Fixtures.ids(pins["groups"]))
    func groups(_ id: String) throws {
        let c = Fixtures.find(Self.pins["groups"], id)
        let groups = YourFerries.groups(
            try pairs(c["choices"]), order: c["order"] as! [String], from: c["from"] as! String, to: c["to"] as! String)
        #expect(groups.near == (try pairs(c["near"])))
        #expect(groups.more == (try pairs(c["more"])))
    }

    @Test(arguments: Fixtures.ids(pins["offer"]))
    func offers(_ id: String) throws {
        let c = Fixtures.find(Self.pins["offer"], id)
        let memory = (c["memory"] as! [[String: String]]).map {
            TripEntry(
                date: $0["date"]!, near: nil, from: $0["from"]!, to: $0["to"]!, firstAt: 0, lastAt: 0, boatAt: nil, picked: true,
                guessed: false, est: nil, seeded: false)
        }
        let shown = try #require(c["shown"] as? [String])
        let offered = YourFerries.offered(
            served: try pairs(c["served"]), pins: try pairs(c["pins"]), shown: RoutePair(shown[0], shown[1]), memory: memory)
        #expect(offered == (try pairs(c["pairs"])))
    }

    @Test(arguments: Fixtures.ids(pins["way"]))
    func way(_ id: String) throws {
        let c = Fixtures.find(Self.pins["way"], id)
        let pair = try #require(c["pair"] as? [String])
        let way = YourFerries.way(RoutePair(pair[0], pair[1]), located: c["located"] as? String, from: c["from"] as! String)
        #expect(way.map { [$0.from, $0.to] } == c["way"] as? [String])
    }
}
