import Foundation
import Testing

@testable import WhenBoatKit

// Review 2026-12-06 b, finding 4: what was left of the saved reminders' races
// after the first fix. Every change to the saved list is one locked
// read-modify-write, every read is under the lock, and the saved list and the
// OS queue stay in step when another writer (Siri, Shortcuts, the control, in
// the app's process or the widget extension's) changes a reminder while this
// one awaits the OS.

/// A clock a test moves forward.
final class TestTime: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Date
    init(_ value: Date) { self.value = value }
    var now: Date {
        get { lock.withLock { value } }
        set { lock.withLock { value = newValue } }
    }
}

@Suite("Saved reminders: writers that overlap")
struct SavedRemindersTests {
    static let now = WBTime.parse("2026-12-07T16:00:00-08:00")!

    static func reminder(_ trip: String, fires: String = "17:00") -> ArmedReminder {
        ReminderQueueTests.reminder(trip, departs: "17:20", fires: fires)
    }

    /// A store on its own defaults suite, removed afterwards.
    static func withStore(_ body: (SavedReminders, UserDefaults) async throws -> Void) async throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try await body(SavedReminders(defaults: defaults), defaults)
    }

    // MARK: Locked read-modify-writes (delivery's re-key, reconcile's fire-now)

    /// Delivery re-keys a reminder (a renamed trip) while an App Intent arms
    /// others. `deliver()` used to read the list, map it and write it back
    /// with nothing held between, so a `put` in between was overwritten and
    /// Siri's reminder was gone. One writer re-keys back and forth, the other
    /// arms 300 sailings: every one is kept.
    @Test func aReKeyNeverDropsAnotherWritersReminder() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let lockFile = FileManager.default.temporaryDirectory.appendingPathComponent("\(suite).lock")
        defer {
            UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: lockFile)
        }
        let n = 300
        let writers = (0..<2).map { _ in SavedReminders(defaults: UserDefaults(suiteName: suite)!, lockFile: lockFile) }
        let a = Self.reminder("T1720")
        let b = Self.reminder("T1720b")
        writers[0].put(a)
        DispatchQueue.concurrentPerform(iterations: 2) { w in
            for i in 0..<n {
                if w == 0 {
                    #expect(writers[0].rekey(i.isMultiple(of: 2) ? a.key : b.key, to: i.isMultiple(of: 2) ? b : a, record: true))
                } else {
                    writers[1].put(Self.reminder("S\(i)"))
                }
            }
        }
        let saved = SavedReminders(defaults: UserDefaults(suiteName: suite)!).armed
        #expect(saved.filter { $0.tripId.hasPrefix("S") }.count == n, "every reminder Siri armed is kept")
        #expect(saved.filter { $0.tripId.hasPrefix("T") } == [a], "and the re-keyed one, once")
    }

    /// The re-key itself: in place, dropping a stale copy under the new key,
    /// recorded when it is delivery's, and nothing when nothing is armed
    /// under the old key.
    @Test func aReKeyReplacesInPlace() async throws {
        try await Self.withStore { store, _ in
            let a = Self.reminder("T1720")
            let b = Self.reminder("T1805")
            let renamed = Self.reminder("T1720b")
            store.put(a)
            store.put(b)
            store.put(renamed)
            let start = store.version
            #expect(store.rekey(a.key, to: renamed, record: true))
            #expect(store.armed == [renamed, b])
            #expect(store.changed(since: start) == [a.key, renamed.key])
            #expect(!store.rekey(a.key, to: renamed, record: true), "nothing armed under the old key")
            #expect(store.armed == [renamed, b])
            // Reconcile's own (the alert it sounds now): no change recorded.
            var fired = b
            fired.fireAt = Self.now
            let before = store.version
            #expect(store.rekey(b.key, to: fired, record: false))
            #expect(store.version == before)
            #expect(store.armed == [renamed, fired])
        }
    }

    /// Reconcile's fire-now write gives way to the rider: Siri re-armed the
    /// sailing after the reconcile began, so its 4:50 is not overwritten.
    @Test func reconcilesReKeyLeavesAReminderChangedSinceItBegan() async throws {
        try await Self.withStore { store, defaults in
            let a = Self.reminder("T1720")
            store.put(a)
            let start = store.version
            let edited = Self.reminder("T1720", fires: "16:50")
            SavedReminders(defaults: defaults).put(edited)
            var fired = Self.reminder("T1720b")
            fired.fireAt = Self.now
            #expect(!store.rekey(a.key, to: fired, record: false, unlessChangedSince: start))
            #expect(store.armed == [edited])
        }
    }

    // MARK: Locked reads across both values

    /// A writer holds the lock between its two values (the list is written,
    /// the edit record not yet). `armed`, `version`, `changed(since:)` and
    /// `snapshot()` used to read straight through: a reconcile could start
    /// from the new list with the old version and count the rider's change as
    /// its own to undo. Each read waits for the writer.
    @Test(arguments: ["armed", "version", "changed", "snapshot"])
    func readsWaitForAWriter(_ read: String) throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let lock = WriterLock(file: nil, inProcess: true)
        let store = SavedReminders(defaults: defaults, lock: lock)
        let writing = DispatchSemaphore(value: 0)
        let finish = DispatchSemaphore(value: 0)
        let done = DispatchSemaphore(value: 0)
        let writer = Thread {
            lock.run {
                writing.signal()
                finish.wait()
            }
        }
        writer.start()
        writing.wait()
        let reader = Thread {
            switch read {
            case "armed": _ = store.armed
            case "version": _ = store.version
            case "changed": _ = store.changed(since: 0)
            default: _ = store.snapshot()
            }
            done.signal()
        }
        reader.start()
        #expect(done.wait(timeout: .now() + 0.3) == .timedOut, "\(read) read through a writer's lock")
        finish.signal()
        #expect(done.wait(timeout: .now() + 5) == .success, "and goes on once the writer is done")
    }

    /// Every change waits for a writer too, the re-key included (third review
    /// 2026-12-06: the stress test above caught an unlocked `rekey` only some
    /// of the time). A second thread holds the store's lock; each write
    /// stays out until it lets go, and then lands.
    @Test(arguments: ["rekey", "put", "remove", "restore", "noteChanged", "finishReconcile"])
    func writesWaitForAWriter(_ write: String) throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let lock = WriterLock(file: nil, inProcess: true)
        let store = SavedReminders(defaults: defaults, lock: lock)
        let a = Self.reminder("T1720")
        let b = Self.reminder("T1720b")
        store.put(a)
        let before = store.snapshot()
        let writing = DispatchSemaphore(value: 0)
        let finish = DispatchSemaphore(value: 0)
        let done = DispatchSemaphore(value: 0)
        let holder = Thread {
            lock.run {
                writing.signal()
                finish.wait()
            }
        }
        holder.start()
        writing.wait()
        let writer = Thread {
            switch write {
            case "rekey": store.rekey(a.key, to: b, record: true)
            case "put": store.put(b)
            case "remove": store.remove([a.key])
            case "restore": store.restore(nil, ifStill: a)
            case "noteChanged": store.noteChanged([a.key])
            default: _ = store.finishReconcile(snapshot: before.armed, outcome: [:], touched: [], since: before.version)
            }
            done.signal()
        }
        writer.start()
        #expect(done.wait(timeout: .now() + 0.3) == .timedOut, "\(write) wrote through another writer's lock")
        // Nothing of it is there yet: the two values are as the holder found them.
        #expect(ArmedReminder.load(from: defaults) == before.armed)
        finish.signal()
        #expect(done.wait(timeout: .now() + 5) == .success, "and goes on once the writer is done")
        let after = store.snapshot()
        switch write {
        case "rekey": #expect(after.armed == [b])
        case "put": #expect(after.armed == [a, b])
        case "noteChanged": #expect(after.armed == [a] && after.version == before.version + 1)
        default: #expect(after.armed.isEmpty)
        }
    }

    /// One read gives the list and the version of the same moment: with a
    /// writer arming a new sailing each time, the two always agree.
    @Test func aSnapshotIsNeverTorn() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let lockFile = FileManager.default.temporaryDirectory.appendingPathComponent("\(suite).lock")
        defer {
            UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: lockFile)
        }
        let stores = (0..<2).map { _ in SavedReminders(defaults: UserDefaults(suiteName: suite)!, lockFile: lockFile) }
        let n = 300
        DispatchQueue.concurrentPerform(iterations: 2) { w in
            for i in 0..<n {
                if w == 0 {
                    stores[0].put(Self.reminder("S\(i)"))
                } else {
                    let s = stores[1].snapshot()
                    #expect(s.armed.count == s.version, "the list of one moment, the version of another")
                }
            }
        }
    }

    // MARK: 1. Arming while a reconcile runs

    /// The rider re-arms the 5:20 for 4:50 (25 min) while the app's refresh
    /// is reconciling: it found the 5:00 alert's request lost and submits it
    /// again, and it finishes while the new request awaits the OS. `arm` used
    /// to save only after the OS accepted, so that reconcile saw no change,
    /// its 5:00 request replaced the 4:50 one, and the alert sounded 10
    /// minutes after the time the rider was shown. Saved first, the reconcile
    /// sees the change and the OS ends with the rider's 4:50.
    @Test func armingDuringAReconcileEndsWithTheRidersRequest() async throws {
        try await Self.withStore { app, defaults in
            let queue = FakeAlertQueue()
            let a = Self.reminder("T1720")
            let a450 = Self.reminder("T1720", fires: "16:50")
            app.put(a)
            // The app's reconcile begins: the 5:00 alert, its request lost.
            let (start, snapshot) = app.snapshot()
            queue.afterAdd = { r in
                guard r == a450 else { return }
                queue.afterAdd = nil
                // The reconcile, to its end, while the rider's request awaits the OS.
                try? queue.place(a)
                let m = app.finishReconcile(snapshot: snapshot, outcome: [a.key: a], touched: [a.key], since: start) { queue.remove($0) }
                await app.resubmit(m, clock: .fixed(Self.now), withdraw: { queue.remove($0) }, place: { try? queue.place($0) })
            }
            let siri = SavedReminders(defaults: defaults)
            #expect(await siri.arm(a450, in: queue, clock: .fixed(Self.now)) == nil)
            #expect(app.armed == [a450])
            #expect(queue.request(a.key)?.fireAt == a450.fireAt, "the OS holds the alert the rider set, not the earlier one again")
        }
    }

    /// A request the OS refuses takes the save back: the alert that was
    /// armed is armed and pending, unchanged (finding 6), and a first alert
    /// that is refused leaves nothing armed.
    @Test func aRefusedRequestLeavesWhatWasArmed() async throws {
        try await Self.withStore { store, _ in
            let queue = FakeAlertQueue()
            let a = Self.reminder("T1720")
            #expect(await store.arm(a, in: queue, clock: .fixed(Self.now)) == nil)
            #expect(store.armed == [a])
            queue.refuse = true
            let a450 = Self.reminder("T1720", fires: "16:50")
            #expect(await store.arm(a450, in: queue, clock: .fixed(Self.now))?.hasPrefix("Couldn't set the alert") == true)
            #expect(store.armed == [a])
            #expect(queue.request(a.key) == a)
            let b = Self.reminder("T1805")
            #expect(await store.arm(b, in: queue, clock: .fixed(Self.now)) != nil)
            #expect(store.armed == [a])
            #expect(await queue.pending() == [a.key])
        }
    }

    /// Two writers arm the same sailing at once (the app's sheet and Siri),
    /// and the first one's request reaches the OS last: it is placed again as
    /// saved, so the OS holds what the saved list says.
    @Test func twoArmsOfOneSailingEndWithTheSavedOne() async throws {
        try await Self.withStore { app, defaults in
            let queue = FakeAlertQueue()
            let a450 = Self.reminder("T1720", fires: "16:50")
            let a445 = Self.reminder("T1720", fires: "16:45")
            let siri = SavedReminders(defaults: defaults)
            // Siri's arm, whole, lands just before the app's request does.
            queue.afterAdd = { r in
                guard r == a450 else { return }
                queue.afterAdd = nil
                siri.put(a445)
                try? queue.place(a445)
                try? queue.place(a450)  // the app's request, late
            }
            #expect(await app.arm(a450, in: queue, clock: .fixed(Self.now)) == nil)
            #expect(app.armed == [a445])
            #expect(queue.request(a450.key) == a445)
        }
    }

    /// Third review 2026-12-06: `arm` captured `now` before it asked for
    /// permission and awaited the OS, and `settle` judged "already due"
    /// against that instant. A reconcile that started after arm's save found
    /// the new deadline already past and sounded the alert at once: it
    /// placed `.after(1)` and saved the alert time as its own, later, now.
    /// Two seconds after arm's `now`, that looked "still ahead", so `settle`
    /// replaced the request with a calendar trigger at an instant already
    /// past, which never sounds. The clock is read when it is judged.
    @Test func aFireNowWhileArmAwaitedTheOSKeepsItsRequest() async throws {
        try await Self.withStore { app, defaults in
            let queue = FakeAlertQueue()
            let a = Self.reminder("T1720")
            let time = TestTime(Self.now)
            let clock = WBClock { time.now }
            let fired = {
                var f = a
                f.fireAt = Self.now.addingTimeInterval(2)
                return f
            }()
            queue.afterAdd = { r in
                guard r == a else { return }
                queue.afterAdd = nil
                // Two seconds on, a reconcile that began after arm's save sounds it now.
                time.now = fired.fireAt
                let (start, snapshot) = app.snapshot()
                try? queue.place(fired, .after(1))
                _ = app.finishReconcile(snapshot: snapshot, outcome: [a.key: fired], touched: [a.key], since: start)
            }
            let sheet = SavedReminders(defaults: defaults)
            #expect(await sheet.arm(a, in: queue, clock: clock) == nil)
            #expect(app.armed == [fired])
            #expect(queue.trigger(a.key) == .after(1), "the request that sounds it now, not a calendar trigger in the past")
        }
    }

    /// The same margin for a copy due within the second: a calendar trigger
    /// is cut to whole seconds (and so is a saved alert time). One further
    /// ahead is still placed again.
    @Test func settleNeverPlacesACopyThatIsDue() async throws {
        try await Self.withStore { app, _ in
            let a = Self.reminder("T1720")
            for (ahead, places) in [(-5.0, false), (0.0, false), (1.0, false), (2.0, true), (600.0, true)] {
                var saved = a
                saved.fireAt = Self.now.addingTimeInterval(ahead)
                app.put(saved)
                var placed: [ArmedReminder] = []
                await app.settle(a, clock: .fixed(Self.now), withdraw: { _ in }, place: { placed.append($0) })
                #expect(placed == (places ? [saved] : []), "\(ahead) s ahead")
            }
        }
    }

    // MARK: 2. Withdrawing after the merge

    /// Reconcile ended a reminder and withdraws its request; Siri re-arms
    /// that sailing at the same moment. The withdrawal used to run after the
    /// merge let the lock go, with no second look, so a re-arm between the
    /// two lost its request: saved as armed, nothing pending, no alert. The
    /// withdrawal now runs under the lock with the merge, so the re-arm waits
    /// and its request follows it.
    @Test func aWithdrawalCannotTakeAReArmsRequest() throws {
        let suite = "wb-saved-reminders-\(UUID().uuidString)"
        let lockFile = FileManager.default.temporaryDirectory.appendingPathComponent("\(suite).lock")
        defer {
            UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: lockFile)
        }
        let app = SavedReminders(defaults: UserDefaults(suiteName: suite)!, lockFile: lockFile)
        let siri = SavedReminders(defaults: UserDefaults(suiteName: suite)!, lockFile: lockFile)
        let queue = FakeAlertQueue()
        let a = Self.reminder("T1720")
        app.put(a)
        try queue.place(a)
        let (start, snapshot) = app.snapshot()
        let rearmed = DispatchSemaphore(value: 0)
        // Reconcile found the boat gone: no outcome, its request to withdraw.
        let m = app.finishReconcile(snapshot: snapshot, outcome: [:], touched: [a.key], since: start) { keys in
            // Siri re-arms it now: saved, then its request.
            Thread {
                siri.put(a)
                try? queue.place(a)
                rearmed.signal()
            }
            .start()
            #expect(rearmed.wait(timeout: .now() + 0.3) == .timedOut, "the re-arm waits for the withdrawal")
            queue.remove(keys)
        }
        #expect(m.withdraw == [a.key])
        #expect(rearmed.wait(timeout: .now() + 5) == .success)
        #expect(app.armed == [a])
        #expect(queue.request(a.key) == a, "armed and pending: the alert will sound")
    }

    // MARK: 3. Resubmitting while another writer re-arms

    /// Reconcile resubmits the 5:00 alert; while that request awaits the OS,
    /// Siri re-arms the sailing for 4:45 and its request lands first. The
    /// resubmit only looked before it placed, so its 5:00 replaced Siri's
    /// 4:45 under the same identifier. It looks again once its request is in,
    /// and places the saved 4:45.
    @Test func aResubmitFollowsAReArmMadeWhileItAwaitedTheOS() async throws {
        try await Self.withStore { app, defaults in
            let queue = FakeAlertQueue()
            let siri = SavedReminders(defaults: defaults)
            let a = Self.reminder("T1720")
            let a445 = Self.reminder("T1720", fires: "16:45")
            app.put(a)
            let m = ReconcileMerge(armed: [a], withdraw: [], resubmit: [a], mergedAt: app.version)
            var placed: [ArmedReminder] = []
            await app.resubmit(
                m, clock: .fixed(Self.now), withdraw: { queue.remove($0) },
                place: { r in
                    placed.append(r)
                    if placed.count == 1 {
                        siri.put(a445)
                        try? queue.place(a445)
                    }
                    try? queue.place(r)
                })
            #expect(placed == [a, a445])
            #expect(queue.request(a.key) == a445, "the OS holds the rider's 4:45")
            #expect(app.armed == [a445])
        }
    }

    /// The same, when the rider removed the reminder meanwhile: the request
    /// the resubmit placed is withdrawn, never left to sound.
    @Test func aResubmitWithdrawsWhatWasRemovedWhileItAwaitedTheOS() async throws {
        try await Self.withStore { app, defaults in
            let queue = FakeAlertQueue()
            let a = Self.reminder("T1720")
            app.put(a)
            let m = ReconcileMerge(armed: [a], withdraw: [], resubmit: [a], mergedAt: app.version)
            await app.resubmit(
                m, clock: .fixed(Self.now), withdraw: { queue.remove($0) },
                place: { r in
                    queue.remove([r.key])
                    SavedReminders(defaults: defaults).remove([r.key])
                    try? queue.place(r)
                })
            #expect(app.armed.isEmpty)
            #expect(await queue.pending().isEmpty)
        }
    }

    // MARK: The scheduler

    /// The scheduler never assigns the armed list (a read, then a write, with
    /// another writer between): it re-keys, arms, merges and withdraws
    /// through the store's locked operations.
    @Test func theSchedulerOnlyChangesTheListThroughTheStore() throws {
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        for word in ["armed = ", "reminders.armed =", "reminders.put(", "set {"] { #expect(!scheduler.contains(word), "\(word)") }
        for word in ["reminders.arm(", "reminders.rekey(", "reminders.snapshot()", "reminders.finishReconcile(", "withdraw:"] {
            #expect(scheduler.contains(word), "\(word)")
        }
        // The store's "is it due" checks run on the injected clock, never an instant captured before an await.
        #expect(scheduler.contains("reminders.arm(reminder, in: queue, clock: AppConfig.current.clock)"))
        #expect(scheduler.contains("merged, clock: AppConfig.current.clock"))
        let store = HereSourceChecks.code(try HereSourceChecks.read("WhenBoatKit/Sources/WhenBoatKit/SavedReminders.swift"))
        #expect(!store.contains("nonmutating set"), "no unlocked read-modify-write through a setter")
    }
}
