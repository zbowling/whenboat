import Foundation
import Network

/// How long a failed timetable sync waits before it is tried again.
public enum SyncRetry {
    static let first: TimeInterval = 30
    private static let longest: TimeInterval = 300
    /// The most that a `Retry-After` holds the next try back.
    private static let longestHold: TimeInterval = 900

    /// Seconds to wait after the last of `failures` in a row: twice as long each time, and at least what the service asked for.
    static func wait(failures: Int, after error: any Error) -> TimeInterval {
        let backoff = min(first * pow(2, Double(min(failures, 10) - 1)), longest)
        return max(backoff, hold(after: error) ?? 0)
    }

    /// How long the service asked to be left alone for, as far as that counts.
    static func hold(after error: any Error) -> TimeInterval? {
        guard case SyncEngine.SyncError.refused(_, let hold?) = error else { return nil }
        return min(TimeInterval(hold), longestHold)
    }

    /// Whether the device has a connection: as it is, then at each change.
    public static func connection() -> AsyncStream<Bool> {
        AsyncStream { continuation in
            let watch = Task {
                for await path in NWPathMonitor() { continuation.yield(path.status != .unsatisfied) }
            }
            continuation.onTermination = { _ in watch.cancel() }
        }
    }
}

extension SyncEngine {
    /// Tries a failed refresh again until one works or the task is cancelled
    /// (the app left the screen): when it is due, and at once when the
    /// connection comes back. Returns at once when the last refresh worked.
    /// `onResult` runs after each try. `connection` and `sleep` are injected
    /// for tests.
    /// Flow: docs/flows/timetable-data.md#sync-the-timetable
    public func retryFailed(
        now: @escaping @Sendable () -> Date,
        connection: @Sendable () -> AsyncStream<Bool> = SyncRetry.connection,
        sleep: @escaping @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        onResult: @escaping @Sendable (Outcome) async -> Void
    ) async {
        guard retryWait != nil else { return }
        let connection = connection()
        await withTaskGroup(of: Void.self) { group in
            group.addTask {
                while !Task.isCancelled, let wait = await self.retryWait {
                    guard wait > 0 else {
                        await onResult(await self.refresh(now: now()))
                        continue
                    }
                    do { try await sleep(wait) } catch { return }
                }
            }
            group.addTask {
                var online = true
                for await isOnline in connection {
                    if isOnline, !online { await onResult(await self.refresh(now: now())) }
                    online = isOnline
                    if await self.retryWait == nil { return }
                }
            }
            // Either one has seen a refresh that worked: the other has nothing left to do.
            while await group.next() != nil {
                if retryWait == nil { group.cancelAll() }
            }
        }
    }
}
