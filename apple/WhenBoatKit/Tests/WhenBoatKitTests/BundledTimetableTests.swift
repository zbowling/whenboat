import Foundation
import Testing

@testable import WhenBoatKit

/// The real timetable snapshot shipped in the app (apple/WhenBoat/Resources/Timetable),
/// built by service/tools/bundle-snapshot.ts. Dates are taken from its sidecar, so
/// these tests keep passing when the weekly job regenerates it.
@Suite("Bundled timetable snapshot")
struct BundledTimetableTests {
    static let folder = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent()
        .appendingPathComponent("WhenBoat/Resources/Timetable")
    static let dataURL = folder.appendingPathComponent("sfbay-snapshot.deflate")
    static let sidecarURL = folder.appendingPathComponent("sfbay-snapshot.json")
    static let watchFolder = folder.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("WhenBoatWatch/Timetable")

    static func sidecar() throws -> BundledTimetable.Sidecar {
        try JSONDecoder.wb.decode(BundledTimetable.Sidecar.self, from: Data(contentsOf: sidecarURL))
    }

    static func tempStore() -> SnapshotStore {
        SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-bundle-\(UUID().uuidString)"))
    }

    /// 08:00 terminal time on the first Tuesday at least two days into the bundle.
    static func ordinaryMorning(_ s: BundledTimetable.Sidecar) -> Date {
        var date = WBTime.addDays(s.coverage.start, 2)
        while WBTime.isoWeekday(date) != 2 { date = WBTime.addDays(date, 1) }
        return WBTime.instant(date: date, hour: 8, minute: 0, zone: "America/Los_Angeles")
    }

    @Test func decodesTheShippedSnapshot() throws {
        let s = try Self.sidecar()
        let data = try Data(contentsOf: Self.dataURL)
        #expect(BundledTimetable.sha256(data) == s.sha256)
        #expect(data.count == s.bytes.compressed)
        let doc = try BundledTimetable.decode(data)
        #expect(doc.region == "sfbay")
        #expect(doc.manifest.schedule.version == s.version)
        #expect(doc.manifest.schedule.synthetic == false)
        #expect(doc.days.count == s.days)
        #expect(doc.days.keys.sorted().first == s.coverage.start)
        #expect(doc.terminals.terminals.contains { $0.id == "sf-ferry-building" })
    }

    @Test func theWatchShipsTheSameSnapshot() throws {
        let phone = try Data(contentsOf: Self.dataURL)
        let watch = try Data(contentsOf: Self.watchFolder.appendingPathComponent("sfbay-snapshot.deflate"))
        #expect(phone == watch)
    }

    @Test func installsOnAnEmptyCacheAndAnswers() throws {
        let s = try Self.sidecar()
        let now = Self.ordinaryMorning(s)
        let store = Self.tempStore()
        #expect(store.isEmpty)
        let outcome = BundledTimetable.installIfNeeded(into: store, data: Self.dataURL, sidecar: Self.sidecarURL, now: now)
        #expect(outcome == .installed(version: s.version))
        #expect(!store.isEmpty)
        #expect(store.state.scheduleVersion == s.version)
        #expect(store.state.lastSync == nil, "the app still checks the service")
        let today = WBTime.localDate(now, "America/Los_Angeles")
        #expect(store.state.cached == Coverage(start: WBTime.addDays(today, -1), end: s.coverage.end))

        var settings = UserSettings()
        settings.browseRoute = .init(from: "sf-ferry-building", to: "alameda-seaplane")
        settings.browsing = true
        let state = try #require(ClockState.make(settings: settings, store: store, now: now))
        #expect(!state.synthetic)
        #expect(state.answer.state == .leave || state.answer.state == .leaveNow)
        #expect(!state.board.sailings.isEmpty)

        // Launching again changes nothing.
        let again = BundledTimetable.installIfNeeded(into: store, data: Self.dataURL, sidecar: Self.sidecarURL, now: now)
        #expect(again == .skipped("cache already has \(s.version)"))
    }

    @Test func limitsTheDaysWrittenWhenAsked() throws {
        let s = try Self.sidecar()
        let now = Self.ordinaryMorning(s)
        let store = Self.tempStore()
        _ = BundledTimetable.installIfNeeded(into: store, data: Self.dataURL, sidecar: Self.sidecarURL, now: now, maxDays: 7)
        let yesterday = WBTime.addDays(WBTime.localDate(now, "America/Los_Angeles"), -1)
        #expect(store.state.cached == Coverage(start: yesterday, end: WBTime.addDays(yesterday, 7)))
        #expect(store.day(WBTime.addDays(yesterday, 6)) != nil)
        #expect(store.day(WBTime.addDays(yesterday, 7)) == nil)
    }

    @Test func replacesOnlyAnOlderCacheThatItCanReplaceForToday() throws {
        let s = try Self.sidecar()
        let now = Self.ordinaryMorning(s)
        let doc = try BundledTimetable.decode(Data(contentsOf: Self.dataURL))
        var cached = doc.manifest
        cached.schedule.version = "sb-older"
        cached.schedule.publishedAt = "2020-01-01T00:00:00Z"
        #expect(BundledTimetable.skipReason(sidecar: s, cached: cached, now: now) == nil)
        #expect(BundledTimetable.skipReason(sidecar: s, cached: nil, now: now) == nil)

        cached.schedule.publishedAt = "2999-01-01T00:00:00Z"
        #expect(BundledTimetable.skipReason(sidecar: s, cached: cached, now: now) == "cache is newer than the bundle")

        cached.schedule.publishedAt = "2020-01-01T00:00:00Z"
        let past = WBTime.instant(date: WBTime.addDays(s.coverage.end, 3), hour: 8, minute: 0, zone: "America/Los_Angeles")
        #expect(BundledTimetable.skipReason(sidecar: s, cached: cached, now: past) != nil, "never swaps in a bundle that misses today")
    }

    @Test func anExpiredBundleSaysExpiredOnAnEmptyCache() throws {
        let s = try Self.sidecar()
        let later = WBTime.instant(date: WBTime.addDays(s.coverage.end, 10), hour: 8, minute: 0, zone: "America/Los_Angeles")
        let store = Self.tempStore()
        _ = BundledTimetable.installIfNeeded(into: store, data: Self.dataURL, sidecar: Self.sidecarURL, now: later)
        var settings = UserSettings()
        settings.browsing = true
        let state = try #require(ClockState.make(settings: settings, store: store, now: later))
        #expect(state.answer.state == .expired)
    }
}

@Suite("Headline layout")
struct HeadlinePartsTests {
    @Test func splitsCountdownsAndLeaveAtTimes() {
        #expect(HeadlineParts(headline: "Leave in 12 min")?.lead == "Leave in")
        #expect(HeadlineParts(headline: "Leave in 12 min")?.figures == [.init(number: "12", unit: "min")])
        #expect(
            HeadlineParts(headline: "Leave in 1 hr 15 min")?.figures == [.init(number: "1", unit: "hr"), .init(number: "15", unit: "min")])
        #expect(HeadlineParts(headline: "Leave in 2 hr")?.figures == [.init(number: "2", unit: "hr")])
        #expect(HeadlineParts(headline: "Leave at 18:50")?.figures == [.init(number: "18:50", unit: nil)])
        #expect(HeadlineParts(headline: "Leave now") == nil)
        #expect(HeadlineParts(headline: "No more boats today") == nil)
        #expect(HeadlineParts(headline: "Timetable expired") == nil)
    }

    /// Every fixture headline either splits into pieces that join back to the
    /// engine's exact string, or stays one line.
    @Test(arguments: ScenarioCase.all)
    func roundTripsEveryFixtureHeadline(_ c: ScenarioCase) {
        let sc = Fixtures.json("scenarios/\(c.id).json")
        let text = ((sc["expect"] as! [String: Any])["text"] as! [String: Any])[c.style.rawValue] as! [String: Any]
        let headline = text["headline"] as! String
        if let parts = HeadlineParts(headline: headline) {
            #expect(parts.joined == headline)
        } else {
            #expect(!headline.hasPrefix("Leave in") && !headline.hasPrefix("Leave at"))
        }
    }
}
