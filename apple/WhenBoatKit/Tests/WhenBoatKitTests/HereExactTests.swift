import Foundation
import Testing

@testable import WhenBoatKit

// `More exact times` (docs/domain/travel-time.md "More exact times"): what the
// router is asked about where the rider is, what is kept, and when it goes.

@Suite("From where you are: more exact times")
@MainActor
struct HereExactTests {
    @MainActor
    final class Router {
        var asked: [RouteQuestion] = []
        var reply: PlaceRoutes?
        /// Whether each question might still be sent by the end of its hold.
        var still: [Bool] = []
        /// Runs while a question is out.
        var hold: (@MainActor () async -> Void)?
    }

    let screen = DemoScreen()
    let router = Router()
    let store = TripFileStore<ExactState>(
        url: FileManager.default.temporaryDirectory.appendingPathComponent("wb-exact-\(UUID().uuidString)/exact-times.json"))

    /// A walk of 1,900 m, whichever way it goes.
    init() {
        let path = RoutedPath(seconds: 1400, meters: 1900)
        router.reply = PlaceRoutes(walk: RoutedPaths(quickest: path, slowest: path), bike: nil, drive: nil)
    }

    private func controller(allowed: Bool = true) -> HereController {
        let provider = FakeLocationProvider(.granted(precise: true))
        provider.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: provider, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.confirmDelay = .seconds(3600)
        c.exact.start(
            store: store, now: { [screen] in screen.now },
            ask: { [router] question, still in
                router.asked.append(question)
                await router.hold?()
                router.still.append(still())
                return router.reply
            })
        c.exact.allowed = allowed
        c.setEnabled(true)
        return c
    }

    private func located(allowed: Bool = true) async -> HereController {
        let c = controller(allowed: allowed)
        c.show()
        await c.settle(until: { c.fix != nil })
        return c
    }

    @discardableResult
    private func here(_ c: HereController, near: Bool = true, startsHere: Bool = true) throws -> TripHere {
        try #require(
            c.tripHere(
                from: "sf-ferry-building", to: "alameda-seaplane", usualMinutes: 10, settings: screen.settings, near: near, now: screen.now,
                startsHere: startsHere))
    }

    private func band(_ c: HereController) throws -> PaceBand { try #require(here(c).hereBand) }

    @Test func asksTheRiderFirstAndSendsNothing() async throws {
        let c = await located()
        try here(c, near: false)
        #expect(!c.exact.due, "no boat coming up")
        try here(c)
        await c.settle()
        #expect(c.exact.due && c.exact.on == nil && router.asked.isEmpty)
        c.exact.choose(false)
        try here(c)
        await c.settle()
        #expect(router.asked.isEmpty)
    }

    /// The answer starts from a saved place or a cleared start: nothing on screen would use the minutes from here.
    @Test func neverForATripThatStartsElsewhere() async throws {
        let c = await located()
        let elsewhere = try here(c, startsHere: false)
        await c.settle()
        #expect(!c.exact.due && router.asked.isEmpty)
        c.exact.choose(true)
        try here(c, startsHere: false)
        await c.settle()
        #expect(router.asked.isEmpty)
        // The band and the hold are the same, and it asks once the trip starts here again.
        #expect(try here(c) == elsewhere)
        await c.settle(until: { !router.asked.isEmpty })
        #expect(router.asked.count == 1)
    }

    @Test func neverForAChild() async throws {
        let c = await located(allowed: false)
        c.exact.choose(true)
        try here(c)
        await c.settle()
        #expect(!c.exact.due && router.asked.isEmpty)
    }

    @Test func asksAboutTheRoundedPointOnceAndNarrowsTheEstimate() async throws {
        let c = await located()
        let table = try band(c)
        c.exact.choose(true)
        try here(c)
        try here(c)
        await c.settle(until: { store.load()?.answers.isEmpty == false })
        // 37.809890, -122.393700 on the half-thousandth grid.
        #expect(router.asked == [RouteQuestion(latE6: 37_810_000, lonE6: -122_393_500, terminal: "sf-ferry-building", leg: .to)])
        let exact = try band(c)
        #expect(exact.exact && exact.hiMinutes < table.hiMinutes && exact.reachMinutes == table.reachMinutes)
        await c.settle()
        #expect(router.asked.count == 1, "the kept answer stands")

        // The next launch has it without asking.
        let again = await located()
        #expect(try band(again) == exact)
        await again.settle()
        #expect(router.asked.count == 1)
    }

    @Test func offDeletesTheAnswersAndBringsTheTableBack() async throws {
        let c = await located()
        let table = try here(c)
        c.exact.choose(true)
        try here(c)
        await c.settle(until: { store.load()?.answers.isEmpty == false })
        try here(c)
        c.exact.choose(false)
        #expect(store.load()?.answers == [] && store.load()?.on == false)
        #expect(try here(c).hereBand == table.hereBand)
        #expect(try here(c).held?.band.exact == false)
        c.reset()
        #expect(store.load() == nil && c.exact.on == nil)
    }

    @Test func anAnswerThatComesAfterForgettingIsNotKept() async throws {
        let c = await located()
        c.exact.choose(true)
        var returned = false
        router.hold = {
            c.exact.forget()
            returned = true
        }
        try here(c)
        await c.settle(until: { returned })
        await c.settle()
        #expect(router.asked.count == 1 && store.load()?.answers == [] && store.load()?.on == true)
        #expect(router.still == [false])
    }

    @Test func keepsFortyForThirtyDays() throws {
        var state = ExactState()
        state.on = true
        let routes = try #require(router.reply)
        state.answers = (0..<45).map {
            ExactAnswer(
                terminal: "sf-ferry-building", point: PointE6(latE6: 37_000_000 + $0 * 500, lonE6: -122_000_000), routes: routes,
                at: screen.now.addingTimeInterval($0 < 3 ? -ExactTimes.keptFor : -60))
        }
        store.save(state)
        _ = controller()
        #expect(store.load()?.answers.map(\.point.latE6) == (5..<45).map { 37_000_000 + $0 * 500 })
    }
}
