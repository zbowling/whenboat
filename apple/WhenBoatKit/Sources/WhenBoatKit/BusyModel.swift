import Foundation
import Observation

// The saved `/busy` document (docs/flows/how-full.md): past passenger counts.
// The request carries no route, terminal or identifier: the document covers
// the region and is matched here. The counts never change an answer, a row's
// words or a reminder.

/// The document as last received, and when a 200 or 304 last confirmed it.
public struct SavedBusy: Codable, Hashable, Sendable {
    public var doc: BusyDoc
    public var etag: String?
    public var fetchedAt: Date

    public init(doc: BusyDoc, etag: String?, fetchedAt: Date) {
        self.doc = doc
        self.etag = etag
        self.fetchedAt = fetchedAt
    }
}

public extension SnapshotStore {
    private static var busyFile: String { "busy.json" }

    /// Checked again as it is read: another version of the app, or the device's own time zones, may have changed since.
    var busy: SavedBusy? {
        let saved: SavedBusy? = read(Self.busyFile)
        return saved?.doc.isReadable == true ? saved : nil
    }

    /// Nil drops the copy (a service without the counts, Reset).
    func saveBusy(_ saved: SavedBusy?) {
        guard let saved else { return remove(Self.busyFile) }
        try? write(saved, to: Self.busyFile)
    }
}

public extension BusyDoc {
    /// The document in `body`, or nil when the engine couldn't read every date, time and count in it.
    static func read(_ body: Data) -> Self? {
        guard let doc = try? JSONDecoder.wb.decode(Self.self, from: body), doc.isReadable else { return nil }
        return doc
    }

    fileprivate var isReadable: Bool {
        TimeZone(identifier: timeZone) != nil && ([from, to] + notOn).allSatisfy(ParkingDoc.isDate) && trips.allSatisfy(\.isReadable)
    }
}

private extension BusyDoc.Trip {
    /// No boat carries more, and a sum of these can't overflow.
    static let counts = 0...100_000

    var isReadable: Bool {
        ParkingDoc.isTime(departs) && (1...7).contains(day) && on.allSatisfy(ParkingDoc.isDate)
            && people.count == on.count && bikes.count == on.count && (people + bikes).allSatisfy(Self.counts.contains)
            && usualBoat.people > 0 && Self.counts.contains(usualBoat.people) && Self.counts.contains(usualBoat.bikes)
    }
}

/// Asks for the document while the answer or the timetable is on screen, and keeps the last copy.
@MainActor
@Observable
public final class BusyModel {
    /// The counts change a few times a year.
    public static let every: TimeInterval = 6 * 60 * 60
    /// The least time from a request that gave nothing usable to the next.
    public static let retry: TimeInterval = 5 * 60

    /// The document and when it was last confirmed, whether or not the manifest still lists it.
    public private(set) var saved: SavedBusy?
    /// The manifest lists the document. When it stops, the people go at once.
    public private(set) var listed = false

    @ObservationIgnored private let store: SnapshotStore
    @ObservationIgnored private let clock: WBClock
    /// Elapsed seconds on a clock that only runs forward: it times the retries, and `clock` dates the saved copy.
    @ObservationIgnored private let uptime: @Sendable () -> TimeInterval
    @ObservationIgnored private let sleep: @Sendable (TimeInterval) async throws -> Void
    @ObservationIgnored private let fetch: @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    @ObservationIgnored private var link: String?
    @ObservationIgnored private var poll: Task<Void, Never>?
    /// No request before this `uptime`.
    @ObservationIgnored private var heldUntil: TimeInterval?

    public init(
        store: SnapshotStore, clock: WBClock, uptime: @escaping @Sendable () -> TimeInterval = SyncEngine.uptime,
        sleep: @escaping @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        fetch: @escaping @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    ) {
        self.store = store
        self.clock = clock
        self.uptime = uptime
        self.sleep = sleep
        self.fetch = fetch
        saved = store.busy
    }

    /// What to draw from: nil where the manifest doesn't list the document.
    public var doc: BusyDoc? { listed ? saved?.doc : nil }

    /// `link`: the manifest's address for the document, or nil. It is asked for
    /// while `shows`: the answer or the timetable is on screen.
    ///
    /// Flow: docs/flows/how-full.md#ask-for-the-whole-region
    public func follow(_ link: String?, shows: Bool) {
        if (link != nil) != listed { listed = link != nil }
        ask(from: shows ? link : nil)
    }

    private func ask(from link: String?) {
        guard link != self.link else { return }
        self.link = link
        restart()
    }

    private func restart() {
        poll?.cancel()
        poll = link.map { link in
            Task { [weak self, sleep] in
                while !Task.isCancelled {
                    guard let wait = self?.wait() else { return }
                    if wait > 0 { try? await sleep(wait) } else { await self?.request(link) }
                }
            }
        }
    }

    /// The seconds until the next request is due.
    private func wait() -> TimeInterval {
        var fresh: TimeInterval = 0
        if let saved {
            let age = clock.now().timeIntervalSince(saved.fetchedAt)
            // A copy from the future (the device's clock moved back) is asked for again.
            if age >= 0 { fresh = Self.every - age }
        }
        return max(0, fresh, heldUntil.map { $0 - uptime() } ?? 0)
    }

    private func request(_ link: String) async {
        let reply = await fetch(link, saved?.etag)
        // The screen went away mid-request, or Reset: coming back asks again.
        guard !Task.isCancelled else { return }
        heldUntil = uptime() + Self.retry
        switch reply {
        case .document(let body, let etag):
            guard let doc = BusyDoc.read(body) else { return }
            keep(SavedBusy(doc: doc, etag: etag, fetchedAt: clock.now()))
            heldUntil = nil
        case .confirmed:
            guard var copy = saved else { return }
            copy.fetchedAt = clock.now()
            keep(copy)
            heldUntil = nil
        case .gone:
            keep(nil)
            heldUntil = uptime() + Self.every
        case .failed: return
        }
    }

    private func keep(_ copy: SavedBusy?) {
        saved = copy
        store.saveBusy(copy)
    }

    /// Settings → Reset: the copy goes, and is asked for again while the screen shows.
    public func reset() {
        keep(nil)
        heldUntil = nil
        restart()
    }
}
