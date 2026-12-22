import Foundation
import UserNotifications
import WhenBoatKit

#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

// MARK: Notices

extension AppModel {
    /// ✕ on a reminder notice.
    func dismissNotice(_ n: ReminderNotice) {
        reminderNotices.removeAll { $0.id == n.id }
    }

    /// The saved settings with each terminal id as the timetable names it now
    /// (`UserSettings.following`: a terminal renamed since a commute was
    /// saved). For reading only; the commute editor saves the new ids when
    /// the rider saves.
    var followedSettings: UserSettings { settings.following(store.terminals) }

    /// A pair as the timetable names it now: a tapped alert armed before a
    /// terminal was renamed still carries the old ids, which no commute
    /// direction (read through the same catalog) would match.
    func followedPair(_ from: String, _ to: String) -> (from: String, to: String) {
        let asked = UserSettings.Route(from: from, to: to).following(store.terminals)
        return (asked.from, asked.to)
    }

    var armedKeys: Set<String> { Set(armedReminders.map(\.key)) }

    /// When each armed alert sounds, by its key: the rows say `Reminder set
    /// for 4:50 PM` with the alert's own time (`ClockState.rows`).
    var armedAlerts: [String: Date] { Dictionary(armedReminders.map { ($0.key, $0.fireAt) }, uniquingKeysWith: { first, _ in first }) }

    /// A tapped alert or Live Activity: that sailing in the timetable. Its
    /// pair is a pick (commute-model.md "A manual pick": a notification for
    /// a sailing is an explicit open of a pair), so it stays on screen after
    /// the app goes to the background, and the widgets follow it.
    func openSailing(_ id: String, from: String?, to: String?) {
        if let from, let to { browse(from: from, to: to) }
        holdBoat(id)
        focusedSailingId = id
        presentedSheet = .timetable
    }

    /// `Boat horn set for 5:00 PM` under the panel once the OS accepted the
    /// request. It ends with the alert it confirms (removed, re-armed,
    /// sounded early, gone).
    func showArmedConfirmation(_ text: String, key: String) {
        reminderToast = ReminderNotice(id: "armed", message: text, symbol: .bell, confirms: scheduler.armed.first { $0.key == key })
    }

    /// A confirmation (`Boat horn set for 4:57 PM`) is shown only while the
    /// alert it states is armed as stated and its boat hasn't gone
    /// (`ReminderPlanner.confirmationHolds`): removing or re-arming the
    /// reminder, its end (rule 1) or Reset take it away. Returns when the
    /// first one left ends.
    func endStaleConfirmations() -> Date? {
        let confirming = ([reminderToast].compactMap { $0 } + reminderNotices).compactMap(\.confirms)
        guard !confirming.isEmpty else { return nil }
        let armed = scheduler.armed
        var stale = Set<ArmedReminder>()
        var end: Date?
        for c in confirming {
            let board = store.board(from: c.from.id, to: c.to.id, windowStart: c.serviceDate, days: 2, now: now)
            guard ReminderPlanner.confirmationHolds(c, armed: armed, board: board, now: now) else {
                stale.insert(c)
                continue
            }
            let gone = ReminderPlanner.departure(c, board: board, now: now)
            end = min(end ?? gone, gone)
        }
        let isStale = { (n: ReminderNotice) in n.confirms.map(stale.contains) ?? false }
        if let t = reminderToast, isStale(t) { reminderToast = nil }
        if reminderNotices.contains(where: isStale) { reminderNotices.removeAll(where: isStale) }
        return end
    }

    /// Asks in context when undecided; otherwise opens the system settings.
    func turnOnNotifications() async {
        if await scheduler.authorizationStatus() == .notDetermined {
            _ = await scheduler.requestPermission()
            await reconcileReminders()
            return
        }
        #if os(iOS)
        if let u = URL(string: UIApplication.openNotificationSettingsURLString) { await UIApplication.shared.open(u) }
        #elseif os(macOS)
        if let u = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension") { NSWorkspace.shared.open(u) }
        #endif
    }

    /// An alert the OS delivers while WhenBoat is in front
    /// (docs/domain/leave-time.md "Delivery"): shown only while its boat is
    /// still there. A boat that has gone gets nothing, however late the OS
    /// was, and a cancelled or gone sailing gets its removal notice instead.
    /// `carried` is the reminder the request carries (`ReminderScheduler.userInfo`).
    func presentation(identifier: String, carried: ArmedReminder?) async -> UNNotificationPresentationOptions {
        var now = config.clock.now()
        #if DEBUG
        // A late delivery, for the simulator acceptance test (`-WBDemoDeliverAt`).
        if config.demo, let late = Diagnostics.deliveryInstant { now = late }
        #endif
        switch scheduler.deliver(key: identifier, carried: carried, store: store, now: now, style: settings.clockStyle) {
        case .present(let rekeyed):
            if let rekeyed { await followRekeys([rekeyed]) }
            recompute()
            return [.banner, .sound, .list]
        case .drop:
            await reconcileReminders()
            return []
        case .replace(let notice):
            reminderNotices = [notice] + reminderNotices.filter { $0.id != notice.id }
            await reconcileReminders()
            return []
        }
    }

    /// A reminder re-keyed to its trip's new id (a new timetable renamed it):
    /// a confirmation or notice that states it now states the new key, so
    /// nothing on screen changes. Only the ids follow
    /// (`ReminderPlanner.followRekey`): a confirmation whose alert the same
    /// data moved earlier or sounded then ends at the next recompute, as
    /// without a rename.
    func followRekey(_ k: ReminderScheduler.Rekeyed) {
        func follow(_ n: inout ReminderNotice) {
            guard let confirmed = n.confirms, confirmed.key == k.old else { return }
            n.confirms = ReminderPlanner.followRekey(confirmed, from: k.old, to: k.rekey)
            if n.id == k.old { n.id = k.rekey.key }
        }
        if var t = reminderToast {
            follow(&t)
            reminderToast = t
        }
        for i in reminderNotices.indices { follow(&reminderNotices[i]) }
    }

    /// The banner and the list for the pair on screen.
    var advisories: AdvisorySelection { advisoryModel.selection }

    /// ✕ on an advisory: this device only. The list closes when nothing is left.
    func dismissAdvisory(_ item: AdvisoryItem) {
        advisoryModel.dismiss(item)
        if advisories.list.isEmpty, presentedSheet == .notices { presentedSheet = nil }
    }
}
