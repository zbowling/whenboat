import Foundation
import UserNotifications
import WhenBoatKit

// AppModel's helpers that need nothing of its state.
extension AppModel {
    enum Sheet: Identifiable, Hashable {
        case timetable, settings, setup, route, notices
        case reminder(sailingId: String)
        var id: String { "\(self)" }
    }

    /// Installs the bundled snapshot when the cache is empty, or when the
    /// bundled version is newer than the cached one and covers today.
    static func installBundledTimetable(into store: SnapshotStore, now: Date) {
        let outcome = BundledTimetable.installIfNeeded(into: store, from: .main, now: now)
        #if DEBUG
        print("WhenBoat bundled timetable: \(outcome)")
        #endif
    }

    /// Reset: the bundled snapshot replaces whatever is cached. False when it
    /// can't be read (then Reset empties the cache, and the app downloads).
    static func reinstallBundledTimetable(into store: SnapshotStore, now: Date) -> Bool {
        let outcome = BundledTimetable.reinstall(into: store, from: .main, now: now)
        #if DEBUG
        print("WhenBoat bundled timetable after reset: \(outcome)")
        #endif
        if case .installed = outcome { return true }
        return false
    }

    /// Demo mode (`-WBDemo YES`): the synthetic timetable in its own store, the
    /// Debug hooks' synthetic overlays, and the demo choices: WhenBoat's demo
    /// commute, or for Woodstock the approved study's timing, Towards Oakland.
    /// The rider's real settings and cache are never touched.
    static func startDemo(_ s: inout UserSettings, store: SnapshotStore, config: AppConfig, now: Date) {
        DemoData.install(into: store, now: now, network: config.demoNetwork)
        #if DEBUG
        Diagnostics.injectDemoCancellation(into: store, now: now)
        Diagnostics.injectDemoEarlierEstimate(into: store, now: now)
        Diagnostics.injectDemoAdvisories(into: store, now: now, network: config.demoNetwork)
        Diagnostics.renameDemoTrip(in: store, now: now)
        #endif
        // A Debug-injected location (`-WBFixedLocation`) turns `Estimate from my location` on.
        if Self.debugFixedLocation != nil { s.estimateFromLocation = true }
        if config.fixedPair != nil {
            if s.accessMinutesByTerminal == nil {
                s = DemoData.waterShuttleSettings(s)
            }
        } else {
            if s.commutes.isEmpty {
                s.commutes = [DemoData.commute]
                s.defaultCommuteId = DemoData.commute.id
            }
            s.directionOverride = nil
            s.browsing = false
        }
    }

    static func sheet(from arg: String, state: ClockState?) -> Sheet? {
        switch arg {
        case "timetable": return .timetable
        case "settings": return .settings
        case "setup": return .setup
        case "notices": return .notices
        case "reminder": return state?.answer.primary.map { .reminder(sailingId: $0.sailing.id) }
        default: return nil
        }
    }
}

/// Opens the right sailing when a leave alert or heads-up is tapped, without
/// switching the app (or the widgets and watch) into browsing.
final class NotificationRouter: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    weak var model: AppModel?

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        guard let id = info["sailingId"] as? String else { return }
        let from = info["from"] as? String
        let to = info["to"] as? String
        await MainActor.run { model?.openSailing(id, from: from, to: to) }
    }

    /// The app is in front when the alert arrives: it runs the engine's
    /// delivery rule first, so a late alert for a boat that has gone shows
    /// nothing, and one for a cancelled boat shows the removal instead. The
    /// request carries its reminder, for an alert no longer armed under its key.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        let identifier = notification.request.identifier
        let carried = ArmedReminder(userInfoValue: notification.request.content.userInfo[ArmedReminder.userInfoKey])
        guard let model else { return [.banner, .sound, .list] }
        return await model.presentation(identifier: identifier, carried: carried)
    }
}
