import Foundation
import Testing

@testable import WhenBoatKit

// Whose countdown is on the Lock Screen (docs/domain/live-activity.md "One
// countdown at a time"): service/fixtures/live/holder.json, and what the app
// starts and ends for it (`LiveActivityPlanner.turn`).

@Suite("Live Activity: one countdown at a time")
struct CountdownTurnTests {
    nonisolated(unsafe) static let cases = Fixtures.json("live/holder.json")["cases"] as! [[String: Any]]

    @Test func everyFixtureCase() {
        #expect(Self.cases.count == 29)
        for c in Self.cases {
            let alerts = (c["alerts"] as! [[String: Any]]).map {
                LiveActivityPlanner.Alert(
                    key: $0["key"] as! String, leaveBy: Fixtures.date($0["leaveBy"])!, fireAt: Fixtures.date($0["fireAt"])!,
                    departure: Fixtures.date($0["departure"])!)
            }
            let got = LiveActivityPlanner.countdownAlert(
                alerts, showing: c["showing"] as? String, busyUntil: Fixtures.date(c["busyUntil"]), now: Fixtures.date(c["now"])!)
            #expect(got == c["expect"] as? String, "\(c["id"]!)")
        }
    }

    // MARK: What the app starts and ends

    static func at(_ hhmm: String) -> Date { WBTime.parse("2026-12-07T\(hhmm):00-08:00")! }

    /// Leave 20 minutes before the boat, the alert 5 minutes before that.
    static func alert(_ key: String, _ boat: String) -> LiveActivityPlanner.Alert {
        let departure = at(boat)
        return .init(
            key: key, leaveBy: departure.addingTimeInterval(-20 * 60), fireAt: departure.addingTimeInterval(-25 * 60), departure: departure)
    }

    static let first = alert("a", "17:20")
    static let second = alert("b", "19:00")

    static func turn(
        _ alerts: [LiveActivityPlanner.Alert], _ running: [LiveActivityPlanner.Running] = [], shown: Set<String> = [], now: String
    ) -> LiveActivityPlanner.Turn {
        LiveActivityPlanner.turn(alerts, running: running, shown: shown, now: at(now))
    }

    static func up(_ key: String) -> LiveActivityPlanner.Running { .init(key: key, kind: .alert) }

    @Test func theSoonestAlertsCountdownStartsAndTheNextWaitsForItsBoat() {
        let both = [Self.second, Self.first]
        #expect(Self.turn(both, now: "16:00") == .init(start: "a", end: []))
        #expect(Self.turn(both, [Self.up("a")], shown: ["a"], now: "16:00") == .nothing)
        // It sounded with its countdown up: it keeps the place until its boat leaves.
        #expect(Self.turn(both, [Self.up("a")], shown: ["a"], now: "17:19") == .nothing)
        #expect(Self.turn(both, [Self.up("a")], shown: ["a"], now: "17:20") == .init(start: "b", end: ["a"]))
        // Its boat has left and its countdown has ended.
        #expect(Self.turn(both, shown: ["a"], now: "17:21") == .init(start: "b", end: []))
    }

    @Test func aSoonerAlertTakesThePlaceAndTheOtherCanComeBack() {
        #expect(Self.turn([Self.second], now: "16:00") == .init(start: "b", end: []))
        #expect(Self.turn([Self.second, Self.first], [Self.up("b")], shown: ["b"], now: "16:00") == .init(start: "a", end: ["b"]))
        // The app takes the replaced one off the shown list, so it starts again once the first is removed.
        #expect(Self.turn([Self.second], shown: ["a"], now: "16:10") == .init(start: "b", end: []))
        // Two up at once: the later one goes.
        #expect(
            Self.turn([Self.second, Self.first], [Self.up("b"), Self.up("a")], shown: ["a", "b"], now: "16:00")
                == .init(start: nil, end: ["b"]))
    }

    @Test func aCountdownTheRiderSwipedAwayKeepsItsTurnUntilItsAlertSounds() {
        let both = [Self.first, Self.second]
        #expect(Self.turn(both, shown: ["a"], now: "16:00") == .nothing)
        #expect(Self.turn(both, shown: ["a"], now: "16:55") == .init(start: "b", end: []))
    }

    @Test func whatTheRiderStartedComesFirstWhileItsBoatIsAhead() {
        let own = LiveActivityPlanner.Running(key: "c", kind: .own(departure: Self.at("18:00")))
        let trip = LiveActivityPlanner.Running(key: "c", kind: .trip(departure: Self.at("18:00")))
        for rider in [own, trip] {
            #expect(Self.turn([Self.first], [rider], now: "16:00") == .nothing)
            #expect(Self.turn([Self.first], [rider, Self.up("a")], shown: ["a"], now: "16:00") == .init(start: nil, end: ["a"]))
        }
        // Its boat has left: the next alert's replaces `Show on Lock Screen`, never a trip.
        #expect(Self.turn([Self.second], [own], now: "18:00") == .init(start: "b", end: ["c"]))
        #expect(Self.turn([Self.second], [trip], now: "18:00") == .init(start: "b", end: []))
    }

    @Test func aCountdownThatRolledOnStaysWhileNoAlertWaits() {
        #expect(Self.turn([Self.first], [Self.up("a")], shown: ["a"], now: "17:30") == .nothing)
        #expect(Self.turn([], [Self.up("a")], shown: ["a"], now: "17:30") == .nothing)
    }

    // MARK: A countdown that rolled on to a boat with an alert of its own

    /// `a`'s countdown, which now shows `b`'s boat.
    static let rolled = LiveActivityPlanner.Running(key: "a", kind: .alert, rolledTo: "b")

    @Test func aRolledCountdownKnowsWhoseBoatItShows() throws {
        func armed(_ key: String, _ sailingId: String) -> ArmedReminder {
            let end = TerminalRef(id: "x", name: "X", shortName: "X")
            return ArmedReminder(
                key: key, region: "sfbay", sailingId: sailingId, serviceDate: "2026-12-07", tripId: key, from: end, to: end,
                scheduledDeparture: Self.at("17:20"), fireAt: Self.at("16:55"), accessMinutes: 15, marginMinutes: 5, sound: .horn,
                timeZone: DemoData.zone)
        }
        let both = [armed("a", "boat-a"), armed("b", "boat-b")]
        let follow = LiveFollow(picked: "boat-a", sailingId: "boat-b")
        #expect(LiveActivityRun.rolledTo(key: "a", follow: follow, armed: both) == "b")
        #expect(LiveActivityRun.rolledTo(key: "a", follow: follow, armed: [both[0]]) == nil, "no alert for that boat")
        #expect(LiveActivityRun.rolledTo(key: "a", follow: LiveFollow(picked: "boat-a"), armed: both) == nil, "still its own boat")
    }

    /// What the app remembers once it has looked at `running`, having shown the countdowns in `keys` before.
    static func looked(_ keys: Set<String>, _ running: [LiveActivityPlanner.Running]) -> LiveActivityPlanner.Shown {
        var shown = LiveActivityPlanner.Shown(keys: keys)
        shown.look(running)
        return shown
    }

    /// Stopped, or swiped away, after the roll: neither it nor its boat's own alert brings the boat back.
    @Test func aCountdownStoppedAfterARollDoesntComeBackAsTheNextAlerts() {
        var stopped = LiveActivityPlanner.Shown(keys: ["a"])
        stopped.stopped([Self.rolled])
        // iOS doesn't say it was swiped away: the next look finds it gone.
        var swiped = Self.looked(["a"], [Self.rolled])
        #expect(swiped.keys == ["a"])
        swiped.look([])
        for shown in [stopped, swiped] {
            #expect(shown == .init(keys: ["a", "b"]))
            for now in ["17:10", "17:21"] {
                #expect(Self.turn([Self.first, Self.second], shown: shown.keys, now: now) == .nothing, "\(now)")
            }
        }
        // Set again, it starts.
        stopped.alertSet("b")
        #expect(Self.turn([Self.second], shown: stopped.keys, now: "17:21") == .init(start: "b", end: []))
    }

    /// While it is up, the next boat's own alert still takes over once the first boat has left.
    @Test func theNextBoatsOwnAlertTakesOverFromARolledCountdown() {
        var shown = Self.looked(["a"], [Self.rolled])
        let both = [Self.first, Self.second]
        #expect(Self.turn(both, [Self.rolled], shown: shown.keys, now: "17:19") == .nothing, "the first boat is still in port")
        #expect(Self.turn(both, [Self.rolled], shown: shown.keys, now: "17:20") == .init(start: "b", end: ["a"]))
        // It gave way, here to `b`'s own or to another: the boat it showed can come back.
        shown.gaveWay(["a"])
        #expect(shown == .init())
        shown.look([])
        #expect(Self.turn([Self.second], shown: shown.keys, now: "17:21") == .init(start: "b", end: []))
    }

    /// The rider removed the alert of a countdown that had rolled on: the next boat's own countdown takes the place,
    /// unless the rider had stopped that one before, or another that showed its boat.
    @Test func removingTheEarlierAlertBringsBackOnlyABoatTheRiderHadntStopped() {
        func afterRemoving(_ keys: Set<String>) -> LiveActivityPlanner.Turn {
            var shown = Self.looked(keys, [Self.rolled])
            shown.alertRemoved(["a"])
            shown.look([])
            return Self.turn([Self.second], shown: shown.keys, now: "17:15")
        }
        #expect(afterRemoving(["a"]) == .init(start: "b", end: []))
        #expect(afterRemoving(["a", "b"]) == .nothing, "b's own countdown was stopped, then a's rolled on to its boat")
        // Nor does it take over while the earlier countdown shows its boat, or come back once that gave way.
        var shown = Self.looked(["a", "b"], [Self.rolled])
        #expect(Self.turn([Self.first, Self.second], [Self.rolled], shown: shown.keys, now: "17:20") == .nothing)
        shown.gaveWay(["a"])
        #expect(shown == .init(keys: ["b"]))
        // Another countdown that showed `b`'s boat was stopped, and then a's rolled on to it and was removed.
        var stopped = LiveActivityPlanner.Shown(keys: ["c"])
        stopped.stopped([.init(key: "c", kind: .alert, rolledTo: "b")])
        #expect(afterRemoving(stopped.keys.union(["a"])) == .nothing)
    }

    /// A trip can go back to its first boat: it has given the next one back, and nobody stopped anything.
    @Test func aTripBackOnItsFirstBoatLeavesTheNextOneItsCountdown() {
        let onItsBoat = LiveActivityPlanner.Running(key: "a", kind: .trip(departure: Self.at("17:20")))
        var shown = Self.looked(["a"], [.init(key: "a", kind: .trip(departure: Self.at("19:00")), rolledTo: "b")])
        shown.look([onItsBoat])
        shown.look([])
        #expect(Self.turn([Self.second], shown: shown.keys, now: "17:21") == .init(start: "b", end: []))
    }

    /// A renamed trip changes either key, and an alert or countdown that is gone is forgotten.
    @Test func whatIsRememberedFollowsTheKeys() {
        var shown = Self.looked(["a", "b"], [.init(key: "a", kind: .alert, rolledTo: "c")])
        shown.rekey(from: "c", to: "c2")
        shown.rekey(from: "a", to: "a2")
        #expect(shown == .init(keys: ["a", "a2", "b"], rolled: ["a": "c2"]))
        // The countdown goes on under the new key, or under the old one while iOS lets none start.
        for key in ["a", "a2"] {
            var same = shown
            same.look([.init(key: key, kind: .alert, rolledTo: "c2")])
            #expect(same == .init(keys: ["a", "a2", "b"], rolled: [key: "c2"]))
        }
        // Swiped away while the keys are tidied: still found at the next look.
        shown.keep(["a2", "c2"])
        #expect(shown == .init(keys: ["a2"], rolled: ["a": "c2"]))
        shown.look([])
        #expect(shown == .init(keys: ["a2", "c2"]))
        shown.keep(["a2"])
        #expect(shown == .init(keys: ["a2"]), "c2's alert is gone")
    }

    /// ActivityKit runs only in the app: what is remembered changes before anything ends, and before a turn is taken.
    @Test func theAppRemembersBeforeItEndsAnything() throws {
        let code = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/LiveActivities.swift"))
        func inOrder(_ function: String, _ steps: String...) throws {
            let from = try #require(code.range(of: function), "\(function)")
            var rest = code[from.upperBound...]
            if let end = rest.range(of: "static func ") { rest = rest[..<end.lowerBound] }
            for step in steps {
                let found = try #require(rest.range(of: step), "\(step) in \(function)")
                rest = rest[found.upperBound...]
            }
        }
        try inOrder("static func stop(key:", "$0.stopped(", "await end(id: id)")
        try inOrder("static func end(withAlert", "$0.alertRemoved(", "await end(key: key)", "await settle")
        try inOrder(
            "static func showDue(", "$0.look(up)", "LiveActivityPlanner.turn(", "await end(key: key)", "await settle", "$0.gaveWay(",
            "$0.keep(")
        try inOrder("static func alertSet(", "$0.alertSet(key)", "await showDue(s)")
        try inOrder("static func rekey(", "$0.rekey(from: old, to: r.key)")
        try inOrder("static func endAll(", "removeObject(forKey: shownKey)", "removeObject(forKey: rolledKey)")
    }

    /// iOS keeps an activity for at most 8 hours: until then nothing gives way to it.
    @Test func anAlertBeyondTheWindowWaits() {
        #expect(Self.turn([Self.second], now: "10:59") == .nothing)
        #expect(Self.turn([Self.second], now: "11:00") == .init(start: "b", end: []))
        let own = LiveActivityPlanner.Running(key: "c", kind: .own(departure: Self.at("08:00")))
        #expect(Self.turn([Self.second], [own], now: "09:00") == .nothing)
    }

    /// The boat an activity is for: its picked boat for `Show on Lock Screen`, the boat it is on for a trip.
    @Test func whatTheRiderStartedIsForItsOwnBoat() throws {
        let c = try #require(LiveFixture.cases("countdown").first)
        let board = Fixtures.decode(
            DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[(c["input"] as! [String: Any])["board"] as! String]!)
        let boats = board.sailings.filter { $0.status != .cancelled && $0.predictedDeparture == nil }
        let (picked, next) = (try #require(boats.first), try #require(boats.dropFirst().first))
        var state = try #require(LiveActivityRunTests.state(LiveActivityRunTests.run(c, .h12)))
        let now = picked.scheduledInstant.addingTimeInterval(-3600)
        state.follow = LiveFollow(picked: picked.id, sailingId: next.id)
        #expect(LiveActivityRun.kind(state, byAlert: false, board: board, now: now) == .own(departure: picked.scheduledInstant))
        #expect(LiveActivityRun.kind(state, byAlert: true, board: board, now: now) == .alert)
        state.follow.trip = LiveTrip(startedAt: now, located: false)
        #expect(LiveActivityRun.kind(state, byAlert: true, board: board, now: now) == .trip(departure: next.scheduledInstant))
        // A boat the board doesn't list: what the follow kept of it, else what the activity shows.
        state.follow.boats[next.id] = LiveBoat(scheduledDeparture: next.scheduledInstant, floor: nil)
        #expect(LiveActivityRun.kind(state, byAlert: false, board: nil, now: now) == .trip(departure: next.scheduledInstant))
        state.follow = LiveFollow(picked: "gone")
        #expect(LiveActivityRun.kind(state, byAlert: false, board: nil, now: now) == .own(departure: state.face.departure))
    }
}
