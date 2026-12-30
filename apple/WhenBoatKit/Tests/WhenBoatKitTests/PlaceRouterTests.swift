import Foundation
import Testing

@testable import WhenBoatKit

/// The question about a pin (docs/domain/travel-router.md): what it holds, and when it isn't asked.
@MainActor
@Suite("Asking the router") struct PlaceRouterTests {
    private final class Clock { var now = DemoData.screenshotInstant }
    private actor Server {
        var reply: TravelReply
        private(set) var asked: [RouteQuestion.Body] = []
        init(_ reply: TravelReply) { self.reply = reply }
        func say(_ reply: TravelReply) { self.reply = reply }
        func next(_ body: RouteQuestion.Body) async -> TravelReply {
            asked.append(body)
            await Task.yield()
            return reply
        }
    }

    private static let path = RoutedPath(seconds: 60, meters: 80)
    private let routes = PlaceRoutes(walk: RoutedPaths(quickest: path, slowest: path), bike: nil, drive: nil)
    private let home = RouteQuestion(latE6: 37_789_612, lonE6: -122_396_431, terminal: "sf-ferry-building", leg: .to)
    private var back: RouteQuestion {
        var q = home
        q.leg = .after
        return q
    }

    private func router(_ server: Server, _ clock: Clock = Clock()) -> PlaceRouter {
        PlaceRouter(now: { clock.now }, send: { await server.next($0) })
    }

    @Test func sendsTheRoundedPointTheTerminalAndTheDirectionInTheBody() async throws {
        let base = try #require(URL(string: "https://api.test"))
        let req = TravelClient.request(base: base, region: "sfbay", home.body)
        #expect(req.httpMethod == "POST")
        #expect(req.url?.absoluteString == "https://api.test/v1/regions/sfbay/travel")
        let body = try JSONDecoder().decode([String: String].self, from: try #require(req.httpBody))
        #expect(body == ["terminal": "sf-ferry-building", "direction": "to", "point": "37.7895,-122.3965"])
        #expect(back.body.direction == "from")
    }

    @Test func readsAnAnswerAndNothingLess() {
        func reply(_ status: Int, _ body: String, after: String? = nil) -> TravelReply {
            TravelClient.reply(status: status, retryAfter: after, Data(body.utf8))
        }
        let path = #"{"seconds":60,"meters":80}"#
        let walk = #"{"quickest":\#(path),"slowest":\#(path)}"#
        #expect(reply(200, #"{"apiVersion":1,"walk":\#(walk),"bike":null,"drive":null}"#) == .routes(routes))
        #expect(reply(200, #"{"walk":\#(walk),"bike":null}"#) == .later(seconds: nil))
        #expect(reply(200, #"{"walk":{"quickest":1},"bike":null,"drive":null}"#) == .later(seconds: nil))
        #expect(reply(404, "") == .refused)
        #expect(reply(400, "") == .refused)
        #expect(reply(429, "", after: "60") == .later(seconds: 60))
        #expect(reply(503, "") == .later(seconds: nil))
    }

    @Test func theSameQuestionWhileOneIsOutIsOneRequest() async {
        let server = Server(.routes(routes)), router = router(server)
        async let a = router.ask(home)
        async let b = router.ask(home)
        let both = await [a, b]
        #expect(both == [routes, routes])
        #expect(await server.asked.count == 1)
    }

    @Test func asksOneAtATimeAndDropsTheNextWhenTheServiceWantsQuiet() async {
        let server = Server(.later(seconds: 300)), router = router(server)
        async let a = router.ask(home)
        async let b = router.ask(back)
        let both = await [a, b]
        #expect(both == [nil, nil])
        #expect(await server.asked.count == 1)
    }

    @Test func neverSendsAQuestionTheRiderTakesBackWhileItWaitsItsTurn() async {
        let server = Server(.routes(routes)), router = router(server)
        async let a = router.ask(home)
        async let b = router.ask(back, still: { false })
        let both = await [a, b]
        #expect(both == [routes, nil])
        #expect(await server.asked == [home.body])
        #expect(await router.ask(back) == routes)
    }

    @Test(arguments: [(60, 60), (7200, 7200), (9_999_999, 86_400), (nil, 60)] as [(Int?, Int)])
    func waitsAsLongAsTheServiceWants(asked: Int?, waits: Int) async {
        let clock = Clock(), server = Server(.later(seconds: asked)), router = router(server, clock)
        #expect(await router.ask(home) == nil)
        clock.now += TimeInterval(waits - 1)
        #expect(await router.ask(back) == nil)
        #expect(await server.asked.count == 1)
        await server.say(.routes(routes))
        clock.now += 1
        #expect(await router.ask(home) == routes)
    }

    @Test func aPlaceItDoesNotCoverIsNotAskedAboutAgain() async {
        let server = Server(.refused), router = router(server)
        #expect(await router.ask(home) == nil)
        #expect(await router.ask(home) == nil)
        #expect(await server.asked.count == 1)
        await server.say(.routes(routes))
        #expect(await router.ask(back) == routes)
    }
}
