import Foundation
import Testing

@testable import WhenBoatKit

/// docs/flows/timetable-data.md "Sync the timetable": a day the coverage
/// promises and the service doesn't have.
@Suite("Timetable sync: days the service doesn't have")
struct SyncMissingDayTests {
    /// A new version with yesterday's file and not today's has no boats for
    /// today: the old one goes on answering, and the sync has failed.
    @Test func aNewVersionWithoutTodaysFileKeepsTheOldOne() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        var b = try ServiceTimetable.demo(version: "v-b", around: now)
        b.days["2026-12-07"] = nil
        service.serve(b)
        #expect(await sync.refresh(now: now + 60) == .failed(String(describing: SyncEngine.SyncError.noDays)))
        let other = SnapshotStore(directory: store.directory)
        #expect(other.manifest?.schedule.version == "v-a")
        #expect(other.state.lastSync == now)
        #expect(ClockState.make(settings: commuteSettings(), store: other, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)

        // Today's file arrives: the new version answers.
        service.serve(try .demo(version: "v-b", around: now))
        #expect(await sync.refresh(now: now + 120) == .updated(version: "v-b"))
    }

    /// A new version whose coverage ends before today has no file for today to wait for.
    @Test func aNewVersionThatEndsBeforeTodayIsUsed() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        service.serve(try .demo(version: "v-b", around: now).covering(Coverage(start: "2026-12-01", end: "2026-12-07")))
        #expect(await sync.refresh(now: now) == .updated(version: "v-b"))
        #expect(store.state.cached == Coverage(start: "2026-12-06", end: "2026-12-07"))
    }

    /// The service has no file for Saturday. The days before it are kept, the
    /// sync has failed, and the next one asks for Saturday again.
    @Test func aMissingDayInsideTheCoverageIsAFailedSync() async throws {
        let now = DemoData.screenshotInstant
        let whole = try ServiceTimetable.demo(version: "v-a", around: now)
        let service = FakeService()
        service.serve(whole)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        store.removeDays(from: "2026-12-10")
        store.updateState { $0.cached = Coverage(start: "2026-12-06", end: "2026-12-10") }

        var holed = whole
        holed.days["2026-12-12"] = nil
        service.serve(holed)
        let missing = String(describing: SyncEngine.SyncError.missingDay("2026-12-12"))
        #expect(await sync.refresh(now: now + 60) == .failed(missing, changed: true))
        #expect(store.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"), "the days that came are kept")
        #expect(store.state.lastSync == now, "the time of the last good sync doesn't move")
        #expect(store.state.lastSyncError == missing)

        // Still missing: asked for again, with nothing new for the screen.
        let before = service.log.count
        #expect(await sync.refresh(now: now + 120) == .failed(missing))
        #expect(service.log.dropFirst(before).filter { $0.contains("/days/") }.map { $0.suffix(10) } == ["2026-12-12"])

        service.serve(whole)
        #expect(await sync.refresh(now: now + 180) == .unchanged)
        #expect(store.state.cached?.end == "2026-12-21")
        #expect(store.state.lastSync == now + 180)
        #expect(store.state.lastSyncError == nil)
    }

    /// A new version that has today's file is used, though a later day of it is missing.
    @Test func aNewVersionWithALaterDayMissingIsUsedAndHasFailed() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        var b = try ServiceTimetable.demo(version: "v-b", around: now)
        b.days["2026-12-12"] = nil
        service.serve(b)
        let missing = String(describing: SyncEngine.SyncError.missingDay("2026-12-12"))
        #expect(await sync.refresh(now: now + 60) == .failed(missing, changed: true))
        let other = SnapshotStore(directory: store.directory)
        #expect(other.manifest?.schedule.version == "v-b")
        #expect(other.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
        #expect(other.state.lastSync == now)
        #expect(other.state.lastSyncError == missing)
    }

    /// Yesterday's file is only for boats after midnight: without it, today and the days after it are fetched all the same.
    @Test func aMissingYesterdayDoesNotHoldBackToday() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        var a = try ServiceTimetable.demo(version: "v-a", around: now)
        a.days["2026-12-06"] = nil
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        let missing = String(describing: SyncEngine.SyncError.missingDay("2026-12-06"))
        #expect(await sync.refresh(now: now) == .failed(missing, changed: true))
        #expect(store.state.cached == Coverage(start: "2026-12-07", end: "2026-12-21"))
        #expect(ClockState.make(settings: commuteSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }

    /// Without a coverage nothing promised the day: the days end there, and the sync worked.
    @Test func withoutACoverageAMissingDayIsTheEnd() async throws {
        let now = DemoData.screenshotInstant
        var a = try ServiceTimetable.demo(version: "v-a", around: now).covering(nil)
        a.days = a.days.filter { $0.key < "2026-12-12" }
        let service = FakeService()
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        #expect(store.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
        #expect(await sync.refresh(now: now + 60) == .unchanged)
        #expect(store.state.lastSync == now + 60)
    }

    /// A time nothing can read, or a link that isn't one, fails the sync and leaves the timetable in use alone.
    @Test func anUnreadableTimeOrLinkFailsTheSync() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))

        var badTime = try ServiceTimetable.demo(version: "v-b", around: now)
        var day = try JSONDecoder.wb.decode(DayFile.self, from: try #require(badTime.days["2026-12-07"]))
        day.trips[0].stops[0].departure = "2026-12-07 soon"
        badTime.days["2026-12-07"] = try JSONEncoder.wb.encode(day)
        service.serve(badTime)
        #expect(await sync.refresh(now: now + 60) == .failed(String(describing: SyncEngine.SyncError.mismatch("day 2026-12-07"))))

        var badLink = try ServiceTimetable.demo(version: "v-c", around: now)
        var manifest = try JSONDecoder.wb.decode(Manifest.self, from: badLink.manifest)
        manifest.links.terminals = "http://["
        badLink.manifest = try JSONEncoder.wb.encode(manifest)
        service.serve(badLink)
        guard case .failed = await sync.refresh(now: now + 120) else {
            Issue.record("a malformed link must fail the sync")
            return
        }
        #expect(SnapshotStore(directory: store.directory).manifest?.schedule.version == "v-a")
        #expect(ClockState.make(settings: commuteSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }
}
