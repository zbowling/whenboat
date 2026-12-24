import Foundation
import Testing

@testable import WhenBoatKit

/// The advisory list on the device (docs/domain/advisories.md, "Fetching and
/// offline cache", "Dismissal" and "Route ids of the viewed pair"): what a 200,
/// a 304 and every failure do to the cache, the device-only dismissal keys,
/// and the pair's route ids from every cached day file.
@Suite("Advisories on the device: fetch, cache, dismissals, route ids")
struct AdvisoryStoreTests {
    let now = WBTime.parse("2026-12-07T10:00:00-08:00")!

    private func store() -> SnapshotStore {
        SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-adv-\(UUID().uuidString)"))
    }

    private func body(region: String = "sfbay", _ alerts: String) -> Data {
        Data(#"{"region":"\#(region)","observedAt":null,"alerts":\#(alerts)}"#.utf8)
    }

    private let woodstock = #"""
        [{"id":"wb-woodstock-out","source":"whenboat","header":"Woodstock is out of service today.","description":null,
          "url":null,"effect":"NO_SERVICE","activePeriods":[],"routes":["77075"],"terminals":[],
          "updatedAt":"2026-12-07T09:12:00-08:00"}]
        """#

    @Test func a200ReplacesTheListAndA304ConfirmsIt() async throws {
        let store = store()
        let service = FakeService()
        service.serveAlerts(body(woodstock))
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refreshAdvisories(now: now) == .replaced(live: ["whenboat|wb-woodstock-out"]))
        let feed = try #require(store.advisoryFeed(region: "sfbay"))
        #expect(feed.alerts.count == 1)
        #expect(feed.alerts[0]["id"]?.string == "wb-woodstock-out")
        #expect(feed.etag != nil)
        #expect(feed.fetchedAt == now)

        let later = now.addingTimeInterval(600)
        #expect(await sync.refreshAdvisories(now: later) == .confirmed)
        #expect(store.advisoryFeed(region: "sfbay")?.fetchedAt == later)
        #expect(store.advisoryFeed(region: "sfbay")?.alerts == feed.alerts)
    }

    @Test func failuresLeaveTheCacheUntouched() async throws {
        let store = store()
        let service = FakeService()
        service.serveAlerts(body(woodstock))
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        _ = await sync.refreshAdvisories(now: now)
        let kept = try #require(store.advisoryFeed(region: "sfbay"))

        // A 503 (the service never answers an empty 200 for a broken document).
        service.answer("/v1/regions/sfbay/alerts", status: 503)
        #expect(await sync.refreshAdvisories(now: now.addingTimeInterval(60)) == .failed)
        #expect(store.advisoryFeed(region: "sfbay") == kept)

        // An invalid document: another region, alerts not an array, not JSON.
        for bad in [body(region: "nyc", "[]"), Data(#"{"region":"sfbay","alerts":{}}"#.utf8), Data("<html>".utf8)] {
            let other = FakeService()
            other.serveAlerts(bad)
            let s2 = SyncEngine(config: .init(baseURL: other.baseURL), store: store, session: other.session)
            #expect(await s2.refreshAdvisories(now: now.addingTimeInterval(120)) == .failed)
            #expect(store.advisoryFeed(region: "sfbay") == kept)
        }

        // Offline.
        service.offline()
        #expect(await sync.refreshAdvisories(now: now.addingTimeInterval(180)) == .failed)
        #expect(store.advisoryFeed(region: "sfbay") == kept)
    }

    @Test func theManifestLinkWinsAndTheFallbackIsTheRegionPath() async throws {
        let store = store()
        let service = FakeService()
        var t = try ServiceTimetable.demo(version: "v1", around: now)
        var manifest = try JSONDecoder.wb.decode(Manifest.self, from: t.manifest)
        manifest.links.alerts = "/v1/regions/sfbay/alerts-elsewhere"
        t.manifest = try JSONEncoder.wb.encode(manifest)
        service.serve(t)
        service.serveAlerts(body("[]"), at: "/v1/regions/sfbay/alerts-elsewhere")
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        // No manifest yet: the region path (nothing served there → 404 → untouched).
        #expect(await sync.refreshAdvisories(now: now) == .failed)
        #expect(service.log.last == "/v1/regions/sfbay/alerts")
        _ = await sync.refresh(now: now)
        #expect(await sync.refreshAdvisories(now: now) == .replaced(live: []))
        #expect(service.log.last == "/v1/regions/sfbay/alerts-elsewhere")
    }

    @Test func pollingWaitsOutTheGapThenAsksEveryFiveMinutes() async throws {
        let store = store()
        let service = FakeService()
        service.serveAlerts(body("[]"))
        let clock = FakeUptime()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: clock.read)
        let sleeps = Seen()
        // First visible: asks at once, then sleeps 300 s (cancelled here).
        await poll(sync, sleeps)
        #expect(service.log.filter { $0.hasSuffix("/alerts") }.count == 1)
        // Visible again 20 s later: waits the rest of the interval instead of asking.
        clock.advance(20)
        await poll(sync, sleeps)
        #expect(service.log.filter { $0.hasSuffix("/alerts") }.count == 1)
        // Visible again after more than a minute: asks at once.
        clock.advance(61)
        await poll(sync, sleeps)
        #expect(service.log.filter { $0.hasSuffix("/alerts") }.count == 2)
        #expect(sleeps.values == ["300.0", "280.0", "300.0"])
    }

    /// A route alert tapped while the app is open: the poll's next turn is minutes away.
    @MainActor @Test func aTappedRouteAlertFetchesTheListAtOnce() async throws {
        let store = store()
        let service = FakeService()
        service.serveAlerts(body("[]"))
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        await poll(sync, Seen())
        service.serveAlerts(body(woodstock))
        let defaults = try #require(UserDefaults(suiteName: "wb-adv-\(UUID().uuidString)"))
        let model = AdvisoryModel(store: store, sync: sync, defaults: defaults, clock: .fixed(now), fetches: true)
        var changes = 0
        model.onChange = { changes += 1 }
        await model.fetchNow()
        #expect(store.advisoryFeed(region: "sfbay")?.alerts.first?["id"]?.string == "wb-woodstock-out")
        #expect(changes == 1, "the holder selects the banner again")
    }

    /// One turn of the poll: the first sleep is recorded, then cancels it.
    private func poll(_ sync: SyncEngine, _ sleeps: Seen) async {
        let now = now
        await sync.pollAdvisories(
            now: { now },
            sleep: { seconds in
                sleeps.add("\(seconds)")
                throw CancellationError()
            },
            onResult: { _ in })
    }

    @Test func dismissalsKeepTheNewestFiftyAndForgetWhatIsGone() throws {
        let defaults = try #require(UserDefaults(suiteName: "wb-adv-\(UUID().uuidString)"))
        let d = AdvisoryDismissals(defaults: defaults)
        for i in 0..<55 { d.add("sfbay|whenboat|wb-\(i)|00000000") }
        #expect(d.keys.count == 50)
        #expect(d.keys.first == "sfbay|whenboat|wb-5|00000000")
        d.add("sfbay|whenboat|wb-5|00000000")
        #expect(d.keys.last == "sfbay|whenboat|wb-5|00000000", "re-adding moves it to the newest end")
        d.prune(keeping: ["whenboat|wb-5", "operator|wb-6"])
        #expect(d.keys == ["sfbay|whenboat|wb-5|00000000"])
        d.removeAll()
        #expect(d.keys.isEmpty)
    }

    @Test func routeIdsComeFromEveryCachedDayNotJustTheWindow() throws {
        let store = store()
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        #expect(store.pairRouteIds(from: "sf-ferry-building", to: "alameda-seaplane") == ["SEA"])
        #expect(store.pairRouteIds(from: "sf-ferry-building", to: "oakland") == ["OA"])
        #expect(store.pairRouteIds(from: "oakland", to: "alameda-seaplane") == [])
        // Harbor Bay runs on weekdays only: a weekend board for it is empty, yet its route id holds.
        let saturday = WBTime.instant(date: "2026-12-12", hour: 10, minute: 0, zone: DemoData.zone)
        let board = try #require(
            store.board(from: "sf-ferry-building", to: "harbor-bay", windowStart: "2026-12-12", days: 2, now: saturday))
        #expect(board.sailings.isEmpty)
        #expect(board.dates.map(\.status) == [.noService, .noService])
        #expect(store.pairRouteIds(from: "sf-ferry-building", to: "harbor-bay") == ["HB"])
    }
}
