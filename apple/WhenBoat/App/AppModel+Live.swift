import ActivityKit
import Foundation
import UserNotifications
import WhenBoatKit

// The Live Activity (docs/domain/live-activity.md), iOS only: the app model's
// side of `LiveActivities` (Shared/App). WhenBoat, and Woodstock's next shuttle
// (decision 13a, countdown only), which is off while
// `LiveFeatures.woodstockCountdown` is false. Every update is made here on the phone:
// no push. On my way and a trip's location are WhenBoat's `LiveTripController`.

extension AppModel {
    /// Whether "Show on Lock Screen" can be offered for a boat leaving then.
    func canShowOnLockScreen(departure: Date) -> Bool {
        #if os(iOS)
        LiveActivities.canShow(departure: departure, now: config.clock.now())
        #else
        false
        #endif
    }

    /// "Show on Lock Screen" from the reminder sheet (or Woodstock's main
    /// screen): the activity without a leave alert.
    @discardableResult
    func showOnLockScreen(sailingId: String, access: Int, margin: Int) async -> Bool {
        guard let s = state, let key = lockScreenKey(sailingId) else { return false }
        let shown = await showLiveActivity(key: key, board: s.board, sailingId: sailingId, access: access, margin: margin)
        // An alert's countdown gives way to it.
        await showDueLiveActivities()
        return shown
    }

    /// The reminder key for a sailing on the board on screen.
    func lockScreenKey(_ sailingId: String) -> String? {
        guard let s = state else { return nil }
        return s.board.sailings.first { $0.id == sailingId }.map {
            ReminderPlanner.key(region: s.board.region, serviceDate: $0.serviceDate, tripId: $0.tripId, originId: s.board.from.id)
        }
    }

    func removeFromLockScreen(key: String) {
        Task {
            await endLiveActivity(key: key)
            await showDueLiveActivities()
        }
    }

    /// The rider stops a countdown: it goes, with any other showing the same boat. The leave alert stays.
    func stopCountdown(_ c: LiveActivityRun.ActiveCountdown) {
        #if os(iOS)
        Task {
            // `On my way` tapped just before can have made it a trip, which ends only by its own Stop.
            if LiveActivities.activity(c.key)?.content.state.follow.trip == nil {
                await LiveActivities.stop(key: c.key, defaults: defaults)
            }
            await showDueLiveActivities()
        }
        #endif
    }

    /// The rider set the leave alert under `key`: the soonest alert's countdown shows (`LiveActivities.alertSet`).
    /// Woodstock's alerts start none, as on Android.
    func showLiveActivity(alertSet key: String) async {
        #if os(iOS) && !WOODSTOCK
        await LiveActivities.alertSet(key, alertStart)
        liveActivitiesChanged()
        scheduleBackgroundRefresh()
        #endif
    }

    /// One leave alert's countdown at a time (`LiveActivities.showDue`): run when the app opens, and after anything
    /// that can change whose turn it is.
    func showDueLiveActivities() async {
        #if os(iOS)
        #if !WOODSTOCK
        await LiveActivities.showDue(alertStart)
        #endif
        liveActivitiesChanged()
        #endif
    }

    /// The terminals of the On my way trip that runs, nil without one: the main screen keeps them until it ends. None
    /// on the Mac or in Woodstock.
    /// Flow: docs/flows/trip.md#keep-a-trip-in-progress
    var heldTrip: TripPair? {
        lockScreenTrips.first.flatMap { SailingAddress(sailingId: $0.sailingId) }.map { TripPair(from: $0.from, to: $0.to) }
    }

    /// Starts or updates a boat's activity, which follows the boat also while an operator's alert says it is suspended.
    /// `byAlert`: a leave alert's, put back after a refused trip.
    @discardableResult
    func showLiveActivity(
        key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int, byAlert: Bool = false
    ) async -> Bool {
        #if os(iOS)
        let shown = await LiveActivities.show(
            key: key, board: board.unmarked, sailingId: sailingId,
            plan: Plan(accessMinutes: access, marginMinutes: margin, placeLabel: nil),
            pace: settings.pace, way: settings.gettingThere(from: board.from.id),
            routeLabel: liveRouteLabel(from: board.from.id, to: board.to.id), byAlert: byAlert,
            armed: scheduler.armed, at: liveMoment, defaults: defaults)
        liveActivitiesChanged()
        scheduleBackgroundRefresh()
        return shown
        #else
        return false
        #endif
    }

    /// Reminders a renamed trip re-keyed: a confirmation or notice on screen
    /// follows each one (`followRekey`), and so does its Live Activity, or the
    /// rider's choice to have none (`LiveActivities.rekey`).
    func followRekeys(_ rekeyed: [ReminderScheduler.Rekeyed]) async {
        for k in rekeyed { followRekey(k) }
        #if os(iOS)
        guard !rekeyed.isEmpty else { return }
        for k in rekeyed {
            await LiveActivities.rekey(
                from: k.old, to: k.reminder, store: store, armed: scheduler.armed, at: liveMoment, defaults: defaults)
        }
        liveActivitiesChanged()
        #endif
    }

    /// The removed leave alert's countdown (`LiveActivityRun.endsWithAlert`); never a trip.
    func endLiveActivities(withAlert key: String, sailingId: String?) async {
        #if os(iOS)
        await LiveActivities.end(withAlert: key, sailingId: sailingId, defaults: defaults)
        liveActivitiesChanged()
        #endif
    }

    func endLiveActivity(key: String) async {
        #if os(iOS)
        #if !WOODSTOCK
        liveTrips.ended(key: key)
        #endif
        await LiveActivities.end(key: key)
        liveActivitiesChanged()
        #endif
    }

    #if os(iOS)
    /// The app's instant, the rider's clock style and the timer offset.
    var liveMoment: LiveActivityMoment {
        LiveActivityMoment(now: config.clock.now(), style: settings.clockStyle, offset: timerOffset)
    }

    /// The way of getting there the activity starts with (a trip may choose
    /// again): the way of getting to its FROM (remembered per terminal).
    func liveMode(from: String) -> TravelMode { settings.gettingThere(from: from).liveMode }

    /// Woodstock's route row: `Towards Oakland` / `Towards Alameda` (UI labels, as its widgets show). Nil in WhenBoat.
    func liveRouteLabel(from: String, to: String) -> String? {
        #if WOODSTOCK
        Woodstock.pair.way(from: from, to: to).map(Woodstock.label)
        #else
        nil
        #endif
    }

    /// The views' mirror of the running activities.
    func liveActivitiesChanged() {
        let keys = LiveActivities.keys
        if keys != lockScreenKeys { lockScreenKeys = keys }
        let trips = LiveActivities.trips
        let held = lockScreenTrips
        if trips != held { lockScreenTrips = trips }
        let countdowns = LiveActivities.countdowns
        if countdowns != lockScreenCountdowns { lockScreenCountdowns = countdowns }
        #if !WOODSTOCK
        liveTrips.afterTrip.follow(self)
        #endif
        guard trips != held else { return }
        if held.isEmpty {
            // On my way started: its terminals show, not a pair shown for a moment, and no picker stays open over them.
            transientRoute = nil
            if let open = presentedSheet, [.route, .pickFrom, .pickTo].contains(open) { presentedSheet = nil }
        }
        recompute()
    }

    #if !WOODSTOCK
    private var alertStart: LiveActivities.AlertStart {
        let settings = settings
        return LiveActivities.AlertStart(
            armed: scheduler.armed, store: store, pace: settings.pace, way: { settings.gettingThere(from: $0.from.id) },
            moment: liveMoment, defaults: defaults)
    }
    #endif

    /// Every running activity against local data. A trip with location is
    /// evaluated by its controller, with its bands.
    func reconcileLiveActivities() async {
        #if WOODSTOCK
        await LiveActivities.reconcile(store: store, armed: scheduler.armed, at: liveMoment, tooFarFlag: tooFarFlagNow)
        #else
        await LiveActivities.reconcile(
            store: store, armed: scheduler.armed, at: liveMoment, skipping: liveTrips.locatedKeys, tooFarFlag: tooFarFlagNow)
        await liveTrips.reevaluate()
        #endif
        liveActivitiesChanged()
    }

    #if DEBUG
    /// Every activity evaluated at a later instant (demo screenshots): the
    /// timers' offset moves with it, so the OS draws them as of that instant.
    func reconcileLiveActivities(at later: Date) async {
        let shift = later.timeIntervalSince(config.clock.now())
        let m = LiveActivityMoment(now: later, style: settings.clockStyle, offset: timerOffset - shift)
        await LiveActivities.reconcile(store: store, armed: scheduler.armed, at: m)
        liveActivitiesChanged()
    }
    #endif

    func endAllLiveActivities() async {
        #if !WOODSTOCK
        liveTrips.stopAll()
        #endif
        await LiveActivities.endAll(defaults: defaults)
        liveActivitiesChanged()
        #if !WOODSTOCK
        liveTrips.afterTrip.clear()
        #endif
    }

    /// When the open app looks at the activities again (the app's clock): the
    /// earliest `nextChangeAt` or end among them. Nil under a pinned clock,
    /// which never ticks.
    var liveActivityLook: Date? {
        guard config.fixedNow == nil, let look = LiveActivities.nextLook?.addingTimeInterval(-timerOffset) else { return nil }
        // An instant already looked at (an activity kept as it was, with no board) never wakes the app again.
        return look > (liveLastLook ?? .distantPast) ? look : nil
    }

    /// On a tick at or after an activity's next change: evaluate them again,
    /// so its last call, its old boat's line and its end happen on time while
    /// the app is open.
    func lookAtLiveActivitiesIfDue() {
        guard let look = liveActivityLook, look <= now else { return }
        liveLastLook = look
        Task {
            await reconcileLiveActivities()
            await showDueLiveActivities()
        }
    }
    #endif
}

extension AppModel {
    /// whenboat://remind/<id>: the Live Activity's `On my way` opens that
    /// sailing's reminder sheet. It only navigates, and to nothing for a pair
    /// the timetable no longer serves.
    func openReminder(_ id: String, from: String?, to: String?) {
        if let from, let to, !browse(from: from, to: to) { return }
        presentedSheet = .reminder(sailingId: id)
    }
}

#if os(iOS) && !WOODSTOCK
/// The leave alert's `On my way` action (docs/domain/live-activity.md
/// "Starting a trip"). `.foreground`: the app opens after unlock, and the
/// notification delegate (never a URL) starts the trip.
enum LeaveAlertCategory {
    static let identifier = "leave-alert"
    static let onMyWay = "on-my-way"

    static var category: UNNotificationCategory {
        UNNotificationCategory(
            identifier: identifier,
            actions: [UNNotificationAction(identifier: onMyWay, title: String(localized: "On my way"), options: [.foreground])],
            intentIdentifiers: [])
    }
}

extension AppModel {
    /// The panel follows the answer. A tick or another window can change it between display and tap.
    struct PanelTrip: Equatable {
        let sailingId: String
        let from: String
        let to: String
        let access: Int
        let margin: Int
    }

    /// None from too far away: the countdown would be to a boat the rider can't reach.
    func panelTrip(_ s: ClockState) -> PanelTrip? {
        guard lockScreenTrips.isEmpty, !leavesFromPlace, !s.answer.tooFar, s.answer.offersReminder(quiet: false), let p = s.answer.primary,
            let key = lockScreenKey(p.sailing.id)
        else { return nil }
        let armed = armedReminders.first { $0.key == key }
        let timing = s.reminderTiming(sailingId: p.sailing.id, armed: armed, now: now)
        let trip = PanelTrip(
            sailingId: p.sailing.id, from: s.from.id, to: s.to.id, access: timing.access.minutes, margin: timing.margin)
        guard liveTrips.canStart(key: key, board: s.board, sailingId: trip.sailingId, access: trip.access, margin: trip.margin, panel: true)
        else { return nil }
        return trip
    }

    func startPanelTrip(_ trip: PanelTrip) async -> Bool {
        recompute()
        liveActivitiesChanged()
        guard let state = shown, panelTrip(state) == trip, let key = lockScreenKey(trip.sailingId) else { return false }
        let started = await liveTrips.onMyWay(
            key: key, board: state.board, sailingId: trip.sailingId, access: trip.access, margin: trip.margin, panel: true,
            fromPlace: leavesFromPlace)
        if started { alertSetForTrip(state) }
        return started
    }

    /// On my way can be offered for this sailing with these minutes.
    func canStartTrip(sailingId: String, access: Int, margin: Int) -> Bool {
        guard let s = state, !leavesFromPlace, !s.answer.tooFar, let key = lockScreenKey(sailingId) else { return false }
        return liveTrips.canStart(key: key, board: s.board, sailingId: sailingId, access: access, margin: margin)
    }

    /// On my way from the reminder sheet: starts or reuses the activity, then the trip.
    @discardableResult
    func startTrip(sailingId: String, access: Int, margin: Int) async -> Bool {
        guard let s = state, let key = lockScreenKey(sailingId) else { return false }
        let started = await liveTrips.onMyWay(
            key: key, board: s.board, sailingId: sailingId, access: access, margin: margin, fromPlace: leavesFromPlace)
        if started { alertSetForTrip(s) }
        return started
    }

    func stopTrip(_ trip: LiveActivityRun.ActiveTrip) {
        Task {
            await liveTrips.stop(trip)
            await showDueLiveActivities()
        }
    }

    /// The leave alert's action: the trip for that alert's boat with its own minutes.
    func onMyWayFromAlert(_ carried: ArmedReminder?, sailingId: String) {
        // The answer, wherever the app was: it shows the trip and `Stop`, also when another trip already runs
        // or this alert's boat can't be read any more.
        mainTab = .next
        presentedSheet = nil
        guard let r = scheduler.armed.first(where: { $0.sailingId == sailingId }) ?? carried,
            let board = store.board(
                from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: config.clock.now(), marked: false)
        else { return }
        // A trip that runs keeps the screen: this alert's own doesn't start.
        if heldTrip == nil { show(from: r.from.id, to: r.to.id) }
        holdBoat(r.sailingId)
        // Where the alert's own trip starts, not the one on screen now.
        Task {
            await liveTrips.onMyWay(
                key: r.key, board: board, sailingId: r.sailingId, access: r.accessMinutes, margin: r.marginMinutes,
                fromPlace: r.fromPlace == true)
        }
    }
}
#endif
