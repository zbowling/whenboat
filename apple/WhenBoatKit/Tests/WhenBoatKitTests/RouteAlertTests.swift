import Foundation
import Testing

@testable import WhenBoatKit

/// The app's side of route alerts (docs/domain/route-alerts.md), against push/cases.json `app`.
@Suite("Route alert rules")
struct RouteAlertFixtureTests {
    nonisolated(unsafe) static let app = Fixtures.json("push/cases.json")["app"] as! [String: Any]
    static let trips = Set(
        Fixtures.decode(DayFile.self, app["day"]!).trips.map { RouteTrip(routeId: $0.routeId, stops: $0.stops.map(\.terminal)) })

    static func pairs(_ any: Any?) -> [RoutePair] { (any as! [[String]]).map { RoutePair($0[0], $0[1]) } }
    static func cases(_ family: String) -> [[String: Any]] { app[family] as! [[String: Any]] }

    @Test func choices() { #expect(RouteAlerts.choices(Self.trips) == Self.pairs(Self.app["choices"])) }

    @Test func routes() {
        for c in Self.cases("routes") {
            #expect(RouteAlerts.routes(Self.trips, picked: Self.pairs(c["picked"])) == c["expect"] as! [String], "\(c["id"]!)")
        }
    }

    @Test func suggested() {
        for c in Self.cases("suggested") {
            let memory = (c["memory"] as! [[String: Any]]).map { m in
                TripEntry(
                    date: m["date"] as! String, near: nil, from: m["from"] as! String, to: m["to"] as! String,
                    firstAt: m["lastAt"] as! Int, lastAt: m["lastAt"] as! Int, boatAt: nil, picked: false, guessed: false, est: nil,
                    seeded: false)
            }
            let shown = (c["shown"] as? [String]).map { RoutePair($0[0], $0[1]) }
            #expect(RouteAlerts.suggested(Self.trips, memory: memory, shown: shown) == Self.pairs(c["expect"]), "\(c["id"]!)")
        }
    }

    @Test func opens() {
        for c in Self.cases("opens") {
            let expected = (c["expect"] as? [String]).map { RoutePair($0[0], $0[1]) }
            #expect(
                RouteAlerts.opens(Self.trips, picked: Self.pairs(c["picked"]), routes: c["routes"] as! [String]) == expected,
                "\(c["id"]!)")
        }
    }

    @Test func bell() {
        for c in Self.cases("bell") {
            let (on, picked) = (c["on"] as! Bool, Self.pairs(c["picked"]))
            let expect = c["expect"] as! [String: Any]
            let next =
                if let pair = c["unfollow"] as? [String] {
                    RouteAlerts.unfollowing(RoutePair(pair[0], pair[1]), on: on, picked: picked)
                } else {
                    RouteAlerts.following(Self.pairs(c["follow"]), on: on, picked: picked)
                }
            #expect(next.on == expect["on"] as! Bool, "\(c["id"]!)")
            #expect(next.picked == Self.pairs(expect["picked"]), "\(c["id"]!)")
        }
    }

    @Test func way() {
        for c in Self.cases("way") {
            let pair = c["pair"] as! [String]
            let way = RouteAlerts.way(
                RoutePair(pair[0], pair[1]), there: Fixtures.decode([Sailing].self, c["there"]!),
                back: Fixtures.decode([Sailing].self, c["back"]!), now: WBTime.parse(c["now"] as! String)!)
            #expect([way.from, way.to] == c["expect"] as! [String], "\(c["id"]!)")
        }
    }

    @Test func aNotificationNamesItsRoutes() {
        #expect(RouteAlerts.pushedRoutes(["routeAlert": ["region": "sfbay", "routes": ["R1"]]]) == ["R1"])
        #expect(RouteAlerts.pushedRoutes(["routeAlert": ["region": "sfbay"]]) == [])
        #expect(RouteAlerts.pushedRoutes(["sailingId": "x"]) == nil)
    }
}

/// The switch and the push Worker's row for this device.
@MainActor
@Suite("Route alerts on this device")
struct RouteAlertsModelTests {
    actor Server: RouteAlertServer {
        var log: [String] = []
        var last: RouteRegistration?
        var offline = false
        func setOffline(_ value: Bool) { offline = value }
        func register(_ r: RouteRegistration) throws {
            if offline { throw URLError(.notConnectedToInternet) }
            log.append("put \(r.token.prefix(2)) \(r.routes.joined(separator: ","))")
            last = r
        }
        func forget(token: String) throws {
            if offline { throw URLError(.notConnectedToInternet) }
            log.append("delete \(token.prefix(2))")
        }
    }

    final class Device: PushDevice {
        var calls: [String] = []
        func register() { calls.append("register") }
        func unregister() { calls.append("unregister") }
    }

    final class Clock: @unchecked Sendable {
        var now = Date(timeIntervalSince1970: 1_800_000_000)
    }

    final class Timetable: @unchecked Sendable {
        var value = RouteTimetable(region: "sfbay", trips: RouteAlertFixtureTests.trips, terminals: nil)
    }

    let server = Server()
    let device = Device()
    let clock = Clock()
    let timetable = Timetable()
    let store = TripFileStore<RouteAlertState>(
        url: FileManager.default.temporaryDirectory.appendingPathComponent("route-alerts-\(UUID().uuidString)/route-alerts.json"))

    func model(fixed: RoutePair? = nil) -> RouteAlertsModel {
        let (clock, timetable) = (clock, timetable)
        return RouteAlertsModel(
            app: .init(name: fixed == nil ? "whenboat" : "woodstock", sandbox: true, fixed: fixed), store: store, server: server,
            device: device, clock: WBClock { clock.now }, timetable: { timetable.value })
    }

    static func token(_ byte: UInt8) -> Data { Data(repeating: byte, count: 32) }

    static func trip(_ from: String, _ to: String) -> TripEntry {
        TripEntry(
            date: "2027-01-08", near: nil, from: from, to: to, firstAt: 480, lastAt: 480, boatAt: nil, picked: false, guessed: false,
            est: nil, seeded: false)
    }

    @Test func nothingHappensWhileItIsOff() async {
        let m = model()
        await m.sync()
        await m.tokenArrived(Self.token(1))
        #expect(device.calls.isEmpty)
        #expect(await server.log.isEmpty)
        #expect(!store.exists)
    }

    @Test func aBellFollowsItsRouteAloneAndTheLastOneTurnsAlertsOff() async {
        let m = model()
        let pair = RoutePair("sf", "val")
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        m.turnOff()
        await m.follow([], catalog: nil)
        #expect(!m.state.on)
        await m.follow([pair], catalog: nil)
        #expect(m.state.picked == [pair])
        #expect(m.follows(pair, catalog: nil))
        #expect(!m.follows(RoutePair("oak", "sf"), catalog: nil))
        await m.sync()
        await m.tokenArrived(Self.token(1))
        #expect(await server.log == ["put 01 R2,R2B"])
        await m.unfollow(pair, catalog: nil)
        #expect(!m.state.on)
        #expect(m.state.picked.isEmpty)
        await m.sync()
        #expect(await server.log.last == "delete 01")
    }

    @Test func turningItOnRegistersTheRememberedRoutes() async {
        let m = model()
        await m.turnOn(memory: [Self.trip("val", "sf")])
        await m.sync()
        #expect(device.calls == ["register"])
        #expect(m.waiting)
        await m.tokenArrived(Self.token(1))
        #expect(await server.log == ["put 01 R2,R2B"])
        let sent = await server.last
        #expect(sent?.app == "whenboat")
        #expect(sent?.environment == "sandbox")
        #expect(sent?.region == "sfbay")
        #expect(!m.waiting)
        #expect(store.isExcludedFromBackup)
        #expect(!m.choices.contains(RoutePair("sf", "val")))
        // Nothing changed: nothing to say.
        await m.sync()
        #expect(await server.log.count == 1)
    }

    @Test func turningItOffDeletesTheRowOnceItCan() async {
        let m = model()
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        await m.tokenArrived(Self.token(1))
        await server.setOffline(true)
        m.turnOff()
        #expect(device.calls.last == "unregister")
        await m.sync()
        #expect(store.load()?.token != nil)
        await server.setOffline(false)
        // Another launch still owes it.
        await model().sync()
        #expect(await server.log == ["put 01 R1", "delete 01"])
        #expect(store.load()?.token == nil)
    }

    @Test func picksTokensTimetablesAndMonthsRegisterAgain() async {
        let m = model()
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        await m.tokenArrived(Self.token(1))
        await m.add(RoutePair("val", "sf"))
        await m.sync()
        await m.tokenArrived(Self.token(2))
        // A new timetable renames a route.
        timetable.value.trips = Set(
            timetable.value.trips.map { RouteTrip(routeId: $0.routeId == "R1" ? "R9" : $0.routeId, stops: $0.stops) })
        await m.sync()
        clock.now.addTimeInterval(31 * 86_400)
        await m.sync()
        #expect(
            await server.log == [
                "put 01 R1", "put 01 R1,R2,R2B", "delete 01", "put 02 R1,R2,R2B", "put 02 R2,R2B,R9", "put 02 R2,R2B,R9",
            ])
    }

    @Test func removingTheLastRouteDeletesTheRowAndStaysOn() async {
        let m = model()
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        await m.tokenArrived(Self.token(1))
        await m.remove(RoutePair("oak", "sf"))
        await m.sync()
        #expect(await server.log == ["put 01 R1", "delete 01"])
        #expect(m.state.on)
        #expect(!m.waiting)
    }

    @Test func aRenamedTerminalKeepsItsPick() async {
        let m = model()
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        timetable.value.trips = [RouteTrip(routeId: "R1", stops: ["oak-2", "sf"])]
        let ref = { (id: String) in Terminal(id: id, name: id, shortName: id, operator: "op", destinations: []) }
        timetable.value.terminals = TerminalCatalog(
            apiVersion: 1, region: "sfbay", scheduleVersion: "v", terminals: [ref("oak-2"), ref("sf")],
            retired: [.init(id: "oak", replacedBy: "oak-2")])
        await m.tokenArrived(Self.token(1))
        #expect(await server.log == ["put 01 R1"])
        #expect(await m.pair(for: ["R1"]) == RoutePair("oak-2", "sf"))
    }

    @Test func woodstockHasOneRoute() async {
        let m = model(fixed: RoutePair("oak", "jls"))
        await m.turnOn(memory: [Self.trip("sf", "val")])
        await m.tokenArrived(Self.token(1))
        #expect(m.state.picked == [RoutePair("jls", "oak")])
        #expect(await server.log == ["put 01 R3"])
        #expect(!m.lists)
    }

    @Test func resetForgetsTheRoutes() async throws {
        let m = model()
        await m.turnOn(memory: [Self.trip("oak", "sf")])
        await m.tokenArrived(Self.token(1))
        m.reset()
        await m.sync()
        #expect(store.load() == RouteAlertState())
        // The app clears the alerts still showing with the switch, the last route's bell, and Reset.
        let app = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+RouteAlerts.swift"))
        #expect(app.components(separatedBy: "await clearShownRouteAlerts()").count == 4)
    }

    @Test func theClientSpeaksTheContract() async throws {
        let service = FakeService()
        service.serveAlerts(Data("{}".utf8), at: "/v1/subscriptions")
        let client = RouteAlertClient(base: service.baseURL, session: service.session)
        try await client.forget(token: "00")
        #expect(service.log == ["/v1/subscriptions"])
        service.answer("/v1/subscriptions", status: 503)
        await #expect(throws: URLError.self) { try await client.forget(token: "00") }
    }
}
