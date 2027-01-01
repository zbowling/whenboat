import Foundation
import Testing

@testable import WhenBoatKit

// The main screen's trip across a visit (docs/domain/commute-model.md
// section 2, "Nothing changes under the rider's thumb", and "A manual
// pick"): a pick stays while the rider keeps coming back to it, the trip
// never turns with the clock while it shows, and location's change is said
// once per visit. Composed by hand: there is no fixture for a visit.

@Suite("Commute model: the trip across a visit")
struct TripVisitTests {
    static let day = "2026-12-07"
    static func at(_ hhmm: String) -> Date { WBTime.parse("\(day)T\(hhmm):00-08:00")! }

    let scene: TripScene
    let settings = DemoData.tripSettings(UserSettings())

    init() throws {
        scene = try #require(TripScene.make(store: TripWiring.store(), now: TripWiring.morning))
    }

    func input(
        _ now: Date, pick: TripPick? = nil, located: Located? = nil, memory: [TripEntry]? = nil, fix: TripChooser.Fix? = nil,
        trip: TripPair? = nil
    ) -> TripChooser.Input {
        TripChooser.Input(
            catalog: scene.catalog, boards: scene.boards, timeZone: scene.timeZone, now: now, trip: trip, pick: pick, located: located,
            memory: memory ?? TripMemory.seeded(settings.pendingTripMigration?.entries ?? [], now: now, timeZone: scene.timeZone),
            seed: settings.seed, fix: fix)
    }

    /// A fix taken at `now`, `home` and `work` the given straight lines away (km).
    func fix(_ now: Date, home: Double, work: Double) -> TripChooser.Fix {
        TripChooser.Fix(
            observedAt: now - 2, accuracyMeters: 20,
            crowMm: [TripWiring.home: Int64(home * 1_000_000), TripWiring.work: Int64(work * 1_000_000)])
    }

    func pick(at now: Date) -> TripPick? {
        TripChooser.pick(input(now), choice: TripPair(from: TripWiring.work, to: TripWiring.home)).pick
    }

    func located(_ terminal: String) -> Located { Located(terminal: terminal, candidates: [terminal], confirmed: true, demo: .none) }

    /// Every visit that shows a pick renews
    /// `lastShownAt`. Picked at 08:00, shown again at 09:59: still the
    /// rider's choice at 11:00, three hours after the tap. Without that
    /// visit it lapses at 10:00 and is erased.
    @Test func aPickShownAgainStaysPastTwoHoursFromTheTap() throws {
        var visit = TripVisit()
        var stored = pick(at: Self.at("08:00"))
        for time in ["08:00", "09:59", "11:00"] {
            visit.show()
            let out = visit.choose(input(Self.at(time), pick: stored), data: "v", locationOn: false, visible: true)
            #expect(out.choice.source == .pick, "\(time)")
            #expect(out.pick?.lastShownAt == Self.at(time), "\(time): the visit renews it")
            stored = out.pick
        }
        // The same pick with no visit between: two hours after the tap it has lapsed and is erased.
        var once = TripVisit()
        once.show()
        let lapsed = once.choose(input(Self.at("10:01"), pick: pick(at: Self.at("08:00"))), data: "v", locationOn: false, visible: true)
        #expect(lapsed.choice.source != .pick && lapsed.pick == nil)
    }

    /// A recompute while the screen isn't showing (a background refresh) never renews a pick.
    @Test func aRecomputeOffScreenNeverRenewsAPick() {
        var visit = TripVisit()
        visit.show()
        let picked = pick(at: Self.at("08:00"))
        let out = visit.choose(input(Self.at("09:00"), pick: picked), data: "v", locationOn: false, visible: false)
        #expect(out.pick?.lastShownAt == Self.at("08:00"))
    }

    /// The first instant after 09:00 at which the clock alone turns the
    /// seeded commuter's trip (the way back, or noon).
    func turn() throws -> Date {
        let first = TripChooser.choose(input(Self.at("09:00"))).pair
        var t = Self.at("09:00")
        while t < Self.at("20:00") {
            t += 60
            if TripChooser.choose(input(t)).pair != first { return t }
        }
        Issue.record("the seeded trip never turns by the clock")
        return t
    }

    /// With the screen open across the turn, the trip stays and nothing is announced; the next show turns it.
    @Test func theTripNeverTurnsWithTheClockWhileItShows() throws {
        let turn = try turn()
        var visit = TripVisit()
        visit.show()
        let before = visit.choose(input(turn - 60), data: "v", locationOn: false, visible: true)
        let tick = visit.choose(input(turn + 60), data: "v", locationOn: false, visible: true)
        #expect(tick.choice == before.choice, "a clock tick reuses the visit's trip")
        #expect(tick.announcement == nil)
        visit.show()
        let next = visit.choose(input(turn + 60), data: "v", locationOn: false, visible: true)
        #expect(next.choice.pair != before.choice.pair, "the next show applies the turn")
        #expect(next.announcement == nil, "a new screen is read from the top: nothing is announced")
        // A new timetable chooses again too, within the visit.
        var data = TripVisit()
        data.show()
        _ = data.choose(input(turn - 60), data: "v1", locationOn: false, visible: true)
        #expect(data.choose(input(turn + 60), data: "v2", locationOn: false, visible: true).choice.pair == next.choice.pair)
    }

    /// Rule 5: a fix that says the rider is at
    /// the trip's TO end turns it round within the visit, said once like a
    /// located terminal. A new fix that says nothing new never lets the clock
    /// turn the trip while it shows.
    @Test func aFixTurnsTheTripButNeverLetsTheClockIn() throws {
        let turn = try turn()
        let pair = try #require(TripChooser.choose(input(turn - 60)).pair)
        var visit = TripVisit()
        visit.show()
        let drawn = visit.choose(input(turn - 60), data: "v", locationOn: true, visible: true)
        #expect(drawn.choice.pair == pair)
        // Equidistant fixes, either side of the clock's turn: nothing to say, the trip stays.
        let unsure = visit.choose(input(turn - 30, fix: fix(turn - 30, home: 5, work: 5)), data: "v", locationOn: true, visible: true)
        #expect(unsure.choice.pair == pair && unsure.announcement == nil)
        let later = visit.choose(input(turn + 60, fix: fix(turn + 60, home: 5, work: 5.1)), data: "v", locationOn: true, visible: true)
        #expect(later.choice.pair == pair, "a fix that says nothing new keeps the visit's trip")
        #expect(later.announcement == nil)

        // Before the clock's turn, so only rule 5 can turn it: a fix at the trip's TO end.
        #expect(TripChooser.choose(input(turn - 30)).pair == pair, "the clock alone hasn't turned it yet")
        let near = pair.to == TripWiring.work ? fix(turn - 30, home: 11, work: 0.5) : fix(turn - 30, home: 0.5, work: 11)
        var second = TripVisit()
        second.show()
        _ = second.choose(input(turn - 60), data: "v", locationOn: true, visible: true)
        let turned = second.choose(input(turn - 30, fix: near), data: "v", locationOn: true, visible: true)
        #expect(turned.choice.pair == TripPair(from: pair.to, to: pair.from))
        #expect(turned.announcement?.hasPrefix("Now showing ") == true)

        // The same fix from a car (faster than a walk) or out on the water says nothing about where the rider waits.
        for onWater in [false, true] {
            var moving = near
            if onWater { moving.onLand = false } else { moving.speedMps = 13 }
            var third = TripVisit()
            third.show()
            _ = third.choose(input(turn - 60), data: "v", locationOn: true, visible: true)
            let kept = third.choose(input(turn - 30, fix: moving), data: "v", locationOn: true, visible: true)
            #expect(kept.choice.pair == pair && kept.announcement == nil, onWater ? "on the water" : "driving")
        }
    }

    /// A fix that turns the trip while a reminder sheet is open leaves the sheet's boat on screen until it closes.
    @Test func anOpenReminderSheetKeepsItsBoatWhenTheTripTurns() throws {
        func board(_ pair: TripPair?) throws -> DepartureBoard {
            let pair = try #require(pair)
            return try TripAnswerTests.state(settings, from: pair.from, to: pair.to).board
        }
        var visit = TripVisit()
        visit.show()
        let now = TripWiring.morning
        let drawn = try #require(visit.choose(input(now), data: "v", locationOn: true, visible: true).choice.pair)
        let boat = try #require(try board(drawn).sailings.first)
        let turned = try #require(
            visit.choose(input(now, located: located(drawn.to)), data: "v", locationOn: true, visible: true).choice.pair)
        #expect(turned == drawn.reversed)
        #expect(ReminderPlanner.sameSailing(SeenSailing(boat), board: try board(turned)) == nil, "the way back doesn't list it")

        let shown = scene.shownInstead(of: turned, moment: nil, sheet: boat.id)
        #expect(shown == drawn)
        #expect(ReminderPlanner.sameSailing(SeenSailing(boat), board: try board(shown))?.id == boat.id)
        #expect(scene.shownInstead(of: turned, moment: nil, sheet: nil) == nil, "closed: the trip")
        #expect(scene.shownInstead(of: drawn, moment: nil, sheet: boat.id) == nil, "the trip's own boat: the trip, with its caption")
        // A pair shown for a moment stays its own, and gives way to the sheet's.
        let moment = UserSettings.Route(from: turned.from, to: turned.to)
        #expect(scene.shownInstead(of: drawn, moment: moment, sheet: nil) == turned)
        #expect(scene.shownInstead(of: drawn, moment: moment, sheet: boat.id) == drawn)
        // A boat between terminals the timetable no longer has holds nothing.
        #expect(scene.shownInstead(of: turned, moment: nil, sheet: "sfbay:2026-12-07:1:gone:lost") == nil)
        // The main screen reads it on every recompute, and once more when the sheet closes.
        let trips = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Trip.swift"))
        #expect(trips.contains("scene.shownInstead(of: choice.pair, moment: transientRoute, sheet: presentedSheet?.sailingId)"))
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel.swift"))
        #expect(model.contains("tripScreen.heldAnnouncement != nil || oldValue?.sailingId != nil { recompute() }"))
    }

    /// The announcement waits while anything covers the answer, and is looked at again once nothing does.
    @Test func theAnnouncementWaitsForTheAnswer() throws {
        let trips = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Trip.swift"))
        #expect(trips.contains("guard let held = tripScreen.heldAnnouncement, !answerCovered else"))
        let welcome = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Welcome.swift"))
        #expect(welcome.contains("mainTab != .next || presentedSheet != nil || isCovered || welcome.newsShows"))
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel.swift"))
        #expect(model.contains("mainTab == .next, oldValue != .next, tripScreen.heldAnnouncement != nil { recompute() }"))
        #expect(welcome.contains("if !shows, tripScreen.heldAnnouncement != nil { recompute() }"))
        let news = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/WelcomeNews.swift"))
        #expect(news.contains(".onDisappear { model.newsShown(false) }"))
    }

    /// On my way runs: its terminals show at once and stay through a located terminal, a fix, a pick and a forgotten
    /// memory. When it ends the usual rules choose at once. Neither is announced.
    @Test func aRunningTripKeepsItsTerminalsUntilItEnds() throws {
        let now = Self.at("08:05")
        let before = try #require(TripChooser.choose(input(now)).pair)
        let running = before.reversed
        var visit = TripVisit()
        visit.show()
        _ = visit.choose(input(now), data: "v", locationOn: true, visible: true)
        func during(_ i: TripChooser.Input) -> TripVisit.Outcome { visit.choose(i, data: "v", locationOn: true, visible: true) }
        let picked = TripChooser.pick(input(now), choice: before).pick
        for (what, i) in [
            ("it starts", input(now, trip: running)),
            ("a located terminal", input(now, located: located(running.to), trip: running)),
            ("a fix", input(now, fix: fix(now, home: 0.5, work: 11), trip: running)),
            ("the other fix", input(now, fix: fix(now, home: 11, work: 0.5), trip: running)),
            ("a widget's flip", input(now, pick: picked, trip: running)),
            ("forgotten trips", input(now, memory: [], trip: running)),
        ] {
            let out = during(i)
            #expect(out.choice.pair == running && out.choice.source == .trip, "\(what)")
            #expect(out.choice.caption == "ON YOUR WAY", "\(what)")
            #expect(out.announcement == nil, "\(what)")
        }
        // It ends: the usual rules, at once.
        let after = during(input(now))
        #expect(after.choice.pair == before && after.choice.source != .trip && after.announcement == nil)
        #expect(during(input(now, pick: picked)).choice.source == .pick, "a pick made meanwhile shows")
    }

    /// What the app does with a running trip: the engine hears of it, and nothing on the main screen changes it.
    @Test func theMainScreenHoldsARunningTrip() throws {
        func code(_ file: String) throws -> String { HereSourceChecks.code(try HereSourceChecks.read(file)) }
        let trips = try code("WhenBoat/App/AppModel+Trip.swift")
        #expect(trips.contains("trip: heldTrip, pick: tripDevice.pick"))
        #expect(trips.contains("if let look = picked.look, heldTrip == nil {"))
        #expect(trips.contains("if heldTrip == nil { endArriveTime(unless: pair) }"))
        #expect(try code("WhenBoat/App/AppModel.swift").contains("func flipDirection() {\n        guard heldTrip == nil else { return }"))
        #expect(try code("WhenBoat/App/AppModel+Notices.swift").contains("if let trip = heldTrip {"))
        #expect(try code("WhenBoat/App/WhenBoatApp.swift").contains(#".keyboardShortcut("d").disabled(model.heldTrip != nil)"#))
        for route in ["WhenBoat/Views/EndsRoute.swift", "WhenBoat/Views/ClockScreen.swift"] {
            #expect(try code(route).contains("held: model.heldTrip != nil"), "\(route)")
        }
        let live = try code("WhenBoat/App/AppModel+Live.swift")
        #expect(live.contains("if heldTrip == nil { show(from: r.from.id, to: r.to.id) }"))
        #expect(live.contains("guard trips != held else { return }"))
    }

    /// Location changes the trip within a visit: said once, politely; a
    /// second change in the same visit is silent, and a rider's pick never is said.
    @Test func locationIsAnnouncedOncePerVisit() throws {
        var visit = TripVisit()
        visit.show()
        let now = Self.at("08:05")
        let drawn = visit.choose(input(now), data: "v", locationOn: true, visible: true)
        let near = visit.choose(input(now, located: located(TripWiring.work)), data: "v", locationOn: true, visible: true)
        try #require(near.choice.pair != drawn.choice.pair, "at the office the trip turns to the way home")
        #expect(near.announcement?.hasPrefix("Now showing ") == true)
        let again = visit.choose(input(now, located: located(TripWiring.home)), data: "v", locationOn: true, visible: true)
        #expect(again.choice.pair != near.choice.pair)
        #expect(again.announcement == nil, "at most one announcement per visit")
        // A rider's own pick is never announced.
        var other = TripVisit()
        other.show()
        _ = other.choose(input(now), data: "v", locationOn: true, visible: true)
        let picked = TripChooser.pick(input(now), choice: TripPair(from: TripWiring.work, to: TripWiring.home)).pick
        let shown = other.choose(input(now, pick: picked), data: "v", locationOn: true, visible: true)
        #expect(shown.choice.source == .pick && shown.announcement == nil)
    }
}
