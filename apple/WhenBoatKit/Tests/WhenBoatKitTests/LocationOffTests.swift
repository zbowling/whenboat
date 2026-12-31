import Foundation
import Testing

@testable import WhenBoatKit

/// Location off with no time to the terminal, on the surfaces that follow the
/// app's decision (docs/domain/leave-time.md "No time to the terminal"). The
/// words themselves are pinned by the `untimed-*` scenarios.
@Suite("Location off: no time to the terminal")
struct LocationOffTests {
    static let now = TripWiring.evening

    static func decision(_ s: UserSettings, store: SnapshotStore, off: Bool) throws -> TripDecision {
        let scene = try #require(TripScene.make(store: store, now: now))
        return TripChooser.decision(
            .init(
                scene: scene, now: now, pick: nil, memory: [], seed: s.seed, locationOff: off,
                usual: { from, _ in s.usualTime(terminal: from, locationOn: false) }))
    }

    static func seeded(typed: Int? = nil) -> UserSettings {
        var s = UserSettings()
        s.clock = .h12
        s.seed = TripPair(from: TripWiring.work, to: TripWiring.home)
        for id in [TripWiring.work, TripWiring.home] { s.terminals[id] = typed.map { TerminalTime(typedMinutes: $0) } }
        return s
    }

    static func surface(_ s: UserSettings, _ decision: TripDecision, _ store: SnapshotStore) throws -> ClockState {
        try #require(TripSurface.state(settings: s, store: store, decision: decision, now: now, deviceTimeZone: TripWiring.zone))
    }

    @Test func widgetsCountToTheBoatOnlyWithLocationOffAndNoTime() throws {
        let store = TripWiring.store(now: Self.now)
        let unset = Self.seeded()
        let off = try Self.surface(unset, Self.decision(unset, store: store, off: true), store)
        #expect(off.answer.state == .untimed && off.absoluteTitle.hasPrefix("Departs at"))
        // The Mac, and any device with location on, keeps the default minutes.
        let on = try Self.surface(unset, Self.decision(unset, store: store, off: false), store)
        #expect(on.answer.state == .leave && on.plan.accessMinutes == PaceConstants.defaultMinutes)
        let typed = Self.seeded(typed: 15)
        #expect(try Self.surface(typed, Self.decision(typed, store: store, off: true), store).answer.state == .leave)
    }

    /// The rider's terminal is gone and nothing replaces it: the catalog's first pair follows the same rule.
    @Test func thePairShownForATerminalGoneForGoodCountsToTheBoatToo() throws {
        let store = TripWiring.store(now: Self.now)
        var s = Self.seeded()
        s.seed = TripPair(from: "gone", to: TripWiring.home)
        let first = try #require(store.terminals?.terminals.first?.id)
        func shown(_ s: UserSettings, off: Bool) throws -> ClockState {
            let state = try Self.surface(s, TripDecision(madeAt: Self.now, timeline: [], locationOff: off), store)
            #expect(state.from.id == first)
            return state
        }
        let unset = try shown(s, off: true)
        #expect(unset.answer.state == .untimed && unset.absoluteTitle.hasPrefix("Departs at"))
        #expect(try shown(s, off: false).answer.state == .leave)
        s.terminals[first] = TerminalTime(typedMinutes: 15)
        let typed = try shown(s, off: true)
        #expect(typed.answer.state == .leave && typed.plan.accessMinutes == 15)
    }

    /// The boarding line is the terminal's, whatever the rider's time: the footnote's note stays.
    @Test func theBoardingLineStays() throws {
        let store = TripWiring.store(now: Self.now)
        var s = Self.seeded()
        let window = LineWindow(minutes: 8, days: Array(1...7), from: "00:00", to: "23:59")
        s.driverDefaults = DriverDefaults(tableVersion: "t", parking: [:], line: [TripWiring.work: [window]])
        let state = try Self.surface(s, Self.decision(s, store: store, off: true), store)
        #expect(state.answer.state == .untimed && state.answer.footnote.map(\.kind) == [.plan, .line, .operator])
        #expect(state.glanceThird?.contains("arrives") == false, "a widget's third line has no arrival")
    }

    /// A time set after the app decided (on another device, say) counts at once.
    @Test func aTimeSetSinceTheDecisionWins() throws {
        let store = TripWiring.store(now: Self.now)
        let decision = try Self.decision(Self.seeded(), store: store, off: true)
        let state = try Self.surface(Self.seeded(typed: 15), decision, store)
        #expect(state.answer.state == .leave && state.plan.accessMinutes == 15)
    }

    @Test func theWatchsOwnChoiceAndSiriFollowTheDecision() throws {
        let store = TripWiring.store(now: Self.now)
        let s = Self.seeded()
        let decision = try Self.decision(s, store: store, off: true)
        let choice = WatchChoice(from: TripWiring.home, to: TripWiring.work, setAt: Self.now)
        #expect(WatchTrip.decision(phone: decision, choice: choice, settings: s, catalog: store.terminals)?.locationOff == true)
        let siri = IntentAnswers.Inputs(
            settings: s, store: store, decision: decision, now: Self.now, appName: "WhenBoat", deviceTimeZone: TripWiring.zone)
        #expect(siri.state(from: TripWiring.home, to: TripWiring.work)?.plan.untimed == true)
    }

    /// The reminder sheet starts from the default minutes, never from none.
    @Test func aReminderStartsFromTheDefaultMinutes() throws {
        let store = TripWiring.store(now: Self.now)
        let s = Self.seeded()
        let state = try Self.surface(s, Self.decision(s, store: store, off: true), store)
        let sailing = try #require(state.answer.primary?.sailing)
        let timing = state.reminderTiming(sailingId: sailing.id, armed: nil, now: Self.now)
        #expect(timing.access.minutes == PaceConstants.defaultMinutes && timing.margin == s.bufferMinutes)
    }

    /// Location on, no time set, and no look has ever timed the trip (`Pace.neverTimed`): no guessed minutes.
    @Test func locationOnWithATripNeverTimedCountsToTheBoatToo() throws {
        let store = TripWiring.store(now: Self.now)
        let s = Self.seeded()
        var decision = try Self.decision(s, store: store, off: false)
        decision.neverTimed = [TripWiring.work, TripWiring.home].sorted()
        let state = try Self.surface(s, decision, store)
        #expect(state.answer.state == .untimed && !state.answer.tooFar && state.absoluteTitle.hasPrefix("Departs at"))
        #expect(state.answer.footnote.first?.text == "No estimate from here")
        // A time typed since the decision, or `Custom time`, answers at once.
        #expect(try Self.surface(Self.seeded(typed: 15), decision, store).answer.state == .leave)
        var own = s
        own.terminals[TripWiring.work] = TerminalTime(gettingThere: GettingThere.other.rawValue)
        #expect(try Self.surface(own, decision, store).answer.state == .leave)
        // The watch's own choice, a flip and Siri follow it.
        let choice = WatchChoice(from: TripWiring.home, to: TripWiring.work, setAt: Self.now)
        let watch = WatchTrip.decision(phone: decision, choice: choice, settings: s, catalog: store.terminals)
        #expect(watch?.neverTimed == decision.neverTimed)
        let flipped = TripSurface.flipped(settings: s, decision: decision, now: Self.now, catalog: store.terminals)
        #expect(flipped.neverTimed == decision.neverTimed)
        let siri = IntentAnswers.Inputs(
            settings: s, store: store, decision: decision, now: Self.now, appName: "WhenBoat", deviceTimeZone: TripWiring.zone)
        #expect(siri.state(from: TripWiring.home, to: TripWiring.work)?.plan.unplaced == true)
    }

    /// A widget draws its entries ahead: one is due when the boat comes near, where the leave time goes.
    @Test func aWidgetRedrawsWhenABoatNeverTimedComesNear() throws {
        let store = TripWiring.store(now: Self.now)
        let s = Self.seeded()
        var decision = try Self.decision(s, store: store, off: false)
        func state(_ now: Date) throws -> ClockState {
            try #require(TripSurface.state(settings: s, store: store, decision: decision, now: now, deviceTimeZone: TripWiring.zone))
        }
        // Long before the first boat.
        let early = try #require(WBTime.parse("2026-12-07T03:00:00-08:00"))
        let timed = try state(early)
        #expect(
            timed.glanceNextChange([], after: early) == timed.answer.primary?.leaveBy.addingTimeInterval(0.001),
            "a timed trip keeps its leave time")
        decision.neverTimed = [TripWiring.work, TripWiring.home].sorted()
        let before = try state(early)
        #expect(before.answer.state == .leave)
        let near = before.glanceNextChange([], after: early)
        #expect(near == before.answer.primary?.departure.addingTimeInterval(-90 * 60))
        #expect(try state(near.addingTimeInterval(-1)).answer.state == .leave)
        let after = try state(near)
        #expect(after.answer.state == .untimed && after.absoluteTitle.hasPrefix("Departs at"))
        #expect(after.glanceNextChange([], after: near) == after.answer.primary?.departure.addingTimeInterval(0.001))
    }

    @Test func theDecisionListsOnlyTerminalsTheTableCanTimeAndNobodyHas() throws {
        let table = try #require(DemoTravel.table(.bay))
        let all = table.terminals.keys.sorted()
        #expect(TripSurface.neverTimed(settings: UserSettings(), memory: [], table: table, catalog: nil) == all)
        #expect(TripSurface.neverTimed(settings: UserSettings(), memory: [], table: nil, catalog: nil).isEmpty)
        let look = TripEntry(
            date: "2026-12-04", near: nil, from: all[0], to: "x", firstAt: 0, lastAt: 0, boatAt: nil, picked: false, guessed: false,
            est: TripEstimate(mode: .walk, hi: 6, floor: 3), seeded: false)
        #expect(TripSurface.neverTimed(settings: UserSettings(), memory: [look], table: table, catalog: nil) == Array(all.dropFirst()))
    }

    @Test func aDecisionFromAnOlderBuildStillReads() throws {
        let json = #"{"madeAt":"2026-12-07T16:00:00Z","timeline":[]}"#
        #expect(try JSONDecoder.wb.decode(TripDecision.self, from: Data(json.utf8)).locationOff == nil)
    }

    @Test func theCountToTheBoatSplitsForTheBigNumber() {
        #expect(HeadlineParts(headline: "Departs in 32 min", departs: true) != nil)
        #expect(HeadlineParts(headline: "Departs in 32 min") == nil, "at the terminal it stays one line")
    }
}
