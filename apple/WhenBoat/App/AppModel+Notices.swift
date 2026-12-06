import Foundation
import WhenBoatKit

// MARK: Notices

extension AppModel {
    /// ✕ on a reminder notice.
    func dismissNotice(_ n: ReminderNotice) {
        reminderNotices.removeAll { $0.id == n.id }
    }

    var armedKeys: Set<String> { Set(scheduler.armed.map(\.key)) }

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

    /// The banner and the list for the pair on screen.
    var advisories: AdvisorySelection { advisoryModel.selection }

    /// ✕ on an advisory: this device only. The list closes when nothing is left.
    func dismissAdvisory(_ item: AdvisoryItem) {
        advisoryModel.dismiss(item)
        if advisories.list.isEmpty, presentedSheet == .notices { presentedSheet = nil }
    }
}
