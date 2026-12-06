#if DEBUG
import Foundation
import UserNotifications
import WhenBoatKit
import WidgetKit

/// Debug-only hooks used by the simulator acceptance tests (docs/testing.md).
/// Never compiled into release builds.
enum Diagnostics {
    /// `-WBDumpNotifications YES`: writes the OS's pending notification requests
    /// to Documents/pending-notifications.json so a test can verify exactly what
    /// was scheduled (identifier, fire date, sound) without UI scraping.
    @MainActor
    static func dumpPendingNotifications() async {
        guard UserDefaults.standard.bool(forKey: "WBDumpNotifications") else { return }
        let requests = await UNUserNotificationCenter.current().pendingNotificationRequests()
        let rows: [[String: String]] = requests.map { r in
            let fire =
                (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()
                ?? (r.trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
            return [
                "identifier": r.identifier,
                "fireAt": fire.map { ISO8601DateFormatter().string(from: $0) } ?? "none",
                "title": r.content.title,
                "body": r.content.body,
                "sound": r.content.sound.map(soundFileName) ?? "none",
                "interruptionLevel": "\(r.content.interruptionLevel.rawValue)",
            ]
        }
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let doc: [String: Any] = [
            "authorization": settings.authorizationStatus.rawValue,
            "soundSetting": settings.soundSetting.rawValue,
            "pending": rows,
        ]
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("pending-notifications.json")
        if let data = try? JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: url, options: .atomic)
        }
        // Append every snapshot so a test can inspect each state, not just the last.
        let log = url.deletingLastPathComponent().appendingPathComponent("pending-notifications.log.jsonl")
        if let line = try? JSONSerialization.data(withJSONObject: doc, options: [.sortedKeys]) {
            if let handle = try? FileHandle(forWritingTo: log) {
                handle.seekToEndOfFile()
                handle.write(line + Data("\n".utf8))
                try? handle.close()
            } else {
                try? (line + Data("\n".utf8)).write(to: log)
            }
        }
    }

    /// The bundled file a request will play, read back from the OS object via its
    /// public NSSecureCoding archive (UNNotificationSound exposes no name property).
    static func soundFileName(_ sound: UNNotificationSound) -> String {
        guard let data = try? NSKeyedArchiver.archivedData(withRootObject: sound, requiringSecureCoding: true) else {
            return "unarchivable"
        }
        if data.range(of: Data("horn.caf".utf8)) != nil { return "horn.caf" }
        return sound == .default ? "default" : "other"
    }

    /// `-WBWidgetDemo YES|NO`: tells the widget extension (through the App
    /// Group) to show the demo timetable at the screenshot instant, for Home
    /// Screen screenshots. It writes one flag; real data is never touched.
    @MainActor
    static func applyWidgetDemo(appGroup: String?) {
        // Launch arguments arrive as strings ("YES"); `bool(forKey:)` reads them.
        guard UserDefaults.standard.object(forKey: "WBWidgetDemo") != nil,
            let shared = appGroup.flatMap(UserDefaults.init(suiteName:))
        else { return }
        shared.set(UserDefaults.standard.bool(forKey: "WBWidgetDemo"), forKey: "WBWidgetDemo")
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// `-WBDemoFresh YES` (demo mode): starts from a clean demo state, with no
    /// commutes, reminders or pending notifications left by an earlier run, so
    /// a UI test can run again on the same simulator. Real data is untouched.
    static func resetDemoIfAsked(suite: String?) {
        guard UserDefaults.standard.bool(forKey: "WBDemoFresh"), let suite else { return }
        UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    /// `-WBDemoCancel <tripId>`: publishes a synthetic realtime document that
    /// cancels one demo trip on the fixed day, to exercise reminder reconciliation.
    static func injectDemoCancellation(into store: SnapshotStore, now: Date) {
        guard let trip = UserDefaults.standard.string(forKey: "WBDemoCancel") else { return }
        let date = WBTime.localDate(now, DemoData.zone)
        let observed = WBTime.rfc3339(now, DemoData.zone)
        let doc: [String: Any] = [
            "apiVersion": 1, "region": "sfbay", "status": "fresh", "observedAt": observed, "fetchedAt": observed,
            "trips": [["serviceDate": date, "tripId": trip, "status": "cancelled", "observedAt": observed, "stops": []]],
            "alerts": [],
        ]
        if let data = try? JSONSerialization.data(withJSONObject: doc) { try? store.writeRaw(data, to: "realtime.json") }
    }
}
#endif
