import Foundation
import Testing

@testable import WhenBoatKit

// The main screen's trip across a visit (docs/domain/commute-model.md
// section 1, "Nothing changes under the rider's thumb", and "A manual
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

    func input(_ now: Date, pick: TripPick? = nil, located: Located? = nil, memory: [TripEntry]? = nil) -> TripChooser.Input {
        TripChooser.Input(
            catalog: scene.catalog, boards: scene.boards, timeZone: scene.timeZone, now: now, trip: nil, pick: pick, located: located,
            memory: memory ?? TripMemory.seeded(settings.pendingTripMigration?.entries ?? [], now: now, timeZone: scene.timeZone),
            seed: settings.seed)
    }

    func pick(at now: Date) -> TripPick? {
        TripChooser.pick(input(now), choice: TripPair(from: TripWiring.work, to: TripWiring.home)).pick
    }

    func located(_ terminal: String) -> Located { Located(terminal: terminal, candidates: [terminal], confirmed: true, demo: .none) }

    /// Review 2026-12-07 a, finding 1: every visit that shows a pick renews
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

    /// Review 2026-12-07 a, finding 2: with the screen open across the
    /// turn, the trip stays and nothing is announced; the next show turns it.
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

@Suite("Commute model: how long Finding your terminal waits")
struct FindingWaitTests {
    /// Review 2026-12-07 b: with no fix at all after 15 s, `Couldn't find
    /// you just now` (commute-model.md "What each answer does"); a fix in
    /// hand waits for its confirming fix, and nothing waits past 55 s.
    @Test func noFixGivesUpAt15SecondsAndAFixWaitsForItsConfirmation() {
        #expect(!FindingWait.givesUp(elapsed: 14, hasFix: false))
        #expect(FindingWait.givesUp(elapsed: 15, hasFix: false))
        #expect(!FindingWait.givesUp(elapsed: 15, hasFix: true), "a first fix may wait 20 s for its second")
        #expect(!FindingWait.givesUp(elapsed: 54, hasFix: true))
        #expect(FindingWait.givesUp(elapsed: 55, hasFix: true))
    }
}
