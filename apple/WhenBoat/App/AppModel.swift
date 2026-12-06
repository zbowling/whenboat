import Foundation
import Observation
import SwiftUI
import UserNotifications
import WhenBoatKit

#if canImport(WidgetKit)
import WidgetKit
#endif
#if os(iOS)
import BackgroundTasks
import UIKit
#endif

/// The app's single source of UI state. Recomputes the answer from local data
/// at exactly the instants the text can change — no per-second ticking.
@MainActor
@Observable
final class AppModel {
    let config: AppConfig
    let settingsStore: SettingsStore
    let store: SnapshotStore
    let sync: SyncEngine
    let scheduler: ReminderScheduler
    let telemetry: Telemetry
    private let defaults: UserDefaults

    var settings: UserSettings {
        didSet {
            // SwiftUI may write a binding with the value it already has; doing
            // work then re-triggers observation and can recurse.
            guard settings != oldValue else { return }
            settingsStore.save(settings)
            #if os(macOS)
            if settings.showInDock != oldValue.showInDock { MacActivation.apply(showInDock: settings.showInDock) }
            #endif
            recompute()
            #if os(iOS)
            // Demo mode never reaches the rider's real watch.
            if !config.demo { WatchBridge.shared.push(settings: settings) }
            #endif
            // Widgets, the Lock Screen and the heads-ups read these settings too.
            reloadWidgets()
            Task { await rescheduleHeadsUps() }
        }
    }
    private(set) var state: ClockState?
    private(set) var now: Date
    private(set) var syncing = false
    var notice: String?
    /// What the last reminder reconcile has to say (cancellations with their
    /// alternatives, permission problems). Each is shown until dismissed.
    var reminderNotices: [ReminderNotice] = []
    /// False when armed reminders can't be delivered (notifications are off).
    private(set) var remindersDeliverable = true
    var reminderToast: String?
    var focusedSailingId: String?
    var presentedSheet: Sheet?
    /// Reminder keys with a Live Activity on the Lock Screen (iOS).
    private(set) var lockScreenKeys: Set<String> = []

    /// A route or direction shown for a moment (a tapped alert, a reminder
    /// alternative) without persisting browsing or a flip: widgets and the watch
    /// keep the rider's commute. Cleared when the app goes to the background.
    private(set) var transientRoute: UserSettings.Route?
    private(set) var transientOverride: DirectionOverride?

    enum Sheet: Identifiable, Hashable {
        case timetable, settings, setup, route
        case reminder(sailingId: String)
        var id: String { "\(self)" }
    }

    private var tick: Task<Void, Never>?
    private var intentObserver: (any NSObjectProtocol)?
    /// The realtime overlay is polled only while something shows the answer:
    /// the iPhone/iPad scene while active, the Mac window or menu-bar popover.
    private var visibleSurfaces: Set<String> = []
    private var realtimePoll: Task<Void, Never>?
    /// The activation in progress: another that arrives meanwhile joins it.
    private var activation: Task<Void, Never>?

    init(config: AppConfig = .current) {
        self.config = config
        #if DEBUG
        if config.demo { Diagnostics.resetDemoIfAsked(suite: config.settingsSuite) }
        #endif
        // Demo mode never touches the rider's real settings or cache.
        let defaults = config.settingsSuite.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        self.defaults = defaults
        settingsStore = SettingsStore(defaults: defaults)
        store = SnapshotStore.shared(appGroup: config.appGroup, demo: config.demo)
        sync = SyncEngine(config: .init(baseURL: config.apiBase), store: store)
        scheduler = ReminderScheduler(defaults: defaults)
        telemetry = Telemetry(
            baseURL: config.apiBase, platform: config.platform, appVersion: config.appVersion, suiteName: config.settingsSuite)
        let start = config.clock.now()
        now = start
        var s = settingsStore.load()
        if !config.demo {
            // The timetable that ships with the app: a fresh install answers at
            // once, offline, and an app update can bring a newer one.
            Self.installBundledTimetable(into: store, now: start)
        }
        if config.demo {
            DemoData.install(into: store, now: start)
            #if DEBUG
            Diagnostics.injectDemoCancellation(into: store, now: start)
            #endif
            if s.commutes.isEmpty {
                s.commutes = [DemoData.commute]
                s.defaultCommuteId = DemoData.commute.id
                s.telemetryEnabled = false
            }
            s.directionOverride = nil
            s.browsing = false
        }
        if let forced = config.forcedClock { s.clock = forced }
        #if DEBUG
        Diagnostics.applyWidgetDemo(appGroup: config.appGroup)
        #endif
        settings = s
        recompute()
        if let open = config.openSheet { presentedSheet = Self.sheet(from: open, state: state) }
        // An App Intent that ran in this process (Siri, Shortcuts, the control)
        // changed settings or reminders: show it.
        let center = NotificationCenter.default
        intentObserver = center.addObserver(forName: .whenBoatIntentChanged, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.intentChanged() }
        }
        #if os(iOS)
        lockScreenKeys = LiveActivities.keys
        #endif
    }

    // MARK: Time

    /// The settings the screen shows: the saved ones plus any transient flip.
    private var shownSettings: UserSettings {
        guard let o = transientOverride else { return settings }
        var s = settings
        s.directionOverride = o
        return s
    }

    func recompute() {
        now = config.clock.now()
        store.invalidate()
        state = ClockState.make(settings: shownSettings, store: store, now: now, routeOverride: transientRoute)
        scheduleNextTick()
    }

    /// Wakes once, at the next instant anything on screen can change (the
    /// answer's text, local midnight, a direction change, a row's deadline).
    private func scheduleNextTick() {
        tick?.cancel()
        guard config.fixedNow == nil else { return }
        let wake = state?.nextRefresh(now: now) ?? now.addingTimeInterval(3600)
        let delay = max(0.05, wake.timeIntervalSince(now))
        tick = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.recompute()
        }
    }

    private func reloadWidgets() {
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }

    // MARK: Data

    /// The scene became active, the app launched, or the menu-bar popover
    /// opened. Overlapping calls (a launch task and the scene phase, both at
    /// launch) share one activation.
    func becameActive() async {
        if let activation { return await activation.value }
        let task = Task { await activate() }
        activation = task
        await task.value
        activation = nil
    }

    private func activate() async {
        reloadSettings()
        recompute()
        if !config.demo {
            let stale = store.state.lastSync.map { now.timeIntervalSince($0) > 3 * 3600 } ?? true
            if stale || store.isEmpty { await refresh() }
        }
        await afterDataChange()
        #if os(iOS)
        // A leave alert armed for a boat more than 8 hours away gets its Live
        // Activity once it comes within reach (only the foreground app can start one).
        await LiveActivities.showDue(armed: scheduler.armed, store: store, at: liveMoment, defaults: defaults)
        lockScreenKeys = LiveActivities.keys
        #endif
        scheduleBackgroundRefresh()
    }

    // MARK: Realtime while visible

    /// A surface showing the answer appeared or went away: `scene` (the
    /// iPhone or iPad scene while active, or the Mac's main window while it is
    /// on screen) and `popover` (the Mac menu-bar window while it is open). The
    /// overlay is polled at the manifest's interval while any is visible, and
    /// not at all otherwise.
    func setVisible(_ surface: String, _ visible: Bool) {
        if visible { visibleSurfaces.insert(surface) } else { visibleSurfaces.remove(surface) }
        if visibleSurfaces.isEmpty {
            realtimePoll?.cancel()
            realtimePoll = nil
        } else if realtimePoll == nil {
            startRealtimePolling()
        }
    }

    /// (Re)starts polling: after a manifest sync, the region may have gained
    /// realtime (the bundled manifest has none) or a new interval. Demo mode
    /// never polls, and offline a failed fetch just waits for the next turn.
    private func startRealtimePolling() {
        realtimePoll?.cancel()
        realtimePoll = nil
        guard !config.demo, !visibleSurfaces.isEmpty else { return }
        let sync = sync
        realtimePoll = Task { [weak self] in
            let model = self
            await sync.pollRealtime { [weak model] in await model?.realtimeChanged() }
        }
    }

    /// New estimates, cancellations or alerts: the answer, reminders, Live
    /// Activities and widgets follow, exactly as after a timetable change.
    private func realtimeChanged() async {
        store.invalidate()
        recompute()
        await reconcileReminders()
        reloadWidgets()
    }

    /// Picks up what another process saved: the widget's flip button, an App
    /// Intent. Demo mode keeps its own settings.
    func reloadSettings() {
        guard !config.demo else { return }
        var stored = settingsStore.load()
        if let forced = config.forcedClock { stored.clock = forced }
        if stored != settings { settings = stored }
    }

    private func intentChanged() {
        reloadSettings()
        #if os(iOS)
        lockScreenKeys = LiveActivities.keys
        #endif
        recompute()
    }

    /// Moves Live Activity timers onto the real clock while the app's clock is
    /// pinned (`-WBFixedNow` screenshots); 0 otherwise.
    private var timerOffset: TimeInterval { config.fixedNow.map { WBClock.system.now().timeIntervalSince($0) } ?? 0 }

    /// The app left the screen: transient views end, the commute comes back.
    func movedToBackground() {
        guard transientRoute != nil || transientOverride != nil else { return }
        transientRoute = nil
        transientOverride = nil
        recompute()
    }

    func refresh() async {
        guard !config.demo, !syncing else { return }
        syncing = true
        defer { syncing = false }
        let outcome = await sync.refresh(now: config.clock.now())
        if case .failed = outcome, store.isEmpty {
            notice = "Couldn't download the timetable. Check your connection — WhenBoat works offline once it has one."
        }
        // The manifest may have just advertised realtime (or a new interval).
        if case .failed = outcome {} else { startRealtimePolling() }
        await afterDataChange()
    }

    private func afterDataChange() async {
        recompute()
        await reconcileReminders()
        reloadWidgets()
        if let s = state {
            await telemetry.routeUsed(
                region: s.board.region, from: s.from.id, to: s.to.id,
                source: s.direction == nil ? "browse" : "commute",
                today: WBTime.localDate(now, s.board.timeZone), enabled: settings.telemetryEnabled)
        }
    }

    private func reconcileReminders() async {
        let found = await scheduler.reconcile(store: store, now: config.clock.now(), style: settings.clockStyle)
        remindersDeliverable = !found.contains { $0.action == .turnOnNotifications }
        // Newest first; one notice per reminder (or per problem).
        let ids = Set(found.map(\.id))
        reminderNotices = found + reminderNotices.filter { !ids.contains($0.id) && $0.action == .none }
        await rescheduleHeadsUps()
        #if os(iOS)
        // The same data moves, ends or cancels the Lock Screen activities.
        await LiveActivities.reconcile(store: store, at: liveMoment)
        lockScreenKeys = LiveActivities.keys
        #endif
        recompute()
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
    }

    private func rescheduleHeadsUps() async {
        await scheduler.rescheduleHeadsUps(settings: settings, store: store, now: config.clock.now())
    }

    // MARK: Background refresh

    /// The system-scheduled refresh ("a few times a day"): new timetable data,
    /// reminder reconcile (a cancellation removes its alert even while the app
    /// is closed), heads-ups and widget timelines.
    func backgroundRefresh() async {
        if !config.demo { _ = await sync.refresh(now: config.clock.now()) }
        store.invalidate()
        await reconcileReminders()
        reloadWidgets()
        scheduleBackgroundRefresh()
    }

    static var backgroundRefreshIdentifier: String { (Bundle.main.bundleIdentifier ?? "com.whenboat.app") + ".refresh" }

    func scheduleBackgroundRefresh() {
        #if os(iOS)
        guard !config.demo else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.backgroundRefreshIdentifier)
        // A few times a day, and right after a Live Activity's boat leaves so it can end.
        var earliest = config.clock.now().addingTimeInterval(4 * 3600)
        if let gone = LiveActivities.nextDeparture?.addingTimeInterval(-timerOffset), gone < earliest {
            earliest = max(gone, config.clock.now().addingTimeInterval(60))
        }
        request.earliestBeginDate = earliest
        try? BGTaskScheduler.shared.submit(request)
        #endif
    }

    // MARK: Intent

    /// One-handed flip. Lasts until the next window end, shown in the caption.
    func flipDirection() {
        if let r = transientRoute {
            transientRoute = r.flipped
            recompute()
            return
        }
        if settings.browsing || settings.defaultCommute == nil {
            settings.browseRoute = settings.browseRoute.flipped
            return
        }
        guard let current = state?.direction else { return }
        transientOverride = nil
        settings.directionOverride = DirectionOverride(direction: current.direction.flipped, setAt: config.clock.now())
    }

    func browse(from: String, to: String) {
        transientRoute = nil
        transientOverride = nil
        settings.browseRoute = .init(from: from, to: to)
        settings.browsing = true
    }

    func returnToCommute() {
        transientRoute = nil
        transientOverride = nil
        settings.browsing = false
        settings.directionOverride = nil
    }

    /// Whether the screen shows something other than the rider's commute.
    var isAwayFromCommute: Bool {
        settings.defaultCommute != nil && (settings.browsing || transientRoute != nil)
    }

    /// Shows a pair without persisting anything: the commute's own direction if
    /// it is one (with its minutes), otherwise a transient browse.
    func show(from: String, to: String) {
        if let s = state, s.from.id == from, s.to.id == to { return }
        transientRoute = nil
        transientOverride = nil
        if !settings.browsing, let c = settings.defaultCommute,
            let d = Direction.allCases.first(where: { c.from($0) == from && c.to($0) == to })
        {
            transientOverride = DirectionOverride(direction: d, setAt: config.clock.now())
        } else {
            transientRoute = .init(from: from, to: to)
        }
        recompute()
    }

    /// A tapped alert or heads-up: that sailing in the timetable, nothing persisted.
    func openSailing(_ id: String, from: String?, to: String?) {
        if let from, let to { show(from: from, to: to) }
        focusedSailingId = id
        presentedSheet = .timetable
    }

    func dismissNotice(_ n: ReminderNotice) {
        reminderNotices.removeAll { $0.id == n.id }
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

    /// The routine heads-up asks for permission when it is turned on.
    func setRoutineHeadsUp(_ on: Bool) {
        settings.routineHeadsUp = on
        guard on else { return }
        Task {
            _ = await scheduler.requestPermission()
            await rescheduleHeadsUps()
        }
    }

    var armedKeys: Set<String> { Set(scheduler.armed.map(\.key)) }

    func armReminder(sailingId: String, access: Int, margin: Int, sound: ReminderSound) async -> ReminderScheduler.Outcome {
        guard let s = state, let sailing = s.board.sailings.first(where: { $0.id == sailingId }) else {
            return .failed("That sailing is no longer in the timetable")
        }
        let now = config.clock.now()
        let plan = ReminderPlanner.plan(
            board: s.board, sailingId: sailingId, now: now, accessMinutes: access, marginMinutes: margin, sound: sound,
            style: settings.clockStyle)
        let outcome = await scheduler.arm(
            plan: plan, board: s.board, sailing: sailing, access: access, margin: margin, sound: sound, now: now)
        if case .armed(let text) = outcome { reminderToast = text }
        if case .armed = outcome { remindersDeliverable = true }
        switch outcome {
        case .armed, .armedSilently:
            // Setting a leave alert also puts the sailing on the Lock Screen.
            await showLiveActivity(key: plan.key, board: s.board, sailingId: sailingId, access: access, margin: margin)
        default: break
        }
        recompute()
        await rescheduleHeadsUps()
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
        return outcome
    }

    func removeReminder(key: String) {
        scheduler.remove(key: key)
        recompute()
        Task {
            await rescheduleHeadsUps()
            await endLiveActivity(key: key)
        }
    }

    /// Removes everything this device stored for the rider. The telemetry
    /// choice is kept (resetting must never opt anyone back in), and the
    /// once-a-day route markers go too.
    func resetEverything() {
        let keepTelemetry = settings.telemetryEnabled
        Task { await scheduler.removeAll() }
        #if os(iOS)
        Task { [defaults] in
            await LiveActivities.endAll(defaults: defaults)
            lockScreenKeys = []
        }
        #endif
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix(Telemetry.markerPrefix) {
            defaults.removeObject(forKey: key)
        }
        settingsStore.reset()
        // Back to the timetable the app ships with, switched in one step: a
        // widget or App Intent reading meanwhile never finds an empty store.
        if config.demo {
            DemoData.install(into: store, now: config.clock.now())
        } else if !Self.reinstallBundledTimetable(into: store, now: config.clock.now()) {
            store.removeAll()
        }
        transientRoute = nil
        transientOverride = nil
        reminderNotices = []
        var fresh = UserSettings()
        fresh.telemetryEnabled = keepTelemetry
        settings = fresh
        Task { await refresh() }
    }

    /// whenboat://board?from=…&to=…, whenboat://commute and whenboat://sailing/<id>?from=…&to=…
    func open(_ url: URL) {
        guard url.scheme == "whenboat" else { return }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let q = { (n: String) in items.first { $0.name == n }?.value }
        switch url.host {
        case "board":
            if let f = q("from"), let t = q("to") { browse(from: f, to: t) }
        case "commute":
            // A commute widget shows the commute as it is, manual flip included.
            transientRoute = nil
            transientOverride = nil
            if settings.browsing { settings.browsing = false } else { recompute() }
        case "sailing":
            if let id = url.pathComponents.dropFirst().first { openSailing(id, from: q("from"), to: q("to")) }
        default: break
        }
    }
}

// MARK: Live Activity (iOS)

extension AppModel {
    /// Whether "Show on Lock Screen" can be offered for a boat leaving then.
    func canShowOnLockScreen(departure: Date) -> Bool {
        #if os(iOS)
        LiveActivities.canShow(departure: departure, now: config.clock.now())
        #else
        false
        #endif
    }

    /// "Show on Lock Screen" from the reminder sheet: the activity without a leave alert.
    @discardableResult
    func showOnLockScreen(sailingId: String, access: Int, margin: Int) async -> Bool {
        guard let s = state else { return false }
        let key = s.board.sailings.first { $0.id == sailingId }.map {
            ReminderPlanner.key(region: s.board.region, serviceDate: $0.serviceDate, tripId: $0.tripId, originId: s.board.from.id)
        }
        guard let key else { return false }
        return await showLiveActivity(key: key, board: s.board, sailingId: sailingId, access: access, margin: margin)
    }

    func removeFromLockScreen(key: String) {
        Task { await endLiveActivity(key: key) }
    }

    @discardableResult
    fileprivate func showLiveActivity(key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int) async -> Bool {
        #if os(iOS)
        let shown = await LiveActivities.show(
            key: key, board: board, sailingId: sailingId, plan: Plan(accessMinutes: access, marginMinutes: margin, placeLabel: nil),
            at: liveMoment, defaults: defaults)
        lockScreenKeys = LiveActivities.keys
        scheduleBackgroundRefresh()
        return shown
        #else
        return false
        #endif
    }

    fileprivate func endLiveActivity(key: String) async {
        #if os(iOS)
        await LiveActivities.end(key: key)
        lockScreenKeys = LiveActivities.keys
        #endif
    }

    #if os(iOS)
    /// The app's instant, the rider's clock style and the timer offset.
    fileprivate var liveMoment: LiveActivityMoment {
        LiveActivityMoment(now: config.clock.now(), style: settings.clockStyle, offset: timerOffset)
    }
    #endif
}
