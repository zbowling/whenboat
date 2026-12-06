import Foundation
import UserNotifications
import WhenBoatKit

/// Something reconcile tells the rider: what changed and, after a
/// cancellation, the next sailings as one-tap reminder actions.
struct ReminderNotice: Identifiable, Hashable, Sendable {
    struct Alternative: Hashable, Sendable {
        var sailingId: String
        var label: String
    }
    enum Action: Hashable, Sendable { case none, turnOnNotifications }

    var id: String
    var message: String
    /// The pair the alternatives belong to.
    var from: String?
    var to: String?
    var alternatives: [Alternative] = []
    var action: Action = .none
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
    static let maxAlternatives = 2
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

    /// Re-plans every armed reminder against fresh data. A cancellation removes
    /// the alert and explains why, offering the next sailings; earlier
    /// estimates move it earlier (or fire it now if its deadline has passed);
    /// delays never move it later; a request the OS lost is re-armed; data
    /// that doesn't cover the date keeps it. Returns what to tell the rider.
    func reconcile(store: SnapshotStore, now: Date, style: ClockStyle) async -> [ReminderNotice] {
        let snapshot = armed
        guard !snapshot.isEmpty else { return [] }
        var notices: [ReminderNotice] = []
        var keep: [ArmedReminder] = []
        let pending = Set(await center.pendingNotificationRequests().map(\.identifier))
        let allowed = Self.allows(await authorizationStatus())
        for r in snapshot {
            if r.scheduledDeparture < now { continue }  // done
            guard let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: now),
                Self.covers(board, r.serviceDate)
            else { keep.append(r); continue }  // missing data ≠ cancellation
            let plan = ReminderPlanner.plan(
                board: board, sailingId: r.sailingId, now: now, accessMinutes: r.accessMinutes,
                marginMinutes: r.marginMinutes, sound: r.sound, style: style)
            switch plan.result {
            case .cancelled, .unknownSailing:
                center.removePendingNotificationRequests(withIdentifiers: [r.key])
                let alternatives = plan.result == .cancelled ? plan.alternatives : Self.laterOptions(board, r, now: now)
                notices.append(
                    Self.notice(
                        r, message: plan.text.message ?? "A sailing you set a reminder for was cancelled.", alternatives: alternatives,
                        board: board, style: style))
            case .tooLate:
                // A fresh earlier estimate pulled the deadline into the past: alert now.
                if r.fireAt > now, allowed,
                    await schedule(r, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)) == nil
                {
                    var moved = r
                    moved.fireAt = now
                    keep.append(moved)
                } else if pending.contains(r.key) || r.fireAt > now {
                    keep.append(r)
                }
            case .armed:
                guard let fire = plan.fireAt else { keep.append(r); continue }
                var target = r
                if fire < r.fireAt { target.fireAt = fire }  // earlier estimates move it earlier; delays never later
                // Re-arm when the instant moved or the OS lost the request (never in the past).
                let needsRequest = target.fireAt > now && (target.fireAt != r.fireAt || !pending.contains(r.key))
                if needsRequest, allowed,
                    await schedule(target, trigger: Self.trigger(at: target.fireAt, zone: r.timeZone)) == nil
                {
                    keep.append(target)
                } else {
                    keep.append(r)  // kept and listed; re-armed once the OS lets us
                }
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
    static func covers(_ board: DepartureBoard, _ date: String) -> Bool {
        guard let status = board.dates.first(where: { $0.date == date })?.status else { return false }
        return status == .service || status == .noService
    }

    /// Catchable sailings after a reminder's sailing that vanished from the timetable.
    static func laterOptions(_ board: DepartureBoard, _ r: ArmedReminder, now: Date) -> [String] {
        let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
        return Engine.catchable(board, now: now, plan: plan)
            .filter { $0.scheduled > r.scheduledDeparture }
            .prefix(maxAlternatives).map(\.sailing.id)
    }

    static func notice(
        _ r: ArmedReminder, message: String, alternatives: [String], board: DepartureBoard, style: ClockStyle
    )
        -> ReminderNotice
    {
        let options = alternatives.compactMap { id -> ReminderNotice.Alternative? in
            guard let s = board.sailings.first(where: { $0.id == id }), let dep = WBTime.parse(s.scheduledDeparture) else { return nil }
            return .init(sailingId: id, label: "Remind me for the \(WBTime.full(dep, board.timeZone, style)) ferry")
        }
        return ReminderNotice(id: r.key, message: message, from: r.from.id, to: r.to.id, alternatives: options)
    }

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
