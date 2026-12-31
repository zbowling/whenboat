import Foundation
import Testing

@testable import WhenBoatKit

/// What the App Intents answer (`IntentAnswers`, docs/domain/siri.md), on the
/// synthetic demo network at the screenshot instant (Mon 2026-12-07 4:48 PM):
/// the NextFerriesIntent fix (never the rider's trip for one or two named
/// terminals), the one-terminal pick with what the device can read, and
/// Woodstock's both-ways answer. The words themselves are pinned by the siri
/// fixtures (`VoiceFixtureTests`); these pin which state and which words.
@Suite("Intent answers")
struct IntentAnswersTests {
    static let now = DemoData.screenshotInstant
    static let sf = "sf-ferry-building"

    static func store(_ network: DemoData.Network = .bay, at now: Date = now) -> SnapshotStore {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ia-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now, network: network)
        return store
    }

    /// A rider who finished setup: San Francisco to Alameda Seaplane.
    static var seeded: UserSettings {
        var s = UserSettings()
        s.seed = TripPair(from: sf, to: "alameda-seaplane")
        return s
    }

    static func inputs(
        _ settings: UserSettings = seeded, decision: TripDecision? = nil, store: SnapshotStore = store()
    ) -> IntentAnswers.Inputs {
        var s = settings
        s.clock = .h12
        return IntentAnswers.Inputs(
            settings: s, store: store, decision: decision, now: now, appName: "WhenBoat", deviceTimeZone: DemoData.zone)
    }

    static func state(_ r: IntentAnswers.Reply) -> ClockState? {
        switch r.shown {
        case .answer(let s), .rows(let s): s
        case .message: nil
        }
    }

    static func message(_ r: IntentAnswers.Reply) -> String? {
        if case .message(let m) = r.shown { m } else { nil }
    }

    // MARK: When to leave

    @Test func whenToLeaveIsTheAnswerDialogForTheTripShown() throws {
        let i = Self.inputs()
        let shown = try #require(i.shown)
        let r = IntentAnswers.whenToLeave(i)
        #expect(Self.state(r)?.route == shown.route)
        #expect(r.dialog == Voice.answer(shown.answer, from: shown.from, to: shown.to, demo: true))
        #expect(r.dialog.full.hasSuffix(" Demo timetable."), "invariant 6: the voice says Demo too")
    }

    @Test func noTimetableAsksToOpenTheApp() {
        let empty = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ia-\(UUID().uuidString)"))
        let i = Self.inputs(store: empty)
        for r in [IntentAnswers.whenToLeave(i), IntentAnswers.nextFerries(i, from: nil, to: nil), IntentAnswers.shuttle(i)] {
            #expect(Self.message(r) == "Open WhenBoat once to download the timetable.")
            #expect(r.dialog.full == r.dialog.supporting)
        }
    }

    // MARK: No trip known

    /// Setup closed with nothing chosen, or `Forget my trips`: the decision is empty and there is no seed.
    static let empty = TripDecision(madeAt: now, timeline: [])

    @Test func withNoTripKnownItSaysToPickATerminal() {
        for decision in [nil, Self.empty] {
            let i = Self.inputs(UserSettings(), decision: decision)
            #expect(i.shown == nil, "never a pair nobody chose")
            for r in [IntentAnswers.whenToLeave(i), IntentAnswers.nextFerries(i, from: nil, to: nil)] {
                #expect(Self.message(r) == "Open WhenBoat and pick your terminal.")
            }
            guard case .say(let said) = IntentAnswers.remind(i) else { Issue.record("no alert is set"); continue }
            #expect(said.full == "Open WhenBoat and pick your terminal.")
        }
        // No timetable either: that comes first.
        let bare = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ia-\(UUID().uuidString)"))
        #expect(
            Self.message(IntentAnswers.whenToLeave(Self.inputs(UserSettings(), store: bare)))
                == "Open WhenBoat once to download the timetable.")
    }

    @Test func withNoTripKnownANamedTerminalPairOrBoatStillAnswers() throws {
        let i = Self.inputs(UserSettings(), decision: Self.empty)
        #expect(Self.state(IntentAnswers.nextFerries(i, from: Self.sf, to: nil))?.from.id == Self.sf)
        #expect(Self.state(IntentAnswers.nextFerries(i, from: "oakland", to: Self.sf))?.to.id == Self.sf)
        let boat = try #require(i.state(from: "oakland", to: Self.sf)?.answer.primary?.sailing.id)
        guard case .arm(let s, let sailing, _) = IntentAnswers.remind(i, sailingId: boat) else { Issue.record("arm"); return }
        #expect(s.from.id == "oakland" && sailing.id == boat)
    }

    @Test func aTripIsKnownFromTheDecisionTheSetupAMigrationOrTheOneRoute() {
        let store = Self.store()
        func known(_ s: UserSettings, _ d: TripDecision? = nil, only: FixedPair? = nil) -> Bool {
            TripSurface.known(settings: s, store: store, decision: d, now: Self.now, only: only)
        }
        #expect(!known(UserSettings()) && !known(UserSettings(), Self.empty))
        let leg = TripLeg(at: Self.now, from: Self.sf, to: "oakland", minutes: 10, mode: nil)
        #expect(known(UserSettings(), TripDecision(madeAt: Self.now, timeline: [leg])))
        #expect(known(Self.seeded) && known(Self.seeded, Self.empty))
        #expect(known(DemoData.tripSettings(UserSettings())), "a migration the app hasn't run")
        #expect(known(UserSettings(), only: .waterShuttle))
    }

    // MARK: Remind me to leave

    @Test func remindingArmsTheNextBoatFromTheUsualMinutes() throws {
        let i = Self.inputs()
        let shown = try #require(i.shown)
        guard case .arm(let s, let sailing, let plan) = IntentAnswers.remind(i) else { Issue.record("arm"); return }
        #expect(sailing.id == shown.answer.primary?.sailing.id && s.route == shown.route)
        #expect(plan == shown.leavePlan)
    }

    /// Location off with no minutes set, too far, or never timed: there is no
    /// leave time, so nothing is set and the app opens on the boat's sheet.
    @Test func remindingWithNoLeaveTimeOpensTheBoatsSheet() throws {
        let off = TripDecision(madeAt: Self.now, timeline: [], locationOff: true)
        var never = TripDecision(madeAt: Self.now, timeline: [])
        never.neverTimed = [Self.sf]
        var far = Self.inputs()
        far.tooFarFlag = TooFarFlag(terminal: Self.sf, way: .walk, takenAt: Self.now)
        for (why, i) in [("location off", Self.inputs(decision: off)), ("never timed", Self.inputs(decision: never)), ("too far", far)] {
            let answer = try #require(i.shown?.answer)
            #expect(answer.state == .untimed, "\(why)")
            guard case .open(let id, let said) = IntentAnswers.remind(i) else { Issue.record("\(why): open"); continue }
            #expect(id == answer.primary?.sailing.id, "\(why)")
            #expect(said.full.contains(answer.spoken), "\(why): the answer, with no leave time")
            // A later boat chosen in Shortcuts is named, not the answer's.
            let later = try #require(answer.next?.sailing.id)
            guard case .open(later, let title) = IntentAnswers.remind(i, sailingId: later) else { Issue.record("\(why): later"); continue }
            #expect(title.full.hasSuffix(" PM ferry"), "\(title.full)")
            // Nor does the list it was chosen from say when to leave for it.
            let state = try #require(i.shown)
            let boat = try #require(answer.primary?.sailing)
            let listed = Voice.sailingEntity(boat, board: state.board, plan: state.plan, now: Self.now, style: .h12)
            #expect(listed.title.hasSuffix(" PM ferry") && listed.subtitle == "today · San Francisco → Alameda Seaplane", "\(why)")
        }
        let timed = try #require(Self.inputs().shown)
        let usual = Voice.sailingEntity(
            try #require(timed.answer.primary?.sailing), board: timed.board, plan: timed.plan, now: Self.now, style: .h12)
        #expect(usual.subtitle.hasPrefix("today · San Francisco → Alameda Seaplane · leave by "))
        let i = Self.inputs(decision: off)
        let boat = try #require(i.state(from: "oakland", to: Self.sf)?.answer.primary?.sailing.id)
        guard case .open(boat, _) = IntentAnswers.remind(i, sailingId: boat) else { Issue.record("another pair"); return }
        // The minutes the rider set bring the leave time, and the alert, back.
        var typed = Self.seeded
        typed.terminals[Self.sf] = TerminalTime(typedMinutes: 15)
        guard case .arm = IntentAnswers.remind(Self.inputs(typed, decision: off)) else { Issue.record("typed: arm"); return }
    }

    @Test func remindingForABoatThatIsGoneSaysSo() {
        for id in [
            "not-a-boat", "sf-bay:2026-12-01:gone:oakland:\(Self.sf)", "sf-bay:2026-12-07:gone:oakland:\(Self.sf)",
            "sf-bay:2026-12-07:x:oakland:nowhere",
        ] {
            guard case .say(let said) = IntentAnswers.remind(Self.inputs(), sailingId: id) else { Issue.record("\(id)"); continue }
            #expect(said.full == "That sailing is no longer in the timetable.")
        }
    }

    /// A day the device has no timetable for: the chosen boat may still run, so
    /// it isn't gone, no alert is set, and the next boat never takes its place.
    @Test func remindingForABoatOnADayWithNoTimetableSaysWhatIsMissing() throws {
        let store = Self.store()
        let i = Self.inputs(store: store)
        for (pair, date, words) in [
            (TripPair(from: "oakland", to: Self.sf), "2026-12-10", "Thu"),
            (TripPair(from: Self.sf, to: "alameda-seaplane"), "2026-12-08", "tomorrow"),
        ] {
            let board = try #require(store.board(from: pair.from, to: pair.to, windowStart: date, days: 1, now: Self.now))
            let boat = try #require(board.sailings.first { $0.serviceDate == date }).id
            guard case .arm = IntentAnswers.remind(i, sailingId: boat) else { Issue.record("\(date): listed"); continue }
            store.removeDays(from: date)
            guard case .say(let said) = IntentAnswers.remind(i, sailingId: boat) else { Issue.record("\(date): say"); continue }
            let missing = "No verified timetable for \(words) yet."
            #expect(said == VoiceDialog(full: missing, supporting: missing))
            // The Shortcut still has its boat, with what is missing under the route.
            let after = store.board(from: pair.from, to: pair.to, windowStart: date, days: 2, now: Self.now)
            let kept = Voice.missingEntity(boat, board: after, now: Self.now)
            #expect(kept.title == Labels.routeLine(from: board.from, to: board.to).text && kept.subtitle == missing)
        }
        let nowhere = Voice.missingEntity("not-a-boat", board: nil, now: Self.now)
        #expect(nowhere.title == "That sailing is no longer in the timetable." && nowhere.subtitle.isEmpty)
    }

    /// With no boat found, the system runs the intent with no ferry, which is the next boat: a Shortcut would
    /// set an alert for a boat nobody chose. So the query answers every id.
    @Test func aShortcutsBoatIsNeverReplacedByTheNextOne() throws {
        let intents = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/SharedIntents.swift"))
        #expect(intents.contains("static func find(_ id: String) -> Self {"))
        #expect(intents.contains("identifiers.map(SailingEntity.find)"))
    }

    /// Woodstock's direction: the shuttle that way, or its sheet with no time to the dock.
    @Test func remindingTheShuttleGoesTheWayChosen() throws {
        let now = DemoData.waterShuttleInstant
        let store = Self.store(.waterShuttle, at: now)
        let back = TripPair(from: FixedPair.waterShuttle.b, to: FixedPair.waterShuttle.a)
        func remind(_ decision: TripDecision?) -> IntentAnswers.Reminder {
            IntentAnswers.remind(
                .init(
                    settings: UserSettings(), store: store, decision: decision, now: now, appName: "Woodstock", only: .waterShuttle,
                    deviceTimeZone: DemoData.zone), pair: back)
        }
        guard case .arm(let s, _, _) = remind(nil) else { Issue.record("arm"); return }
        #expect(s.from.id == back.from)
        guard case .open(let id, _) = remind(TripDecision(madeAt: now, timeline: [], locationOff: true)) else {
            Issue.record("open"); return
        }
        #expect(SailingAddress(sailingId: id)?.from == back.from)
    }

    // MARK: Next ferries: the fix

    @Test func neitherEndIsTheRidersTripAsRows() throws {
        let i = Self.inputs()
        let shown = try #require(i.shown)
        let r = IntentAnswers.nextFerries(i, from: nil, to: nil)
        guard case .rows(let s) = r.shown else { Issue.record("rows"); return }
        #expect(s.route == shown.route)
        let rows = Engine.rows(board: s.board, now: Self.now, plan: s.plan, style: s.style)
        #expect(r.dialog == Voice.nextFerries(answer: s.answer, rows: rows, board: s.board, now: Self.now, style: s.style, demo: true))
    }

    @Test func theSameTerminalTwiceIsSaidNeverTheRidersTrip() {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: "oakland", to: "oakland")
        #expect(Self.message(r) == "From and To are both Oakland. Choose two different terminals.")
    }

    @Test func aPairNoBoatJoinsIsSaid() {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: "alameda-seaplane", to: "oakland")
        #expect(Self.message(r) == "The timetable on this device has no boats from Alameda Seaplane to Oakland.")
    }

    @Test func twoEndsAnswerThatPairWithTheirRows() throws {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: "oakland", to: Self.sf)
        guard case .rows(let s) = r.shown else { Issue.record("rows"); return }
        #expect(s.from.id == "oakland" && s.to.id == Self.sf)
        #expect(r.dialog.full.hasPrefix("Oakland to San Francisco. "))
    }

    /// A terminal the timetable no longer lists (a Shortcut made before a
    /// rename, a stale Spotlight result) is said so, never "Open WhenBoat once".
    @Test func aTerminalTheTimetableNoLongerListsIsSaid() {
        let i = Self.inputs()
        for r in [
            IntentAnswers.nextFerries(i, from: "gone-terminal", to: nil), IntentAnswers.nextFerries(i, from: nil, to: "gone-terminal"),
            IntentAnswers.nextFerries(i, from: Self.sf, to: "gone-terminal"),
            IntentAnswers.nextFerries(i, from: "gone-terminal", to: Self.sf),
        ] {
            #expect(Self.message(r) == "That terminal is no longer in the timetable.")
        }
        #expect(IntentAnswers.openPair("gone-terminal", i) == nil)
    }

    // MARK: One terminal named

    /// Mon Dec 7 to Sun Dec 13: weekdays 5 × the weekday times, the weekend 2 × the weekend times.
    @Test func optionsCountTodayAndTheNextSixDays() {
        let options = IntentAnswers.options(fixed: Self.sf, end: .from, store: Self.store(), now: Self.now)
        #expect(options.map(\.terminal.id) == ["alameda-seaplane", "harbor-bay", "main-street-alameda", "oakland"], "the pickers' order")
        #expect(options.map(\.sailings) == [5 * 9 + 2 * 4, 5 * 3, 5 * 5 + 2 * 2, 5 * 5 + 2 * 2])
        let to = IntentAnswers.options(fixed: "oakland", end: .to, store: Self.store(), now: Self.now)
        #expect(to.map(\.terminal.id) == ["main-street-alameda", Self.sf])
    }

    @Test func onlyFromPicksTheMostServedAndNamesTheOthers() throws {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: Self.sf, to: nil)
        guard case .answer(let s) = r.shown else { Issue.record("answer"); return }
        #expect(s.from.id == Self.sf && s.to.id == "alameda-seaplane")
        let also = "Boats from San Francisco also go to Main Street Alameda, Oakland and 1 more."
        #expect(r.dialog.full == "San Francisco to Alameda Seaplane. \(s.answer.spoken) \(also) Demo timetable.")
        let first = L10n.firstSentence("en", s.answer.spoken)
        #expect(
            r.dialog.supporting == "San Francisco to Alameda Seaplane. \(first). \(also) Demo timetable.",
            "beside the snippet the rider still hears the others")
    }

    @Test func theRidersUsualOtherEndWins() throws {
        let leg = TripLeg(at: Self.now.addingTimeInterval(-3600), from: Self.sf, to: "oakland", minutes: 10, mode: nil)
        let i = Self.inputs(decision: TripDecision(madeAt: Self.now, timeline: [leg]))
        let r = IntentAnswers.nextFerries(i, from: Self.sf, to: nil)
        #expect(Self.state(r)?.to.id == "oakland")
        #expect(r.dialog.full.contains("Boats from San Francisco also go to Alameda Seaplane, Main Street Alameda and 1 more."))
    }

    /// The setup's pair, read both ways: from work, the usual other end is home.
    @Test func theSetupPairIsRememberedBothWays() {
        var s = UserSettings()
        s.seed = TripPair(from: "alameda-seaplane", to: Self.sf)
        #expect(IntentAnswers.remembered(fixed: Self.sf, end: .from, settings: s, decision: nil, catalog: nil) == "alameda-seaplane")
        #expect(IntentAnswers.remembered(fixed: "alameda-seaplane", end: .from, settings: s, decision: nil, catalog: nil) == Self.sf)
        #expect(IntentAnswers.remembered(fixed: Self.sf, end: .to, settings: s, decision: nil, catalog: nil) == "alameda-seaplane")
        #expect(IntentAnswers.remembered(fixed: "oakland", end: .from, settings: s, decision: nil, catalog: nil) == nil)
        // The decision's legs come before the setup's pair, the latest leg first.
        let legs = [
            TripLeg(at: Self.now, from: Self.sf, to: "harbor-bay", minutes: 10, mode: nil),
            TripLeg(at: Self.now, from: Self.sf, to: "oakland", minutes: 10, mode: nil),
        ]
        let d = TripDecision(madeAt: Self.now, timeline: legs)
        #expect(IntentAnswers.remembered(fixed: Self.sf, end: .from, settings: s, decision: d, catalog: nil) == "oakland")
    }

    @Test func onlyToNamesWhereBoatsComeFrom() throws {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: nil, to: "oakland")
        let s = try #require(Self.state(r))
        // A tie (29 each) goes to the first name in the pickers' order.
        #expect(s.from.id == "main-street-alameda" && s.to.id == "oakland")
        #expect(r.dialog.full.contains("Boats to Oakland also come from San Francisco."))
    }

    @Test func oneDestinationNamesNoOthers() throws {
        let r = IntentAnswers.nextFerries(Self.inputs(), from: "harbor-bay", to: nil)
        let s = try #require(Self.state(r))
        #expect(s.to.id == Self.sf)
        #expect(r.dialog.full == "Harbor Bay to San Francisco. \(s.answer.spoken) Demo timetable.")
    }

    @Test func spotlightOpensFromTheTerminalToThePick() {
        let i = Self.inputs()
        #expect(IntentAnswers.openPair(Self.sf, i) == TripPair(from: Self.sf, to: "alameda-seaplane"))
        #expect(IntentAnswers.openPair("harbor-bay", i) == TripPair(from: "harbor-bay", to: Self.sf))
        #expect(IntentAnswers.openPair("nowhere", i) == nil)
    }

    // MARK: Woodstock

    @Test func theShuttleSaysBothWaysTheShownOneFirst() throws {
        let now = DemoData.waterShuttleInstant
        var s = DemoData.waterShuttleSettings(UserSettings())
        s.clock = .h12
        let store = Self.store(.waterShuttle, at: now)
        let i = IntentAnswers.Inputs(
            settings: s, store: store, decision: nil, now: now, appName: "Woodstock", only: .waterShuttle, deviceTimeZone: DemoData.zone)
        let shown = try #require(i.shown)
        #expect(shown.from.id == FixedPair.waterShuttle.a, "Towards Oakland, as the app shows it")
        let r = IntentAnswers.shuttle(i)
        let out = "Alameda Bohol Circle to Jack London Water Shuttle. "
        let back = "Jack London Water Shuttle to Alameda Bohol Circle. "
        #expect(r.dialog.full.hasPrefix(out) && r.dialog.full.contains(back))
        #expect(r.dialog.supporting.hasPrefix(out) && r.dialog.supporting.contains(back))
        #expect(r.dialog.full.hasSuffix(" Demo timetable.") && r.dialog.full.components(separatedBy: "Demo timetable.").count == 2)
        // With the side known (not from Siri today: intents read no location), only the way from it.
        let at = IntentAnswers.shuttle(i, at: FixedPair.waterShuttle.b)
        #expect(at.dialog.full.hasPrefix(back) && !at.dialog.full.contains(out))
    }

    /// "Remind me for the next shuttle": the way from the dock the rider is at
    /// when known, else nil (the intent asks between both); never the way shown.
    @Test func remindingTheShuttleAsksWhichWayUnlessTheSideIsKnown() throws {
        let now = DemoData.waterShuttleInstant
        let store = Self.store(.waterShuttle, at: now)
        let i = IntentAnswers.Inputs(
            settings: DemoData.waterShuttleSettings(UserSettings()), store: store, decision: nil, now: now, appName: "Woodstock",
            only: .waterShuttle, deviceTimeZone: DemoData.zone)
        let (a, b) = (FixedPair.waterShuttle.a, FixedPair.waterShuttle.b)
        #expect(
            IntentAnswers.shuttleWays(i).map { TripPair(from: $0.from.id, to: $0.to.id) } == [
                TripPair(from: a, to: b), TripPair(from: b, to: a),
            ])
        #expect(IntentAnswers.shuttleWay(i, at: nil) == nil, "unknown side: ask")
        #expect(IntentAnswers.shuttleWay(i, at: b) == TripPair(from: b, to: a), "towards the side the rider isn't on")
        #expect(IntentAnswers.shuttleWay(i, at: Self.sf) == nil, "neither dock is unknown")
        let empty = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ia-\(UUID().uuidString)"))
        #expect(IntentAnswers.shuttleWays(Self.inputs(store: empty)).isEmpty)
    }
}
