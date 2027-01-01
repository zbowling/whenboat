// Arms, removes and follows the leave alerts, shows what became of them, and picks
// the moment to ask for a rating (docs/flows/reminder.md, docs/flows/store-review.md).

import Foundation
import UserNotifications
import WhenBoatKit

#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

// MARK: Leave alerts

extension AppModel {
    func reconcileReminders() async {
        let result = await scheduler.reconcile(store: store, now: config.clock.now(), style: settings.clockStyle)
        let found = result.notices
        remindersDeliverable = !found.contains { $0.action == .turnOnNotifications }
        // A renamed trip is the same reminder: what states it follows it silently.
        await followRekeys(result.rekeyed)
        // Newest first; one notice per reminder (or per problem).
        let ids = Set(found.map(\.id))
        reminderNotices = found + reminderNotices.filter { !ids.contains($0.id) && $0.action == .none }
        await post(found)
        await scheduler.removeRetiredHeadsUps()
        // The same data moves, ends or cancels the Lock Screen activities, and can change whose alert's countdown
        // shows: a boat has left, or one more than 8 hours away has come within reach.
        #if os(iOS)
        await reconcileLiveActivities()
        #endif
        await showDueLiveActivities()
        recompute()
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
    }

    func armReminder(sailingId: String, access: Int, margin: Int, sound: ReminderSound) async -> ReminderScheduler.Outcome {
        guard let s = state else { return .failed(Voice.sentences(lang).sailingGone) }
        let now = config.clock.now()
        guard let sailing = s.board.sailings.first(where: { $0.id == sailingId }) else {
            // The timetable dropped the boat as the rider pressed: the sheet's own words.
            let boat = SeenSailing(sailingId: sailingId, serviceDate: SailingAddress(sailingId: sailingId)?.serviceDate)
            return .failed(ReminderPlanner.unlisted(boat, board: s.board, now: now, plan: s.plan, lang: s.lang).message)
        }
        // Its words name the terminals as the sheet's rows do (Woodstock's dock labels); the board as built is what is kept.
        let plan = ReminderPlanner.plan(
            board: s.board.named(config.terminalLabels), sailingId: sailingId, now: now, accessMinutes: access, marginMinutes: margin,
            sound: sound, style: settings.clockStyle, lang: s.lang)
        let outcome = await scheduler.arm(
            plan: plan, board: s.board, sailing: sailing, access: access, margin: margin, sound: sound, now: now,
            fromPlace: leavesFromPlace)
        if case .armed(let text) = outcome { showArmedConfirmation(text, key: plan.key) }
        if case .armed = outcome { remindersDeliverable = true }
        switch outcome {
        case .armed, .armedSilently:
            // An alert the rider sets is a look that counts as a pick (memory only), then the Lock Screen.
            alertSetForTrip(s)
            used(.reminders)
            await showLiveActivity(alertSet: plan.key)
        default: break
        }
        recompute()
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
        return outcome
    }

    func removeReminder(key: String) {
        let sailingId = scheduler.armed.first { $0.key == key }?.sailingId
        scheduler.remove(key: key)
        recompute()
        Task {
            // That boat's countdown goes with its alert, whichever started it, also one that moved on to it
            // after a next-boat switch; a trip the rider started goes on (as on Android).
            await endLiveActivities(withAlert: key, sailingId: sailingId)
            await showDueLiveActivities()
            #if DEBUG
            await Diagnostics.dumpPendingNotifications()
            #endif
        }
    }
}

// MARK: Notices

extension AppModel {
    /// ✕ on a reminder notice.
    func dismissNotice(_ n: ReminderNotice) {
        reminderNotices.removeAll { $0.id == n.id }
    }

    /// Kept for the next launch: the app may be ended before the rider sees what a background refresh found.
    /// A removal that no longer shows here goes from Notification Center too.
    func saveNotices(was old: [ReminderNotice]) {
        guard reminderNotices != old else { return }
        SavedNotices(defaults: defaults).save(reminderNotices)
        let shown = Set(reminderNotices.map(\.id))
        scheduler.withdraw(old.filter { $0.isRemoval && !shown.contains($0.id) }, now: now)
    }

    /// With the app closed, a removal is said outside it too. The Mac learns of one only while the app is open.
    func post(_ found: [ReminderNotice]) async {
        #if os(iOS)
        guard UIApplication.shared.applicationState == .background else { return }
        for n in found where n.isRemoval { await scheduler.post(n) }
        #endif
    }

    /// A pair as the timetable names it now: a tapped alert armed before a
    /// terminal was renamed still carries the old ids, which the timetable
    /// no longer lists.
    func followedPair(_ from: String, _ to: String) -> (from: String, to: String) {
        let asked = UserSettings.Route(from: from, to: to).following(store.terminals)
        return (asked.from, asked.to)
    }

    /// Whether the timetable on this device has boats for a pair, by today's ids.
    func serves(from: String, to: String) -> Bool {
        let (from, to) = followedPair(from, to)
        return tripScene()?.serves(TripPair(from: from, to: to)) == true
    }

    /// A pair the rider chose (the picker, a widget's link, Woodstock's switch): a pick. False, with nothing
    /// changed, for a pair the timetable doesn't serve. While On my way runs its trip stays, and another pair only
    /// shows for a moment.
    @discardableResult
    func browse(from: String, to: String) -> Bool {
        guard serves(from: from, to: to) else { return false }
        let (from, to) = followedPair(from, to)
        if let trip = heldTrip {
            if followedPair(trip.from, trip.to) == (from, to) { returnToTrip() } else { show(from: from, to: to) }
            return true
        }
        // Woodstock remembers the tap as its direction too (`FixedPair.choosing`), for a rider with no memory yet.
        if let pair = config.fixedPair, let way = pair.way(from: from, to: to) { settings = pair.choosing(way, in: settings) }
        pickTrip(TripPair(from: from, to: to))
        return true
    }

    /// The alerts that have yet to sound: the ones shown as set (the rows'
    /// bells, `Reminder set`, the sheet, Settings).
    var waitingReminders: [ArmedReminder] { ReminderPlanner.waiting(armedReminders, now: now) }

    var armedKeys: Set<String> { Set(waitingReminders.map(\.key)) }

    /// When each alert still to come sounds, by its key: the rows say `Reminder
    /// set for 4:50 PM` with the alert's own time (`ClockState.rows`).
    var armedAlerts: [String: Date] { Dictionary(waitingReminders.map { ($0.key, $0.fireAt) }, uniquingKeysWith: { first, _ in first }) }

    /// A tapped alert or Live Activity: that sailing in the timetable. Its
    /// pair is a pick (commute-model.md "A manual pick": a notification for
    /// a sailing is an explicit open of a pair), so it stays on screen after
    /// the app goes to the background, and the widgets follow it. A pair the
    /// timetable no longer serves opens nothing.
    func openSailing(_ id: String, from: String?, to: String?) {
        if let from, let to, !browse(from: from, to: to) { return }
        holdBoat(id)
        // The sheet first: a timetable that opens starts with no boat marked.
        presentedSheet = .timetable
        focusedSailingId = id
    }

    /// A tap on an alert in Settings: its boat's reminder sheet, with the boat's trip behind it. On the Mac the
    /// sheet is the main window's.
    func openAlert(_ alert: ArmedReminder) {
        show(from: alert.from.id, to: alert.to.id)
        presentedSheet = .reminder(sailingId: alert.sailingId)
        #if os(macOS)
        MenuBarContextMenu.shared.showMain()
        #endif
    }

    /// `Boat horn set for 5:00 PM` under the panel once the OS accepted the
    /// request. It ends with the alert it confirms (removed, re-armed,
    /// sounded, gone).
    func showArmedConfirmation(_ text: String, key: String) {
        let alert = scheduler.armed.first { $0.key == key }
        reminderToast = ReminderNotice(id: "armed", message: text, confirms: alert)
        if let alert { reviewAlertSet(alert) }
    }

    /// A confirmation (`Boat horn set for 4:57 PM`) is shown only while the
    /// alert it states is armed as stated and has yet to sound, and its boat
    /// hasn't gone (`ReminderPlanner.confirmationHolds`): removing or re-arming
    /// the reminder, its end (rule 1) or Reset take it away too. A removal goes
    /// once its boat has an alert again, and by itself at the latest with its
    /// boat's day (`ReminderNotice.removalEnd`). Returns when the first one left
    /// may end.
    func endStaleConfirmations() -> Date? {
        guard reminderToast != nil || !reminderNotices.isEmpty else { return nil }
        let confirming = ([reminderToast].compactMap { $0 } + reminderNotices).compactMap(\.confirms)
        let armed = scheduler.armed
        var stale = Set<ArmedReminder>()
        var end: Date?
        for c in confirming {
            let board = store.board(from: c.from.id, to: c.to.id, windowStart: c.serviceDate, days: 2, now: now)
            guard ReminderPlanner.confirmationHolds(c, armed: armed, board: board, now: now) else {
                stale.insert(c)
                continue
            }
            let ends = ReminderPlanner.confirmationEnd(c, board: board, now: now)
            end = min(end ?? ends, ends)
        }
        var over = Set<String>()
        for n in reminderNotices where n.isRemoval {
            if !armed.contains(where: { $0.key == n.id }), let next = n.removalEnd(store: store, now: now) {
                end = min(end ?? next, next)
            } else {
                over.insert(n.id)
            }
        }
        let isStale = { (n: ReminderNotice) in n.confirms.map(stale.contains) ?? over.contains(n.id) }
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
        reminderToast?.follow(k.rekey, from: k.old)
        var notices = reminderNotices
        for i in notices.indices { notices[i].follow(k.rekey, from: k.old) }
        reminderNotices = notices
    }

    /// The banner and the list for the pair on screen.
    var advisories: AdvisorySelection { advisoryModel.selection }

    /// ✕ on an advisory: this device only. The list closes when nothing is left.
    func dismissAdvisory(_ item: AdvisoryItem) {
        advisoryModel.dismiss(item)
        if advisories.list.isEmpty, presentedSheet == .notices { presentedSheet = nil }
    }
}

// MARK: Asking for a rating (docs/flows/store-review.md)

extension AppModel {
    private var reviews: ReviewStore { ReviewStore(defaults: defaults) }

    /// The answer came into view, or went out of it. An alert's moment ends
    /// with the visit; a caught boat's waits for the rider to come back.
    /// Flow: docs/flows/store-review.md#count-the-days
    func reviewSeen(_ visible: Bool) {
        guard !config.demo else { return }
        guard visible else {
            if case .alertSet = reviewMoment { reviewMoment = nil }
            return
        }
        let now = config.clock.now()
        let day = WBTime.localDate(now, state?.board.timeZone ?? TimeZone.current.identifier)
        reviews.update { $0.opened(now: now, day: day, setUpAt: tripDevice.setup.askedAt) }
    }

    /// The rider set a leave alert. One set in the Mac's menu-bar window counts, but never leads to an ask there.
    /// Flow: docs/flows/store-review.md#notice-a-good-moment
    private func reviewAlertSet(_ alert: ArmedReminder) {
        guard !config.demo else { return }
        reviews.update { $0.alerts += 1 }
        if presentedSheet != nil { reviewMoment = .alertSet(leaveBy: alert.leaveBy) }
    }

    #if os(iOS) && !WOODSTOCK
    /// On my way's trip after an evaluation: the rider reached the terminal, or the trip ended.
    /// Flow: docs/flows/store-review.md#notice-a-good-moment
    func reviewTrip(_ result: LiveResult) {
        guard !config.demo else { return }
        if result.status == .show, result.follow.trip?.stopped == .arrived, let departure = result.content?.face.departure {
            reviewMoment = .caughtBoat(departure: departure)
        } else if result.status == .end {
            reviewTripEnded()
        }
    }

    /// A trip that ends before its boat leaves (`Stop`, a cancelled sailing) caught nothing.
    func reviewTripEnded() {
        if case .caughtBoat(let departure) = reviewMoment, departure > config.clock.now() { reviewMoment = nil }
    }
    #endif

    /// Whether the answer is on screen with nothing over it, nothing wrong
    /// and nothing to hurry for, and the moment may ask.
    /// Flow: docs/flows/store-review.md#wait-for-a-calm-screen
    var reviewReady: Bool {
        guard let moment = reviewMoment, visibleSurfaces.contains(Self.sceneSurface), mainTab == .next else { return false }
        guard presentedSheet == nil, setupStage == .none, migrationNote == nil, customTimeAsk == .none else { return false }
        guard sharingAsk == .none, welcomeStep == nil, welcomeNews == nil else { return false }
        guard reminderNotices.isEmpty, advisories.banner == nil, notice == nil, lockScreenTrips.isEmpty else { return false }
        return ReviewAsk.isDue(reviews.load(), moment: moment, now: now, version: config.appVersion, settings: AppContent.settings)
    }

    /// Takes the moment, if it may still ask, and records the ask before the
    /// system is told, so a crash or a second window never asks again.
    /// Flow: docs/flows/store-review.md#ask-once
    func takeReviewAsk() -> Bool {
        let now = config.clock.now()
        guard reviewReady, let moment = reviewMoment else { return false }
        reviewMoment = nil
        guard ReviewAsk.isDue(reviews.load(), moment: moment, now: now, version: config.appVersion, settings: AppContent.settings)
        else { return false }
        reviews.update { $0.asked(now: now, version: config.appVersion) }
        return true
    }

    /// Reset: the counts go with everything else this device stored.
    func resetReview() {
        reviews.reset()
        reviewMoment = nil
    }
}
