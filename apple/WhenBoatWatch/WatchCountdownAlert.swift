import AVFoundation
import UserNotifications
import WatchKit
import WhenBoatKit

/// The alert at the watch countdown's leave-by (docs/surfaces.md "Watch
/// countdown"): one local notification with the engine's title and body. A
/// watch notification can't carry the app's own sound, so with the app in
/// the background it sounds the system's chime and tap; with the app on
/// screen, the horn (`horn.caf`, from `web/brand/horn`) plays through the
/// watch's speaker with the notification haptic.
@MainActor
enum WatchCountdownAlert {
    nonisolated static let requestId = "watch-countdown"
    private static var player: AVAudioPlayer?

    /// Asks once; false when notifications are off for the app.
    static func allowed() async -> Bool {
        let center = UNUserNotificationCenter.current()
        switch await center.notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: return true
        case .denied: return false
        default: return (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
        }
    }

    /// The schedule in flight: each waits for the one before, so a stop
    /// never lands before an earlier start's request and the last call wins.
    private static var pending: Task<Void, Never>?

    /// Whether the app may notify, without asking.
    static func authorized() async -> Bool {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: return true
        default: return false
        }
    }

    /// Replaces the pending alert with `countdown`'s (none for nil), after
    /// every earlier call has finished. A leave-by that has passed places
    /// nothing (its alert has sounded), unless `due`: a fresh estimate just
    /// moved it to now, so it alerts now, once.
    static func schedule(_ countdown: WatchCountdown?, now: Date, due: Bool = false) async {
        let previous = pending
        let task = Task {
            await previous?.value
            await place(countdown, now: now, due: due)
        }
        pending = task
        await task.value
    }

    private static func place(_ countdown: WatchCountdown?, now: Date, due: Bool) async {
        let center = UNUserNotificationCenter.current()
        // Withdrawn only when nothing replaces it: a new request under the same id replaces it once the OS accepts it.
        guard let c = countdown, now < c.departure, due || c.reminder.fireAt > now else {
            center.removePendingNotificationRequests(withIdentifiers: [requestId])
            return
        }
        let content = UNMutableNotificationContent()
        content.title = c.reminder.title ?? ""
        content.body = c.reminder.body ?? ""
        content.sound = .default
        content.interruptionLevel = .timeSensitive
        content.threadIdentifier = "leave-alerts"
        let delay = max(1, c.reminder.fireAt.timeIntervalSince(now))
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: requestId, content: content, trigger: trigger))
    }

    /// The app is on screen at leave-by: the haptic, and the horn unless
    /// sounds are off for the app's notifications. The session is released
    /// when the horn ends (or fails), so other audio comes back.
    static func sound() async {
        WKInterfaceDevice.current().play(.notification)
        guard await UNUserNotificationCenter.current().notificationSettings().soundSetting == .enabled,
            let url = Bundle.main.url(forResource: "horn", withExtension: "caf")
        else { return }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default)
        try? session.setActive(true)
        guard let next = try? AVAudioPlayer(contentsOf: url), next.play() else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            return
        }
        player = next
        try? await Task.sleep(for: .seconds(next.duration + 0.5))
        guard player === next else { return }
        player = nil
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }
}
