import Foundation
import Testing

@testable import WhenBoatKit

/// docs/flows/timetable-data.md "Sync the timetable": a download that a dropped connection or a refusal ends partway.
/// The days that came are used once the catalog and today's file are among them; the rest come with the next sync.
@Suite("Timetable sync: a download that stops partway")
struct SyncStoppedTests {
    private let now = DemoData.screenshotInstant  // Mon Dec 7, so the window is Dec 6 to Dec 20.
    private let service = FakeService()
    private let store = tempStore()
    private let sync: SyncEngine
    /// Stands still, so a wait reads as it was set.
    private let uptime = FakeUptime()

    init() {
        sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: uptime.read)
    }

    private func day(_ version: String, _ date: String) -> String { "/v1/regions/sfbay/versions/\(version)/days/\(date)" }

    /// v-a on the device and v-b published.
    private func publishB() async throws {
        service.serve(try .demo(version: "v-a", around: now))
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        service.serve(try .demo(version: "v-b", around: now))
    }

    /// What a widget's process reads.
    private var read: SnapshotStore { SnapshotStore(directory: store.directory) }

    private func failure(_ outcome: SyncEngine.Outcome, changed: Bool, _ note: Comment) {
        guard case .failed(_, let was) = outcome else {
            Issue.record("must fail: \(note)")
            return
        }
        #expect(was == changed, note)
    }

    @Test func aNewVersionIsUsedUpToWhereTheConnectionDropped() async throws {
        try await publishB()
        let stop = day("v-b", "2026-12-10")
        service.fail(when: { $0 == stop })
        failure(await sync.refresh(now: now + 60), changed: true, "the connection dropped")
        #expect(read.manifest?.schedule.version == "v-b")
        #expect(read.terminals?.scheduleVersion == "v-b")
        #expect(read.state.cached == Coverage(start: "2026-12-06", end: "2026-12-10"))
        #expect(read.state.lastSync == now, "the time of the last good sync doesn't move")
        #expect(read.syncStatus(syncing: false, now: now + 60, style: .h12, lang: "en") == .failed)
        #expect(await sync.retryWait == 30)
        let left = try FileManager.default.contentsOfDirectory(atPath: store.directory.path)
        #expect(!left.contains { $0.contains("staging") }, "\(left)")
        let answer = ClockState.make(settings: demoTripSettings(), store: read, now: now + 60, deviceTimeZone: DemoData.zone)
        #expect(answer?.answer.state == .leave)

        // The connection is back: only the days that are missing are asked for.
        service.fail(when: { _ in false })
        let before = service.log.count
        #expect(await sync.refresh(now: now + 120) == .unchanged)
        let asked = service.log.dropFirst(before)
        #expect(!asked.contains { $0.hasSuffix("/terminals") })
        #expect(asked.filter { $0.contains("/days/") }.map { String($0.suffix(10)) } == (10...20).map { "2026-12-\($0)" })
        #expect(read.state.cached == Coverage(start: "2026-12-06", end: "2026-12-21"))
        #expect(read.state.lastSyncError == nil)
        #expect(read.state.lastSync == now + 120)
    }

    /// A refusal is held for the time it names, with the days before it in use.
    @Test func aNewVersionIsUsedUpToARefusal() async throws {
        try await publishB()
        service.answer(day("v-b", "2026-12-10"), status: 503, retryAfter: 300)
        failure(await sync.refresh(now: now + 60), changed: true, "refused")
        #expect(read.manifest?.schedule.version == "v-b")
        #expect(read.state.cached?.end == "2026-12-10")
        #expect(await sync.held)
        #expect(await sync.retryWait == 300)
    }

    /// Without today's file the old version stays, and the failure is the refusal, never "no days".
    @Test func aRefusalOfTodaysFileKeepsTheOldVersion() async throws {
        try await publishB()
        service.answer(day("v-b", "2026-12-07"), status: 503, retryAfter: 300)
        let refused = String(describing: SyncEngine.SyncError.refused(status: 503, retryAfter: 300))
        #expect(await sync.refresh(now: now + 60) == .failed(refused))
        #expect(read.manifest?.schedule.version == "v-a")
        #expect(read.state.cached == Coverage(start: "2026-12-06", end: "2026-12-21"))
        #expect(await sync.retryWait == 300)
    }

    /// Yesterday's file is missing and a later one refused: the refusal says when to try again.
    @Test func aRefusalOutranksADayTheServiceDoesNotHave() async throws {
        try await publishB()
        var b = try ServiceTimetable.demo(version: "v-b", around: now)
        b.days["2026-12-06"] = nil
        let other = FakeService()
        other.serve(b)
        other.answer(day("v-b", "2026-12-10"), status: 503, retryAfter: 300)
        let engine = SyncEngine(config: .init(baseURL: other.baseURL), store: store, session: other.session, uptime: uptime.read)
        let refused = String(describing: SyncEngine.SyncError.refused(status: 503, retryAfter: 300))
        #expect(await engine.refresh(now: now + 60) == .failed(refused, changed: true))
        #expect(read.state.cached == Coverage(start: "2026-12-07", end: "2026-12-10"))
        #expect(await engine.retryWait == 300)
    }

    /// The connection drops at yesterday's file: today's, left by an earlier try, is enough to use the new version.
    @Test func todaysFileFromAnEarlierTryIsEnough() async throws {
        try await publishB()
        service.fail(when: { $0.contains("/versions/v-b/days/") })
        failure(await sync.refresh(now: now + 60), changed: false, "nothing came")
        #expect(read.manifest?.schedule.version == "v-a")

        let staging = try store.stage(version: "v-b")
        let today = try #require(try ServiceTimetable.demo(version: "v-b", around: now).days["2026-12-07"])
        try staging.writeRaw(today, to: "days/2026-12-07.json")
        failure(await sync.refresh(now: now + 120), changed: true, "yesterday's didn't come")
        #expect(read.manifest?.schedule.version == "v-b")
        #expect(read.state.cached == Coverage(start: "2026-12-07", end: "2026-12-08"))
    }

    /// The version on the device: the days that came count, and stopping at the same day again is nothing new.
    @Test func moreDaysOfTheSameVersionAreKept() async throws {
        service.serve(try .demo(version: "v-a", around: now))
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        store.removeDays(from: "2026-12-10")
        store.updateState { $0.cached = Coverage(start: "2026-12-06", end: "2026-12-10") }
        let stop = day("v-a", "2026-12-12")
        service.fail(when: { $0 == stop })
        failure(await sync.refresh(now: now + 60), changed: true, "two more days came")
        #expect(read.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
        failure(await sync.refresh(now: now + 120), changed: false, "none came")
        #expect(read.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
        #expect(read.state.lastSync == now)
    }
}
