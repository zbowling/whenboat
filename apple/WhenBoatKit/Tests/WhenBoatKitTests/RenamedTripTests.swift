import Foundation
import Testing

@testable import WhenBoatKit

/// A renamed trip (docs/domain/leave-time.md "Finding the sailing") beyond the
/// reconcile fixtures: what follows a re-key on Apple (a confirmation on
/// screen, an alert still under the old key, the Live Activity's shown mark),
/// and two rules a wrong implementation could otherwise break unseen (rule 1
/// ends a renamed trip's reminder at its own estimate; a board that doesn't
/// verify the date never re-keys). Boards are the reconcile fixtures' inputs,
/// some renamed here as a new timetable version would; the expectations are
/// hand-written.
@Suite("Renamed trips")
struct RenamedTripTests {
    nonisolated(unsafe) static let cases = (Fixtures.json("reminders/cases.json")["reconcile"] as! [String: Any])["cases"]
    static func at(_ s: String) -> Date { WBTime.parse(s)! }
    static let oldKey = "sfbay|2026-12-07|T1720|sf-ferry-building"
    static let newKey = "sfbay|2026-12-07|T1720N|sf-ferry-building"

    /// A reconcile fixture's saved reminder (the 5:20, trip `T1720`), board and instant.
    static func fixture(_ id: String) throws -> (saved: ArmedReminder, board: DepartureBoard, now: Date) {
        let c = Fixtures.find(cases, id)
        let board = try #require(Fixtures.board(c))
        return (try Fixtures.reminder(c, board: board), board, try #require(Fixtures.date(c["now"])))
    }

    /// The board with the 5:20's trip renamed `T1720` → `T1720N`, its times,
    /// estimate and status kept.
    static func renamed(_ board: DepartureBoard) -> DepartureBoard {
        var b = board
        for i in b.sailings.indices where b.sailings[i].tripId == "T1720" {
            b.sailings[i].tripId = "T1720N"
            b.sailings[i].id = b.sailings[i].id.replacingOccurrences(of: ":T1720:", with: ":T1720N:")
        }
        return b
    }

    // MARK: A confirmation follows the ids only

    /// `Boat horn set for 5:00 PM` is on screen when a new timetable renames
    /// the trip and, in the same data, a fresh 5:17 estimate moves the alert to
    /// 4:57. The scheduler arms the 4:57 under the new key and shows `Boat horn
    /// set for 4:57 PM`; the 5:00 confirmation must end, as it does without a
    /// rename. Pointing it at the moved reminder would keep it (it would then
    /// state 5:00 while confirming the 4:57 alert).
    @Test func aConfirmationEndsWhenTheRenamedAlertMovesEarlier() throws {
        let (saved, board, now) = try Self.fixture("renamed-trip-then-the-normal-rules")
        let out = ReminderPlanner.reconcile(saved, board: board, now: now, style: .h12)
        let rekey = try #require(out.rekey)
        #expect(out.action == .moveEarlier)
        var moved = saved.rekeyed(rekey)
        moved.fireAt = try #require(out.fireAt)
        #expect(moved.fireAt == Self.at("2026-12-07T16:57:00-08:00"))

        let followed = ReminderPlanner.followRekey(saved, from: saved.key, to: rekey)
        #expect(followed.key == Self.newKey)
        #expect(followed.fireAt == saved.fireAt)
        #expect(!ReminderPlanner.confirmationHolds(followed, armed: [moved], board: board, now: now))
        // The new 4:57 confirmation states what is armed.
        #expect(ReminderPlanner.confirmationHolds(moved, armed: [moved], board: board, now: now))
    }

    /// The same with an alert sounded early (`fireNow`): a revised deadline
    /// that has passed sounds the renamed alert now, and `Boat horn set for
    /// 5:00 PM` ends.
    @Test func aConfirmationEndsWhenTheRenamedAlertSoundsEarly() throws {
        let (saved, original, now) = try Self.fixture("revised-deadline-passed-fires-now")
        let board = Self.renamed(original)
        let out = ReminderPlanner.reconcile(saved, board: board, now: now, style: .h12)
        let rekey = try #require(out.rekey)
        #expect(out.action == .fireNow)
        #expect(rekey.key == Self.newKey)
        var fired = saved.rekeyed(rekey)
        fired.fireAt = try #require(out.fireAt)

        let followed = ReminderPlanner.followRekey(saved, from: saved.key, to: rekey)
        #expect(!ReminderPlanner.confirmationHolds(followed, armed: [fired], board: board, now: now))
    }

    /// A rename alone changes nothing on screen: the followed confirmation
    /// holds; left under the old key it would end, since nothing is armed under it.
    @Test func aConfirmationOfAKeptAlertStays() throws {
        let (saved, board, now) = try Self.fixture("renamed-trip-keeps-the-reminder")
        let out = ReminderPlanner.reconcile(saved, board: board, now: now, style: .h12)
        let rekey = try #require(out.rekey)
        #expect(out.action == .keep)
        let kept = saved.rekeyed(rekey)
        #expect(
            ReminderPlanner.confirmationHolds(
                ReminderPlanner.followRekey(saved, from: saved.key, to: rekey), armed: [kept], board: board, now: now))
        #expect(!ReminderPlanner.confirmationHolds(saved, armed: [kept], board: board, now: now))
        // A confirmation of another reminder is left alone.
        var other = saved
        other.key = "sfbay|2026-12-07|T1805|sf-ferry-building"
        #expect(ReminderPlanner.followRekey(other, from: saved.key, to: rekey) == other)
    }

    // MARK: Rule 1 for a renamed trip

    /// The renamed 5:20 has a fresh 5:16 estimate: its reminder (and a
    /// confirmation of it) ends at 5:16, not at the saved 5:20.
    @Test func aRenamedTripEndsAtItsOwnEarlierEstimate() throws {
        let (saved, original, _) = try Self.fixture("boat-leaving-early-ends-the-reminder-silently")
        let board = Self.renamed(original)
        let rekey = try #require(ReminderPlanner.locate(saved, board: board).rekey)
        #expect(
            ReminderPlanner.departure(saved, board: board, now: Self.at("2026-12-07T17:15:30-08:00"))
                == Self.at("2026-12-07T17:16:00-08:00"))

        let kept = saved.rekeyed(rekey)
        let followed = ReminderPlanner.followRekey(saved, from: saved.key, to: rekey)
        #expect(ReminderPlanner.confirmationHolds(followed, armed: [kept], board: board, now: Self.at("2026-12-07T17:15:59-08:00")))
        #expect(!ReminderPlanner.confirmationHolds(followed, armed: [kept], board: board, now: Self.at("2026-12-07T17:16:00-08:00")))
        let out = ReminderPlanner.reconcile(saved, board: board, now: Self.at("2026-12-07T17:16:00-08:00"), style: .h12)
        #expect(out.action == .departed)
        #expect(out.rekey == rekey)
    }

    // MARK: Only a board that verifies the date re-keys

    /// The renamed board, but its dates aren't verified (`notCovered`,
    /// `unknown`): the reminder is kept exactly as it is, under its old key.
    @Test(arguments: [DateStatus.notCovered, .unknown])
    func aBoardThatDoesNotVerifyTheDateNeverReKeys(_ status: DateStatus) throws {
        let (saved, verified, now) = try Self.fixture("renamed-trip-keeps-the-reminder")
        var board = verified
        for i in board.dates.indices { board.dates[i].status = status }
        let found = ReminderPlanner.locate(saved, board: board)
        #expect(found.sailing == nil)
        #expect(found.rekey == nil)
        let out = ReminderPlanner.reconcile(saved, board: board, now: now, style: .h12)
        #expect(out.action == .keep)
        #expect(out.rekey == nil)
        #expect(out.fireAt == saved.fireAt)
        let delivery = ReminderPlanner.deliver(saved, board: board, now: Self.at("2026-12-07T17:00:00-08:00"), style: .h12)
        #expect(delivery.action == .show)
        #expect(delivery.rekey == nil)
    }

    // MARK: An alert still under the old key

    /// The rename arrives the second the 5:00 alert is due (rule 5′ keeps it):
    /// the reminder is armed under the new key, but the OS hands over the
    /// request under the old one. It's judged by the reminder it carries, so a
    /// boat still in port gets its alert and one that has gone gets nothing.
    @Test func anAlertDueAsItsTripIsRenamedIsJudgedByTheReminderItCarries() throws {
        let (saved, board, _) = try Self.fixture("renamed-trip-keeps-the-reminder")
        let due = Self.at("2026-12-07T17:00:00-08:00")
        let out = ReminderPlanner.reconcile(saved, board: board, now: due, style: .h12)
        let rekey = try #require(out.rekey)
        #expect(out.action == .keep)
        let armed = [saved.rekeyed(rekey)]

        let carried = try #require(ArmedReminder(userInfoValue: saved.userInfoValue))
        #expect(carried == saved)
        #expect(ReminderPlanner.delivered(saved.key, armed: armed, carried: nil) == nil)
        let judged = try #require(ReminderPlanner.delivered(saved.key, armed: armed, carried: carried))
        let inPort = ReminderPlanner.deliver(judged, board: board, now: Self.at("2026-12-07T17:00:01-08:00"), style: .h12)
        #expect(inPort.action == .show)
        #expect(inPort.rekey == rekey)
        #expect(inPort.text.body == "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.")
        let gone = ReminderPlanner.deliver(judged, board: board, now: Self.at("2026-12-07T17:20:00-08:00"), style: .h12)
        #expect(gone.action == .drop)
    }

    /// The armed reminder wins over what the request carries (it may have
    /// moved since); a carried reminder for another key is never used.
    @Test func theArmedReminderWinsOverTheCarriedOne() throws {
        let (saved, _, _) = try Self.fixture("renamed-trip-keeps-the-reminder")
        var moved = saved
        moved.fireAt = Self.at("2026-12-07T16:57:00-08:00")
        #expect(ReminderPlanner.delivered(saved.key, armed: [moved], carried: saved) == moved)
        var other = saved
        other.key = "sfbay|2026-12-07|T1805|sf-ferry-building"
        #expect(ReminderPlanner.delivered(saved.key, armed: [], carried: other) == nil)
        // Nothing readable: no reminder, not a guess.
        #expect(ArmedReminder(userInfoValue: nil) == nil)
        #expect(ArmedReminder(userInfoValue: Data("{}".utf8)) == nil)
        #expect(ArmedReminder(userInfoValue: "sfbay") == nil)
    }

    // MARK: The Live Activity's shown mark

    /// The one alert's activity that starts by itself now.
    static func starts(_ r: ArmedReminder, shown: Set<String>, now: Date) -> String? {
        LiveActivityPlanner.turn([.init(r, board: nil, now: now)], running: [], shown: shown, now: now).start
    }

    /// The rider swiped away (or removed) the 5:20's activity; then a new
    /// timetable renames the trip. Its activity isn't brought back by itself
    /// under the new key. One that never showed still starts.
    @Test func aSwipedAwayActivityStaysAwayAfterARename() throws {
        let (saved, board, now) = try Self.fixture("renamed-trip-keeps-the-reminder")
        let rekey = try #require(ReminderPlanner.reconcile(saved, board: board, now: now, style: .h12).rekey)
        let kept = saved.rekeyed(rekey)
        let shown: Set = [saved.key]
        #expect(Self.starts(saved, shown: shown, now: now) == nil)
        // Without carrying the mark, the re-keyed reminder would look never shown.
        #expect(Self.starts(kept, shown: shown, now: now) == kept.key)

        var carried = LiveActivityPlanner.Shown(keys: shown)
        carried.rekey(from: saved.key, to: kept.key)
        #expect(carried.keys == [Self.oldKey, Self.newKey])
        #expect(Self.starts(kept, shown: carried.keys, now: now) == nil)

        var never = LiveActivityPlanner.Shown()
        never.rekey(from: saved.key, to: kept.key)
        #expect(never.keys.isEmpty)
        #expect(Self.starts(kept, shown: never.keys, now: now) == kept.key)
    }

    /// An activity starts by itself only for a boat within 8 hours whose alert
    /// is still ahead.
    @Test func anActivityStartsOnlyWithinTheWindowBeforeItsAlert() throws {
        let (saved, _, _) = try Self.fixture("renamed-trip-keeps-the-reminder")
        // The 5:20, alert at 5:00.
        #expect(Self.starts(saved, shown: [], now: Self.at("2026-12-07T09:19:59-08:00")) == nil)
        #expect(Self.starts(saved, shown: [], now: Self.at("2026-12-07T09:20:00-08:00")) == saved.key)
        #expect(Self.starts(saved, shown: [], now: Self.at("2026-12-07T16:59:59-08:00")) == saved.key)
        #expect(Self.starts(saved, shown: [], now: Self.at("2026-12-07T17:00:00-08:00")) == nil)
    }
}
