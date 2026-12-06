import Foundation
import UserNotifications
import WhenBoatKit

/// Something reconcile tells the rider: what changed and, after a
/// cancellation, the next sailings as one-tap reminder actions.
struct ReminderNotice: Identifiable, Hashable, Sendable {
    struct Alternative: Hashable, Sendable {
        var sailingId: String
        /// The engine's `Use the 6:05 PM ferry` (`Labels.alternative`).
        var label: String
    }
    enum Action: Hashable, Sendable { case none, turnOnNotifications }
    enum Symbol: Hashable, Sendable { case info, bell }

    var id: String
    var message: String
    /// A quiet second line: the planner's summary after an alert moved earlier.
    var detail: String?
    var symbol: Symbol = .info
    /// The pair the alternatives belong to.
    var from: String?
    var to: String?
    var alternatives: [Alternative] = []
    var action: Action = .none
    /// For a confirmation (`Boat horn set for 4:57 PM`): the alert it states.
    /// It's shown only while that alert is armed as stated and its boat hasn't
    /// gone (`ReminderPlanner.confirmationHolds`).
    var confirms: ArmedReminder?
}

/// Local "Catch this boat" alerts. Works with the app closed and offline:
/// requests are handed to the system with a calendar trigger pinned to the
/// terminal's zone, so it fires at the absolute instant even if the device
/// changes zone. Confirmation text is shown only after the system accepted
/// the request. Also plans the optional routine heads-ups.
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
    private let key = ArmedReminder.defaultsKey

    init(defaults: UserDefaults) { self.defaults = defaults }

    // MARK: Persistence (the source of truth for the bell markers)

    var armed: [ArmedReminder] {
        get { (defaults.data(forKey: key)).flatMap { try? JSONDecoder.wb.decode([ArmedReminder].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder.wb.encode(newValue), forKey: key) }
    }

    // MARK: Permission

    func authorizationStatus() async -> UNAuthorizationStatus { await center.notificationSettings().authorizationStatus }

    static func allows(_ status: UNAuthorizationStatus) -> Bool {
        #if os(iOS)
        if status == .ephemeral { return true }
        #endif
        return status == .authorized || status == .provisional
    }

    /// Asked in context, right when the rider arms their first reminder or
    /// turns on the routine heads-up.
    func requestPermission() async -> Bool {
        let status = await authorizationStatus()
        if Self.allows(status) { return true }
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

        let reminder = ArmedReminder(
            key: plan.key, region: board.region, sailingId: sailing.id, serviceDate: sailing.serviceDate, tripId: sailing.tripId,
            from: board.from, to: board.to, scheduledDeparture: WBTime.parse(sailing.scheduledDeparture)!, fireAt: fireAt,
            accessMinutes: access, marginMinutes: margin, sound: sound, timeZone: board.timeZone,
            title: plan.text.title, body: plan.text.body)
        if let failure = await schedule(reminder, trigger: Self.trigger(at: fireAt, zone: board.timeZone)) { return .failed(failure) }
        armed = armed.filter { $0.key != plan.key } + [reminder]

        let settings = await center.notificationSettings()
        if sound == .horn, settings.soundSetting != .enabled {
            return .armedSilently("Alert set for \(WBTime.full(fireAt, board.timeZone, .device)) — sounds are off for WhenBoat in Settings")
        }
        return .armed(confirmation: plan.text.confirmation ?? "")
    }

    /// Hands one reminder to the OS and confirms it is pending. Nil on success.
    private func schedule(_ r: ArmedReminder, trigger: UNNotificationTrigger) async -> String? {
        let content = UNMutableNotificationContent()
        content.title = r.title ?? "Time to leave for the ferry"
        content.body = r.body ?? ""
        content.sound = r.sound == .horn ? UNNotificationSound(named: Self.hornSound) : nil
        content.interruptionLevel = .timeSensitive
        content.threadIdentifier = "leave-alerts"
        content.userInfo = ["sailingId": r.sailingId, "from": r.from.id, "to": r.to.id, "key": r.key]
        content.targetContentIdentifier = r.sailingId
        let request = UNNotificationRequest(identifier: r.key, content: content, trigger: trigger)
        do {
            // Same key replaces the earlier request: repeated taps never duplicate.
            // A routine heads-up for the same sailing gives way to the one-off alert.
            center.removePendingNotificationRequests(withIdentifiers: [r.key, HeadsUpPlanner.identifierPrefix + r.key])
            try await center.add(request)
        } catch {
            return "Couldn't set the alert: \(error.localizedDescription)"
        }
        guard await center.pendingNotificationRequests().contains(where: { $0.identifier == r.key }) else {
            return "The system didn't keep the alert. Try again."
        }
        return nil
    }

    /// A calendar trigger at the absolute instant: the components carry the
    /// terminal's calendar and zone, so a device zone change can't move it.
    static func trigger(at instant: Date, zone: String) -> UNCalendarNotificationTrigger {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: zone) ?? .current
        let comps = cal.dateComponents([.calendar, .timeZone, .year, .month, .day, .hour, .minute, .second], from: instant)
        return UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
    }

    func remove(key: String) {
        center.removePendingNotificationRequests(withIdentifiers: [key])
        armed = armed.filter { $0.key != key }
    }

    func removeAll() async {
        let routine = await center.pendingNotificationRequests().map(\.identifier).filter {
            $0.hasPrefix(HeadsUpPlanner.identifierPrefix)
        }
        center.removePendingNotificationRequests(withIdentifiers: armed.map(\.key) + routine)
        armed = []
    }

    // MARK: Reconcile

    /// Reconciles every armed reminder with a board built from the data that
    /// just arrived for its pair, with the reminder's own minutes and sound
    /// (`ReminderPlanner.reconcile`, docs/domain/leave-time.md "Reconcile"):
    /// a boat that has gone ends its reminder silently (its pending request is
    /// withdrawn); a cancellation, a skipped stop or a sailing gone from a
    /// timetable that verifies its date removes the alert and says why, with
    /// the next sailings; a revised deadline that has passed sounds the alert
    /// once, now; a fresh earlier estimate moves it earlier and says so once
    /// the OS accepted the new request; anything else (a delay, an estimate
    /// that went away, data that doesn't cover the date, the same data again)
    /// keeps it. A request the OS lost is submitted again unchanged. Returns
    /// what to tell the rider.
    func reconcile(store: SnapshotStore, now: Date, style: ClockStyle) async -> [ReminderNotice] {
        let snapshot = armed
        guard !snapshot.isEmpty else { return [] }
        var notices: [ReminderNotice] = []
        var keep: [ArmedReminder] = []
        let pending = Set(await center.pendingNotificationRequests().map(\.identifier))
        let allowed = Self.allows(await authorizationStatus())
        for r in snapshot {
            let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: now)
            let out = ReminderPlanner.reconcile(r, board: board, now: now, style: style)
            switch out.action {
            case .departed:
                // No "Leave now" for a boat that has gone (it may have left early).
                center.removePendingNotificationRequests(withIdentifiers: [r.key])
            case .remove:
                center.removePendingNotificationRequests(withIdentifiers: [r.key])
                let alternatives = zip(out.alternatives, out.text.alternatives).map {
                    ReminderNotice.Alternative(sailingId: $0, label: $1)
                }
                notices.append(
                    ReminderNotice(
                        id: r.key, message: out.text.message ?? "", from: r.from.id, to: r.to.id, alternatives: alternatives))
            case .fireNow:
                // Once, now, with the engine's words; the saved alert becomes now,
                // so the same data again keeps it.
                var fired = r
                fired.title = out.text.title ?? r.title
                fired.body = out.text.body ?? r.body
                fired.fireAt = out.fireAt ?? now
                if allowed, await schedule(fired, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)) == nil {
                    keep.append(fired)
                } else {
                    keep.append(r)  // tried again with the next data, while the boat is still there
                }
            case .moveEarlier:
                var moved = r
                moved.fireAt = out.fireAt ?? r.fireAt
                moved.title = out.text.title ?? r.title
                moved.body = out.text.body ?? r.body
                if allowed, await schedule(moved, trigger: Self.trigger(at: moved.fireAt, zone: r.timeZone)) == nil {
                    keep.append(moved)
                    // Said only after the OS accepted the new request.
                    notices.append(
                        ReminderNotice(
                            id: r.key, message: out.text.confirmation ?? "", detail: out.text.summary, symbol: .bell,
                            confirms: moved))
                } else {
                    keep.append(r)  // kept and listed; moved once the OS lets us
                }
            case .keep:
                // Re-submit, unchanged, a request the OS lost (a restore); never one in the past.
                if r.fireAt > now, !pending.contains(r.key), allowed {
                    _ = await schedule(r, trigger: Self.trigger(at: r.fireAt, zone: r.timeZone))
                }
                keep.append(r)
            }
        }
        // Merge: a reminder armed while this ran must not be erased.
        let seen = Set(snapshot.map(\.key))
        armed = keep + armed.filter { !seen.contains($0.key) }
        if !allowed, !keep.isEmpty {
            notices.append(
                ReminderNotice(
                    id: "permission", message: "Notifications are off for WhenBoat, so your leave alerts can't sound.",
                    action: .turnOnNotifications))
        }
        return notices
    }

    /// The board verifies the reminder's date (service or no service).
    static func covers(_ board: DepartureBoard, _ date: String) -> Bool { ReminderPlanner.verifies(board, date) }

    // MARK: Routine heads-up

    /// Replaces every pending routine heads-up with the current plan: quiet
    /// (no sound, passive delivery), commute days only, inside the windows, and
    /// never for a sailing that already has a one-off reminder.
    func rescheduleHeadsUps(settings: UserSettings, store: SnapshotStore, now: Date) async {
        let stale = await center.pendingNotificationRequests().map(\.identifier).filter {
            $0.hasPrefix(HeadsUpPlanner.identifierPrefix)
        }
        center.removePendingNotificationRequests(withIdentifiers: stale)
        guard settings.routineHeadsUp, let commute = settings.defaultCommute, Self.allows(await authorizationStatus()) else { return }
        let plans = HeadsUpPlanner.plan(
            commute: commute, now: now, deviceTimeZone: TimeZone.current.identifier, style: settings.clockStyle,
            armedKeys: Set(armed.map(\.key))
        ) { store.board(from: $0, to: $1, windowStart: $2, days: $3, now: $4) }
        for h in plans {
            let content = UNMutableNotificationContent()
            content.title = h.title
            content.body = h.body
            content.sound = nil
            content.interruptionLevel = .passive
            content.threadIdentifier = "heads-up"
            content.userInfo = ["sailingId": h.sailingId, "from": h.from, "to": h.to, "key": h.key]
            content.targetContentIdentifier = h.sailingId
            let request = UNNotificationRequest(
                identifier: h.identifier, content: content, trigger: Self.trigger(at: h.fireAt, zone: commute.timeZone))
            try? await center.add(request)
        }
    }
}
