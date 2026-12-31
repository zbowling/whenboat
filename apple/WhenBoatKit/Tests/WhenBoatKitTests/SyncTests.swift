import Foundation
import Testing

@testable import WhenBoatKit

private func tempStore() -> SnapshotStore {
    SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-sync-\(UUID().uuidString)"))
}

private func commuteSettings() -> UserSettings {
    var s = UserSettings()
    s.commutes = [DemoData.commute]
    s.defaultCommuteId = DemoData.commute.id
    s.clock = .h12
    return s
}

private func browsing(_ from: String, _ to: String) -> UserSettings {
    var s = UserSettings()
    s.browseRoute = .init(from: from, to: to)
    s.browsing = true
    s.clock = .h12
    return s
}

/// What a rider would see: enough of the answer to tell two timetables apart.
private func shown(_ state: ClockState?) -> String {
    guard let s = state else { return "no state" }
    return "\(s.answer.state.rawValue)|\(s.answer.text.headline)|\(s.answer.text.detail)|\(s.answer.primary?.sailing.id ?? "-")"
}

@Suite("Timetable sync: offline coverage, staged replacement, realtime")
struct SyncTests {
    // MARK: A same-version refresh keeps the installed days

    /// Install the bundle, refresh successfully against the same version, go
    /// offline, and answer three weeks later: past the 14-day download window
    /// but inside the bundle. A refresh that shortened the recorded coverage
    /// to the window would make this say `Timetable expired`.
    @Test func aSameVersionRefreshKeepsBundledDaysBeyondTheWindow() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        var later = WBTime.addDays(WBTime.localDate(now, "America/Los_Angeles"), 16)
        while WBTime.isoWeekday(later) != 2 { later = WBTime.addDays(later, 1) }
        try #require(later < s.coverage.end, "the bundle covers three weeks ahead")
        let laterMorning = WBTime.instant(date: later, hour: 8, minute: 0, zone: "America/Los_Angeles")

        let store = tempStore()
        #expect(
            BundledTimetable.installIfNeeded(
                into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
                == .installed(version: s.version))
        let service = FakeService()
        service.serve(try .bundled(BundledTimetable.decode(Data(contentsOf: BundledTimetableTests.dataURL))))
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        let outcome = await sync.refresh(now: now)
        #expect(outcome == .unchanged)
        #expect(store.state.lastSync == now)
        #expect(!service.log.contains { $0.contains("/days/") }, "nothing re-downloaded: the service has the bundled version")
        #expect(store.state.cached?.end == s.coverage.end, "the recorded coverage still reaches the end of the bundle")

        // Offline from here on; a fresh process reads the store.
        service.offline()
        let reopened = SnapshotStore(directory: store.directory)
        let route = browsing("sf-ferry-building", "alameda-seaplane")
        let answer = try #require(ClockState.make(settings: route, store: reopened, now: laterMorning))
        #expect(answer.answer.state != .expired)
        #expect(answer.answer.state == .leave || answer.answer.state == .leaveNow)
        // The correct answer: what the bundle itself says for that morning.
        let reference = tempStore()
        BundledTimetable.installIfNeeded(
            into: reference, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: laterMorning)
        #expect(shown(answer) == shown(ClockState.make(settings: route, store: reference, now: laterMorning)))

        // A genuinely expired timetable still says so.
        let expiredAt = WBTime.instant(date: WBTime.addDays(s.coverage.end, 2), hour: 8, minute: 0, zone: "America/Los_Angeles")
        let expired = try #require(ClockState.make(settings: route, store: reopened, now: expiredAt))
        #expect(expired.answer.state == .expired)
        #expect(expired.answer.text.headline == "Timetable expired")
    }

    /// Same version, the cache lacks days the window wants (a widget installed
    /// a few days): they are downloaded and the run extends to the end.
    @Test func aSameVersionRefreshFillsTheWindow() async throws {
        let now = DemoData.screenshotInstant
        let a = try ServiceTimetable.demo(version: "v-a", around: now)
        let service = FakeService()
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        store.removeDays(from: "2026-12-10")
        #expect(await sync.refresh(now: now) == .unchanged)
        #expect(store.state.cached == Coverage(start: "2026-12-06", end: "2026-12-21"))
        #expect(store.hasDay("2026-12-20"))
    }

    // MARK: Atomic replacement

    /// A version change interrupted after the first new day: the old manifest,
    /// catalog and days stay together for every reader (a separate store
    /// instance, as a widget process has), during and after the failed
    /// refresh. The retry then switches everything at once.
    @Test func anInterruptedVersionChangeKeepsThePreviousTimetable() async throws {
        let now = DemoData.screenshotInstant
        let settings = commuteSettings()
        let a = try ServiceTimetable.demo(version: "v-a", around: now)
        // Version B drops the 5:20 PM from San Francisco: the answer changes.
        let b = try ServiceTimetable.demo(version: "v-b", around: now, dropping: ["SEA-sf--1720"])
        let service = FakeService()
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        let answerA = shown(ClockState.make(settings: settings, store: store, now: now, deviceTimeZone: DemoData.zone))
        #expect(answerA.contains("5:20 ferry"))

        // What a reader in another process sees at a moment of the refresh.
        @Sendable func view() -> String {
            let other = SnapshotStore(directory: store.directory)
            let days = (0..<15).compactMap { other.day(WBTime.addDays("2026-12-06", $0))?.schedule.version }
            return [
                other.manifest?.schedule.version ?? "-", other.terminals?.scheduleVersion ?? "-", other.state.scheduleVersion ?? "-",
                Set(days).sorted().joined(separator: "+"), "\(days.count)",
                shown(ClockState.make(settings: settings, store: other, now: now, deviceTimeZone: DemoData.zone)),
            ].joined(separator: " / ")
        }
        let before = view()
        #expect(before.hasPrefix("v-a / v-a / v-a / v-a / 15"))

        // B is published; the connection drops after its first day downloaded.
        service.serve(b)
        let seen = Seen()
        service.fail(when: { $0.contains("/versions/v-b/days/") && !$0.hasSuffix("/2026-12-06") }, onFail: { _ in seen.add(view()) })
        guard case .failed = await sync.refresh(now: now) else {
            Issue.record("the interrupted refresh must fail")
            return
        }
        #expect(seen.values.first == before, "readers kept the previous timetable during the refresh")
        #expect(view() == before, "and after it")
        #expect(store.state.lastSyncError != nil)
        #expect(shown(ClockState.make(settings: settings, store: store, now: now, deviceTimeZone: DemoData.zone)) == answerA)

        // The retry succeeds and resumes: the day it already has isn't fetched again.
        service.fail(when: { _ in false })
        let requestsBefore = service.log.count
        #expect(await sync.refresh(now: now) == .updated(version: "v-b"))
        #expect(!service.log.dropFirst(requestsBefore).contains("/v1/regions/sfbay/versions/v-b/days/2026-12-06"))
        let after = view()
        #expect(after.hasPrefix("v-b / v-b / v-b / v-b / 15"))
        let fresh = tempStore()
        let freshSync = SyncEngine(config: .init(baseURL: service.baseURL), store: fresh, session: service.session)
        #expect(await freshSync.refresh(now: now) == .updated(version: "v-b"))
        #expect(after.hasSuffix(shown(ClockState.make(settings: settings, store: fresh, now: now, deviceTimeZone: DemoData.zone))))
        #expect(!after.contains("5:20 ferry"))

        // Old generations don't pile up: the live one and the one it replaced.
        let c = try ServiceTimetable.demo(version: "v-c", around: now)
        service.serve(c)
        #expect(await sync.refresh(now: now) == .updated(version: "v-c"))
        let folders = try FileManager.default.contentsOfDirectory(atPath: store.directory.appendingPathComponent("versions").path)
        #expect(folders.count == 2)
    }

    /// A new version whose first day isn't published yet never replaces a
    /// working timetable with an empty one.
    @Test func aNewVersionWithoutDaysKeepsTheOldOne() async throws {
        let now = DemoData.screenshotInstant
        let service = FakeService()
        service.serve(try .demo(version: "v-a", around: now))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        var b = try ServiceTimetable.demo(version: "v-b", around: now)
        b.days = [:]
        service.serve(b)
        #expect(await sync.refresh(now: now) == .failed(String(describing: SyncEngine.SyncError.noDays)))
        #expect(SnapshotStore(directory: store.directory).manifest?.schedule.version == "v-a")
        #expect(ClockState.make(settings: commuteSettings(), store: store, now: now, deviceTimeZone: DemoData.zone)?.answer.state == .leave)
    }

    /// A store written before generations (flat files, possibly mixed by an
    /// old interrupted refresh) is restaged once, even for the same version.
    /// Files of the other version are downloaded again; files of this version
    /// are kept, not re-downloaded.
    @Test func aFlatStoreFromBeforeGenerationsIsRestagedOnce() async throws {
        let now = DemoData.screenshotInstant
        let a = try ServiceTimetable.demo(version: "v-a", around: now)
        let old = try ServiceTimetable.demo(version: "v-old", around: now)
        let store = tempStore()
        try store.writeRaw(a.manifest, to: "manifest.json")
        try store.writeRaw(old.terminals, to: "terminals.json")
        // Mixed: an interrupted refresh left v-old days among the v-a ones.
        let mixed = ["2026-12-06": a, "2026-12-07": old, "2026-12-08": a, "2026-12-09": old]
        for (date, t) in mixed { try store.writeRaw(try #require(t.days[date]), to: "days/\(date).json") }
        store.updateState { $0.scheduleVersion = "v-a" }
        #expect(store.state.generation == nil)
        let service = FakeService()
        service.serve(a)
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-a"))
        let other = SnapshotStore(directory: store.directory)
        #expect(other.state.generation != nil)
        #expect(other.terminals?.scheduleVersion == "v-a")
        let days = (0..<15).map { WBTime.addDays("2026-12-06", $0) }
        #expect(days.allSatisfy { other.day($0)?.schedule.version == "v-a" })
        let fetched = Set(service.log.filter { $0.contains("/days/") }.map { String($0.suffix(10)) })
        #expect(fetched.isSuperset(of: ["2026-12-07", "2026-12-09"]), "the other version's days are downloaded again")
        #expect(fetched.isDisjoint(with: ["2026-12-06", "2026-12-08"]), "this version's days are kept")
        #expect(service.log.contains(a.terminalsPath), "the other version's catalog is replaced")
        #expect(await sync.refresh(now: now) == .unchanged)
    }

    /// The upgrade from a store written before generations: the bundle was
    /// installed in the flat layout (every day to the end of its coverage) and
    /// the service still publishes that version. The one-time restage keeps
    /// every installed day: nothing is downloaded again, and three weeks later,
    /// offline, the answer is the bundle's own, never `Timetable expired`
    /// with the days on disk.
    @Test func upgradingAFlatBundledStoreKeepsItsDays() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let zone = "America/Los_Angeles"
        let doc = try BundledTimetable.decode(Data(contentsOf: BundledTimetableTests.dataURL))
        // The flat store the previous release wrote: catalog, days from yesterday, manifest, state.
        let store = tempStore()
        let yesterday = WBTime.addDays(WBTime.localDate(now, zone), -1)
        try store.write(doc.terminals, to: "terminals.json")
        for (date, day) in doc.days where date >= yesterday { try store.write(day, to: "days/\(date).json") }
        try store.write(doc.manifest, to: "manifest.json")
        store.updateState {
            $0.scheduleVersion = s.version
            $0.cached = Coverage(start: yesterday, end: s.coverage.end)
        }
        #expect(store.state.generation == nil)
        #expect(FileManager.default.fileExists(atPath: store.directory.appendingPathComponent("days/\(yesterday).json").path))

        let service = FakeService()
        service.serve(try .bundled(doc))
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: s.version))
        #expect(store.state.generation != nil, "moved into a generation")
        #expect(!service.log.contains { $0.contains("/days/") }, "no installed day is downloaded again")
        #expect(store.state.cached == Coverage(start: yesterday, end: s.coverage.end))
        #expect(await sync.refresh(now: now) == .unchanged)
        #expect(store.state.cached?.end == s.coverage.end)

        // Offline, a widget process, more than two weeks later (a Tuesday).
        service.offline()
        var later = WBTime.addDays(WBTime.localDate(now, zone), 16)
        while WBTime.isoWeekday(later) != 2 { later = WBTime.addDays(later, 1) }
        try #require(later < s.coverage.end)
        let laterMorning = WBTime.instant(date: later, hour: 8, minute: 0, zone: zone)
        let route = browsing("sf-ferry-building", "alameda-seaplane")
        let answer = try #require(ClockState.make(settings: route, store: SnapshotStore(directory: store.directory), now: laterMorning))
        #expect(answer.answer.state != .expired)
        let reference = tempStore()
        BundledTimetable.installIfNeeded(
            into: reference, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: laterMorning)
        #expect(shown(answer) == shown(ClockState.make(settings: route, store: reference, now: laterMorning)))
    }

    /// Overlapping refreshes (the watch's launch task and its scene becoming
    /// active, each starting one) share one download. Staging the same
    /// version into one folder twice would fetch every file twice, and the
    /// second commit would find its staging folder moved away and fail.
    @Test func overlappingRefreshesShareOneDownload() async throws {
        let now = DemoData.screenshotInstant
        let a = try ServiceTimetable.demo(version: "v-a", around: now)
        let service = FakeService()
        service.serve(a)
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        async let first = sync.refresh(now: now)
        async let second = sync.refresh(now: now)
        let outcomes = await [first, second]
        #expect(outcomes == [.updated(version: "v-a"), .updated(version: "v-a")])
        #expect(store.state.lastSyncError == nil)
        #expect(service.log.filter { $0.hasSuffix("/manifest") }.count == 1)
        let days = service.log.filter { $0.contains("/days/") }
        #expect(days.count == Set(days).count, "no day is downloaded twice")
        #expect(days.count == 15)
        let folders = try FileManager.default.contentsOfDirectory(atPath: store.directory.appendingPathComponent("versions").path)
        #expect(folders.count == 1 && !folders[0].hasSuffix(".staging"), "one generation, no staging folder left behind")
        // Once it is done, the next call refreshes again (a 304 here).
        #expect(await sync.refresh(now: now) == .unchanged)
        #expect(service.log.filter { $0.hasSuffix("/manifest") }.count == 2)
    }

    /// A bundled install replaces an older cache in one switch too.
    @Test func theBundledInstallSwitchesInOneStep() throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let store = tempStore()
        DemoData.install(into: store, now: now)
        let demoGeneration = store.state.generation
        #expect(demoGeneration != nil)
        var cached = try #require(store.manifest)
        cached.schedule.synthetic = false
        // Pretend the demo cache is an old real one the bundle supersedes.
        try store.write(cached, to: "manifest.json")
        let outcome = BundledTimetable.installIfNeeded(
            into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
        #expect(outcome == .installed(version: s.version))
        let other = SnapshotStore(directory: store.directory)
        #expect(other.manifest?.schedule.version == s.version)
        #expect(other.terminals?.scheduleVersion == s.version)
        #expect(other.state.generation != demoGeneration)
    }

    /// The service goes back to an older timetable than the bundle: the sync
    /// takes it, and later launches leave it alone, also once the store is
    /// read afresh. A different bundle (an app update) still installs.
    @Test func aBundleTheServiceReplacedIsNotInstalledAgain() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let store = tempStore()
        func launch(_ store: SnapshotStore) -> BundledTimetable.Outcome {
            BundledTimetable.installIfNeeded(
                into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
        }
        #expect(launch(store) == .installed(version: s.version))

        var older = try ServiceTimetable.demo(version: "sb-older", around: now)
        var manifest = try JSONDecoder.wb.decode(Manifest.self, from: older.manifest)
        manifest.schedule.publishedAt = "2020-01-01T00:00:00Z"
        older.manifest = try JSONEncoder.wb.encode(manifest)
        let service = FakeService()
        service.serve(older)
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "sb-older"))
        #expect(store.manifest?.schedule.version == "sb-older")

        let relaunched = SnapshotStore(directory: store.directory)
        #expect(launch(relaunched) == .skipped("the service replaced \(s.version)"))
        #expect(relaunched.manifest?.schedule.version == "sb-older")

        relaunched.updateState { $0.bundleVersion = "sb-previous-bundle" }
        #expect(launch(relaunched) == .installed(version: s.version))
    }

    /// Reset puts back the bundled timetable without ever emptying the store:
    /// a widget or App Intent reading during the reset finds the old timetable
    /// or the new one, never nothing (it would install its own few days into
    /// the same staging folder), so Reset never removes everything first.
    @Test func aResetNeverEmptiesTheStoreForOtherReaders() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let today = WBTime.localDate(now, "America/Los_Angeles")
        // A cache holding a newer downloaded version, its realtime overlay and ETags.
        let service = FakeService()
        service.serve(try .demo(version: "v-downloaded", around: now))
        service.serveRealtime(Data(#"{"apiVersion":1,"region":"sfbay","status":"fresh","trips":[],"alerts":[]}"#.utf8))
        let store = tempStore()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.refresh(now: now) == .updated(version: "v-downloaded"))
        try store.writeRaw(Data(#"{"apiVersion":1,"region":"sfbay","status":"fresh","trips":[],"alerts":[]}"#.utf8), to: "realtime.json")
        store.updateState { $0.realtimeETag = "\"rt\"" }

        // Another process reads the store over and over while the reset runs.
        let done = Seen()
        let empties = Seen()
        let reads = Seen()
        let directory = store.directory
        let reader = Thread {
            while done.values.isEmpty {
                let other = SnapshotStore(directory: directory)
                if other.manifest == nil || other.terminals == nil || !other.hasDay(today) { empties.add("empty") }
                reads.add("read")
            }
        }
        reader.start()
        while reads.values.isEmpty { try await Task.sleep(for: .milliseconds(1)) }
        let outcome = BundledTimetable.reinstall(
            into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
        let readsDuring = reads.values.count
        done.add("done")
        #expect(outcome == .installed(version: s.version))
        #expect(readsDuring > 1)
        #expect(empties.values.isEmpty, "a reader found the store empty \(empties.values.count) times")

        let after = SnapshotStore(directory: store.directory)
        #expect(after.manifest?.schedule.version == s.version)
        #expect(after.realtime == nil, "the realtime overlay goes with the old timetable")
        #expect(after.state.manifestETag == nil && after.state.realtimeETag == nil && after.state.lastSync == nil)
        #expect(after.state.cached == Coverage(start: WBTime.addDays(today, -1), end: s.coverage.end))
    }

    /// The watch (and a widget) install a few days; the app then adds the rest
    /// of the same bundled version instead of skipping it.
    @Test func aShortSameVersionCacheIsExtendedFromTheBundle() throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let store = tempStore()
        let urls = (BundledTimetableTests.dataURL, BundledTimetableTests.sidecarURL)
        #expect(
            BundledTimetable.installIfNeeded(into: store, data: urls.0, sidecar: urls.1, now: now, maxDays: 3)
                == .installed(version: s.version))
        #expect(
            BundledTimetable.installIfNeeded(into: store, data: urls.0, sidecar: urls.1, now: now, maxDays: 3)
                == .skipped("cache already has \(s.version)"))
        #expect(
            BundledTimetable.installIfNeeded(into: store, data: urls.0, sidecar: urls.1, now: now)
                == .extended(version: s.version, through: s.coverage.end))
        #expect(store.state.cached?.end == s.coverage.end)
        #expect(
            BundledTimetable.installIfNeeded(into: store, data: urls.0, sidecar: urls.1, now: now)
                == .skipped("cache already has \(s.version)"))
    }

    // MARK: Realtime while visible

    /// First launch: the bundled manifest has no realtime, so nothing polls.
    /// The manifest sync then learns that realtime exists; polling starts at
    /// the advertised interval, applies the overlay (a cancellation moves the
    /// answer), and stops when the screen goes away (the task is cancelled).
    @Test func visiblePollingStartsAfterTheManifestSyncAndStopsWhenCancelled() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let doc = try BundledTimetable.decode(Data(contentsOf: BundledTimetableTests.dataURL))
        let store = tempStore()
        BundledTimetable.installIfNeeded(
            into: store, data: BundledTimetableTests.dataURL, sidecar: BundledTimetableTests.sidecarURL, now: now)
        let service = FakeService()
        let uptime = FakeUptime()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: uptime.read)
        #expect(await sync.realtimePollInterval() == nil, "the bundled manifest advertises no realtime")
        await sync.pollRealtime(sleep: { _ in Issue.record("must not poll without realtime") }, onChange: {})
        #expect(service.log.isEmpty)

        // `links.trips` is read instead of `realtime`, whatever `supported` says.
        var credited = doc.manifest
        #expect(credited.realtimeLink == nil)
        credited.links.trips = "/v1/regions/sfbay/trips"
        #expect(credited.realtimeLink == "/v1/regions/sfbay/trips")

        // The live manifest (same version) turns realtime on, every 30 s.
        service.serve(try .bundled(doc, realtimeEvery: 30))
        let route = browsing("sf-ferry-building", "alameda-seaplane")
        let first = try #require(ClockState.make(settings: route, store: store, now: now)?.answer.primary)
        let observed = WBTime.rfc3339(now, "America/Los_Angeles")
        let rt: [String: Any] = [
            "apiVersion": 1, "region": "sfbay", "status": "fresh", "observedAt": observed, "fetchedAt": observed,
            "trips": [
                [
                    "serviceDate": first.sailing.serviceDate, "tripId": first.sailing.tripId, "status": "cancelled", "observedAt": observed,
                    "stops": [] as [Any],
                ]
            ],
            "alerts": [] as [Any],
        ]
        service.serveRealtime(try JSONSerialization.data(withJSONObject: rt))
        #expect(await sync.refresh(now: now) == .unchanged)
        #expect(await sync.realtimePollInterval() == 30)

        let sleeps = Seen()
        let changes = Seen()
        await sync.pollRealtime(
            sleep: { seconds in
                sleeps.add("\(Int(seconds))")
                uptime.advance(seconds)
                if sleeps.values.count == 3 { throw CancellationError() }
            }, onChange: { changes.add("changed") })
        #expect(sleeps.values == ["30", "30", "30"])
        #expect(changes.values == ["changed"], "the unchanged overlay (304) doesn't reconcile again")
        #expect(service.log.filter { $0.hasSuffix("/realtime") }.count == 3)
        let moved = try #require(ClockState.make(settings: route, store: store, now: now))
        #expect(moved.board.sailings.first { $0.id == first.sailing.id }?.status == .cancelled)
        #expect(moved.answer.primary?.sailing.id != first.sailing.id, "a cancellation removes the sailing from the answer")

        // Leaving the screen cancels the task: polling stops at once. (The
        // last request was a full interval ago, so this one asks at once.)
        let before = service.log.count
        let task = Task { await sync.pollRealtime(onChange: {}) }
        while service.log.count == before { try await Task.sleep(for: .milliseconds(10)) }
        task.cancel()
        await task.value
        try await Task.sleep(for: .milliseconds(50))
        #expect(service.log.count == before + 1)
    }

    /// The watch scene going inactive and active again (seen on a wrist raise
    /// in the simulator), or polling restarting after a manifest sync, starts
    /// a new poll moments after the last request. It waits out the rest of
    /// the interval instead of asking again at once (before: two requests in
    /// the same second on every return to the watch app).
    @Test func aPollRestartedWithinTheIntervalWaitsForTheRest() async throws {
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let doc = try BundledTimetable.decode(Data(contentsOf: BundledTimetableTests.dataURL))
        let store = tempStore()
        let service = FakeService()
        service.serve(try .bundled(doc, realtimeEvery: 30))
        service.serveRealtime(Data(#"{"apiVersion":1,"region":"sfbay","status":"fresh","trips":[],"alerts":[]}"#.utf8))
        let uptime = FakeUptime()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session, uptime: uptime.read)
        #expect(await sync.refresh(now: now) == .updated(version: s.version))
        let requests: @Sendable () -> Int = { service.log.filter { $0.hasSuffix("/realtime") }.count }

        // Shown for 5 s, then the screen goes away.
        let first = Seen()
        await sync.pollRealtime(
            sleep: { seconds in
                first.add("\(Int(seconds))/\(requests())")
                uptime.advance(5)
                throw CancellationError()
            }, onChange: {})
        #expect(first.values == ["30/1"])

        // Back at once: the next request is due 25 s later, not now.
        let second = Seen()
        await sync.pollRealtime(
            sleep: { seconds in
                second.add("\(Int(seconds.rounded()))/\(requests())")
                uptime.advance(seconds)
                if second.values.count == 2 { throw CancellationError() }
            }, onChange: {})
        #expect(second.values == ["25/1", "30/2"])

        // Back after a full interval: it asks at once.
        uptime.advance(60)
        let third = Seen()
        await sync.pollRealtime(
            sleep: { seconds in
                third.add("\(Int(seconds))/\(requests())"); throw CancellationError()
            }, onChange: {})
        #expect(third.values == ["30/3"])
    }
}
