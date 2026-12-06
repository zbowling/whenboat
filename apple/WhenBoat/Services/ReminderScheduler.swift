import Foundation
import UserNotifications
import WhenBoatKit

/// Local "Catch this boat" alerts. Works with the app closed and offline:
/// requests are handed to the system with an absolute calendar trigger.
/// Confirmation text is shown only after the system accepted the request.
@MainActor
final class ReminderScheduler {
    enum Outcome: Equatable {
        case armed(confirmation: String)
        case armedSilently(String)
        case denied
        case tooLate(String)
        case cancelled(String)
        case failed(String)
    }

    static let hornSound = UNNotificationSoundName("horn.caf")
    private let center = UNUserNotificationCenter.current()
    private let defaults: UserDefaults
    private let key = "whenboat.reminders"

    init(defaults: UserDefaults) { self.defaults = defaults }

    // MARK: Persistence (the source of truth for the bell markers)

    var armed: [ArmedReminder] {
        get { (defaults.data(forKey: key)).flatMap { try? JSONDecoder.wb.decode([ArmedReminder].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder.wb.encode(newValue), forKey: key) }
    }

    // MARK: Permission

    func authorizationStatus() async -> UNAuthorizationStatus { await center.notificationSettings().authorizationStatus }

    /// Asked in context, right when the rider arms their first reminder.
    func requestPermission() async -> Bool {
        let status = await authorizationStatus()
        #if os(iOS)
        if status == .ephemeral { return true }
        #endif
        if status == .authorized || status == .provisional { return true }
        if status == .denied { return false }
        return (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    // MARK: Arming

    func arm(
        plan: ReminderPlan, board: DepartureBoard, sailing: Sailing, access: Int, margin: Int, sound: ReminderSound, now: Date
    ) async -> Outcome {
        switch plan.result {
        case .tooLate: return .tooLate(plan.text.message ?? "Time to leave now")
        case .cancelled, .unknownSailing: return .cancelled(plan.text.message ?? "This sailing is no longer available")
        case .armed: break
        }
        guard let fireAt = plan.fireAt, fireAt > now else { return .tooLate("Time to leave now") }
        guard await requestPermission() else { return .denied }

        let content = UNMutableNotificationContent()
        content.title = plan.text.title ?? "Time to leave for the ferry"
        content.body = plan.text.body ?? ""
        content.sound = sound == .horn ? UNNotificationSound(named: Self.hornSound) : nil
        content.interruptionLevel = .timeSensitive
        content.threadIdentifier = "leave-alerts"
        content.userInfo = ["sailingId": sailing.id, "from": board.from.id, "to": board.to.id, "key": plan.key]
        content.targetContentIdentifier = sailing.id

        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let comps = cal.dateComponents([.year, .month, .day, .hour, .minute, .second], from: fireAt)
        let request = UNNotificationRequest(
            identifier: plan.key, content: content,
            trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
        do {
            // Same key replaces the earlier request: repeated taps never duplicate.
            center.removePendingNotificationRequests(withIdentifiers: [plan.key, "routine|" + plan.key])
            try await center.add(request)
        } catch {
            return .failed("Couldn't set the alert: \(error.localizedDescription)")
        }
        guard await center.pendingNotificationRequests().contains(where: { $0.identifier == plan.key }) else {
            return .failed("The system didn't keep the alert. Try again.")
        }
        var list = armed.filter { $0.key != plan.key }
        list.append(
            ArmedReminder(
                key: plan.key, region: board.region, sailingId: sailing.id, serviceDate: sailing.serviceDate, tripId: sailing.tripId,
                from: board.from, to: board.to, scheduledDeparture: WBTime.parse(sailing.scheduledDeparture)!, fireAt: fireAt,
                accessMinutes: access, marginMinutes: margin, sound: sound, timeZone: board.timeZone))
        armed = list

        let settings = await center.notificationSettings()
        if sound == .horn, settings.soundSetting != .enabled {
            return .armedSilently("Alert set for \(WBTime.full(fireAt, board.timeZone, .device)) — sounds are off for WhenBoat in Settings")
        }
        return .armed(confirmation: plan.text.confirmation ?? "")
    }

    func remove(key: String) {
        center.removePendingNotificationRequests(withIdentifiers: [key])
        armed = armed.filter { $0.key != key }
    }

    func removeAll() {
        center.removePendingNotificationRequests(withIdentifiers: armed.map(\.key))
        armed = []
    }

    /// Re-plans every armed reminder against fresh data. Cancellations remove
    /// the alert and explain why; earlier estimates move it earlier; delays
    /// never move it later. Returns messages to show the rider.
    func reconcile(store: SnapshotStore, now: Date, style: ClockStyle) async -> [String] {
        var notices: [String] = []
        var keep: [ArmedReminder] = []
        let pending = Set(await center.pendingNotificationRequests().map(\.identifier))
        for r in armed {
            if r.scheduledDeparture < now { continue }  // done
            guard let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 1, now: now),
                board.sailings.contains(where: { $0.id == r.sailingId })
            else { keep.append(r); continue }  // missing update ≠ cancellation
            let plan = ReminderPlanner.plan(
                board: board, sailingId: r.sailingId, now: now, accessMinutes: r.accessMinutes,
                marginMinutes: r.marginMinutes, sound: r.sound, style: style)
            switch plan.result {
            case .cancelled:
                center.removePendingNotificationRequests(withIdentifiers: [r.key])
                notices.append(plan.text.message ?? "A sailing you set a reminder for was cancelled.")
            case .armed:
                if let fire = plan.fireAt, fire < r.fireAt, let sailing = board.sailings.first(where: { $0.id == r.sailingId }) {
                    _ = await arm(
                        plan: plan, board: board, sailing: sailing, access: r.accessMinutes, margin: r.marginMinutes, sound: r.sound,
                        now: now)
                    if let updated = armed.first(where: { $0.key == r.key }) { keep.append(updated) }
                } else if pending.contains(r.key) || r.fireAt <= now {
                    keep.append(r)
                }
            case .tooLate, .unknownSailing:
                if pending.contains(r.key) { keep.append(r) }
            }
        }
        armed = keep
        return notices
    }
}
