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
    /// The countdown (when it started, which a re-keyed boat keeps) and leave-by of the last alert the OS accepted.
    private static var placedAlert: String?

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
    /// moved it to now, so it alerts now, once. False when the OS refused
    /// the request. `clock` is read again when the request is placed: one
    /// that waited past leave-by alerts at once instead of at a past instant.
    @discardableResult
    static func schedule(_ countdown: WatchCountdown?, now: Date, clock: WBClock, due: Bool = false) async -> Bool {
        let previous = pending
        let task = Task {
            await previous?.value
            return await place(countdown, now: now, placed: clock.now(), due: due)
        }
        pending = Task { _ = await task.value }
        return await task.value
    }

    /// The notification's `userInfo` key for `countdownId`, which the app checks before the horn.
    nonisolated static let countdownKey = "watchCountdown"

    /// The countdown, by when it started in whole seconds (as the store keeps it); a re-keyed or moved
    /// countdown keeps it, a new one doesn't.
    nonisolated static func countdownId(_ c: WatchCountdown) -> String {
        String(Int(c.startedAt.timeIntervalSince1970.rounded(.down)))
    }

    /// The countdown and its alert's instant, in whole seconds.
    nonisolated static func alertId(_ c: WatchCountdown) -> String {
        "\(countdownId(c))@\(Int(c.reminder.fireAt.timeIntervalSince1970.rounded(.down)))"
    }

    /// When a pending request's trigger next fires.
    private static func fires(_ trigger: UNNotificationTrigger?) -> Date? {
        (trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()
            ?? (trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
    }

    private static func place(_ countdown: WatchCountdown?, now: Date, placed: Date, due: Bool) async -> Bool {
        let center = UNUserNotificationCenter.current()
        // Withdrawn only when nothing replaces it: a new request under the same id replaces it once the OS accepts it.
        // The boat still ahead by the time of placing too, however long the request waited.
        guard let c = countdown, max(now, placed) < c.departure, due || c.reminder.fireAt > now else {
            // Past the alert's instant with the boat still ahead and an alert of this countdown still pending (a due one
            // waiting its second, or an earlier one kept when its replacement was refused): it stays to sound.
            if let c = countdown, max(now, placed) < c.departure {
                // ...and it sounds before the boat leaves.
                let mine = await center.pendingNotificationRequests().contains {
                    $0.identifier == requestId && $0.content.userInfo[countdownKey] as? String == countdownId(c)
                        && (fires($0.trigger).map { $0 < c.departure } ?? false)
                }
                if mine { return true }
            }
            center.removePendingNotificationRequests(withIdentifiers: [requestId])
            placedAlert = nil
            return true
        }
        // The alert's instant passed while this request waited behind an earlier one: the alert sounds now, unless the one
        // already placed for this instant has sounded (it is no longer pending, cleared from the list or not).
        if !due, c.reminder.fireAt.timeIntervalSince(placed) <= 1, placedAlert == alertId(c) {
            let waiting = await center.pendingNotificationRequests().contains { $0.identifier == requestId }
            if !waiting { return true }
        }
        let content = UNMutableNotificationContent()
        content.title = c.reminder.title ?? ""
        content.body = c.reminder.body ?? ""
        content.sound = .default
        content.interruptionLevel = .timeSensitive
        content.threadIdentifier = "leave-alerts"
        content.userInfo = [countdownKey: countdownId(c)]
        // At its instant (an absolute instant, whole seconds); in a second when it is due, or when that
        // passed (or is under a second away) while the request waited behind an earlier one.
        let trigger: UNNotificationTrigger
        if c.reminder.fireAt.timeIntervalSince(placed) > 1 {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = TimeZone(identifier: c.reminder.timeZone) ?? .current
            let when = calendar.dateComponents(in: calendar.timeZone, from: c.reminder.fireAt)
            let parts = DateComponents(
                calendar: calendar, timeZone: calendar.timeZone, year: when.year, month: when.month, day: when.day, hour: when.hour,
                minute: when.minute, second: when.second)
            trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
        } else {
            trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
        }
        do {
            try await center.add(UNNotificationRequest(identifier: requestId, content: content, trigger: trigger))
            placedAlert = alertId(c)
            return true
        } catch {
            return false
        }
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
