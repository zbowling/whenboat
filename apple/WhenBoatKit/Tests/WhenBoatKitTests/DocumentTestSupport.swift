import Foundation
import Testing

@testable import WhenBoatKit

// What BusyModelTests and ParkingModelTests ask `DocumentPoller` with.

func document(_ json: String, etag: String? = "\"p\"") -> DocumentReply { .document(Data(json.utf8), etag: etag) }

/// A wall clock and a forward-only one that move together, and a sleep that
/// ends when the test moves them far enough.
final class DocumentTime: @unchecked Sendable {
    private let lock = NSLock()
    private var elapsed: TimeInterval = 0
    /// How far the device's clock was moved apart from the time that passed.
    private var moved: TimeInterval = 0
    private(set) var sleeping = 0

    var uptime: TimeInterval { lock.withLock { elapsed } }
    var now: Date { lock.withLock { DemoData.screenshotInstant.addingTimeInterval(elapsed + moved) } }
    var clock: WBClock { WBClock { [self] in now } }
    func move(clockBy seconds: TimeInterval) { lock.withLock { moved += seconds } }
    func advance(_ seconds: TimeInterval) { lock.withLock { elapsed += seconds } }
    func sleep(_ seconds: TimeInterval) async throws {
        let end = uptime + seconds
        lock.withLock { sleeping += 1 }
        defer { lock.withLock { sleeping -= 1 } }
        while uptime < end { try await Task.sleep(for: .milliseconds(1)) }
    }
}

/// Answers every request with `reply`, held back while `held`.
actor DocumentServer {
    var reply: DocumentReply
    private(set) var etags: [String?] = []
    private var held = false
    init(_ reply: DocumentReply) { self.reply = reply }
    func answer(_ next: DocumentReply) { reply = next }
    func hold(_ on: Bool) { held = on }
    func get(_ etag: String?) async -> DocumentReply {
        etags.append(etag)
        while held, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(1)) }
        return Task.isCancelled ? .failed : reply
    }
}

/// A suite whose models run on `time`.
@MainActor
protocol DocumentRequestTests {
    var time: DocumentTime { get }
}

extension DocumentRequestTests {
    /// Waits until the model sleeps after `count` requests, and that no more come.
    func settled(_ server: DocumentServer, _ count: Int, _ why: Comment? = nil, at place: SourceLocation = #_sourceLocation) async throws {
        for _ in 0..<2000 {
            if await server.etags.count >= count, time.sleeping > 0 { break }
            try await Task.sleep(for: .milliseconds(1))
        }
        try await Task.sleep(for: .milliseconds(20))
        #expect(await server.etags.count == count, why, sourceLocation: place)
    }
}
