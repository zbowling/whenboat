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

    /// What is armed, as every surface reads it (`ArmedReminder.load`).
    /// Setting it records no change: that is reconcile's own write.
    public var armed: [ArmedReminder] {
        get { ArmedReminder.load(from: defaults) }
        nonmutating set { lock.run { writeArmed(newValue) } }
    }

    private func writeArmed(_ list: [ArmedReminder]) {
        defaults.set(try? JSONEncoder.wb.encode(list), forKey: ArmedReminder.defaultsKey)
    }

    /// The store's edit version now, whichever writer made the last change:
    /// a reconcile starts from it.
    public var version: Int { edits.version }

    /// Records a change to `keys` (the rider armed, edited or removed them,
    /// or an alert's delivery ended or re-keyed one) that a reconcile running
    /// meanwhile, in this scheduler or another, must leave as it is.
    public func noteChanged(_ keys: [String]) {
        guard !keys.isEmpty else { return }
        lock.run { recordChange(keys) }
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

    /// The keys any writer changed after `version`.
    public func changed(since version: Int) -> Set<String> {
        Set(edits.keys.filter { $0.value > version }.keys)
    }

    /// Arms `r`, replacing any reminder under its key: the rider's change.
    public func put(_ r: ArmedReminder) {
        lock.run {
            writeArmed(armed.filter { $0.key != r.key } + [r])
            recordChange([r.key])
        }
    }

    /// Removes the reminders under `keys`: the rider's change.
    public func remove(_ keys: [String]) {
        guard !keys.isEmpty else { return }
        lock.run {
            writeArmed(armed.filter { !keys.contains($0.key) })
            recordChange(keys)
        }
    }

    /// Ends a reconcile that started at `version` from `snapshot`: the
    /// changes any writer made since then win (`ReminderPlanner.merge`), and
    /// the merged list is saved. The caller puts the OS queue right
    /// (`withdraw`, then `resubmit(_:now:place:)`). `mergedAt` is the edit
    /// version the merge saw.
    public func finishReconcile(
        snapshot: [ArmedReminder], outcome: [String: ArmedReminder], touched: Set<String>, since version: Int
    ) -> ReconcileMerge {
        lock.run {
            var m = ReminderPlanner.merge(
                snapshot: snapshot, outcome: outcome, current: armed, changed: changed(since: version), touched: touched)
            writeArmed(m.armed)
            m.mergedAt = edits.version
            return m
        }
    }

    /// Submits `merge.resubmit` again, one at a time through `place` (the OS
    /// request), each as saved now: a key another writer changed after the
    /// merge (Siri re-arming it while an earlier request awaited the OS) is
    /// left to that writer, whose own request is the one that must stand, and
    /// one no longer armed or already due is skipped. Code review 2026-12-06,
    /// the resubmit step of finding 4's fix.
    public func resubmit(
        _ merge: ReconcileMerge, now: Date, isolation: isolated (any Actor)? = #isolation,
        place: (ArmedReminder) async -> Void
    ) async {
        for r in merge.resubmit {
            guard !changed(since: merge.mergedAt).contains(r.key),
                let saved = armed.first(where: { $0.key == r.key }), saved.fireAt > now
            else { continue }
            await place(saved)
        }
    }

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
