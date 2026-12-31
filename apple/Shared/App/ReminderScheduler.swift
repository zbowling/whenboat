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

    nonisolated static let hornSound = UNNotificationSoundName("horn.caf")
    private let center = UNUserNotificationCenter.current()
    /// The leave alerts' requests (`ReminderQueue` keeps them in step).
    private let queue: any AlertQueue
    /// The saved reminders and their edit record, shared with every other
    /// scheduler on this store (each App Intent makes its own): a reconcile
    /// here sees a change made through Siri or Shortcuts meanwhile.
    private let reminders: SavedReminders

    /// `lockFile`: the App Group's lock for the saved reminders
    /// (`AppConfig.remindersLockFile`), shared with the widget extension.
    init(defaults: UserDefaults, lockFile: URL?) {
        reminders = SavedReminders(defaults: defaults, lockFile: lockFile)
        queue = SystemAlertQueue(shift: AppConfig.current.alertShift)
    }

    // MARK: Persistence (the source of truth for the bell markers)

    /// What is armed. Read only: every change goes through `reminders`, one
    /// locked read-modify-write each, so none puts back a list read before
    /// another writer's change.
    var armed: [ArmedReminder] { reminders.armed }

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

    /// Flow: docs/flows/reminder.md#arm-it-with-the-system
    func arm(
        plan: ReminderPlan, board: DepartureBoard, sailing: Sailing, access: Int, margin: Int, sound: ReminderSound, now: Date,
        fromPlace: Bool = false
    ) async -> Outcome {
        switch plan.result {
        case .tooLate: return .tooLate(plan.text.message ?? String(localized: "Time to leave now"))
        case .cancelled, .unknownSailing: return .cancelled(plan.text.message ?? String(localized: "This sailing is no longer available"))
        case .armed: break
        }
        guard let fireAt = plan.fireAt, fireAt > now else { return .tooLate(String(localized: "Time to leave now")) }
        guard await requestPermission() else { return .denied }

        let reminder = ArmedReminder(
            key: plan.key, region: board.region, sailingId: sailing.id, serviceDate: sailing.serviceDate, tripId: sailing.tripId,
            from: board.from, to: board.to, scheduledDeparture: WBTime.parse(sailing.scheduledDeparture)!, fireAt: fireAt,
            accessMinutes: access, marginMinutes: margin, sound: sound, timeZone: board.timeZone,
            title: plan.text.title, body: plan.text.body, leadMinutes: plan.leadMinutes, fromPlace: fromPlace ? true : nil)
        // Saved, then handed to the OS (`SavedReminders.arm`): a reconcile that
        // places a request for this key meanwhile places this one. A refused
        // request leaves the alert that was armed, armed.
        if let failure = await reminders.arm(reminder, in: queue, clock: AppConfig.current.clock) { return .failed(failure) }

        let settings = await center.notificationSettings()
        if sound == .horn, settings.soundSetting != .enabled {
            // A translation that puts an article before the time says `{time|art}`
            // (Spanish `para la 1:00`, `para las 5:00`): the engine fills it.
            let lang = EngineLanguage.current
            let time = WBTime.full(fireAt, board.timeZone, .device, lang: lang)
            return .armedSilently(
                L10n.fill(
                    lang, String(localized: "Alert set for \(time) — sounds are off for \(AppConfig.current.appName) in Settings"),
                    ["time": time])
            )
        }
        return .armed(confirmation: plan.text.confirmation ?? "")
    }

    /// Hands one reminder to the OS and confirms it is pending. Nil on
    /// success. The request it replaces (same key) stays until the OS has
    /// accepted this one (`ReminderQueue.schedule`).
    private func schedule(_ r: ArmedReminder, trigger: AlertTrigger) async -> String? {
        await ReminderQueue.schedule(r, trigger: trigger, in: queue)
    }

    /// The OS request for a leave alert. `shift`: `AppConfig.alertShift`, 0
    /// on the real clock.
    nonisolated static func request(_ r: ArmedReminder, trigger: AlertTrigger, shift: TimeInterval = 0) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = r.title ?? String(localized: "Time to leave for the ferry")
        content.body = r.body ?? ""
        content.sound = r.sound == .horn ? UNNotificationSound(named: hornSound) : nil
        content.interruptionLevel = .timeSensitive
        content.threadIdentifier = "leave-alerts"
        #if os(iOS) && !WOODSTOCK
        // The `On my way` action (`LeaveAlertCategory`, registered by the app). None for a trip from a saved place.
        if r.fromPlace != true { content.categoryIdentifier = "leave-alert" }
        #endif
        content.userInfo = userInfo(r)
        content.targetContentIdentifier = r.sailingId
        let t: UNNotificationTrigger =
            switch trigger {
            case .at(let instant, let zone): Self.trigger(at: instant.addingTimeInterval(shift), zone: zone)
            case .after(let seconds): UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            }
        return UNNotificationRequest(identifier: r.key, content: content, trigger: t)
    }

    /// What a leave alert's request carries: the sailing to open when it's
    /// tapped, and the reminder itself, so the alert can be judged when the OS
    /// hands it over even if nothing is armed under its key any more
    /// (`ReminderPlanner.delivered`).
    nonisolated static func userInfo(_ r: ArmedReminder) -> [String: Any] {
        var info: [String: Any] = ["sailingId": r.sailingId, "from": r.from.id, "to": r.to.id, "key": r.key]
        info[ArmedReminder.userInfoKey] = r.userInfoValue
        return info
    }

    /// A calendar trigger at the absolute instant: the components carry the
    /// terminal's calendar and zone, so a device zone change can't move it.
    nonisolated static func trigger(at instant: Date, zone: String) -> UNCalendarNotificationTrigger {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: zone) ?? .current
        let comps = cal.dateComponents([.calendar, .timeZone, .year, .month, .day, .hour, .minute, .second], from: instant)
        return UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
    }

    func remove(key: String) {
        center.removePendingNotificationRequests(withIdentifiers: [key])
        reminders.remove([key])
    }

    func removeAll() async {
        let routine = await center.pendingNotificationRequests().map(\.identifier).filter {
            $0.hasPrefix(HeadsUpPlanner.identifierPrefix)
        }
        let keys = armed.map(\.key)
        center.removePendingNotificationRequests(withIdentifiers: keys + routine)
        reminders.remove(keys)
    }

    // MARK: Reconcile

    /// A reminder a new timetable re-keyed (a renamed trip): the reminder as
    /// it was saved, under its old key, and its sailing's new ids. What states
    /// it follows the ids only (`ReminderPlanner.followRekey`), never the
    /// alert the same data then moved or sounded.
    struct Rekeyed: Hashable, Sendable {
        var saved: ArmedReminder
        var rekey: ReminderRekey
        var old: String { saved.key }
        /// The saved reminder under its new ids: same alert, minutes and sound.
        var reminder: ArmedReminder { saved.rekeyed(rekey) }
    }

    /// What reconciling the armed reminders found: what to tell the rider, and
    /// each reminder a new timetable re-keyed, so a confirmation or Live
    /// Activity can follow it.
    struct Reconciled {
        var notices: [ReminderNotice] = []
        var rekeyed: [Rekeyed] = []
    }

    /// Reconciles every armed reminder with a board built from the data that
    /// just arrived for its pair, with the reminder's own minutes and sound
    /// (`ReminderPlanner.reconcile`, docs/domain/leave-time.md "Reconcile"):
    /// a renamed trip is followed silently (its OS request moves to the new
    /// key, the same alert at the same instant); a boat that has gone ends its
    /// reminder silently (its pending request is withdrawn); a cancellation, a
    /// skipped stop or a sailing gone from a timetable that verifies its date
    /// removes the alert and says why, with the next sailings; a revised
    /// deadline that has passed sounds the alert once, now; a fresh earlier
    /// estimate moves it earlier and says so once the OS accepted the new
    /// request; anything else (a delay, an estimate that went away, data that
    /// doesn't cover the date, the same data again) keeps it. A request the OS
    /// lost is submitted again unchanged. A reminder the rider armed, edited
    /// or removed while this awaited the OS, here or through any other writer
    /// of the same store (an App Intent's scheduler), stays as the rider left
    /// it, in the saved list and in the OS queue (`ReminderPlanner.merge`,
    /// `SavedReminders`).
    /// Flow: docs/flows/reminder.md#reconcile-with-new-data
    func reconcile(store: SnapshotStore, now: Date, style: ClockStyle) async -> Reconciled {
        // The edit version and the list in one locked read.
        let (start, snapshot) = reminders.snapshot()
        guard !snapshot.isEmpty else { return Reconciled() }
        var pass = Pass(start: start)
        let pending = Set(await center.pendingNotificationRequests().map(\.identifier))
        let allowed = Self.allows(await authorizationStatus())
        let labels = AppConfig.current.terminalLabels
        for saved in snapshot {
            // Changed by the rider while this awaited the OS: theirs stands.
            guard !reminders.changed(since: start).contains(saved.key) else { continue }
            // Its terminals as the timetable names them now: one armed before a
            // rename is found on the new pair's board and re-keyed there.
            // Its words name the terminals as the app shows them (Woodstock's dock labels), as when it was armed.
            let out = ReminderPlanner.reconcile(
                saved, following: store.terminals, named: labels, now: now, style: style, lang: EngineLanguage.current
            ) {
                store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: ReminderPlanner.alternativeDays, now: now)
            }
            await carryOut(out, for: saved, pass: &pass, now: now, lost: !pending.contains(saved.key), allowed: allowed)
            if allowed { await reword(saved.key, store: store, pass: &pass, now: now, style: style) }
        }
        // The rider's changes since the snapshot win, and a reminder armed
        // while this ran is kept; reconcile's outcome applies to the rest.
        // A request placed for a reminder no longer armed goes, under the
        // store's lock with the merge (a re-arm can't fall between the two),
        // and one the rider changed meanwhile is theirs again in the OS queue.
        let merged = reminders.finishReconcile(
            snapshot: snapshot, outcome: pass.outcome, touched: pass.touched, since: start, withdraw: { queue.remove($0) })
        // Each as saved when it goes, and none another writer changed after the merge: Siri
        // re-arming one while an earlier request awaits the OS places its own. One changed
        // while its request awaited the OS is placed again as saved (`SavedReminders.settle`).
        if allowed {
            await reminders.resubmit(
                merged, clock: AppConfig.current.clock, withdraw: { self.queue.remove($0) },
                place: { r in _ = await self.schedule(r, trigger: .at(r.fireAt, zone: r.timeZone)) })
        }
        if !allowed, !pass.outcome.isEmpty {
            pass.found.notices.append(
                ReminderNotice(
                    id: "permission",
                    message: String(localized: "Notifications are off for \(AppConfig.current.appName), so your leave alerts can't sound."),
                    action: .turnOnNotifications))
        }
        return pass.found
    }

    /// One reconcile's bookkeeping: what it tells the rider, what it keeps
    /// for each saved key (absent once ended or removed), and the keys whose
    /// OS requests it placed or withdrew (`ReminderPlanner.merge`).
    private struct Pass {
        /// The store's edit version this reconcile started from.
        var start: Int
        var found = Reconciled()
        var outcome: [String: ArmedReminder] = [:]
        var touched: Set<String> = []
    }

    private func withdraw(_ keys: [String], _ pass: inout Pass) {
        center.removePendingNotificationRequests(withIdentifiers: keys)
        pass.touched.formUnion(keys)
    }

    private func place(_ r: ArmedReminder, _ trigger: AlertTrigger, _ pass: inout Pass) async -> Bool {
        pass.touched.insert(r.key)
        return await schedule(r, trigger: trigger) == nil
    }

    /// Carries out reconcile's action for one saved reminder. `lost`: the OS
    /// held no request under its key when this began.
    private func carryOut(
        _ out: ReminderReconcile, for saved: ArmedReminder, pass: inout Pass, now: Date, lost: Bool, allowed: Bool
    ) async {
        // The same sailing under a new trip id: the rules run on it, under its new key.
        let r = out.rekey.map(saved.rekeyed) ?? saved
        let rekeyed = r.key != saved.key
        /// Kept under the new key once the OS holds its request; the old
        /// request goes then, so the alert is never doubled or lost.
        func moved(_ kept: ArmedReminder) {
            if let rekey = out.rekey, rekeyed {
                withdraw([saved.key], &pass)
                pass.found.rekeyed.append(Rekeyed(saved: saved, rekey: rekey))
            }
            pass.outcome[saved.key] = kept
        }
        switch out.action {
        case .departed:
            // No "Leave now" for a boat that has gone (it may have left early).
            withdraw([saved.key, r.key], &pass)
        case .remove:
            withdraw([saved.key, r.key], &pass)
            pass.found.notices.append(Self.removal(r, out.alternatives, out.text))
        case .fireNow:
            // Once, now, with the engine's words; the saved alert becomes now,
            // so the same data again keeps it.
            var fired = r
            fired.title = out.text.title ?? r.title
            fired.body = out.text.body ?? r.body
            fired.fireAt = out.fireAt ?? now
            // Saved first: the OS hands it back within a second (`deliver`
            // looks it up by its key, which a re-key just changed).
            // One locked write, and not over the rider's change since this began.
            if rekeyed, !reminders.rekey(saved.key, to: fired, record: false, unlessChangedSince: pass.start) {
                pass.outcome[saved.key] = saved  // theirs stands (`merge`); followed with the next data
                return
            }
            if allowed, await place(fired, .after(1), &pass) {
                moved(fired)
            } else {
                if rekeyed { reminders.rekey(fired.key, to: saved, record: false, unlessChangedSince: pass.start) }
                pass.outcome[saved.key] = saved  // tried again with the next data, while the boat is still there
            }
        case .moveEarlier:
            var earlier = r
            earlier.fireAt = out.fireAt ?? r.fireAt
            earlier.title = out.text.title ?? r.title
            earlier.body = out.text.body ?? r.body
            if allowed, await place(earlier, .at(earlier.fireAt, zone: r.timeZone), &pass) {
                moved(earlier)
                // Said only after the OS accepted the new request.
                pass.found.notices.append(
                    ReminderNotice(
                        id: earlier.key, message: out.text.confirmation ?? "", detail: out.text.summary, symbol: .bell,
                        confirms: earlier))
            } else {
                pass.outcome[saved.key] = saved  // kept and listed; moved once the OS lets us
            }
        case .keep:
            if rekeyed, r.fireAt > now {
                // The identical request under the new key, at the same instant.
                if allowed, await place(r, .at(r.fireAt, zone: r.timeZone), &pass) {
                    moved(r)
                } else {
                    pass.outcome[saved.key] = saved  // followed once the OS lets us
                }
            } else if let rekey = out.rekey, rekeyed {
                // Sounded, or due this instant: nothing to move. A request
                // the OS hands over under the old key carries the reminder,
                // so `deliver` still judges it.
                pass.found.rekeyed.append(Rekeyed(saved: saved, rekey: rekey))
                pass.outcome[saved.key] = r
            } else {
                // Re-submit, unchanged, a request the OS lost (a restore); never one in the past.
                if r.fireAt > now, lost, allowed {
                    _ = await place(r, .at(r.fireAt, zone: r.timeZone), &pass)
                }
                pass.outcome[saved.key] = r
            }
        }
    }

    /// Gives the alert waiting in the OS the words its boat needs now: `This
    /// boat may not run.` when the operator's alert says it is suspended, and
    /// without it when service is back (`ReminderPlanner.reworded`).
    /// Flow: docs/flows/suspensions.md#say-it-in-the-reminder
    private func reword(_ key: String, store: SnapshotStore, pass: inout Pass, now: Date, style: ClockStyle) async {
        guard let r = pass.outcome[key], r.fireAt > now else { return }
        let labels = AppConfig.current.terminalLabels
        let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: now)?.named(labels)
        guard var new = ReminderPlanner.reworded(r.named(labels), board: board, style: style, lang: EngineLanguage.current) else { return }
        (new.from, new.to) = (r.from, r.to)
        if await place(new, .at(new.fireAt, zone: new.timeZone), &pass) { pass.outcome[key] = new }
    }

    /// Reconcile's removal: its message, with the next sailings as one-tap reminders.
    private static func removal(_ r: ArmedReminder, _ ids: [String], _ text: ReminderReconcile.Text) -> ReminderNotice {
        let alternatives = zip(ids, text.alternatives).map { ReminderNotice.Alternative(sailingId: $0, label: $1) }
        return ReminderNotice(id: r.key, message: text.message ?? "", from: r.from.id, to: r.to.id, alternatives: alternatives)
    }

    // MARK: Delivery

    /// What to do with an alert the OS hands to the app while it is in the
    /// foreground (docs/domain/leave-time.md "Delivery").
    enum Delivery: Equatable {
        /// Present it as the OS would; a renamed trip re-keyed its reminder.
        case present(Rekeyed?)
        /// Present nothing: the boat has gone, and the reminder has ended.
        case drop
        /// Present nothing, and tell the rider this instead (removed, with alternatives).
        case replace(ReminderNotice)
    }

    /// Runs `ReminderPlanner.deliver` at the delivery instant, with the newest
    /// board for the reminder's pair: a boat that has gone gets nothing
    /// (never `Leave now`, however late the OS was) and its reminder ends; a
    /// cancelled, skipped or gone sailing gets reconcile's removal instead of
    /// the alert; anything else is shown. The reminder is the one armed under
    /// the alert's identifier, else the one its request carries (`carried`:
    /// a rename re-keyed it the second its alert was due). A routine heads-up
    /// is presented unchanged, and so is a leave alert with no reminder to
    /// judge (a request from an older build), as before delivery was judged.
    /// Flow: docs/flows/reminder.md#check-again-when-its-due
    func deliver(key: String, carried: ArmedReminder?, store: SnapshotStore, now: Date, style: ClockStyle) -> Delivery {
        if key.hasPrefix(HeadsUpPlanner.identifierPrefix) { return .present(nil) }
        guard let saved = ReminderPlanner.delivered(key, armed: armed, carried: carried) else { return .present(nil) }
        let labels = AppConfig.current.terminalLabels
        // Its words name the terminals as the app shows them (Woodstock's dock
        // labels), as when it was armed, with a board for the pair or without one.
        let out = ReminderPlanner.deliver(
            saved, following: store.terminals, named: labels, now: now, style: style, lang: EngineLanguage.current
        ) {
            store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: ReminderPlanner.alternativeDays, now: now)
        }
        let r = out.rekey.map(saved.rekeyed) ?? saved
        switch out.action {
        case .show:
            // It sounds now; a renamed trip keeps the reminder under its new key.
            guard let rekey = out.rekey else { return .present(nil) }
            // One locked read-modify-write: an App Intent's change between a
            // read and a write here would be lost.
            reminders.rekey(saved.key, to: r, record: true)
            return .present(Rekeyed(saved: saved, rekey: rekey))
        case .drop:
            center.removePendingNotificationRequests(withIdentifiers: [saved.key, r.key])
            reminders.remove([saved.key, r.key])
            return .drop
        case .remove:
            center.removePendingNotificationRequests(withIdentifiers: [saved.key, r.key])
            reminders.remove([saved.key, r.key])
            return .replace(Self.removal(r, out.alternatives, out.text))
        }
    }

    /// The board verifies the reminder's date (service or no service).
    static func covers(_ board: DepartureBoard, _ date: String) -> Bool { ReminderPlanner.verifies(board, date) }

    // MARK: Routine heads-up

    /// The routine heads-up is retired with the commute windows it needed
    /// (docs/domain/commute-model.md section 8): every pending request of an
    /// earlier build is removed, and none is planned. The stored flag stays,
    /// unused, for one release. One-off leave alerts are unchanged.
    func rescheduleHeadsUps(settings: UserSettings, store: SnapshotStore, now: Date) async {
        let stale = await center.pendingNotificationRequests().map(\.identifier).filter {
            $0.hasPrefix(HeadsUpPlanner.identifierPrefix)
        }
        center.removePendingNotificationRequests(withIdentifiers: stale)
    }
}

/// The OS queue of leave alerts: `UNUserNotificationCenter`, with each
/// reminder's request built by `ReminderScheduler.request`.
struct SystemAlertQueue: AlertQueue {
    /// `AppConfig.alertShift`: a pinned clock's alerts on the real clock; 0 otherwise.
    var shift: TimeInterval = 0

    func add(_ reminder: ArmedReminder, trigger: AlertTrigger) async throws {
        try await UNUserNotificationCenter.current().add(ReminderScheduler.request(reminder, trigger: trigger, shift: shift))
    }

    func remove(_ identifiers: [String]) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: identifiers)
    }

    func pending() async -> Set<String> {
        Set(await UNUserNotificationCenter.current().pendingNotificationRequests().map(\.identifier))
    }
}
