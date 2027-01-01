import Foundation
import Testing

@testable import WhenBoatKit

/// Both ends of the trip: what is stored, what each choice counts, and the
/// main screen's answer with them (docs/design/arrive-by.md).
@Suite struct TripEndsTests {
    static let sf = "sf-ferry-building", alameda = "alameda-seaplane"
    static let home = SavedPlace(id: "home", name: "Home", latE6: 37_786_000, lonE6: -122_404_000)
    static let work = SavedPlace(id: "work", name: "Work", latE6: 37_770_500, lonE6: -122_289_000)
    static let now = DemoData.screenshotInstant
    let table = PlaceTable(DemoTravel.table(.bay))

    private func input(on: Bool = false, way: GettingThere = .walk, _ usual: UsualTime) -> EndsInput {
        EndsInput(table: table, pace: "normal", locationOn: on, way: way, usual: usual)
    }

    private let typed = UsualTime(minutes: 15, source: .typed, mode: nil)
    private let standard = UsualTime(minutes: 10, source: .standard, mode: nil)

    private func state() throws -> ClockState {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ends-\(UUID().uuidString)"))
        DemoData.install(into: store, now: Self.now)
        return try #require(
            ClockState.make(
                settings: UserSettings(), store: store, now: Self.now, deviceTimeZone: DemoData.zone,
                leg: TripLeg(at: Self.now, from: Self.sf, to: Self.alameda, minutes: 15, mode: nil, pastDate: false), usual: typed))
    }

    // MARK: Stored

    @Test func aFileFromBeforeReadsAsNothingSet() throws {
        let old = try JSONEncoder().encode(TripDevice(estimatesTable: "t1"))
        var raw = try #require(JSONSerialization.jsonObject(with: old) as? [String: Any])
        raw["ends"] = nil
        let device = try JSONDecoder().decode(TripDevice.self, from: JSONSerialization.data(withJSONObject: raw))
        #expect(device.ends == TripEnds())
        #expect(device.estimatesTable == "t1")
        raw["ends"] = ["places": "damaged", "time": 4]
        let damaged = try JSONDecoder().decode(TripDevice.self, from: JSONSerialization.data(withJSONObject: raw))
        #expect(damaged.ends == TripEnds())
        #expect(damaged.estimatesTable == "t1")
    }

    @Test func everyChoiceSurvivesTheFile() throws {
        var ends = TripEnds()
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: 20)))
        ends.leave(from: Self.alameda, FromChoice.none)
        ends.go(after: Self.alameda, .minutes(10))
        ends.go(after: Self.sf, .usual)
        ends.time = ArriveTime(at: Self.now.addingTimeInterval(7200), setAt: Self.now, from: Self.sf, to: Self.alameda)
        var device = TripDevice()
        device.ends = ends
        let back = try JSONDecoder().decode(TripDevice.self, from: JSONEncoder().encode(device))
        #expect(back.ends == ends)
    }

    @Test func nothingPrintsAPlace() {
        var ends = TripEnds()
        ends.add(Self.home)
        var device = TripDevice()
        device.ends = ends
        for text in ["\(Self.home)", "\(ends)", String(reflecting: ends), String(reflecting: Self.home)] {
            #expect(!text.contains("Home") && !text.contains("37786000") && !text.contains("37_786_000"))
        }
        var dumped = ""
        dump(ends, to: &dumped)
        #expect(!dumped.contains("Home"))
    }

    @Test func twelvePlacesAtMostAndShortNames() {
        var ends = TripEnds()
        for i in 0..<12 { ends.add(SavedPlace(id: "\(i)", name: "P\(i)", latE6: 0, lonE6: 0)) }
        #expect(ends.isFull)
        let added = ends.add(Self.home)
        #expect(added == nil)
        #expect(ends.places.count == 12)
        #expect(SavedPlace(name: "  " + String(repeating: "a", count: 60), latE6: 0, lonE6: 0).name.count == SavedPlace.nameLength)
        #expect(SavedPlace(name: " ", latE6: 0, lonE6: 0).label("en") == "Pinned spot")
    }

    @Test func removingAPlaceEndsItsChoices() {
        var ends = TripEnds()
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk, minutes: 9)))
        ends.go(after: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        ends.go(after: Self.alameda, .terminal)
        ends.remove("home")
        #expect(ends.from.isEmpty)
        #expect(ends.to == [Self.alameda: .terminal])
        #expect(ends.ownMinutes("home", Self.sf, .to) == nil)
    }

    // MARK: Above FROM

    @Test func aboveFrom() {
        var ends = TripEnds()
        #expect(ends.fromEnd(Self.sf, input(standard)) == .unset)
        #expect(ends.fromEnd(Self.sf, input(typed)) == .own(15))
        #expect(ends.fromEnd(Self.sf, input(on: true, typed)) == .here)
        #expect(ends.fromEnd(Self.sf, input(on: true, way: .other, typed)) == .own(15))
        #expect(ends.fromEnd(Self.sf, input(UsualTime(minutes: 18, source: .learned, mode: .walk))) == .usual(18))
        // The × stops using the typed time and keeps it.
        ends.leave(from: Self.sf, FromChoice.none)
        #expect(ends.fromEnd(Self.sf, input(on: true, typed)) == .unset)
        ends.leave(from: Self.sf, nil)
        #expect(ends.fromEnd(Self.sf, input(typed)) == .own(15))
    }

    @Test func aPlaceCountsTheTablesMinutesElseTheRiders() {
        var ends = TripEnds()
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        guard case .place(let place, .walk, let walk?) = ends.fromEnd(Self.sf, input(typed)) else {
            Issue.record("no walk from the table")
            return
        }
        #expect(place == Self.home)
        #expect(walk > 5 && walk < 60)
        // Without a table: none, until the rider picks their own, which is remembered for that place and terminal.
        let bare = EndsInput(table: PlaceTable(nil), pace: "normal", locationOn: false, way: .walk, usual: typed)
        #expect(ends.fromEnd(Self.sf, bare) == .place(Self.home, mode: .walk, minutes: nil))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: 25)))
        #expect(ends.fromEnd(Self.sf, bare) == .place(Self.home, mode: .other, minutes: 25))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(ends.fromEnd(Self.sf, bare) == .place(Self.home, mode: .other, minutes: 25))
        #expect(ends.fromEnd(Self.sf, input(typed)) == .place(Self.home, mode: .walk, minutes: walk))
    }

    /// The mode row beside a place: `Custom time` changes nothing until the rider has picked its minutes.
    @Test func customTimeBesideAPlaceWaitsForItsMinutes() {
        var ends = TripEnds()
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .bike)))
        #expect(ends.tapped(.walk, beside: "home", Self.sf, .to) == PlaceChoice(place: "home", mode: .walk))
        #expect(ends.tapped(.other, beside: "home", Self.sf, .to) == nil)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: 25)))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .bike)))
        #expect(ends.tapped(.other, beside: "home", Self.sf, .to) == PlaceChoice(place: "home", mode: .other))
        #expect(ends.tapped(.other, beside: "home", Self.alameda, .to) == nil, "another terminal has its own minutes")
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other)))
        #expect(ends.fromEnd(Self.sf, input(typed)) == .place(Self.home, mode: .other, minutes: 25), "the remembered minutes come back")
    }

    @Test func theMinutesOfferedRunToNinety() {
        #expect(TripEnds.minuteChoices(including: nil) == [5, 10, 15, 20, 30, 45, 60, 90])
        #expect(TripEnds.minuteChoices(including: 60) == [5, 10, 15, 20, 30, 45, 60, 90])
        #expect(TripEnds.minuteChoices(including: 25) == [5, 10, 15, 20, 25, 30, 45, 60, 90])
    }

    /// `More exact times` asks about where the rider is only for a trip that starts there.
    @Test func onlyATripFromASavedPlaceOrAClearedStartStartsElsewhere() {
        var ends = TripEnds()
        ends.add(Self.home)
        #expect(ends.startsHere(Self.sf))
        ends.leave(from: Self.sf, FromChoice.none)
        #expect(!ends.startsHere(Self.sf))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(!ends.startsHere(Self.sf) && ends.startsHere(Self.alameda))
        ends.leave(from: Self.alameda, .place(PlaceChoice(place: "gone", mode: .walk)))
        #expect(ends.startsHere(Self.alameda), "a place that was removed leaves no choice behind")
        ends.leave(from: Self.sf, nil)
        #expect(ends.startsHere(Self.sf))
    }

    @Test func aLengthIsHeardInFull() {
        #expect(EndsText.heard("Work · 12 min walk from the ferry", lang: "en") == "Work, 12 minutes walk from the ferry")
        #expect(EndsText.heard("1 min to the ferry", lang: "en") == "1 minute to the ferry")
        #expect(EndsText.heard("15 minutes earlier", lang: "en") == "15 minutes earlier")
        for lang in ["en", "es", "tl", "vi", "zh-Hans", "zh-Hant"] {
            for mode in [GettingThere.walk, .bike, .drive, .other] {
                for leg in [PlaceLeg.to, .after] {
                    let heard = EndsText.heard(EndsText.minutes(15, mode, leg, lang: lang), lang: lang)
                    #expect(heard.contains(L10n.tr(lang, "arrive.spoken.min", ["n": "15"])), "\(lang) \(heard)")
                }
            }
        }
    }

    // MARK: Below TO

    @Test func theFirstPlaceBelowTo() {
        func goingTo(_ ends: TripEnds, _ usual: Int?) -> ToChoice {
            ends.goingTo(Self.sf, table: table, pace: "normal", usual: usual)
        }
        var ends = TripEnds()
        #expect(goingTo(ends, nil) == .terminal)
        #expect(goingTo(ends, 12) == .usual)
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(goingTo(ends, 12) == .place(PlaceChoice(place: "home", mode: .walk)))
        ends.go(after: Self.sf, .terminal)
        #expect(goingTo(ends, 12) == .terminal)
    }

    @Test func minutesAfterTheFerry() {
        var ends = TripEnds()
        ends.go(after: Self.alameda, .minutes(20))
        #expect(ends.toEnd(Self.alameda, table: table, pace: "normal", usual: nil).minutes == 20)
        ends.go(after: Self.alameda, .usual)
        #expect(ends.toEnd(Self.alameda, table: table, pace: "normal", usual: 14) == .usual(14))
        #expect(ends.toEnd(Self.alameda, table: table, pace: "normal", usual: nil) == .terminal)
    }

    // MARK: The time

    @Test func aTimeBelongsToOneTripUntilItPasses() {
        var ends = TripEnds()
        ends.time = ArriveTime(at: Self.now.addingTimeInterval(3600), setAt: Self.now, from: Self.sf, to: Self.alameda)
        #expect(ends.time(to: Self.alameda, now: Self.now) != nil)
        #expect(ends.time(to: Self.sf, now: Self.now) == nil)
        #expect(ends.time(to: Self.alameda, now: Self.now.addingTimeInterval(3600)) == nil)
    }

    /// The picker's time has no day: it is the next one the clock reads, today or tomorrow.
    @Test func aPickedTimeIsTheNextTimeTheClockReadsIt() throws {
        let zone = DemoData.zone
        let five = try #require(WBTime.parse("2026-12-07T17:00:00-08:00")), four = try #require(WBTime.parse("2026-12-07T16:00:00-08:00"))
        #expect(Engine.nextReading(of: five, now: Self.now, zone: zone) == five)
        #expect(Engine.nextReading(of: four, now: Self.now, zone: zone) == WBTime.parse("2026-12-08T16:00:00-08:00"))
        #expect(Engine.nextReading(of: five.addingTimeInterval(86_400), now: Self.now, zone: zone) == five)
    }

    @Test func aRenamedTerminalKeepsWhatWasSetUnderTodaysId() throws {
        let catalog = try JSONDecoder().decode(
            TerminalCatalog.self,
            from: Data(
                """
                {"apiVersion":1,"region":"sfbay","scheduleVersion":"t","terminals":[
                {"id":"new","name":"New","shortName":"New","operator":"op","destinations":[]}],
                "retired":[{"id":"old-a","replacedBy":"new"},{"id":"old-b","replacedBy":"new"}]}
                """.utf8))
        var ends = TripEnds()
        ends.leave(from: "old-b", FromChoice.none)
        ends.leave(from: "old-a", .place(PlaceChoice(place: "x", mode: .walk, minutes: 5)))
        ends.go(after: "old-a", .usual)
        ends.go(after: "new", .terminal)
        let now = ends.following(catalog)
        #expect(now.from == ["new": .place(PlaceChoice(place: "x", mode: .walk, minutes: 5))])
        #expect(now.to == ["new": .terminal])
        #expect(now.ownMinutes("x", "new", .to) == 5)
    }

    @Test func theLongestWayFromAPlaceCoversEveryWayAndTheMinutesInUse() throws {
        var ends = TripEnds()
        ends.add(Self.home)
        func slowest(_ inUse: Int?, _ table: PlaceTable) -> Int? {
            ends.slowest(from: Self.home, inUse: inUse, terminal: Self.sf, table: table, pace: "normal")
        }
        let ways = [GettingThere.walk, .bike, .drive].compactMap {
            TripEnds.minutes(
                PlaceChoice(place: "home", mode: $0), Self.home, terminal: Self.sf, leg: .to, table: table, pace: "normal"
            ).minutes
        }
        let most = try #require(ways.max())
        #expect(slowest(ways.min(), table) == most)
        #expect(slowest(most + 30, table) == most + 30)
        #expect(slowest(20, PlaceTable(nil)) == 20)
        #expect(slowest(nil, PlaceTable(nil)) == nil)
        // The rider's own minutes count while another way is in use.
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: most + 40)))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(slowest(ways.min(), table) == most + 40)
        #expect(slowest(nil, PlaceTable(nil)) == most + 40)
    }

    // MARK: The router's answer for a pin

    private static func paths(_ seconds: Int, _ meters: Int) -> RoutedPaths {
        let path = RoutedPath(seconds: seconds, meters: meters)
        return RoutedPaths(quickest: path, slowest: path)
    }
    /// 1,000 m is 16 minutes at most, plus the terminal's crossing.
    private static let routes = PlaceRoutes(walk: paths(700, 1000), bike: nil, drive: nil)

    private func pinned() -> TripEnds {
        var ends = TripEnds(), pin = Self.home
        pin.asks = true
        ends.add(pin)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        return ends
    }

    @Test func aPinIsAskedAboutUntilTheRouterAnswersAndAnOlderPlaceNever() throws {
        var ends = pinned()
        func questions(_ ends: TripEnds) -> [RouteQuestion] {
            TripEnds.questions(
                ends.fromEnd(Self.sf, input(typed)), Self.sf, ends.toEnd(Self.alameda, table: table, pace: "normal", usual: nil),
                Self.alameda)
        }
        let q = RouteQuestion(latE6: Self.home.latE6, lonE6: Self.home.lonE6, terminal: Self.sf, leg: .to)
        #expect(questions(ends) == [q])
        ends.keep(Self.routes, for: q)
        #expect(questions(ends).isEmpty)
        var old = TripEnds()
        old.add(Self.home)
        old.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(questions(old).isEmpty)
        old.keep(Self.routes, for: q)
        #expect(old.places[0].routes.isEmpty)
    }

    @Test func theRoutersMinutesComeBeforeTheTablesAlsoAtOtherGates() throws {
        var ends = pinned()
        ends.keep(Self.routes, for: RouteQuestion(latE6: Self.home.latE6, lonE6: Self.home.lonE6, terminal: Self.sf, leg: .to))
        let crossing = try #require(table.table?.terminals[Self.sf]).crossingDelayMinutes
        for table in [table, PlaceTable(table.table, covers: false)] {
            let end = ends.fromEnd(Self.sf, EndsInput(table: table, pace: "normal", locationOn: false, way: .walk, usual: typed))
            guard case .place(_, .walk, let n) = end else {
                Issue.record("no walk")
                return
            }
            #expect(n == 16 + crossing)
        }
    }

    @Test func theRoutersAnswerSurvivesTheFileAndAPlaceFromBeforeReads() throws {
        var ends = pinned()
        ends.keep(Self.routes, for: RouteQuestion(latE6: Self.home.latE6, lonE6: Self.home.lonE6, terminal: Self.sf, leg: .to))
        #expect(try JSONDecoder().decode(TripEnds.self, from: JSONEncoder().encode(ends)) == ends)
        let old = Data(#"{"id":"home","name":"Home","latE6":37786000,"lonE6":-122404000}"#.utf8)
        #expect(try JSONDecoder().decode(SavedPlace.self, from: old) == Self.home)
    }

    // MARK: The answer

    @Test func leavingFromAPlaceNamesIt() throws {
        let s = try state()
        let home = s.leaving(.place(Self.home, mode: .walk, minutes: 20), pace: "normal", now: Self.now, deviceTimeZone: DemoData.zone)
        #expect(home.answer.text.headline == "Leave Home in 7 min")
        #expect(home.leavePlan.accessMinutes == 20)
        let spot = SavedPlace(id: "x", name: "", latE6: 0, lonE6: 0)
        let pinned = s.leaving(.place(spot, mode: .other, minutes: 20), pace: "normal", now: Self.now, deviceTimeZone: DemoData.zone)
        #expect(pinned.answer.text.headline == "Leave in 7 min")
    }

    @Test func withNoMinutesTheAnswerIsUntimed() throws {
        let s = try state()
        for end in [FromEnd.unset, .place(Self.home, mode: .walk, minutes: nil)] {
            let out = s.leaving(end, pace: "normal", now: Self.now, deviceTimeZone: DemoData.zone)
            #expect(out.answer.state == .untimed)
            // A reminder still starts from the rider's minutes.
            #expect(out.leavePlan.accessMinutes == 15)
        }
        #expect(s.leaving(.own(15), pace: "normal", now: Self.now).answer.text.headline == s.answer.text.headline)
        // Nothing from where they are now: neither its minutes nor that it is too far.
        var located = s
        located.plan.trip?.mode = .walk
        located.plan.trip?.straightFloor = 90
        located.plan.tooFar = TooFar(mode: .walk, until: Self.now.addingTimeInterval(3600))
        located.plan.unplaced = true
        let away = located.leaving(.unset, pace: "normal", now: Self.now, deviceTimeZone: DemoData.zone)
        #expect(away.leavePlan == s.plan)
    }

    @Test func aTimeChoosesTheBoatAndWakesTheScreenWhenItPasses() throws {
        let s = try state()
        let at = try #require(WBTime.parse("2026-12-07T19:00:00-08:00"))
        let by = ArriveBy(at: at, setAt: Self.now, afterMinutes: 10)
        let out = s.arriving(by: by, now: Self.now, deviceTimeZone: DemoData.zone)
        #expect(out.arrive?.there?.text == "There about 6:40 · 20 min early")
        #expect(out.state.nextChange <= at)
        let rows = out.state.rows(limit: nil, armed: [], alerts: [:], now: Self.now)
        let arrive = try #require(out.arrive)
        let shown = ClockState.rows(rows, arrive, around: out.state.answer.primary?.sailing.id)
        #expect(shown.map(\.departure) == ["5:20", "6:05", "7:00", "8:10"])
        #expect(shown.allSatisfy { $0.cells.arrives != nil })
        // A boat with no arrival stays, with its words and no arrival of the timetable's.
        var without = arrive
        without.rows.removeAll { $0.sailingId == shown[2].sailing.id }
        let kept = ClockState.rows(rows, without, around: out.state.answer.primary?.sailing.id)
        #expect(kept.map(\.departure) == shown.map(\.departure))
        #expect(kept[2].cells.arrives == nil && kept[2].arrival == nil && kept[2].spokenArrival == nil)
        #expect(kept[2].statusText == shown[2].statusText)
        // Not one arrival is known: the boats still show.
        without.rows = []
        #expect(ClockState.rows(rows, without, around: out.state.answer.primary?.sailing.id).map(\.departure) == shown.map(\.departure))
        let heard = try #require(out.arrive).spoken(around: "X.", lang: "en")
        #expect(heard.contains("X.") && heard.contains("20 minutes early"))
        #expect(s.arriving(by: by, now: at, deviceTimeZone: DemoData.zone).arrive == nil)
    }

    @Test func thePanelSaysTheSoonestOnlyBeforeTheRoute() throws {
        let s = try state()
        let at = try #require(WBTime.parse("2026-12-07T17:30:00-08:00"))
        let by = ArriveBy(at: at, setAt: Self.now, afterMinutes: 10)
        let arrive = try #require(s.arriving(by: by, now: Self.now, deviceTimeZone: DemoData.zone).arrive)
        let soonest = try #require(arrive.problem?.soonest?.spoken)
        #expect(!arrive.spoken(around: "X.", lang: "en").contains(soonest))
        #expect(arrive.spoken(around: "X.", lang: "en", soonest: true).contains(soonest))
    }

    @Test func theFirstTimeStaysWhileABoatMakesIt() throws {
        let s = try state()
        let six = try #require(WBTime.parse("2026-12-07T18:00:00-08:00"))
        #expect(s.firstTime(afterMinutes: 0, now: Self.now) == six)
        #expect(s.firstTime(keeping: six, afterMinutes: 0, now: Self.now) == six)
        let eight = try #require(WBTime.parse("2026-12-07T20:00:00-08:00"))
        #expect(s.firstTime(keeping: six, afterMinutes: 90, now: Self.now) == eight)
        #expect(s.firstTime(keeping: eight, afterMinutes: 0, now: Self.now) == eight, "it never moves back")
    }
}

// MARK: A place that moves, and the way back to it

extension TripEndsTests {
    @Test func aNameIsOneLineAndNoCharacterIsCutInHalf() {
        func kept(_ name: String) -> String { SavedPlace(name: name, latE6: 0, lonE6: 0).name }
        #expect(kept("  My \n\t house ") == "My house")
        // The 24th character is a space.
        #expect(kept("Grandmother and grandpa's big house") == "Grandmother and grandpa'")
        #expect(kept("Grandmother and grandpas big house") == "Grandmother and grandpas")
        #expect(kept("Grandmother and grandpa big house") == "Grandmother and grandpa")
        let family = "👨‍👩‍👧"
        #expect(kept(String(repeating: "a", count: 23) + family + "b") == String(repeating: "a", count: 23) + family)
    }

    @Test func aNameIsTakenOnlyBySomewhereElse() {
        let home = Self.home
        #expect(!pinned().hasElsewhere(home.name, latE6: home.latE6, lonE6: home.lonE6))
        #expect(pinned().hasElsewhere(home.name, latE6: home.latE6 + 1, lonE6: home.lonE6))
        #expect(!pinned().hasElsewhere("Pier 39", latE6: 0, lonE6: 0))
    }

    /// A pin with a saved place's name moves that place, wherever it is used.
    @Test func aPinWithASavedPlacesNameMovesIt() throws {
        var ends = pinned()
        ends.add(Self.work)
        ends.keep(Self.routes, for: RouteQuestion(latE6: Self.home.latE6, lonE6: Self.home.lonE6, terminal: Self.sf, leg: .to))
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .walk, minutes: 9)))
        ends.go(after: Self.alameda, .place(PlaceChoice(place: "home", mode: .other, minutes: 33)))
        ends.leave(from: Self.alameda, .place(PlaceChoice(place: "work", mode: .other, minutes: 12)))
        let kept = ends.add(SavedPlace(id: "new", name: " Home ", latE6: 37_800_000, lonE6: -122_270_000, asks: true))
        #expect(kept?.id == "home")
        #expect(ends.places.map(\.id) == ["home", "work"])
        #expect(ends.place("home")?.latE6 == 37_800_000 && ends.place("home")?.routes.isEmpty == true)
        #expect(ends.from[Self.sf] == .place(PlaceChoice(place: "home", mode: .walk)))
        #expect(ends.ownMinutes("home", Self.sf, .to) == nil && ends.ownMinutes("home", Self.alameda, .after) == nil)
        #expect(ends.ownMinutes("work", Self.alameda, .to) == 12)
        // Their own minutes were for the old spot: the place is on its likely way from the new one.
        let way = TripEnds.likelyMode(try #require(kept), terminal: Self.alameda, leg: .after, table: table, pace: "normal")
        #expect(way != .other)
        guard case .place(_, way, _?) = ends.toEnd(Self.alameda, table: table, pace: "normal", usual: nil) else {
            Issue.record("no minutes from the table")
            return
        }
        // Without a name it is always another place.
        ends.add(SavedPlace(id: "a", name: "", latE6: 0, lonE6: 0))
        ends.add(SavedPlace(id: "b", name: "", latE6: 0, lonE6: 0))
        #expect(ends.places.map(\.id) == ["home", "work", "a", "b"])
        // Twelve places are still 12 after a move.
        for i in 0..<8 { ends.add(SavedPlace(id: "\(i)", name: "P\(i)", latE6: 0, lonE6: 0)) }
        #expect(ends.isFull && ends.add(Self.home)?.id == "home" && ends.places.count == 12)
        #expect(ends.place("home")?.latE6 == Self.home.latE6)
    }

    /// The rider's own minutes to the ferry say nothing about the way from it.
    @Test func ownMinutesToTheFerryAreNotForTheWayBack() throws {
        func timed(_ place: SavedPlace, _ way: GettingThere) throws -> Int {
            let choice = PlaceChoice(place: place.id, mode: way)
            return try #require(TripEnds.minutes(choice, place, terminal: Self.sf, leg: .after, table: table, pace: "normal").minutes)
        }
        // A short walk, then one too long to come first.
        let near = SavedPlace(id: "near", name: "Near", latE6: 37_791_000, lonE6: -122_398_000)
        #expect(try timed(near, .walk) <= 25 && timed(Self.home, .walk) > 25)
        for (place, way) in [(near, GettingThere.walk), (Self.home, .drive)] {
            var ends = TripEnds()
            ends.add(place)
            ends.leave(from: Self.sf, .place(PlaceChoice(place: place.id, mode: .other, minutes: 20)))
            #expect(ends.goingTo(Self.sf, table: table, pace: "normal", usual: nil) == .place(PlaceChoice(place: place.id, mode: way)))
            let minutes = try timed(place, way)
            #expect(ends.toEnd(Self.sf, table: table, pace: "normal", usual: nil) == .place(place, mode: way, minutes: minutes))
            // Nothing has a time without a table: a walk, whose minutes the rider picks.
            #expect(ends.toEnd(Self.sf, table: PlaceTable(nil), pace: "normal", usual: nil) == .place(place, mode: .walk, minutes: nil))
            // Minutes they gave it from the ferry too are used.
            ends.go(after: Self.sf, .place(PlaceChoice(place: place.id, mode: .other, minutes: 35)))
            #expect(ends.toEnd(Self.sf, table: table, pace: "normal", usual: nil) == .place(place, mode: .other, minutes: 35))
        }
    }

    /// Kept from another time, with the terminal's choice since forgotten.
    @Test func minutesKeptForTheWayBackAreUsed() throws {
        var ends = TripEnds()
        ends.add(Self.home)
        ends.leave(from: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: 20)))
        ends.go(after: Self.sf, .place(PlaceChoice(place: "home", mode: .other, minutes: 35)))
        var raw = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(ends)) as? [String: Any])
        raw["to"] = nil
        let kept = try JSONDecoder().decode(TripEnds.self, from: JSONSerialization.data(withJSONObject: raw))
        #expect(
            kept.goingTo(Self.sf, table: table, pace: "normal", usual: nil)
                == .place(PlaceChoice(place: "home", mode: .other, minutes: 35)))
    }

    @Test func theMapIsCreditedOnceInTheRidersLanguage() throws {
        var s = try state()
        s.lang = "es"
        #expect(!s.answer.footnote.contains { $0.kind == .attribution })
        s.answer.footnote.append(Engine.demoMarker("es", "footnote.demoTravelTimes"))
        let credited = s.creditingTheMap()
        #expect(credited.answer.footnote.suffix(2).map(\.kind) == [.attribution, .demo])
        let credit = try #require(credited.answer.footnote.first { $0.kind == .attribution })
        #expect(credit.text == "© colaboradores de OpenStreetMap" && credit.url == TravelConstants.attributionUrl)
        #expect(credit.spoken == "Copyright, colaboradores de OpenStreetMap")
        #expect(credited.creditingTheMap().answer.footnote == credited.answer.footnote)
    }
}
