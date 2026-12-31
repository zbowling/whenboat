import Foundation

// Asks for a region-wide document (`/parking`, `/busy`) while its screen shows,
// for the model that keeps the copy: `ParkingModel` and `BusyModel`
// (docs/flows/parking.md, docs/flows/how-full.md).

/// What one request for a region-wide document (`/parking`, `/busy`) gave.
public enum DocumentReply: Sendable, Equatable {
    case document(Data, etag: String?)
    /// A 304: the saved copy still holds.
    case confirmed
    /// A 404: the service doesn't serve it.
    case gone
    case failed
}

/// A document as last received, and when a 200 or 304 last confirmed it.
protocol SavedDocument {
    var etag: String? { get }
    var fetchedAt: Date { get set }

    /// Nil when the engine couldn't read `body`.
    init?(body: Data, etag: String?, fetchedAt: Date)
}

/// The model a `DocumentPoller` asks for.
@MainActor
protocol DocumentKeeper: AnyObject {
    associatedtype Copy: SavedDocument

    /// The least time from a request that gave nothing usable to the next.
    static var retry: TimeInterval { get }
    /// The time from a 404 to the next request.
    static var retryGone: TimeInterval { get }

    var saved: Copy? { get }
    /// How long `copy` is good for once it is confirmed.
    func freshFor(_ copy: Copy) -> TimeInterval
    /// Replaces the copy, here and on the device. Nil drops it.
    func keep(_ copy: Copy?)
    /// A request changed the copy.
    func replied()
}

extension DocumentKeeper {
    func replied() {}
}

@MainActor
final class DocumentPoller<Keeper: DocumentKeeper> {
    weak var keeper: Keeper?

    private let clock: WBClock
    /// Elapsed seconds on a clock that only runs forward: it times the retries, and `clock` dates the saved copy.
    private let uptime: @Sendable () -> TimeInterval
    private let sleep: @Sendable (TimeInterval) async throws -> Void
    private let fetch: @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    private var link: String?
    private var poll: Task<Void, Never>?
    /// No request before this `uptime`.
    private var heldUntil: TimeInterval?

    init(
        clock: WBClock, uptime: @escaping @Sendable () -> TimeInterval, sleep: @escaping @Sendable (TimeInterval) async throws -> Void,
        fetch: @escaping @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    ) {
        self.clock = clock
        self.uptime = uptime
        self.sleep = sleep
        self.fetch = fetch
    }

    /// Asks while `link` has the document's address, and stops at nil.
    func ask(from link: String?) {
        guard link != self.link else { return }
        self.link = link
        restart()
    }

    /// Drops the copy, and asks again if a link is set.
    func reset() {
        keeper?.keep(nil)
        heldUntil = nil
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

    /// The seconds until the next request is due, or nil once the model is gone.
    private func wait() -> TimeInterval? {
        guard let keeper else { return nil }
        var fresh: TimeInterval = 0
        if let saved = keeper.saved {
            let age = clock.now().timeIntervalSince(saved.fetchedAt)
            // A copy from the future (the device's clock moved back) is asked for again.
            if age >= 0 { fresh = keeper.freshFor(saved) - age }
        }
        return max(0, fresh, heldUntil.map { $0 - uptime() } ?? 0)
    }

    private func request(_ link: String) async {
        guard let keeper else { return }
        let reply = await fetch(link, keeper.saved?.etag)
        // The screen went away mid-request, or Reset: coming back asks again.
        guard !Task.isCancelled else { return }
        heldUntil = uptime() + Keeper.retry
        switch reply {
        case .document(let body, let etag):
            guard let copy = Keeper.Copy(body: body, etag: etag, fetchedAt: clock.now()) else { return }
            keeper.keep(copy)
            heldUntil = nil
        case .confirmed:
            guard var copy = keeper.saved else { return }
            copy.fetchedAt = clock.now()
            keeper.keep(copy)
            heldUntil = nil
        case .gone:
            keeper.keep(nil)
            heldUntil = uptime() + Keeper.retryGone
        case .failed: return
        }
        keeper.replied()
    }
}
