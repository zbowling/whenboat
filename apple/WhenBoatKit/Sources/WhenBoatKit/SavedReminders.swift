import Foundation

// The armed leave alerts as saved, and one record of the changes made to
// them, both in the shared settings defaults (the App Group; demo mode has its
// own suite), so every writer sees the same: the app's `ReminderScheduler`,
// the one each App Intent makes (Siri, Shortcuts and the control's "Remind me
// for the next boat", in the app's process or the widget extension's),
// delivery and reconcile (docs/platforms/apple.md "Catch this boat").
//
// Code review 2026-12-06 finding 4: the edit record used to live in each
// scheduler, so a reconcile in the app couldn't see a re-arm made meanwhile
// through Siri or Shortcuts, and `ReminderPlanner.merge` put the old alert
// back. Here it is one store-level version, written with the list.

/// The armed reminders in the shared settings defaults, and the edit record
/// a reconcile checks before its outcome replaces anything
/// (`ReminderPlanner.merge`).
public struct SavedReminders: Sendable {
    /// The edit record: a version, and the version each key last changed at.
    public static let editsKey = "whenboat.reminders.edits"
    /// Keys remembered, newest first: a reconcile spans a few changes at most.
    static let remembered = 64

    struct Edits: Codable, Hashable {
        var version = 0
        var keys: [String: Int] = [:]
    }

    nonisolated(unsafe) let defaults: UserDefaults
    /// Serializes this store's read-modify-writes across processes.
    let lock: WriterLock

    /// `lockFile`: a file every writer of `defaults` can open (in the App
    /// Group container), so the app and the widget extension never both read
    /// version N and write N+1 (one change lost). Nil serializes the writers
    /// in this process only (tests, previews, no App Group).
    public init(defaults: UserDefaults, lockFile: URL? = nil) {
        self.init(defaults: defaults, lock: WriterLock(file: lockFile))
    }

    init(defaults: UserDefaults, lock: WriterLock) {
        self.defaults = defaults
        self.lock = lock
    }

    /// What is armed, as every surface reads it (`ArmedReminder.load`), read
    /// under the lock: never a list from between a writer's two values.
    /// There is no setter: every change is one locked read-modify-write
    /// below (`put`, `remove`, `rekey`, `restore`, `finishReconcile`), so no
    /// writer can put back a list it read before another's change (review
    /// 2026-12-06 b, finding 4).
    public var armed: [ArmedReminder] { lock.run { readArmed() } }

    /// The store's edit version now, whichever writer made the last change.
    public var version: Int { lock.run { edits.version } }

    /// The keys any writer changed after `version`.
    public func changed(since version: Int) -> Set<String> { lock.run { changedKeys(since: version) } }

    /// The edit version and the armed list as one read (a reconcile starts
    /// from it): a writer's list and its edit record, never one without the
    /// other.
    public func snapshot() -> (version: Int, armed: [ArmedReminder]) { lock.run { (edits.version, readArmed()) } }

    /// Records a change to `keys` (the rider armed, edited or removed them,
    /// or an alert's delivery ended or re-keyed one) that a reconcile running
    /// meanwhile, in this scheduler or another, must leave as it is.
    public func noteChanged(_ keys: [String]) {
        guard !keys.isEmpty else { return }
        lock.run { recordChange(keys) }
    }

    /// Arms `r`, replacing any reminder under its key: the rider's change.
    /// Returns the reminder it replaced.
    @discardableResult
    public func put(_ r: ArmedReminder) -> ArmedReminder? {
        lock.run {
            let list = readArmed()
            writeArmed(list.filter { $0.key != r.key } + [r])
            recordChange([r.key])
            return list.first { $0.key == r.key }
        }
    }

    /// Takes back a `put(r)` whose request the OS refused: `previous` (what
    /// it replaced) is armed again, or nothing. Only while `r` is still what
    /// is saved: another writer's change since stands.
    public func restore(_ previous: ArmedReminder?, ifStill r: ArmedReminder) {
        lock.run {
            var list = readArmed()
            guard list.contains(r) else { return }
            list.removeAll { $0.key == r.key }
            if let previous { list.append(previous) }
            writeArmed(list)
            recordChange([r.key])
        }
    }

    /// Removes the reminders under `keys`: the rider's change.
    public func remove(_ keys: [String]) {
        guard !keys.isEmpty else { return }
        lock.run {
            writeArmed(readArmed().filter { !keys.contains($0.key) })
            recordChange(keys)
        }
    }

    /// The reminder saved under `old` becomes `r` (a renamed trip's new key,
    /// or the alert reconcile sounds now), in its place in the list, as one
    /// locked read-modify-write; false, and nothing written, when nothing is
    /// armed under `old`, or when a writer changed `old` or `r`'s key after
    /// `version` (the rider's change stands). `record`: delivery's re-key
    /// counts as a change a running reconcile must leave alone; reconcile's
    /// own doesn't.
    @discardableResult
    public func rekey(_ old: String, to r: ArmedReminder, record: Bool, unlessChangedSince version: Int? = nil) -> Bool {
        lock.run {
            let list = readArmed()
            guard list.contains(where: { $0.key == old }) else { return false }
            if let version, !changedKeys(since: version).isDisjoint(with: [old, r.key]) { return false }
            writeArmed(list.filter { $0.key == old || $0.key != r.key }.map { $0.key == old ? r : $0 })
            if record { recordChange(old == r.key ? [old] : [old, r.key]) }
            return true
        }
    }

    // MARK: The saved list and the OS queue

    /// Arms `r` and hands its request to the OS. Nil on success, else what
    /// to tell the rider.
    ///
    /// Saved first, then the OS: every other writer that places a request
    /// for this key meanwhile (a reconcile re-submitting one it found lost,
    /// in this process or the app's) then places this one, whichever lands
    /// last. The other way round, a reconcile that finished between the OS
    /// accepting the request and the save put the old alert's request back
    /// over it, and the alert sounded at the old, later time (review
    /// 2026-12-06 b, finding 4, point 1). A request the OS refuses takes the
    /// save back (`restore`), so the alert that was armed stays armed and
    /// pending (finding 6).
    public func arm(
        _ r: ArmedReminder, in queue: any AlertQueue, clock: WBClock, isolation: isolated (any Actor)? = #isolation
    ) async -> String? {
        let previous = put(r)
        if let failure = await ReminderQueue.schedule(r, trigger: .at(r.fireAt, zone: r.timeZone), in: queue) {
            restore(previous, ifStill: r)
            return failure
        }
        await settle(
            r, clock: clock, withdraw: { queue.remove($0) },
            place: { s in _ = await ReminderQueue.schedule(s, trigger: .at(s.fireAt, zone: s.timeZone), in: queue) })
        return nil
    }

    /// Ends a reconcile that started at `version` from `snapshot`: the
    /// changes any writer made since then win (`ReminderPlanner.merge`), the
    /// merged list is saved, and the requests reconcile placed for reminders
    /// no longer armed go through `withdraw`, all under the lock: a writer
    /// re-arming one of them saves it before the merge (then it is armed,
    /// and nothing is withdrawn) or after the withdrawal (then its request
    /// follows it). Withdrawn after the lock was let go, a re-arm between
    /// the two lost its request (point 2 of the same finding). The caller
    /// then runs `resubmit(_:now:withdraw:place:)`. `mergedAt` is the edit
    /// version the merge saw.
    public func finishReconcile(
        snapshot: [ArmedReminder], outcome: [String: ArmedReminder], touched: Set<String>, since version: Int,
        withdraw: ([String]) -> Void = { _ in }
    ) -> ReconcileMerge {
        lock.run {
            var m = ReminderPlanner.merge(
                snapshot: snapshot, outcome: outcome, current: readArmed(), changed: changedKeys(since: version), touched: touched)
            writeArmed(m.armed)
            m.mergedAt = edits.version
            if !m.withdraw.isEmpty { withdraw(m.withdraw) }
            return m
        }
    }

    /// Submits `merge.resubmit` again, one at a time through `place` (the OS
    /// request), each as saved now: a key another writer changed after the
    /// merge (Siri re-arming it while an earlier request awaited the OS) is
    /// left to that writer, whose own request is the one that must stand, and
    /// one no longer armed or already due is skipped. Once its request is
    /// in, the saved copy is read again (`settle`): a writer that changed it
    /// while `place` awaited the OS may have had its request replaced by this
    /// one (point 3).
    public func resubmit(
        _ merge: ReconcileMerge, clock: WBClock, isolation: isolated (any Actor)? = #isolation,
        withdraw: ([String]) -> Void = { _ in }, place: (ArmedReminder) async -> Void
    ) async {
        for r in merge.resubmit {
            let saved = lock.run {
                changedKeys(since: merge.mergedAt).contains(r.key) ? nil : readArmed().first { $0.key == r.key }
            }
            guard let saved, saved.fireAt > clock.now() else { continue }
            await place(saved)
            await settle(saved, clock: clock, withdraw: withdraw, place: place)
        }
    }

    /// How many times `settle` follows a reminder that keeps changing.
    static let settleRounds = 4

    /// `settle` places a saved copy again (a calendar trigger at its alert
    /// time) only when that time is more than this far ahead: a calendar
    /// trigger is cut to whole seconds, so one at an instant this close may
    /// already be past when the OS takes it, and would never sound.
    static let settleMargin: TimeInterval = 1

    /// After a request for `placed` reached the OS: the saved copy under its
    /// key is what the OS must hold. Every writer saves before it places, so
    /// if the saved copy is still `placed`, any later change brings its own
    /// request after this one. If it changed while the OS was awaited, that
    /// writer's request may have landed first and been replaced: the saved
    /// copy is placed again, or, removed, the request is withdrawn under the
    /// lock (a re-arm then follows it).
    ///
    /// A saved copy that is due, or due within `settleMargin`, is never
    /// placed again: `place` makes a calendar trigger at its alert time, and
    /// the writer that saved it placed its own request to sound at once (a
    /// reconcile's fire-now, `.after(1)`). Replacing that with a calendar
    /// trigger at an instant already past would leave an alert that never
    /// sounds. "Due" is judged on the injected `clock`, read each round, not
    /// on an instant the caller captured before it awaited the OS: a
    /// fire-now saved seconds after that instant looked ahead of it (third
    /// review 2026-12-06).
    func settle(
        _ placed: ArmedReminder, clock: WBClock, isolation: isolated (any Actor)? = #isolation,
        withdraw: ([String]) -> Void, place: (ArmedReminder) async -> Void
    ) async {
        var placed = placed
        for _ in 0..<Self.settleRounds {
            let saved: ArmedReminder? = lock.run {
                let saved = readArmed().first { $0.key == placed.key }
                if saved == nil { withdraw([placed.key]) }
                return saved
            }
            guard let saved, saved != placed, saved.fireAt.timeIntervalSince(clock.now()) > Self.settleMargin else { return }
            await place(saved)
            placed = saved
        }
    }

    // MARK: The two values, read and written only under the lock

    private func readArmed() -> [ArmedReminder] { ArmedReminder.load(from: defaults) }

    private func writeArmed(_ list: [ArmedReminder]) {
        defaults.set(try? JSONEncoder.wb.encode(list), forKey: ArmedReminder.defaultsKey)
    }

    private func recordChange(_ keys: [String]) {
        var e = edits
        e.version += 1
        for k in keys { e.keys[k] = e.version }
        if e.keys.count > Self.remembered {
            let newest = e.keys.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }.prefix(Self.remembered)
            e.keys = Dictionary(uniqueKeysWithValues: newest.map { ($0.key, $0.value) })
        }
        defaults.set(try? JSONEncoder().encode(e), forKey: Self.editsKey)
    }

    private func changedKeys(since version: Int) -> Set<String> { Set(edits.keys.filter { $0.value > version }.keys) }

    private var edits: Edits {
        defaults.data(forKey: Self.editsKey).flatMap { try? JSONDecoder().decode(Edits.self, from: $0) } ?? Edits()
    }
}

/// A mutex over one store's writers: one `NSLock` per lock file in this
/// process (every `SavedReminders` on it, each App Intent's included), and
/// `flock` on the file for every process that opens it. Held only for a
/// synchronous read-modify-write of the defaults, never across an await.
final class WriterLock: @unchecked Sendable {
    private let file: URL?
    private let local: NSLock?

    private static let registry = NSLock()
    nonisolated(unsafe) private static var locks: [String: NSLock] = [:]

    /// `inProcess: false` leaves only the file lock (tests of it).
    init(file: URL?, inProcess: Bool = true) {
        self.file = file
        local =
            inProcess
            ? Self.registry.withLock {
                let key = file?.standardizedFileURL.path ?? ""
                if let l = Self.locks[key] { return l }
                let l = NSLock()
                Self.locks[key] = l
                return l
            } : nil
    }

    func run<T>(_ body: () throws -> T) rethrows -> T {
        local?.lock()
        defer { local?.unlock() }
        guard let file else { return try body() }
        let fd = open(file.path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
        // A lock file that can't be opened (no container) leaves this process's lock alone.
        guard fd >= 0 else { return try body() }
        defer { close(fd) }
        while flock(fd, LOCK_EX) != 0, errno == EINTR {}
        defer { flock(fd, LOCK_UN) }
        return try body()
    }
}
