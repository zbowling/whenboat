import Foundation
import Testing

@testable import WhenBoatKit

/// docs/flows/timetable-data.md "Sync the timetable": a day the coverage
/// promises and the service doesn't have, or whose file can't be used.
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
        #expect(
            ClockState.make(settings: demoTripSettings(), store: other, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)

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
        #expect(
            ClockState.make(settings: demoTripSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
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

    /// A later day of a new version that can't be used is a gap like a missing one: the days before it are used, and
    /// it is asked for again.
    @Test(arguments: ["time", "json", "version", "region"])
    func aNewVersionWithALaterDayThatCantBeUsedIsUsedAndHasFailed(_ wrong: String) async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        let whole = try ServiceTimetable.demo(version: "v-b", around: now)
        var b = whole
        var day = try JSONDecoder.wb.decode(DayFile.self, from: try #require(b.days["2026-12-12"]))
        switch wrong {
        case "time": day.trips[0].stops[0].departure = "soon"
        case "version": day.schedule.version = "v-other"
        case "region": day.region = "elsewhere"
        default: break
        }
        b.days["2026-12-12"] = wrong == "json" ? Data("{".utf8) : try JSONEncoder.wb.encode(day)
        service.serve(b)
        let unusable = String(describing: SyncEngine.SyncError.mismatch("day 2026-12-12"))
        #expect(await sync.refresh(now: now + 60) == .failed(unusable, changed: true))
        let other = SnapshotStore(directory: store.directory)
        #expect(other.manifest?.schedule.version == "v-b")
        #expect(other.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
        #expect(other.state.lastSync == now)
        #expect(other.state.lastSyncError == unusable)

        service.serve(whole)
        #expect(await sync.refresh(now: now + 120) == .unchanged)
        #expect(store.state.cached?.end == "2026-12-21")
        #expect(store.state.lastSyncError == nil)
    }

    /// An earlier build's interrupted download can have left a day that can't be used: it is asked for again before
    /// the new version answers.
    @Test(arguments: ["time", "region"])
    func aDayLeftByAnInterruptedDownloadIsChecked(_ wrong: String) async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        let b = try ServiceTimetable.demo(version: "v-b", around: now)
        var day = try JSONDecoder.wb.decode(DayFile.self, from: try #require(b.days["2026-12-07"]))
        if wrong == "time" { day.trips[0].stops[0].departure = "soon" } else { day.region = "elsewhere" }
        try store.stage(version: "v-b").write(day, to: "days/2026-12-07.json")
        service.serve(b)
        #expect(await sync.refresh(now: now + 60) == .updated(version: "v-b"))
        #expect(store.day("2026-12-07")?.region == "sfbay")
        #expect(
            ClockState.make(settings: demoTripSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }

    /// A file saved before syncs refused it: it is removed when it is read back, and the next refresh brings a good one.
    /// Until then no day after it is offered as if that day had no boats.
    @Test(arguments: ["2026-12-06", "2026-12-07", "2026-12-08"])
    func aSavedDayWhoseTimesCantBeReadIsAskedForAgain(_ date: String) async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        let whole = store.state.cached
        var day = try #require(store.day(date))
        day.trips[0].stops[0].departure = "soon"
        try store.writeRaw(JSONEncoder.wb.encode(day), to: "days/\(date).json")
        let board = try #require(
            store.board(from: "sf-ferry-building", to: "alameda-seaplane", windowStart: "2026-12-06", days: 4, now: now))
        #expect(!store.hasDay(date))
        #expect(store.state.lastSync == nil)
        let held = date == "2026-12-06" ? Coverage(start: "2026-12-07", end: "2026-12-21") : Coverage(start: "2026-12-06", end: date)
        #expect(store.state.cached == held)
        #expect(
            board.dates.filter { $0.status == .notCovered }.map(\.date)
                == ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"].filter { $0 < held.start || $0 >= held.end })
        #expect(await sync.refresh(now: now + 60) == .unchanged)
        #expect(store.state.cached == whole)
        #expect(
            ClockState.make(settings: demoTripSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }

    /// The published days end at a day the service doesn't have when no coverage promised it, never at one that can't be used.
    @Test func withoutACoverageADayThatCantBeUsedIsStillAFailure() async throws {
        let now = DemoData.screenshotInstant
        var a = try ServiceTimetable.demo(version: "v-a", around: now).covering(nil)
        a.days["2026-12-12"] = Data("{".utf8)
        let service = FakeService()
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        let unusable = String(describing: SyncEngine.SyncError.mismatch("day 2026-12-12"))
        #expect(await sync.refresh(now: now) == .failed(unusable, changed: true))
        #expect(store.state.cached == Coverage(start: "2026-12-06", end: "2026-12-12"))
    }

    /// Today's file with a time nothing can read, or a link that isn't one, leaves the timetable in use alone.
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
        #expect(await sync.refresh(now: now + 60) == .failed(String(describing: SyncEngine.SyncError.noDays)))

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
        #expect(
            ClockState.make(settings: demoTripSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }
}
