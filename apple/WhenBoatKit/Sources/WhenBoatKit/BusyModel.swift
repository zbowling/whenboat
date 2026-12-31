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

extension SavedBusy: SavedDocument {
    init?(body: Data, etag: String?, fetchedAt: Date) {
        guard let doc = BusyDoc.read(body) else { return nil }
        self.init(doc: doc, etag: etag, fetchedAt: fetchedAt)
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
    @ObservationIgnored private let poller: DocumentPoller<BusyModel>

    public init(
        store: SnapshotStore, clock: WBClock, uptime: @escaping @Sendable () -> TimeInterval = SyncEngine.uptime,
        sleep: @escaping @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        fetch: @escaping @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    ) {
        self.store = store
        poller = DocumentPoller(clock: clock, uptime: uptime, sleep: sleep, fetch: fetch)
        saved = store.busy
        poller.keeper = self
    }

    /// What to draw from: nil where the manifest doesn't list the document.
    public var doc: BusyDoc? { listed ? saved?.doc : nil }

    /// `link`: the manifest's address for the document, or nil. It is asked for
    /// while `shows`: the answer or the timetable is on screen.
    ///
    /// Flow: docs/flows/how-full.md#ask-for-the-whole-region
    public func follow(_ link: String?, shows: Bool) {
        if (link != nil) != listed { listed = link != nil }
        poller.ask(from: shows ? link : nil)
    }

    /// Settings → Reset: the copy goes, and is asked for again while the screen shows.
    public func reset() { poller.reset() }
}

extension BusyModel: DocumentKeeper {
    static var retryGone: TimeInterval { every }

    func freshFor(_ copy: SavedBusy) -> TimeInterval { Self.every }

    func keep(_ copy: SavedBusy?) {
        saved = copy
        store.saveBusy(copy)
    }
}
