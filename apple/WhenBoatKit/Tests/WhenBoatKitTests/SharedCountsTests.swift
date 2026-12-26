import Foundation
import Testing

@testable import WhenBoatKit

/// What leaves the device once a rider chose to share (docs/flows/sharing.md#send-what-was-shared).
@Suite("Shared counts")
struct SharedCountsTests {
    private func counts(_ service: FakeService, available: Bool = true, _ body: (SharedCounts) async -> Void) async throws {
        let suite = "wb-shared-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        await body(
            SharedCounts(
                baseURL: service.baseURL, platform: "ios", appVersion: "1.3.0", suiteName: suite, session: service.session,
                available: available))
    }

    private static let all = SharedKind.allCases.map(\.rawValue)

    @Test func aFeatureCountsOnceADay() async throws {
        let service = FakeService()
        try await counts(service) { c in
            for _ in 0..<2 { await c.used(.liveBoats, today: "2026-12-07", sends: Self.all) }
            await c.used(.widget, today: "2026-12-07", sends: Self.all)
            await c.used(.liveBoats, today: "2026-12-08", sends: Self.all)
        }
        #expect(service.log == Array(repeating: "/v1/sharing", count: 3))
    }

    @Test func anOpenCountsOnceADayAndOnceAMonth() async throws {
        let service = FakeService()
        try await counts(service) { c in
            for day in ["2026-12-30", "2026-12-31", "2026-12-31"] {
                await c.used(.open, today: day, sends: Self.all)
                await c.used(.openMonth, today: day, sends: Self.all)
            }
            #expect(service.log.count == 3)
            await c.used(.openMonth, today: "2027-01-01", sends: Self.all)
        }
        #expect(service.log.count == 4)
    }

    @Test func onlyTheChosenKindsAreSent() async throws {
        let service = FakeService()
        try await counts(service) { c in
            await c.used(.onMyWay, today: "2026-12-07", sends: ["crashes", "distance"])
            await c.leftFor(region: "sfbay", terminal: "alameda-seaplane", meters: 2_000, sends: ["features"])
            #expect(service.log.isEmpty)
            await c.leftFor(region: "sfbay", terminal: "alameda-seaplane", meters: 2_000, sends: ["distance"])
        }
        #expect(service.log.count == 1)
    }

    /// A build that doesn't ask sends nothing, whatever is saved.
    @Test func aBuildThatDoesNotAskSendsNothing() async throws {
        let service = FakeService()
        try await counts(service, available: false) { c in
            await c.used(.onMyWay, today: "2026-12-07", sends: Self.all)
            await c.leftFor(region: "sfbay", terminal: "alameda-seaplane", meters: 2_000, sends: Self.all)
        }
        #expect(service.log.isEmpty)
    }
}
