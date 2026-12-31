import Foundation
import Testing

@testable import WhenBoatKit

/// docs/flows/timetable-data.md "Sync the timetable": a failed sync is tried
/// again while the app is on screen.
@Suite("Timetable sync: trying again after a failure")
struct SyncRetryTests {
    private let now = DemoData.screenshotInstant
    private let manifest = "/v1/regions/sfbay/manifest"

    /// An engine whose first sync has already failed, by a connection that dropped.
    private func failed(_ service: FakeService, _ uptime: FakeUptime) async throws -> SyncEngine {
        service.serve(try .demo(version: "v-a", around: now))
        service.offline()
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: uptime.read)
        guard case .failed = await sync.refresh(now: now) else {
            Issue.record("the first sync must fail")
            return sync
        }
        return sync
    }

    /// A connection that never changes.
    private static let steady: @Sendable () -> AsyncStream<Bool> = { AsyncStream { $0.yield(true) } }

    @Test func eachFailureInARowWaitsTwiceAsLongUpToFiveMinutes() {
        let dropped = URLError(.notConnectedToInternet)
        #expect((1...6).map { SyncRetry.wait(failures: $0, after: dropped) } == [30, 60, 120, 240, 300, 300])
        #expect(SyncRetry.wait(failures: 500, after: dropped) == 300)
    }

    @Test func aRetryAfterIsTheLeastItWaitsUpToFifteenMinutes() {
        func wait(_ failures: Int, _ hold: Int?) -> TimeInterval {
            SyncRetry.wait(failures: failures, after: SyncEngine.SyncError.refused(status: 503, retryAfter: hold))
        }
        #expect(wait(1, 300) == 300)
        #expect(wait(1, 60) == 60)
        #expect(wait(4, 60) == 240, "the wait is already longer")
        #expect(wait(1, 86_400) == 900)
        #expect(wait(1, nil) == 30)
    }

    /// Fails twice more, then works: 30 s, 60 s and 120 s apart, and then it is over.
    @Test func itTriesAgainUntilOneWorks() async throws {
        let service = FakeService()
        let uptime = FakeUptime()
        let sync = try await failed(service, uptime)
        let sleeps = Seen()
        let results = Seen()
        await sync.retryFailed(
            now: { DemoData.screenshotInstant }, connection: Self.steady,
            sleep: { seconds in
                sleeps.add("\(Int(seconds.rounded()))")
                uptime.advance(seconds)
                if sleeps.values.count == 3 { service.fail(when: { _ in false }) }
            }, onResult: { results.add($0 == .updated(version: "v-a") ? "updated" : "failed") })
        #expect(sleeps.values == ["30", "60", "120"])
        #expect(results.values == ["failed", "failed", "updated"])

        // The last sync worked: there is nothing to try again.
        await sync.retryFailed(
            now: { DemoData.screenshotInstant }, connection: Self.steady, sleep: { _ in Issue.record("nothing has failed") },
            onResult: { _ in Issue.record("nothing has failed") })
    }

    /// The service's 503 says when to come back.
    @Test func aRefusedSyncWaitsForItsRetryAfter() async throws {
        let service = FakeService()
        let uptime = FakeUptime()
        let sync = try await failed(service, uptime)
        service.fail(when: { _ in false })
        service.answer(manifest, status: 503, retryAfter: 300)
        #expect(await sync.refresh(now: now) == .failed(String(describing: SyncEngine.SyncError.refused(status: 503, retryAfter: 300))))
        #expect(await sync.retryWait == 300)
        #expect(await sync.held, "opening the app leaves the service alone")
        uptime.advance(299)
        #expect(await sync.held)
        uptime.advance(1)
        #expect(await !sync.held, "and asks once the time is up")
        service.answer(manifest, status: 404)
        guard case .failed = await sync.refresh(now: now) else {
            Issue.record("no manifest is a failure")
            return
        }
        #expect(await sync.retryWait == 120, "the third in a row, with no Retry-After")
        #expect(await !sync.held)
    }

    /// The connection comes back while it waits: it asks at once, and the wait is over.
    @Test func itTriesAtOnceWhenTheConnectionComesBack() async throws {
        let service = FakeService()
        let sync = try await failed(service, FakeUptime())
        let (connection, change) = AsyncStream.makeStream(of: Bool.self)
        let results = Seen()
        await sync.retryFailed(
            now: { DemoData.screenshotInstant }, connection: { connection },
            sleep: { seconds in
                #expect(seconds == 30)
                change.yield(false)
                service.fail(when: { _ in false })
                change.yield(true)
                try await Task.sleep(for: .seconds(3600))
            }, onResult: { results.add($0 == .updated(version: "v-a") ? "updated" : "failed") })
        #expect(results.values == ["updated"])
        #expect(await sync.retryWait == nil)
    }

    /// The app left the screen: nothing more is asked for. Back once the wait is over, it asks at once.
    @Test func itStopsWhenTheAppLeavesTheScreen() async throws {
        let service = FakeService()
        let uptime = FakeUptime()
        let sync = try await failed(service, uptime)
        let before = service.log.count
        let shown = Task {
            await sync.retryFailed(
                now: { DemoData.screenshotInstant }, connection: Self.steady, onResult: { _ in Issue.record("it has left the screen") })
        }
        shown.cancel()
        await shown.value
        #expect(service.log.count == before)

        uptime.advance(600)
        service.fail(when: { _ in false })
        let results = Seen()
        await sync.retryFailed(
            now: { DemoData.screenshotInstant }, connection: Self.steady, sleep: { _ in Issue.record("it is due") },
            onResult: { results.add($0 == .updated(version: "v-a") ? "updated" : "failed") })
        #expect(results.values == ["updated"])
    }

    /// The app was ended after a failed sync, which its store still says: the
    /// next launch tries again after the first wait, then as after any failure.
    @Test func theNextLaunchTriesAgain() async throws {
        let service = FakeService()
        let store = await (try failed(service, FakeUptime())).store
        let uptime = FakeUptime()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: uptime.read)
        #expect(await sync.retryWait == 30)
        let sleeps = Seen()
        let results = Seen()
        await sync.retryFailed(
            now: { DemoData.screenshotInstant }, connection: Self.steady,
            sleep: { seconds in
                sleeps.add("\(Int(seconds.rounded()))")
                uptime.advance(seconds)
                if sleeps.values.count == 2 { service.fail(when: { _ in false }) }
            }, onResult: { results.add($0 == .updated(version: "v-a") ? "updated" : "failed") })
        #expect(sleeps.values == ["30", "60"])
        #expect(results.values == ["failed", "updated"])

        // One whose last sync worked has nothing to try.
        let after = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await after.retryWait == nil)
    }

    /// Settings, under `Update now`.
    @Test func settingsSaysWhenTheTimetableLastCame() async throws {
        let service = FakeService()
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        func status(syncing: Bool = false, at now: Date, _ style: ClockStyle = .h12) -> SyncStatus? {
            store.syncStatus(syncing: syncing, now: now, style: style, lang: "en")
        }
        #expect(status(at: now) == nil)
        #expect(status(syncing: true, at: now) == .updating)

        service.serve(try .demo(version: "v-a", around: now))
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        #expect(status(at: now + 60) == .updated(day: nil, time: "4:48 PM"))
        #expect(status(at: now + 86_400) == .updated(day: "Mon Dec 7", time: "4:48 PM"))
        #expect(status(at: now + 86_400, .h24) == .updated(day: "Mon Dec 7", time: "16:48"))

        service.offline()
        guard case .failed = await sync.refresh(now: now + 120) else {
            Issue.record("offline must fail")
            return
        }
        #expect(status(at: now + 120) == .failed)
        #expect(store.state.lastSync == now)
    }
}
