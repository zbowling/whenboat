import Foundation
import Testing

@testable import WhenBoatKit

// Code review findings 6 and 7: the reminder scheduler and the OS's queue of
// pending alerts (ReminderQueue, ReminderPlanner.merge).

/// The OS queue, in memory: pending requests by identifier, in the order
/// the OS received them. `refuse` makes every `add` throw.
final class FakeAlertQueue: AlertQueue, @unchecked Sendable {
    struct Refused: Error {}
    private let lock = NSLock()
    private var requests: [String: (ArmedReminder, AlertTrigger)] = [:]
    var refuse = false

    /// Runs once the OS holds a request, before `add` returns: what another
    /// writer does while this one awaits the OS.
    var afterAdd: (@Sendable (ArmedReminder) async -> Void)?

    func add(_ reminder: ArmedReminder, trigger: AlertTrigger) async throws {
        try place(reminder, trigger)
        if let afterAdd { await afterAdd(reminder) }
    }
    /// The request alone, with no `afterAdd` (the other writer's own).
    func place(_ reminder: ArmedReminder, _ trigger: AlertTrigger? = nil) throws {
        try lock.withLock {
            if refuse { throw Refused() }
            requests[reminder.key] = (reminder, trigger ?? .at(reminder.fireAt, zone: reminder.timeZone))
        }
    }
    func remove(_ identifiers: [String]) { lock.withLock { for id in identifiers { requests[id] = nil } } }
    func pending() async -> Set<String> { lock.withLock { Set(requests.keys) } }
    func request(_ key: String) -> ArmedReminder? { lock.withLock { requests[key]?.0 } }
    /// How the pending request under `key` fires.
    func trigger(_ key: String) -> AlertTrigger? { lock.withLock { requests[key]?.1 } }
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

    // MARK: Code review 2026-12-06, finding 4

    /// Siri or Shortcuts re-arms the same sailing with 25 min (its own
    /// scheduler, the same saved reminders) while the app's refresh awaits
    /// the OS in reconcile, and reconcile kept the saved alert, placing its
    /// request again. The rider's 4:50 alert stands, in the saved list and
    /// the OS queue; the app's scheduler used to put back 5:00, since only its
    /// own edits counted.
    @Test func anEditByAnotherSchedulerDuringReconcileIsKept() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let app = SavedReminders(defaults: defaults)
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        app.put(a)
        // The app's refresh starts reconciling.
        let start = app.version
        let snapshot = app.armed
        // An App Intent makes its own scheduler and re-arms the same sailing.
        var edited = a
        edited.accessMinutes = 25
        edited.fireAt = WBTime.parse("2026-12-07T16:50:00-08:00")!
        SavedReminders(defaults: defaults).put(edited)
        // Reconcile's outcome for the saved alert: kept, its request placed again.
        let m = app.finishReconcile(snapshot: snapshot, outcome: [a.key: a], touched: [a.key], since: start)
        #expect(m.armed == [edited])
        #expect(m.resubmit == [edited], "the OS request goes back to the rider's")
        #expect(SavedReminders(defaults: defaults).armed == [edited], "and so does the saved list every writer reads")
    }

    /// The same for a removal made by another writer: it stays removed, and
    /// the request reconcile placed is withdrawn.
    @Test func aRemovalByAnotherWriterDuringReconcileStaysRemoved() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let app = SavedReminders(defaults: defaults)
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        let b = Self.reminder("T1805", departs: "18:05", fires: "17:45")
        app.put(a)
        app.put(b)
        let start = app.version
        let snapshot = app.armed
        SavedReminders(defaults: defaults).remove([a.key])
        let m = app.finishReconcile(snapshot: snapshot, outcome: [a.key: a, b.key: b], touched: [a.key], since: start)
        #expect(m.armed == [b])
        #expect(m.withdraw == [a.key])
        #expect(app.armed == [b])
    }

    /// Review of the finding 4 fix: Siri re-arms a sailing (4:50, then 4:45)
    /// after the app's reconcile merged but before its resubmit reached that
    /// key. The app's late request for the merged 4:50 used to land last under
    /// the same identifier, so the alert sounded 5 min after the rider's time.
    /// The resubmit leaves a key changed after the merge to its writer.
    @Test func aResubmitLeavesAKeyReArmedAfterTheMergeToItsWriter() async throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let app = SavedReminders(defaults: defaults)
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        let b = Self.reminder("T1805", departs: "18:05", fires: "17:45")
        app.put(a)
        app.put(b)
        let start = app.version
        let snapshot = app.armed
        var a450 = a
        a450.fireAt = WBTime.parse("2026-12-07T16:50:00-08:00")!
        var b540 = b
        b540.fireAt = WBTime.parse("2026-12-07T17:40:00-08:00")!
        let siri = SavedReminders(defaults: defaults)
        siri.put(a450)
        siri.put(b540)
        let m = app.finishReconcile(snapshot: snapshot, outcome: [a.key: a, b.key: b], touched: [a.key, b.key], since: start)
        #expect(Set(m.resubmit) == [a450, b540])
        // Siri re-arms the 5:20 at 4:45 while the 6:05's request awaits the OS.
        var a445 = a
        a445.fireAt = WBTime.parse("2026-12-07T16:45:00-08:00")!
        let queue = FakeAlertQueue()
        let now = WBTime.parse("2026-12-07T16:00:00-08:00")!
        var placed: [ArmedReminder] = []
        let ordered = ReconcileMerge(armed: m.armed, withdraw: m.withdraw, resubmit: [b540, a450], mergedAt: m.mergedAt)
        await app.resubmit(ordered, clock: .fixed(now)) { r in
            placed.append(r)
            if r.key == b.key {
                try? await queue.add(a445, trigger: .at(a445.fireAt, zone: Self.zone))
                siri.put(a445)
            }
            try? await queue.add(r, trigger: .at(r.fireAt, zone: Self.zone))
        }
        #expect(placed == [b540], "the 5:20 is Siri's to place")
        #expect(queue.request(a.key)?.fireAt == a445.fireAt, "the OS holds the rider's 4:45")
        #expect(app.armed.first { $0.key == a.key }?.fireAt == a445.fireAt)
    }

    /// The resubmit places what is saved when it goes, and nothing already due.
    @Test func aResubmitPlacesTheSavedCopy() async throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let app = SavedReminders(defaults: defaults)
        let a = Self.reminder("T1720", departs: "17:20", fires: "17:00")
        app.put(a)
        let m = ReconcileMerge(armed: [a], withdraw: [], resubmit: [a], mergedAt: app.version)
        var placed: [ArmedReminder] = []
        await app.resubmit(m, clock: .fixed(WBTime.parse("2026-12-07T16:00:00-08:00")!)) { placed.append($0) }
        #expect(placed == [a])
        placed = []
        await app.resubmit(m, clock: .fixed(WBTime.parse("2026-12-07T17:00:00-08:00")!)) { placed.append($0) }
        #expect(placed.isEmpty, "already due")
    }

    /// Review of the finding 4 fix: `noteChanged`, `put` and `remove` were a
    /// read-modify-write of one defaults value with nothing between writers,
    /// so the app and the widget extension could each read version N and
    /// write N+1, and one change (Siri's) was lost to the next reconcile.
    /// Two writers, each with its own defaults object and the same lock file
    /// (as the two processes have), on two threads: nothing is lost.
    @Test func twoWritersNeverLoseAChange() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let lockFile = FileManager.default.temporaryDirectory.appendingPathComponent("\(suite).lock")
        defer {
            UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: lockFile)
        }
        let n = 300
        let writers = (0..<2).map { _ in SavedReminders(defaults: UserDefaults(suiteName: suite)!, lockFile: lockFile) }
        DispatchQueue.concurrentPerform(iterations: 2) { w in
            for i in 0..<n {
                var r = Self.reminder("W\(w)T\(i)", departs: "17:20", fires: "17:00")
                r.accessMinutes = i
                writers[w].put(r)
            }
        }
        let reader = SavedReminders(defaults: UserDefaults(suiteName: suite)!)
        #expect(reader.version == 2 * n, "every change counted")
        #expect(reader.armed.count == 2 * n, "every reminder kept")
    }

    /// The edit record lives in the store and stays small, and a change made
    /// after a reconcile started is still seen however many came before it.
    @Test func theEditRecordIsSharedAndBounded() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let first = SavedReminders(defaults: defaults)
        for i in 0..<300 { first.noteChanged(["k\(i)"]) }
        let start = SavedReminders(defaults: defaults).version
        #expect(start == first.version, "one version for every writer")
        SavedReminders(defaults: defaults).noteChanged(["late"])
        #expect(first.changed(since: start) == ["late"])
        let stored = try #require(defaults.data(forKey: SavedReminders.editsKey))
        #expect(stored.count < 8_000, "bounded: \(stored.count) bytes")
    }

    /// Every writer of the saved reminders goes through `SavedReminders`,
    /// whose edit record is in the store: the app's scheduler, the one each
    /// App Intent (Siri, Shortcuts, the control) makes, delivery and reconcile.
    /// Nothing else writes the list, and no scheduler keeps edits of its own.
    @Test func everyWriterGoesThroughTheStore() throws {
        var writers: [String] = []
        for dir in [
            "WhenBoat", "Shared", "Woodstock", "WoodstockWidgets", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets",
            "WhenBoatKit/Sources",
        ] {
            for f in HereSourceChecks.swiftFiles(under: dir) {
                let text = HereSourceChecks.code(try HereSourceChecks.read(f))
                if text.contains("ArmedReminder.defaultsKey") || text.contains("\"whenboat.reminders\"") { writers.append(f) }
            }
        }
        // Glance.swift declares the key and reads it (`ArmedReminder.load`, for widgets and intents).
        #expect(writers == ["WhenBoatKit/Sources/WhenBoatKit/Glance.swift", "WhenBoatKit/Sources/WhenBoatKit/SavedReminders.swift"])
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        for word in ["changedAt", "revision", "defaults.set("] { #expect(!scheduler.contains(word), "\(word)") }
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
