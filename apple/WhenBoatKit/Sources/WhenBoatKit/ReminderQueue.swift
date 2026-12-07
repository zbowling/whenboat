import Foundation

// How the app's reminder scheduler keeps the OS's pending leave alerts and
// its saved list in step (docs/platforms/apple.md, "Catch this boat"). The
// OS queue is a protocol (UNUserNotificationCenter in the app, a fake in
// tests), so the ordering rules are tested here.

/// When an alert request fires.
public enum AlertTrigger: Hashable, Sendable {
    /// At an absolute instant, in the terminal's zone (a device zone change can't move it).
    case at(Date, zone: String)
    /// This many seconds from now: an alert sounded at once.
    case after(TimeInterval)
}

/// The OS's queue of pending leave-alert requests, each identified by its
/// reminder's key.
public protocol AlertQueue: Sendable {
    /// Hands the OS the request for `reminder`. A pending request with the
    /// same identifier is replaced only when the OS accepts the new one.
    /// Throws when the OS refuses it.
    func add(_ reminder: ArmedReminder, trigger: AlertTrigger) async throws
    /// Withdraws pending requests.
    func remove(_ identifiers: [String])
    /// The identifiers pending now.
    func pending() async -> Set<String>
}

public enum ReminderQueue {
    /// Hands one reminder to the OS and confirms it is pending. Nil on
    /// success, else what to tell the rider. The same key replaces the
    /// earlier request, so repeated taps never duplicate; nothing is withdrawn
    /// first, so a request the OS refuses leaves the alert that was armed
    /// pending, unchanged (code review finding 6). A routine heads-up for the
    /// same sailing gives way only once the one-off alert is in.
    public static func schedule(_ r: ArmedReminder, trigger: AlertTrigger, in queue: any AlertQueue) async -> String? {
        do {
            try await queue.add(r, trigger: trigger)
        } catch {
            return "Couldn't set the alert: \(error.localizedDescription)"
        }
        queue.remove([HeadsUpPlanner.identifierPrefix + r.key])
        guard await queue.pending().contains(r.key) else { return "The system didn't keep the alert. Try again." }
        return nil
    }
}

/// The armed list once a reconcile has finished, and the OS requests to put
/// right (`ReminderPlanner.merge`).
public struct ReconcileMerge: Hashable, Sendable {
    public var armed: [ArmedReminder]
    /// Requests reconcile placed for a reminder that is no longer armed: withdraw them.
    public var withdraw: [String]
    /// Reminders the rider changed while reconcile ran whose requests
    /// reconcile replaced or withdrew: submit them again, as the rider set them.
    public var resubmit: [ArmedReminder]
    /// The store's edit version this merge saw (`SavedReminders.finishReconcile`):
    /// a key changed after it is another writer's to place.
    public var mergedAt: Int

    public init(armed: [ArmedReminder], withdraw: [String], resubmit: [ArmedReminder], mergedAt: Int = 0) {
        self.armed = armed; self.withdraw = withdraw; self.resubmit = resubmit; self.mergedAt = mergedAt
    }
}

extension ReminderPlanner {
    /// The armed list after a reconcile that started from `snapshot` (code
    /// review finding 7): `outcome` is what it keeps for each saved key
    /// (re-keyed, moved or unchanged; absent when it ended or removed it),
    /// `current` the armed list now, `changed` the keys the rider armed,
    /// edited or removed (or an alert's delivery ended) while it awaited the
    /// OS, and `touched` the keys whose OS requests it placed or withdrew.
    ///
    /// The rider's changes since the snapshot win: a reminder removed then
    /// stays removed (never written back, so a later refresh can't
    /// reschedule it), an edit is kept as the rider made it, and a reminder
    /// armed meanwhile is kept. Reconcile's outcome applies to the rest. Any
    /// request reconcile placed for a reminder that isn't armed is withdrawn,
    /// and a changed reminder whose request reconcile touched is submitted
    /// again, as the rider set it.
    public static func merge(
        snapshot: [ArmedReminder], outcome: [String: ArmedReminder], current: [ArmedReminder], changed: Set<String>,
        touched: Set<String>
    ) -> ReconcileMerge {
        var armed: [ArmedReminder] = []
        // Keys reconcile decided (its outcome, or an end), whose stale copies in `current` don't count.
        var decided: Set<String> = []
        for saved in snapshot where !changed.contains(saved.key) {
            decided.insert(saved.key)
            guard let kept = outcome[saved.key], !changed.contains(kept.key) else { continue }
            decided.insert(kept.key)
            if !armed.contains(where: { $0.key == kept.key }) { armed.append(kept) }
        }
        for r in current where !decided.contains(r.key) && !armed.contains(where: { $0.key == r.key }) {
            armed.append(r)
        }
        let keys = Set(armed.map(\.key))
        return ReconcileMerge(
            armed: armed, withdraw: touched.filter { !keys.contains($0) }.sorted(),
            resubmit: armed.filter { changed.contains($0.key) && touched.contains($0.key) })
    }
}
