import Foundation
import Testing

@testable import WhenBoatKit

/// Two operators in one region, as the screens read it: `ClockState` (what
/// the clock, the Mac menu bar, the watch and each widget timeline entry
/// draw) and the Live Activity's `LiveContent`, built from a store that holds
/// the shared fixture's "standing" world (`operators/cases.json`) as real
/// data: the operators' real names, `synthetic: false`. San Francisco Bay
/// Ferry covers the winter; Golden Gate Ferry's feed ends Sat 2026-12-12, its
/// standing schedule is carried forward to Sun 2027-01-10, and it has lapsed
/// from Mon 2027-01-11. The engine's rules are pinned by
/// `OperatorsFixtureTests`; every time here is made up.
@Suite("Two operators: what the screens read")
struct TwoOperatorStateTests {
    static let mon = "2026-12-07"
    static let mon14 = "2026-12-14"
    static let jan10 = "2027-01-10"
    static let jan11 = "2027-01-11"
    static let zone = "America/Los_Angeles"

    struct World {
        var terminals: [Terminal]
        var operators: [ScheduleOperator]
        var days: [String: DayFile]
        var schedule: ScheduleInfo
    }

    static let world: World = {
        let text = String(bytes: Fixtures.data("operators/cases.json"), encoding: .utf8)!
            .replacingOccurrences(of: "WhenBoat fixture ferries A (synthetic)", with: "San Francisco Bay Ferry")
            .replacingOccurrences(of: "WhenBoat fixture ferries B (synthetic)", with: "Golden Gate Ferry")
            .replacingOccurrences(
                of: "WhenBoat golden fixture (synthetic, not a real timetable)", with: "San Francisco Bay Ferry + Golden Gate Ferry"
            )
            .replacingOccurrences(of: "\"synthetic\": true", with: "\"synthetic\": false")
        let doc = try! JSONSerialization.jsonObject(with: Data(text.utf8)) as! [String: Any]
        let standing = (doc["worlds"] as! [String: Any])["standing"] as! [String: Any]
        let days = Fixtures.decode([String: DayFile].self, standing["days"]!)
        return World(
            terminals: Fixtures.decode([Terminal].self, standing["terminals"]!),
            operators: Fixtures.decode([ScheduleOperator].self, standing["operators"]!),
            days: days, schedule: days[mon]!.schedule)
    }()

    /// The world's day file for `date`: its own, or the same weekday pattern
    /// in the same part of the season.
    static func day(_ date: String) -> DayFile {
        let w = world
        if let own = w.days[date] { return own }
        let weekday = Calendar(identifier: .gregorian).component(.weekday, from: WBTime.parse("\(date)T12:00:00-08:00")!)
        let weekend = weekday == 1 || weekday == 7
        let template: DayFile
        if date >= jan11 {
            template = w.days[jan11]!
        } else if date >= "2026-12-13" {
            template = w.days[weekend ? jan10 : mon14]!
        } else {
            var fromFeed = w.days[weekend ? jan10 : mon]!
            fromFeed.carriedForward = nil
            template = fromFeed
        }
        let moved = String(bytes: try! JSONEncoder().encode(template), encoding: .utf8)!
            .replacingOccurrences(of: "\(template.date)T", with: "\(date)T")
        var file = try! JSONDecoder().decode(DayFile.self, from: Data(moved.utf8))
        file.date = date
        return file
    }

    /// A store holding the manifest, the catalog and the day files from the day before `now` for nine days.
    private func store(now: Date) throws -> (SnapshotStore, URL) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-two-ops-\(UUID().uuidString)")
        let store = SnapshotStore(directory: dir)
        let w = Self.world
        let start = WBTime.addDays(WBTime.localDate(now, Self.zone), -1)
        let end = WBTime.addDays(start, 9)
        let manifest = Manifest(
            apiVersion: 1, region: "sfbay", name: "San Francisco Bay", timeZone: Self.zone,
            schedule: .init(
                version: w.schedule.version, synthetic: false, coverage: w.schedule.coverage, publishedAt: nil, source: w.schedule.source,
                operators: w.operators),
            realtime: .init(supported: false, status: .none, observedAt: nil, pollSeconds: nil),
            operators: [
                .init(
                    id: "sfbayferry", name: "San Francisco Bay Ferry", url: "https://sanfranciscobayferry.com",
                    attribution: "Timetable data from San Francisco Bay Ferry."),
                .init(
                    id: "goldengateferry", name: "Golden Gate Ferry", url: "https://www.goldengate.org/ferry/",
                    attribution: "Timetable data from Golden Gate Ferry."),
            ],
            links: .init(terminals: "", day: "", realtime: ""))
        let staging = try store.stage(version: w.schedule.version)
        try staging.write(
            TerminalCatalog(apiVersion: 1, region: "sfbay", scheduleVersion: w.schedule.version, terminals: w.terminals, retired: []),
            to: "terminals.json")
        var d = start
        while d < end {
            try staging.write(Self.day(d), to: "days/\(d).json")
            d = WBTime.addDays(d, 1)
        }
        try staging.write(manifest, to: "manifest.json")
        try store.commit(staging) {
            $0 = SnapshotStore.State()
            $0.cached = Coverage(start: start, end: end)
            $0.lastSync = now
        }
        return (store, dir)
    }

    /// The clock at `instant`, on the day files saved at `saved` (else at `instant`).
    private func state(_ instant: String, saved: String? = nil, to: String, lang: String = "en") throws -> ClockState {
        let now = try #require(WBTime.parse(instant))
        let (store, dir) = try store(now: #require(WBTime.parse(saved ?? instant)))
        defer { try? FileManager.default.removeItem(at: dir) }
        var s = UserSettings()
        s.browsing = true
        s.browseRoute = .init(region: "sfbay", from: "sf-ferry-building", to: to)
        s.clock = .h12
        return try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: Self.zone, lang: lang))
    }

    /// `s` answered with a location state (`Here.forPair`).
    private static func answered(_ s: ClockState, here: Here?, now: Date) -> ClockState {
        var s = s
        s.here = here
        s.answer = Engine.answer(board: s.board, now: now, plan: s.plan, here: here, deviceTimeZone: zone, style: s.style, lang: s.lang)
        return s
    }

    /// Location on at 4:51, as the main screen answers (`AppModel.tripState`):
    /// the travel table holds the first operator's gates, so the second
    /// operator's pair has no estimate. Before a fix the usual time answers,
    /// and nothing is said of location.
    @Test func theSecondOperatorsGatesAnswerWithTheUsualTime() throws {
        let now = try #require(WBTime.parse("\(Self.mon)T16:51:00-08:00"))
        let (store, dir) = try store(now: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        var settings = UserSettings()
        settings.clock = .h12
        settings.useLocation = true
        func located(_ to: String) throws -> (applies: Bool, state: ClockState) {
            let from = "sf-ferry-building"
            let usual = settings.usualTime(terminal: from, locationOn: true, catalog: store.terminals)
            let s = try #require(
                ClockState.make(
                    settings: settings, store: store, now: now, deviceTimeZone: Self.zone,
                    leg: TripLeg(at: now, from: from, to: to, minutes: usual.minutes, mode: usual.mode), usual: usual,
                    untimed: Pace.untimed(canLocate: false, locationOn: true, source: usual.source)))
            let applies = BoardBuilder.locationApplies(
                .init(try #require(store.terminal(from))), .init(try #require(store.terminal(to))))
            return (applies, s.tripLocated(nil, now: now, deviceTimeZone: Self.zone))
        }
        let larkspur = try located("larkspur")
        #expect(!larkspur.applies)
        #expect(larkspur.state.answer.text.headline == "Leave here in 22 min")
        #expect(larkspur.state.answer.text.detail == "Leave by 5:13 · 5:28 ferry")
        #expect(
            larkspur.state.footnote(operatorWords: [larkspur.state.operatorLine]) == [
                "10 min to the terminal + 5 min early", "Golden Gate Ferry timetable",
            ])
        #expect(
            larkspur.state.footnoteSpoken(operatorWords: [larkspur.state.operatorLine])
                == "10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry timetable")
        // The first operator's pair gets estimates; before a fix comes its words are the same.
        let oakland = try located("oakland")
        #expect(oakland.applies)
        #expect(
            oakland.state.footnote(operatorWords: [oakland.state.operatorLine]) == [
                "10 min to the terminal + 5 min early", "San Francisco Bay Ferry timetable",
            ])
    }

    /// The travel table the app ships.
    private static func shippedTable() throws -> TravelTable {
        let dir = Fixtures.root.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent(
            "apple/WhenBoat/Resources/Travel")
        return try #require(
            TravelTable.load(
                deflate: dir.appendingPathComponent("sfbay-travel.deflate"), sidecar: dir.appendingPathComponent("sfbay-travel.json")))
    }

    /// The main screen for San Francisco to Larkspur at 4:51 with a fix there, as `AppModel.tripState` asks: the table
    /// has the first operator's gates, so `covers` is false.
    @MainActor
    private func larkspur(
        _ lat: Int, _ lon: Int, _ change: (inout UserSettings) -> Void = { _ in }
    ) async throws -> (state: ClockState, found: TripHere?, before: TripHere?, here: HereController) {
        let now = try #require(WBTime.parse("\(Self.mon)T16:51:00-08:00"))
        let (store, dir) = try store(now: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        var settings = UserSettings()
        settings.clock = .h12
        settings.useLocation = true
        change(&settings)
        let table = try Self.shippedTable()
        let fake = FakeLocationProvider(.granted(precise: true))
        let fix = HereFix(latE6: lat, lonE6: lon, accuracyMeters: 10, speedMps: nil, observedAt: now, injected: false)
        fake.fixes = [fix, fix, fix]
        let c = HereController(provider: fake, clock: .fixed(now), loadTable: { table })
        c.setEnabled(true)
        let usual = settings.usualTime(terminal: "sf-ferry-building", locationOn: true, catalog: store.terminals)
        let typed = try #require(
            ClockState.make(
                settings: settings, store: store, now: now, deviceTimeZone: Self.zone,
                leg: TripLeg(at: now, from: "sf-ferry-building", to: "larkspur", minutes: usual.minutes, mode: usual.mode), usual: usual,
                untimed: Pace.untimed(canLocate: false, locationOn: true, source: usual.source)))
        func found() -> TripHere? {
            c.tripHere(
                from: "sf-ferry-building", to: "larkspur", usualMinutes: usual.minutes, settings: settings, covers: false,
                near: Engine.near(board: typed.board, now: now, plan: typed.plan), now: now)
        }
        let before = found()
        c.show()
        await c.settle(until: { c.fix != nil })
        let after = found()
        return (typed.tripLocated(after, now: now, deviceTimeZone: Self.zone, units: .mi), after, before, c)
    }

    /// Standing at either of Golden Gate Ferry's gates is being at the terminal, whichever way the rider gets there.
    @Test @MainActor func theSecondOperatorsGatesAreAtTheTerminal() async throws {
        for (lat, lon) in [(37_796_533, -122_393_763), (37_795_921, -122_392_427)] {
            for way in [GettingThere.walk, .drive] {
                let r = try await larkspur(lat, lon) { $0.setGettingThere(way, from: "sf-ferry-building") }
                #expect(r.state.answer.state == .atTerminal)
                #expect(r.state.answer.text.headline == "Departs in 37 min")
                #expect(r.state.answer.text.detail == "You're at the terminal · 5:28 ferry")
                #expect(r.state.answer.text.next == "Then 5:38 ferry · arrives 6:53")
                #expect(r.state.footnote(operatorWords: [r.state.operatorLine]) == ["Golden Gate Ferry timetable"])
                #expect(r.state.youLine().line == nil)
            }
        }
    }

    /// Away from the gates: how far, with no minutes, and the usual time. The table's other gates never give an
    /// estimate (so the router is never asked), a hold or `Too far to walk`, and the directions stay.
    @Test @MainActor func awayFromTheSecondOperatorsGatesTheDistanceShowsAndTheUsualTimeAnswers() async throws {
        let r = try await larkspur(37_796_533, -122_399_273)
        #expect(r.before?.you != .finding, "no estimate can come of the fix, so nothing says it is being found")
        #expect(r.found?.hereBand == nil && r.found?.held == nil && r.found?.driveFloor == nil && r.found?.straightFloor == nil)
        #expect(r.here.paceHold == nil && r.found?.tooFar == nil)
        #expect(r.state.answer.text.headline == "Leave here in 22 min")
        #expect(r.state.answer.text.detail == "Leave by 5:13 · 5:28 ferry")
        #expect(r.state.youLine().line?.text == "You · 0.3 mi away")
        #expect(
            r.state.footnote(operatorWords: [r.state.operatorLine]) == [
                "10 min to the terminal + 5 min early", "Golden Gate Ferry timetable",
            ])
        #expect(!r.state.hidesDirections(gettingThere: "walk"))
        // `Custom time` keeps its own minutes beside the distance.
        let own = try await larkspur(37_796_533, -122_399_273) {
            $0.terminals["sf-ferry-building"] = TerminalTime(typedMinutes: 10, ownTime: true)
        }
        #expect(own.state.youLine().line?.text == "You · 0.3 mi away · 10 min to the terminal")
    }

    /// The main screen asks about every pair, and says when the table has other gates.
    @Test func theMainScreenAsksAboutThePairTheTableDoesNotCover() throws {
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Trip.swift"))
        #expect(model.contains("if on {\n            found = location.tripHere("))
        #expect(model.contains("covers: applies,"))
    }

    /// A widget, the watch and Siri agree with the main screen: the app never
    /// times the way to these gates, so the default stays. The terminal's own
    /// operator is timed, so its boats show no leave time until the app has.
    @Test func theOtherSurfacesKeepTheUsualTimeForTheSecondOperatorsGates() throws {
        let now = try #require(WBTime.parse("\(Self.mon)T16:51:00-08:00"))
        let (store, dir) = try store(now: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        var settings = UserSettings()
        settings.clock = .h12
        settings.useLocation = true
        func widget(_ to: String) throws -> Answer {
            let from = "sf-ferry-building"
            let leg = TripLeg(at: now, from: from, to: to, minutes: 10, mode: nil)
            let decision = TripDecision(madeAt: now, timeline: [leg], neverTimed: [from])
            return try #require(
                TripSurface.state(settings: settings, store: store, decision: decision, now: now, deviceTimeZone: Self.zone)
            ).answer
        }
        #expect(try widget("larkspur").text.headline == "Leave here in 22 min")
        #expect(try widget("oakland").state == .untimed)
    }

    /// The engine alone (`Here.forPair`, which the app doesn't call): a pair
    /// with no table says `no estimate from here`, and nothing when location is denied.
    @Test func inTheEngineAPairWithNoTableHasNoEstimate() throws {
        let at = "\(Self.mon)T16:51:00-08:00"
        let now = try #require(WBTime.parse(at))
        let s = try state(at, to: "larkspur")
        // A first fix still coming, a band to the other gates: both are "no table" here.
        let located = Self.answered(s, here: Here.forPair(Here(mode: .walk, status: .pending), applies: false), now: now)
        #expect(located.answer.text.headline == "Leave here in 22 min")
        #expect(
            located.footnote(operatorWords: [located.operatorLine]) == [
                "10 min to the terminal + 5 min margin", "no estimate from here", "Golden Gate Ferry timetable",
            ])
        let denied = Self.answered(s, here: Here.forPair(Here(mode: .walk, status: .off, offReason: .denied), applies: false), now: now)
        #expect(
            denied.footnote(operatorWords: [denied.operatorLine]) == [
                "10 min to the terminal + 5 min margin", "Golden Gate Ferry timetable",
            ])
    }

    @Test func theSecondOperatorsPairNamesItsOwnTimetable() throws {
        let s = try state("\(Self.mon)T16:51:00-08:00", to: "larkspur")
        #expect(!s.synthetic)
        #expect(s.to.name == "Larkspur Ferry Terminal")
        // 10 min to the terminal + 5 min margin: the 5:28 means leaving by 5:13.
        #expect(s.answer.text.headline == "Leave here in 22 min")
        #expect(s.answer.text.detail == "Leave by 5:13 · 5:28 ferry")
        // In departure order, whichever arrives first.
        #expect(s.rows(limit: 3, armed: [], now: WBTime.parse("\(Self.mon)T16:51:00-08:00")!).map(\.departure) == ["5:28", "5:38", "6:03"])
        #expect(s.operatorLine == "Golden Gate Ferry timetable")
        #expect(s.footnote(operatorWords: [s.operatorLine]) == ["10 min to the terminal + 5 min margin", "Golden Gate Ferry timetable"])
        #expect(
            s.footnoteSpoken(operatorWords: [s.operatorLine])
                == "10 minutes to the terminal, plus 5 minutes' margin. Golden Gate Ferry timetable")
        // Chinese has its own full stop.
        let zh = try state("\(Self.mon)T16:51:00-08:00", to: "larkspur", lang: "zh-Hant")
        #expect(zh.footnoteSpoken(operatorWords: [zh.operatorLine]) == "到碼頭 10 分鐘，再加 5 分鐘緩衝。Golden Gate Ferry 時刻表")
        // This operator has no realtime: the board never borrows the other's.
        #expect(s.board.realtime.status == .none)
        #expect(s.board.schedule.operators?.map(\.id) == ["goldengateferry"])
    }

    @Test func theFirstOperatorsPairFromTheSharedTerminalNamesItsOwn() throws {
        let s = try state("\(Self.mon)T16:51:00-08:00", to: "oakland")
        #expect(s.operatorLine == "San Francisco Bay Ferry timetable")
        #expect(s.board.schedule.operators?.map(\.id) == ["sfbayferry"])
    }

    /// The shared terminal's picker: both operators' destinations, from the catalog.
    @Test func theSharedTerminalOffersBothOperatorsDestinations() throws {
        let sf = try #require(Self.world.terminals.first { $0.id == "sf-ferry-building" })
        #expect(sf.operators == ["sfbayferry", "goldengateferry"])
        #expect(Set(sf.destinations).isSuperset(of: ["larkspur", "sausalito", "tiburon", "angel-island", "oakland", "alameda-seaplane"]))
    }

    @Test func aCarriedForwardDateAnswersAsUsualAndSaysUsualSchedule() throws {
        let s = try state("\(Self.mon14)T16:51:00-08:00", to: "larkspur")
        #expect(s.answer.state == .leave)
        #expect(s.answer.text.headline == "Leave here in 22 min")
        #expect(s.answer.text.detail == "Leave by 5:13 · 5:28 ferry")
        #expect(s.operatorLine == "Golden Gate Ferry usual schedule")
        #expect(
            s.footnote(operatorWords: [s.operatorLine]) == ["10 min to the terminal + 5 min margin", "Golden Gate Ferry usual schedule"])
        // The other operator's pair on the same day is from its feed.
        #expect(try state("\(Self.mon14)T09:00:00-08:00", to: "oakland").operatorLine == "San Francisco Bay Ferry timetable")
    }

    @Test func aLapsedOperatorSaysExpiredWhileTheOtherStillAnswers() throws {
        let lapsed = try state("\(Self.jan11)T08:00:00-08:00", to: "larkspur")
        #expect(lapsed.answer.state == .expired)
        #expect(lapsed.answer.text.headline == "Timetable expired")
        // The last date was carried forward: not called "Verified".
        #expect(lapsed.answer.text.detail == "Timetable ended Sun Jan 10")
        #expect(lapsed.answer.text.next == "Check the operator for current times")
        #expect(lapsed.compactTitle(now: WBTime.parse("\(Self.jan11)T08:00:00-08:00")!) == "Timetable expired")
        #expect(lapsed.operatorLine == "Golden Gate Ferry timetable")
        let running = try state("\(Self.jan11)T08:00:00-08:00", to: "oakland")
        #expect(running.answer.state == .leave)
        #expect(running.answer.primary?.sailing.tripId == "X11")
        #expect(running.operatorLine == "San Francisco Bay Ferry timetable")
    }

    /// No saved day file is in the board's nine days: the footnote still names
    /// the pair's own operator, from the manifest, as the web board's does.
    @Test(arguments: ["2027-04-05T08:00:00-07:00", "2026-10-05T08:00:00-07:00"])
    func aBoardWithNoDayFileStillNamesThePairsOperator(_ instant: String) throws {
        let saved = "\(Self.mon)T16:51:00-08:00"
        let gg = try state(instant, saved: saved, to: "larkspur")
        #expect(gg.answer.state == (instant > saved ? .expired : .unverified))
        #expect(gg.operatorLine == "Golden Gate Ferry timetable")
        #expect(gg.board.schedule.operators?.map(\.id) == ["goldengateferry"])
        #expect(gg.board.sailings.isEmpty)
        #expect(try state(instant, saved: saved, to: "larkspur", lang: "es").operatorLine == "Horario de Golden Gate Ferry")
        let bay = try state(instant, saved: saved, to: "oakland")
        #expect(bay.operatorLine == "San Francisco Bay Ferry timetable")
        #expect(bay.board.schedule.operators?.map(\.id) == ["sfbayferry"])
    }

    /// Synthetic data keeps its marker there too.
    @Test func aDemoBoardWithNoDayFileStillSaysDemo() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-demo-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        let later = DemoData.screenshotInstant.addingTimeInterval(120 * 86400)
        var settings = UserSettings()
        settings.browsing = true
        settings.browseRoute = .init(region: "sfbay", from: "sf-ferry-building", to: "oakland")
        let s = try #require(ClockState.make(settings: settings, store: store, now: later, deviceTimeZone: Self.zone))
        #expect(s.board.sailings.isEmpty)
        #expect(s.synthetic)
        #expect(s.operatorLine == "Demo timetable")
    }

    /// What a widget timeline's entries read through the evening (each entry is
    /// a `ClockState` at its instant, `LeaveTimeline.entries`): the same
    /// operator words on every entry, the answer stepping through the boats.
    @Test func widgetEntriesKeepTheOperatorsWordsThroughTheEvening() throws {
        let entries = try ["16:51", "17:14", "17:30", "18:00"].map { try state("\(Self.mon14)T\($0):00-08:00", to: "larkspur") }
        #expect(entries.map(\.operatorLine) == Array(repeating: "Golden Gate Ferry usual schedule", count: 4))
        // After the last boat's leave time the answer is tomorrow's first boat, a carried-forward date too.
        #expect(
            entries.map { $0.answer.primary?.sailing.tripId } == ["gg:toLark-1728", "gg:retro-1738", "gg:toLark-1803", "gg:toLark-1728"])
        #expect(entries.last?.answer.primary?.sailing.serviceDate == "2026-12-15")
        #expect(entries.map(\.synthetic) == Array(repeating: false, count: 4))
    }

    /// The Live Activity for a Golden Gate boat: the engine's words, no demo marker.
    @Test func theLiveActivityReadsTheSecondOperatorsBoat() throws {
        let now = try #require(WBTime.parse("\(Self.mon)T16:51:00-08:00"))
        let s = try state("\(Self.mon)T16:51:00-08:00", to: "larkspur")
        let id = try #require(s.answer.primary?.sailing.id)
        let live = LiveContent.make(
            board: s.board, follow: LiveFollow(picked: id), now: now,
            settings: LiveSettings(
                accessMinutes: 10, marginMinutes: 5, mode: .walk, pace: "usual", variant: .whenboat, noun: "ferry",
                deviceZone: s.board.timeZone, style: .h12))
        let face = try #require(live.content?.face)
        #expect(face.route.text == "San Francisco → Larkspur")
        #expect(face.lines[0]?.text == "Leave by 5:13 · 5:28 ferry")
        #expect(face.demo != true && face.tags.isEmpty)
    }

    /// Settings → About: each operator's own last date, in the engine's words.
    @Test func aboutListsEachOperatorsLastDate() {
        #expect(
            Labels.operatorRanges(operators: Self.world.operators, synthetic: false) == [
                "San Francisco Bay Ferry through Sun Feb 28", "Golden Gate Ferry through Sun Jan 10",
            ])
    }
}
