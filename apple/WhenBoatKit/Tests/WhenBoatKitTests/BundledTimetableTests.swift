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
        #expect(doc.days.keys.min() == s.coverage.start)
        #expect(doc.terminals.terminals.contains { $0.id == "sf-ferry-building" })
    }

    /// The bundle carries all four operators the service publishes (San
    /// Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry and
    /// Treasure Island Ferry), with their terminals. The store
    /// listings name the same four.
    @Test func carriesEveryOperatorAndItsTerminals() throws {
        let doc = try BundledTimetable.decode(Data(contentsOf: Self.dataURL))
        let operators = Set(doc.manifest.schedule.operators?.map(\.id) ?? [])
        #expect(operators == ["sfbayferry", "goldengateferry", "angelislandferry", "treasureislandferry"])
        let terminals = Set(doc.terminals.terminals.map(\.id))
        for id in ["alameda-seaplane", "larkspur", "tiburon-21-main", "angel-island", "treasure-island", "sf-ferry-building"] {
            #expect(terminals.contains(id), "\(id)")
        }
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
        #expect(BundledTimetable.skipReason(sidecar: s, cached: cached, installedBundle: "sb-other", now: now) == nil)
        #expect(BundledTimetable.skipReason(sidecar: s, cached: cached, installedBundle: s.version, now: now) != nil)
        #expect(BundledTimetable.skipReason(sidecar: s, cached: nil, installedBundle: s.version, now: now) == nil)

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
        #expect(HeadlineParts(headline: "Leave here in 12 min")?.lead == "Leave here in")
        #expect(HeadlineParts(headline: "Leave 5th Ave in 1 hr 15 min")?.lead == "Leave 5th Ave in")
        #expect(HeadlineParts(headline: "Leave in 12 min")?.lead == "Leave in")
        #expect(HeadlineParts(headline: "Sal de 5 Palmas en 12 min", lang: "es")?.lead == "Sal de 5 Palmas en")
        #expect(HeadlineParts(headline: "Leave here in 12 min")?.figures == [.init(number: "12", unit: "min")])
        #expect(
            HeadlineParts(headline: "Leave here in 1 hr 15 min")?.figures == [
                .init(number: "1", unit: "hr"), .init(number: "15", unit: "min"),
            ])
        #expect(HeadlineParts(headline: "Leave here in 2 hr")?.figures == [.init(number: "2", unit: "hr")])
        #expect(HeadlineParts(headline: "Leave at 18:50")?.figures == [.init(number: "18:50", unit: nil)])
        #expect(HeadlineParts(headline: "Leave now") == nil)
        #expect(HeadlineParts(headline: "No more boats today") == nil)
        #expect(HeadlineParts(headline: "Timetable expired") == nil)
    }

    /// The split is read from the catalog in the answer's language, as
    /// Android's `countdownLayout` and the web's `headlineLayout` do: before,
    /// only the English words split and every translated panel drew
    /// `Sal de aquí en 11 min` as one small line.
    @Test func splitsEveryLanguageFromTheCatalog() {
        let es = HeadlineParts(headline: "Sal de aquí en 11 min", lang: "es")
        #expect(es?.lead == "Sal de aquí en")
        #expect(es?.figures == [.init(number: "11", unit: "min")])
        #expect(
            HeadlineParts(headline: "Sal de aquí en 1 h 15 min", lang: "es")?.figures == [
                .init(number: "1", unit: "h"), .init(number: "15", unit: "min"),
            ])
        #expect(HeadlineParts(headline: "Sal a las 18:50", lang: "es")?.lead == "Sal a las")
        #expect(HeadlineParts(headline: "Sal a la 1:20", lang: "es")?.figures == [.init(number: "1:20", unit: nil)])
        #expect(HeadlineParts(headline: "Umalis dito sa loob ng 11 min", lang: "tl")?.lead == "Umalis dito sa loob ng")
        #expect(HeadlineParts(headline: "Umalis dito sa loob ng 2 oras", lang: "tl")?.figures == [.init(number: "2", unit: "oras")])
        #expect(HeadlineParts(headline: "Đi từ đây sau 11 phút", lang: "vi")?.lead == "Đi từ đây sau")
        #expect(
            HeadlineParts(headline: "Đi từ đây sau 1 giờ 5 phút", lang: "vi")?.figures == [
                .init(number: "1", unit: "giờ"), .init(number: "5", unit: "phút"),
            ])
        #expect(HeadlineParts(headline: "Đi lúc 18:50", lang: "vi")?.lead == "Đi lúc")
        // Chinese puts the number first: one line, as on Android and the web.
        #expect(HeadlineParts(headline: "11 分鐘後從這裡出發", lang: "zh-Hant") == nil)
        #expect(HeadlineParts(headline: "1 小時 15 分鐘後從這裡出發", lang: "zh-Hant") == nil)
        #expect(HeadlineParts(headline: "18:50 出發", lang: "zh-Hant") == nil)
        #expect(HeadlineParts(headline: "11 分钟后从这里出发", lang: "zh-Hans") == nil)
        #expect(HeadlineParts(headline: "18:50 出发", lang: "zh-Hans") == nil)
        // Another language's words, and one-line states, never split.
        #expect(HeadlineParts(headline: "Leave here in 12 min", lang: "es") == nil)
        #expect(HeadlineParts(headline: "Sal de aquí en 12 min") == nil)
        #expect(HeadlineParts(headline: "Sal ahora", lang: "es") == nil)
        #expect(HeadlineParts(headline: "Leave here in 12 min", lang: "xx") == nil)
    }

    /// Every countdown and leave-at headline the engine words, in every
    /// language, either splits into pieces that join back exactly or (a
    /// language that starts with its number) stays one line.
    @Test(arguments: engineLanguages)
    func roundTripsTheEnginesWordsInEveryLanguage(_ lang: String) {
        let numberFirst = lang.hasPrefix("zh-")
        let times = ["6:50", "18:50", "1:20", "12:05"]
        let headlines =
            [L10n.tr(lang, "answer.leaveInMin", ["n": "1"]), L10n.tr(lang, "answer.leaveInMin", ["n": "59"])]
            + [L10n.tr(lang, "answer.leaveInHr", ["h": "1"]), L10n.tr(lang, "answer.leaveInHr", ["h": "2"])]
            + [L10n.tr(lang, "answer.leaveInHrMin", ["h": "1", "m": "5"]), L10n.tr(lang, "answer.leaveInHrMin", ["h": "2", "m": "59"])]
            + times.map { L10n.tr(lang, "answer.leaveAt", ["time": $0]) }
        for headline in headlines {
            let parts = HeadlineParts(headline: headline, lang: lang)
            if numberFirst {
                #expect(parts == nil, "\(lang): \(headline)")
            } else {
                #expect(parts?.joined == headline, "\(lang): \(headline)")
                #expect(parts?.figures.first.map { $0.number.first?.isNumber == true } == true, "\(lang): \(headline)")
            }
        }
        #expect(HeadlineParts(headline: L10n.tr(lang, "answer.leaveNow"), lang: lang) == nil)
        #expect(HeadlineParts(headline: L10n.tr(lang, "answer.noMoreToday"), lang: lang) == nil)
    }

    /// The real answer, worded by the engine in Spanish, splits on the panel.
    @Test func splitsTheEnginesSpanishAnswer() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-es-\(UUID().uuidString)"))
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var settings = UserSettings()
        settings.commutes = [DemoData.commute]
        settings.defaultCommuteId = DemoData.commute.id
        let state = try #require(
            ClockState.make(settings: settings, store: store, now: DemoData.screenshotInstant, deviceTimeZone: DemoData.zone, lang: "es"))
        #expect(state.answer.text.headline == "Sal de aquí en 12 min")
        let parts = try #require(state.answer.headlineParts(lang: state.lang))
        #expect(parts.lead == "Sal de aquí en")
        #expect(parts.figures == [.init(number: "12", unit: "min")])
        #expect(state.answer.headlineParts(lang: "en") == nil)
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
            #expect(!headline.hasPrefix("Leave here in") && !headline.hasPrefix("Leave at"))
        }
    }
}
