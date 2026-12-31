import Foundation
import Testing

@testable import WhenBoatKit

/// A confirmation on screen (`Boat horn set for 4:57 PM` after reconcile moved
/// the alert earlier, or `Boat horn set for 5:00 PM` after arming) is shown
/// only while the alert it states is armed as stated, has yet to sound, and
/// its boat hasn't gone (docs/domain/leave-time.md: confirmations only for a
/// request the OS accepted; an alert that has sounded is no longer set). Boards are the reconcile fixtures'
/// inputs; the expectations here are hand-written.
@Suite("Reminder confirmations end with their alert")
struct ReminderConfirmationTests {
    nonisolated(unsafe) static let cases = (Fixtures.json("reminders/cases.json")["reconcile"] as! [String: Any])["cases"]

    static func board(_ id: String) -> DepartureBoard {
        Fixtures.decode(DepartureBoard.self, Fixtures.find(cases, id)["board"]!)
    }
    static func at(_ s: String) -> Date { WBTime.parse(s)! }

    /// The 5:20 with a fresh 5:17 estimate observed at 16:45.
    let earlier = Self.board("earlier-estimate-moves-alert-earlier")
    /// The 5:20 with a fresh 5:16 estimate observed at 17:15: the boat leaves early.
    let leavingEarly = Self.board("boat-leaving-early-ends-the-reminder-silently")

    /// The 5:20 alert after reconcile moved it to 4:57.
    func moved(_ board: DepartureBoard, fireAt: String = "2026-12-07T16:57:00-08:00") -> ArmedReminder {
        ArmedReminder(
            key: "sfbay|2026-12-07|T1720|sf-ferry-building", region: "sfbay",
            sailingId: "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane", serviceDate: "2026-12-07", tripId: "T1720",
            from: board.from, to: board.to, scheduledDeparture: Self.at("2026-12-07T17:20:00-08:00"), fireAt: Self.at(fireAt),
            accessMinutes: 15, marginMinutes: 5, sound: .horn, timeZone: board.timeZone)
    }

    @Test func holdsWhileTheSameAlertIsArmed() {
        let r = moved(earlier)
        #expect(ReminderPlanner.confirmationHolds(r, armed: [r], board: earlier, now: Self.at("2026-12-07T16:46:00-08:00")))
        // Another armed reminder beside it changes nothing.
        var other = moved(earlier, fireAt: "2026-12-07T17:45:00-08:00")
        other.key = "sfbay|2026-12-07|T1805|sf-ferry-building"
        #expect(
            ReminderPlanner.confirmationHolds(r, armed: [other, r], board: earlier, now: Self.at("2026-12-07T16:46:00-08:00")))
    }

    /// Once the alert has sounded it is no longer set: no bell, no `Reminder
    /// set`, no confirmation. The reminder itself stays until its boat leaves.
    @Test func endsAsTheAlertSounds() {
        let r = moved(earlier)
        let before = Self.at("2026-12-07T16:56:59-08:00"), sounds = Self.at("2026-12-07T16:57:00-08:00")
        #expect(ReminderPlanner.confirmationHolds(r, armed: [r], board: earlier, now: before))
        #expect(!ReminderPlanner.confirmationHolds(r, armed: [r], board: earlier, now: sounds))
        #expect(ReminderPlanner.confirmationEnd(r, board: earlier, now: before) == sounds)
        #expect(ReminderPlanner.waiting([r], now: before) == [r])
        #expect(ReminderPlanner.waiting([r], now: sounds).isEmpty)
        #expect(ReminderPlanner.waiting([r], now: sounds.addingTimeInterval(1)).isEmpty)
    }

    /// Remove reminder (the sheet, Settings), a cancellation or Reset: nothing is armed for it.
    @Test func removingTheReminderEndsIt() {
        let r = moved(earlier)
        var other = r
        other.key = "sfbay|2026-12-07|T1805|sf-ferry-building"
        let now = Self.at("2026-12-07T16:46:00-08:00")
        #expect(!ReminderPlanner.confirmationHolds(r, armed: [], board: earlier, now: now))
        #expect(!ReminderPlanner.confirmationHolds(r, armed: [other], board: earlier, now: now))
    }

    /// The same key armed again with other minutes or another sound, or an
    /// alert that sounded early (`fireNow` saves `fireAt = now`): the words no
    /// longer say what is set.
    @Test func reArmingDifferentlyOrSoundingEarlyEndsIt() {
        let r = moved(earlier)
        let now = Self.at("2026-12-07T16:46:00-08:00")
        var later = r
        later.fireAt = Self.at("2026-12-07T16:52:00-08:00")
        var quiet = r
        quiet.sound = .quiet
        var travel = r
        travel.accessMinutes = 10
        travel.marginMinutes = 10  // the same 4:57 alert, but not `15 min travel + 5 min margin`
        var firedNow = r
        firedNow.fireAt = now
        for armed in [later, quiet, travel, firedNow] {
            #expect(!ReminderPlanner.confirmationHolds(r, armed: [armed], board: earlier, now: now))
        }
    }

    /// Rule 1: the reminder ends when its boat goes, at a fresh earlier
    /// estimate when there is one, else at the timetable time; with no board
    /// listing the sailing, at the saved departure. A boat that leaves before
    /// its alert takes the confirmation with it.
    @Test func endsWhenTheBoatGoesEvenEarly() {
        let r = moved(leavingEarly, fireAt: "2026-12-07T17:18:00-08:00")
        let gone = Self.at("2026-12-07T17:16:00-08:00")
        #expect(ReminderPlanner.departure(r, board: leavingEarly, now: Self.at("2026-12-07T17:15:30-08:00")) == gone)
        #expect(ReminderPlanner.confirmationEnd(r, board: leavingEarly, now: Self.at("2026-12-07T17:15:30-08:00")) == gone)
        #expect(ReminderPlanner.confirmationHolds(r, armed: [r], board: leavingEarly, now: Self.at("2026-12-07T17:15:59-08:00")))
        #expect(!ReminderPlanner.confirmationHolds(r, armed: [r], board: leavingEarly, now: gone))
        // The same instant reconcile ends it at (`departed`).
        #expect(ReminderPlanner.reconcile(r, board: leavingEarly, now: gone, style: .h12).action == .departed)

        #expect(ReminderPlanner.departure(r, board: nil, now: Self.at("2026-12-07T17:00:00-08:00")) == Self.at("2026-12-07T17:20:00-08:00"))
        // An estimate gone stale (observed more than 10 min ago) no longer moves it.
        #expect(
            ReminderPlanner.departure(r, board: earlier, now: Self.at("2026-12-07T17:00:00-08:00")) == Self.at("2026-12-07T17:20:00-08:00"))
    }
}
