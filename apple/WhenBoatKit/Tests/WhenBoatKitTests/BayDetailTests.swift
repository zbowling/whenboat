import Foundation
import Testing

@testable import WhenBoatKit

/// Downloading the city's near models, with the cases `BayDetailTest` (Android) also checks.
@MainActor @Suite struct BayDetailTests {
    /// What the API was asked for, and whether it answers.
    actor Server {
        var asked: [String] = []
        var answers = true
        func get(_ url: URL) -> Data? {
            asked.append(url.path)
            guard answers, let file = BayDetailTests.files.first(where: { url.path.contains($0.file.sha256) }) else { return nil }
            return file.packed
        }
        func fail() { answers = false }
    }

    /// "aaaa…", "bbbb…" and "cccc…", 1,000 bytes each, as they are published.
    nonisolated static let files: [(file: PackFile, packed: Data)] = [
        ("41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3", "S0wcBaNgFAx3AAA="),
        ("f6f118e120e52be0bd0cfdf2794cd12c07686cc871235ac2f11459378e6d235b", "S0oaBaNgFAx3AAA="),
        ("efeea944a76157a88d281091b6a79608653bc1f14a11d0357431c197701b6155", "S04eBaNgFAx3AAA="),
    ].map { (PackFile(sha256: $0.0, bytes: 1000), Data(base64Encoded: $0.1)!) }

    nonisolated static let (a, b, c) = (files[0].file, files[1].file, files[2].file)

    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("bay-detail-\(UUID().uuidString)")
    let server = Server()

    func detail(limit: Int = 1_000_000) -> BayDetail {
        let server = server
        return BayDetail(folder: folder, base: URL(string: "https://api.test")!, limit: limit) { request in
            guard let url = request.url else { return nil }
            return await server.get(url)
        }
    }

    /// Waits for what is on its way.
    func settle(_ detail: BayDetail, until done: () -> Bool) async throws {
        for _ in 0..<500 where !done() { try await Task.sleep(for: .milliseconds(10)) }
        #expect(done())
    }

    @Test func aFileIsFetchedOnceAndKept() async throws {
        let first = detail()
        var arrivals = 0
        first.onArrival = { arrivals += 1 }
        #expect(!first.has(Self.a))
        first.want([Self.a])
        first.want([Self.a])
        try await settle(first) { first.has(Self.a) }
        #expect(arrivals == 1)
        #expect(await server.asked == ["/v1/content/files/\(Self.a.sha256).deflate"])
        #expect(BayDetail.read(Self.a, in: folder) == Data(repeating: 97, count: 1000))
        // The next start has it.
        #expect(detail().has(Self.a))
    }

    @Test func onlyWhatTheViewStillNeedsFollows() async throws {
        let detail = detail()
        detail.want([Self.a, Self.b])
        detail.want([Self.c])
        try await settle(detail) { detail.has(Self.c) }
        #expect(!detail.has(Self.b))
        #expect(await server.asked.count == 2)
    }

    @Test func theLongestUnusedGoesWhenTheRoomIsFull() async throws {
        let detail = detail(limit: 2000)
        for file in [Self.a, Self.b] {
            detail.want([file])
            try await settle(detail) { detail.has(file) }
            try await Task.sleep(for: .milliseconds(20))
        }
        // Reading is a use.
        _ = BayDetail.read(Self.a, in: folder)
        detail.want([Self.c])
        try await settle(detail) { detail.has(Self.c) }
        #expect(detail.has(Self.a) && !detail.has(Self.b))
    }

    @Test func aFailureWaitsBeforeTheNextTry() async throws {
        await server.fail()
        let detail = detail()
        detail.want([Self.a])
        for _ in 0..<500 where await server.asked.isEmpty { try await Task.sleep(for: .milliseconds(10)) }
        try await Task.sleep(for: .milliseconds(50))
        detail.want([Self.a, Self.b])
        try await Task.sleep(for: .milliseconds(50))
        #expect(await server.asked.count == 1)
        #expect(!detail.has(Self.a))
    }

    @Test func aLostFileIsNoLongerCountedOn() async throws {
        let detail = detail()
        detail.want([Self.a])
        try await settle(detail) { detail.has(Self.a) }
        try FileManager.default.removeItem(at: folder)
        #expect(BayDetail.read(Self.a, in: folder) == nil)
        detail.lost(Self.a)
        #expect(!detail.has(Self.a))
    }
}
