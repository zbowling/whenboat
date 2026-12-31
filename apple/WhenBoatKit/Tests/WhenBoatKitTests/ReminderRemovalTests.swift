import Foundation
import Testing

@testable import WhenBoatKit

/// A leave alert whose boat is no longer running (docs/domain/leave-time.md
/// "Reconcile"), on the boards the apps build from the timetable on the device.
@Suite("A leave alert's boat that no longer runs")
struct ReminderRemovalTests {
    static func at(_ s: String) -> Date { WBTime.parse(s)! }

    /// The demo bay on Friday, December 11, with one trip cancelled.
    static func friday(cancelling trip: String, observed: String) throws -> SnapshotStore {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-removal-\(UUID().uuidString)"))
        DemoData.install(into: store, now: at(observed))
        let overlay: [String: Any] = [
            "apiVersion": 1, "region": "sfbay", "status": "fresh", "observedAt": observed, "fetchedAt": observed,
            "trips": [
                [
                    "serviceDate": "2026-12-11", "tripId": trip, "status": "cancelled", "observedAt": observed, "stops": [] as [Any],
                ]
            ],
            "alerts": [] as [Any],
        ]
        try store.writeRaw(JSONSerialization.data(withJSONObject: overlay), to: "realtime.json")
        store.invalidate()
        return store
    }

    /// Harbor Bay's boats run on weekdays only. With Friday's last one
    /// cancelled, the notice offers Monday's first two.
    @Test func fridaysLastBoatOffersMondays() throws {
        let now = Self.at("2026-12-11T18:00:00-08:00")
        let days = ReminderPlanner.alternativeDays
        let board = { (store: SnapshotStore) in
            store.board(from: "sf-ferry-building", to: "harbor-bay", windowStart: "2026-12-11", days: days, now: now)
        }
        let plain = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-removal-\(UUID().uuidString)"))
        DemoData.install(into: plain, now: now)
        let running = try #require(board(plain))
        let last = try #require(running.sailings.last { $0.serviceDate == "2026-12-11" })
        #expect(WBTime.parse(last.scheduledDeparture) == Self.at("2026-12-11T18:40:00-08:00"))
        let alert = ArmedReminder(
            key: ReminderPlanner.key(region: "sfbay", serviceDate: "2026-12-11", tripId: last.tripId, originId: "sf-ferry-building"),
            region: "sfbay", sailingId: last.id, serviceDate: "2026-12-11", tripId: last.tripId, from: running.from, to: running.to,
            scheduledDeparture: Self.at("2026-12-11T18:40:00-08:00"), fireAt: Self.at("2026-12-11T18:15:00-08:00"), accessMinutes: 15,
            marginMinutes: 5, sound: .horn, timeZone: running.timeZone, leadMinutes: 5)

        let store = try Self.friday(cancelling: last.tripId, observed: "2026-12-11T18:00:00-08:00")
        let out = ReminderPlanner.reconcile(alert, board: try #require(board(store)), now: now, style: .h12)
        #expect(out.action == .remove)
        #expect(out.text.message == "The 6:40 PM ferry was cancelled, so its reminder was removed.")
        #expect(out.text.alternatives == ["Use the 4:40 PM ferry on Mon", "Use the 5:40 PM ferry on Mon"])
    }

    /// The app looks that far when it checks the alerts and when one is due.
    @Test func theAppLooksAsFar() throws {
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        let window = "store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: ReminderPlanner.alternativeDays, now: now)"
        #expect(scheduler.components(separatedBy: window).count == 3)
    }
}
