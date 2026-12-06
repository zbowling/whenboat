import Foundation
import Testing

@testable import WhenBoatKit

// Code review findings 6 and 7: the reminder scheduler and the OS's queue of
// pending alerts (ReminderQueue, ReminderPlanner.merge).

/// The OS queue, in memory: pending requests by identifier, in the order
/// the OS received them. `refuse` makes the next `add` throw.
final class FakeAlertQueue: AlertQueue, @unchecked Sendable {
    struct Refused: Error {}
    private let lock = NSLock()
    private var requests: [String: (ArmedReminder, AlertTrigger)] = [:]
    var refuse = false

    func add(_ reminder: ArmedReminder, trigger: AlertTrigger) async throws {
        try lock.withLock {
            if refuse { throw Refused() }
            requests[reminder.key] = (reminder, trigger)
        }
    }
    func remove(_ identifiers: [String]) { lock.withLock { for id in identifiers { requests[id] = nil } } }
    func pending() async -> Set<String> { lock.withLock { Set(requests.keys) } }
    func request(_ key: String) -> ArmedReminder? { lock.withLock { requests[key]?.0 } }
}

@Suite("Reminder scheduling and the OS queue")
struct ReminderQueueTests {
    static let zone = "America/Los_Angeles"
    static let ref = TerminalRef(id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco")
    static let to = TerminalRef(id: "alameda-seaplane", name: "Alameda Seaplane", shortName: "Alameda Seaplane")

    static func reminder(_ trip: String, departs: String, fires: String, minutes: Int = 15) -> ArmedReminder {
        ArmedReminder(
            key: ReminderPlanner.key(region: "sfbay", serviceDate: "2026-12-07", tripId: trip, originId: ref.id), region: "sfbay",
            sailingId: "sfbay:2026-12-07:\(trip):\(ref.id):\(to.id)", serviceDate: "2026-12-07", tripId: trip, from: ref, to: to,
            scheduledDeparture: WBTime.parse("2026-12-07T\(departs):00-08:00")!, fireAt: WBTime.parse("2026-12-07T\(fires):00-08:00")!,
            accessMinutes: minutes, marginMinutes: 5, sound: .horn, timeZone: zone)
    }

    // MARK: Finding 6

    /// Editing an armed reminder: the OS refuses the new request, so the
    /// alert that was armed must still be pending, unchanged (it was removed
    /// before the replacement was accepted).
    @Test func aRefusedReplacementKeepsTheArmedAlert() async {
        let queue = FakeAlertQueue()
        let old = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        #expect(await ReminderQueue.schedule(old, trigger: .at(old.fireAt, zone: Self.zone), in: queue) == nil)
        var edited = old
        edited.accessMinutes = 25
        edited.fireAt = WBTime.parse("2026-12-07T16:50:00-08:00")!
        queue.refuse = true
        let failure = await ReminderQueue.schedule(edited, trigger: .at(edited.fireAt, zone: Self.zone), in: queue)
        #expect(failure?.hasPrefix("Couldn't set the alert") == true)
        #expect(await queue.pending().contains(old.key), "the armed alert is still pending")
        #expect(queue.request(old.key) == old, "unchanged")
    }

    /// Accepted, the new request replaces the old one (never two), and a
    /// routine heads-up for the same sailing gives way.
    @Test func anAcceptedReplacementReplacesItAndTheHeadsUp() async {
        let queue = FakeAlertQueue()
        let old = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        var headsUp = old
        headsUp.key = HeadsUpPlanner.identifierPrefix + old.key
        try? await queue.add(headsUp, trigger: .at(old.fireAt, zone: Self.zone))
        _ = await ReminderQueue.schedule(old, trigger: .at(old.fireAt, zone: Self.zone), in: queue)
        var edited = old
        edited.accessMinutes = 25
        #expect(await ReminderQueue.schedule(edited, trigger: .at(edited.fireAt, zone: Self.zone), in: queue) == nil)
        #expect(await queue.pending() == [old.key])
        #expect(queue.request(old.key) == edited)
    }

    /// A refused first request leaves a routine heads-up for the sailing in place.
    @Test func aRefusedRequestKeepsTheHeadsUp() async {
        let queue = FakeAlertQueue()
        let r = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        var headsUp = r
        headsUp.key = HeadsUpPlanner.identifierPrefix + r.key
        try? await queue.add(headsUp, trigger: .at(r.fireAt, zone: Self.zone))
        queue.refuse = true
        #expect(await ReminderQueue.schedule(r, trigger: .at(r.fireAt, zone: Self.zone), in: queue) != nil)
        #expect(await queue.pending() == [headsUp.key])
    }

    // MARK: Finding 7

    /// The rider removes a reminder while reconcile awaits the OS, and
    /// reconcile kept it (re-submitting the request it found lost): it stays
    /// removed, and the request reconcile placed is withdrawn, so a later
    /// refresh can't bring the alert back.
    @Test func aRemovalDuringReconcileStaysRemoved() {
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        let b = Self.reminder("T1805", departs: "18:05", fires: "17:45")
        let m = ReminderPlanner.merge(
            snapshot: [a, b], outcome: [a.key: a, b.key: b], current: [b], changed: [a.key], touched: [a.key])
        #expect(m.armed == [b])
        #expect(m.withdraw == [a.key])
        #expect(m.resubmit.isEmpty)
    }

    /// The rider re-arms a reminder (new minutes, earlier alert) while
    /// reconcile moved the saved one: the rider's version is kept, and its
    /// request is submitted again, since reconcile's may have replaced it.
    @Test func anEditDuringReconcileIsKept() {
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        var moved = a
        moved.fireAt = WBTime.parse("2026-12-07T16:57:00-08:00")!
        var edited = a
        edited.accessMinutes = 25
        edited.fireAt = WBTime.parse("2026-12-07T16:50:00-08:00")!
        let m = ReminderPlanner.merge(snapshot: [a], outcome: [a.key: moved], current: [edited], changed: [a.key], touched: [a.key])
        #expect(m.armed == [edited])
        #expect(m.resubmit == [edited])
        #expect(m.withdraw.isEmpty)
    }

    /// Re-keyed by reconcile (a renamed trip) and removed by the rider
    /// meanwhile under its old key: the new key's request goes too.
    @Test func aRemovalDuringAReKeyWithdrawsTheNewRequest() {
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        let renamed = a.rekeyed(
            ReminderRekey(
                tripId: "T1720b", sailingId: "sfbay:2026-12-07:T1720b:\(Self.ref.id):\(Self.to.id)",
                key: ReminderPlanner.key(region: "sfbay", serviceDate: "2026-12-07", tripId: "T1720b", originId: Self.ref.id)))
        let m = ReminderPlanner.merge(
            snapshot: [a], outcome: [a.key: renamed], current: [], changed: [a.key], touched: [a.key, renamed.key])
        #expect(m.armed.isEmpty)
        #expect(Set(m.withdraw) == [a.key, renamed.key])
    }

    /// Unchanged reminders take reconcile's outcome (a departed one ends, a
    /// re-keyed one moves), and one armed while it ran is kept.
    @Test func reconcileStillGovernsWhatTheRiderLeftAlone() {
        let gone = Self.reminder("T1635", departs: "16:35", fires: "16:15")
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        let renamed = a.rekeyed(ReminderRekey(tripId: "T1720b", sailingId: "x", key: "sfbay|2026-12-07|T1720b|sf-ferry-building"))
        let new = Self.reminder("T1900", departs: "19:00", fires: "18:40")
        let m = ReminderPlanner.merge(
            snapshot: [gone, a], outcome: [a.key: renamed], current: [gone, a, new], changed: [new.key],
            touched: [gone.key, renamed.key, a.key])
        #expect(m.armed == [renamed, new])
        #expect(Set(m.withdraw) == [gone.key, a.key])
        #expect(m.resubmit.isEmpty)
    }
}
