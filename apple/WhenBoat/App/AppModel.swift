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
            // A companion app keeps every change on its one route (Woodstock:
            // the direction chosen, the time to its dock). Assigning here
            // doesn't run this observer again.
            if let pair = config.fixedPair, pair.shape(settings) != settings { settings = pair.shape(settings) }
            // A buffer is never negative (it could only make a leave-by later).
            if settings.bufferMinutes < 0 { settings.bufferMinutes = 0 }
            // SwiftUI may write a binding with the value it already has; doing
            // work then re-triggers observation and can recurse.
            guard settings != oldValue else { return }
            settingsStore.save(settings)
            #if os(macOS)
            if settings.showInDock != oldValue.showInDock { MacActivation.apply(showInDock: settings.showInDock) }
            #endif
            recompute()
            #if os(iOS) && !WOODSTOCK
            // Demo mode never reaches the rider's real watch.
            if !config.demo { WatchBridge.shared.push(settings: settings) }
            #endif
            // Widgets, the Lock Screen and the heads-ups read these settings too.
            reloadWidgets()
            // The pace, a typed time or the seed changed what the widgets and the watch follow.
            if tripsStarted { writeDecision() }
            Task { await rescheduleHeadsUps() }
        }
    }

    // MARK: The commute model (AppModel+Trip)

    @ObservationIgnored let deviceStore: TripFileStore<TripDevice>
    @ObservationIgnored let decisionStore: TripFileStore<TripDecision>
    /// The device file: whether setup was shown, the trip memory, the pick.
    var tripDevice = TripDevice()
    /// What setup shows over the main screen.
    var setupStage: SetupStage = .none
    /// The one-time note after the move from commutes (`TripSetup.note`).
    var migrationNote: TripSetup.Note?
    /// `Not your trip? Tap to change.` shows (`updateHint`); the rest of the visit's screen state (`TripScreen`).
    var tripHintShows = false
    @ObservationIgnored var tripScreen = TripScreen()
    @ObservationIgnored var tripsStarted = false
    @ObservationIgnored var sceneCache: (key: String, scene: TripScene)?
    /// The estimate for the trip on screen, in memory only. `Not walking?` reads it.
    private(set) var askMode = false
    @ObservationIgnored var tripHere: TripHere? {
        didSet { if (tripHere?.askMode ?? false) != askMode { askMode = tripHere?.askMode ?? false } }
    }
    /// The trip on screen across one visit: chosen again on a show, never on a clock tick.
    @ObservationIgnored var tripVisit = TripVisit()
    @ObservationIgnored var lastDecision: TripDecision?
    /// The last announcement posted for a trip that changed on its own (tests read it).
    @ObservationIgnored var lastAnnouncement: String?
    @ObservationIgnored var mainVisible = false
    @ObservationIgnored var watchedPair: TripPair?
    @ObservationIgnored var lookTimer: Task<Void, Never>?
    /// The unpicked entry this visit created, which a pick corrects.
    @ObservationIgnored var visitSlot: TripLook.Slot?
    private(set) var state: ClockState?
    /// The full timetable's connection lines for `state`'s board by sailing id
    /// (`Connections.timetable`, docs/domain/connections.md; the shuttle towards
    /// Oakland only), recomputed with the state, so any data change updates
    /// them; nothing in them depends on the clock. Only `TimetableView` reads them.
    private(set) var connections: [String: ConnectionRow] = [:]
    private(set) var now: Date
    private(set) var syncing = false
    var notice: String?
    /// What the last reminder reconcile has to say (cancellations with their
    /// alternatives, permission problems, an alert moved earlier). Each is
    /// shown until dismissed; a confirmation also ends with its alert.
    var reminderNotices: [ReminderNotice] = []
    /// False when armed reminders can't be delivered (notifications are off).
    private(set) var remindersDeliverable = true
    /// `Boat horn set for 5:00 PM` after arming, shown while that alert is set.
    var reminderToast: ReminderNotice?
    var focusedSailingId: String?
    var presentedSheet: Sheet? {
        didSet {
            // A held announcement may go once a sheet closes; opening the timetable acts on the trip (a look at once).
            if presentedSheet == nil, oldValue != nil, tripScreen.heldAnnouncement != nil { recompute() }
            if mainVisible, presentedSheet == .timetable, oldValue != .timetable { actedOnTrip() }
        }
    }
    /// Reminder keys with a Live Activity on the Lock Screen (iOS).
    private(set) var lockScreenKeys: Set<String> = []
    /// The armed leave alerts as of the last recompute: the scheduler's saved
    /// list (the source of truth), mirrored here so views observe it. Every
    /// arm, removal, reconcile and delivery ends in a recompute, so the panel's
    /// `Reminder set · 5:00 PM`, the rows' bells and the lists follow at once.
    /// Views read this, never `scheduler.armed`, which SwiftUI can't observe.
    private(set) var armedReminders: [ArmedReminder] = []
    /// The owner's advisories for the pair on screen (docs/domain/advisories.md).
    let advisoryModel: AdvisoryModel
    @ObservationIgnored private(set) lazy var location = makeLocation()  // From where you are (AppModel+Location)

    /// A pair shown for a moment (a reminder alternative) without a pick: widgets and the
    /// watch keep the rider's trip. Cleared when the app goes to the background.
    var transientRoute: UserSettings.Route?

    private var tick: Task<Void, Never>?
    /// When the next confirmation on screen ends (its boat leaves).
    private var confirmationsEnd: Date?
    private var intentObserver: (any NSObjectProtocol)?
    /// The realtime overlay is polled only while something shows the answer:
    /// the iPhone/iPad scene while active, the Mac window or menu-bar popover.
    private(set) var visibleSurfaces: Set<String> = []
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
        deviceStore = TripFiles.device(demo: config.demo)
        decisionStore = TripFiles.decision(appGroup: config.appGroup, demo: config.demo)
        #if DEBUG
        // `-WBDemoFresh YES`: no trips, pick or decision left by an earlier run either.
        if config.demo, UserDefaults.standard.bool(forKey: "WBDemoFresh") {
            deviceStore.remove()
            decisionStore.remove()
            TripFiles.pendingPick(appGroup: config.appGroup, demo: true).remove()
        }
        #endif
        store = SnapshotStore.shared(appGroup: config.appGroup, demo: config.demo)
        sync = SyncEngine(config: .init(baseURL: config.apiBase), store: store)
        advisoryModel = AdvisoryModel(store: store, sync: sync, defaults: defaults, clock: config.clock, fetches: !config.demo)
        scheduler = ReminderScheduler(defaults: defaults, lockFile: config.remindersLockFile)
        telemetry = Telemetry(
            baseURL: config.apiBase, platform: config.platform, appVersion: config.appVersion, suiteName: config.settingsSuite)
        // No route counts in this build (`Telemetry.available`): an earlier
        // build's once-a-day markers go too.
        if !Telemetry.available { Telemetry.removeMarkers(from: defaults) }
        let start = config.clock.now()
        now = start
        var s = settingsStore.load()
        if !config.demo {
            // The timetable that ships with the app: a fresh install answers at
            // once, offline, and an app update can bring a newer one.
            Self.installBundledTimetable(into: store, now: start)
        }
        if config.demo { Self.startDemo(&s, store: store, config: config, now: start) }
        if let forced = config.forcedClock { s.clock = forced }
        #if DEBUG
        Diagnostics.applyWidgetDemo(appGroup: config.appGroup)
        Diagnostics.applyTimingIfAsked(&s, pair: config.fixedPair, store: settingsStore)
        #endif
        if let pair = config.fixedPair { s = pair.shape(s) }
        settings = s
        advisoryModel.onChange = { [weak self] in self?.recompute() }
        startTrips()
        tripsStarted = true
        recompute()
        writeDecision()
        #if DEBUG
        applyDebugWay()
        #endif
        if let open = config.openSheet { presentedSheet = Self.sheet(from: open, state: state) }
        #if DEBUG
        Diagnostics.openURLIfAsked(self)
        #endif
        #if !WOODSTOCK
        // An App Intent that ran in this process (Siri, Shortcuts, the control)
        // changed settings or reminders: show it. (Woodstock has no intents in v1.)
        let center = NotificationCenter.default
        intentObserver = center.addObserver(forName: .whenBoatIntentChanged, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.intentChanged() }
        }
        #endif
        #if os(iOS) && !WOODSTOCK
        lockScreenKeys = LiveActivities.keys
        #endif
    }

    // MARK: Time

    func recompute() {
        now = config.clock.now()
        let armed = scheduler.armed
        if armed != armedReminders { armedReminders = armed }
        store.invalidate()
        let next = mainState()
        withAnimation(Self.panelEase(from: state, to: next)) { state = next }
        let lines = state.map { Connections.timetable(shown: $0.board, store: store, style: $0.style, now: now) } ?? [:]
        if lines != connections { connections = lines }
        advisoryModel.update(state: state, now: now)
        confirmationsEnd = endStaleConfirmations()
        scheduleNextTick()
    }

    /// Wakes once, at the next instant anything on screen can change (the
    /// answer's text, local midnight, a direction change, a row's deadline).
    private func scheduleNextTick() {
        tick?.cancel()
        guard config.fixedNow == nil else { return }
        var wake = state.map { $0.nextRefresh(now: now, track: $0.track(now: now)) } ?? now.addingTimeInterval(3600)
        // An advisory starts, ends, or its cached list reaches 48 hours.
        if let change = advisories.nextChange, change < wake { wake = change }
        // A confirmation's boat leaves.
        if let end = confirmationsEnd, end < wake { wake = end }
        let delay = max(0.05, wake.timeIntervalSince(now))
        tick = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.recompute()
        }
    }

    func reloadWidgets() {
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
        takePendingPick()
        recompute()
        if !config.demo {
            let stale = store.state.lastSync.map { now.timeIntervalSince($0) > 3 * 3600 } ?? true
            if stale || store.isEmpty { await refresh() }
        }
        await afterDataChange()
        #if os(iOS) && !WOODSTOCK
        // A leave alert armed for a boat more than 8 hours away gets its Live
        // Activity once it comes within reach (only the foreground app can start one).
        await LiveActivities.showDue(armed: scheduler.armed, store: store, at: liveMoment, defaults: defaults)
        lockScreenKeys = LiveActivities.keys
        #endif
        scheduleBackgroundRefresh()
        #if DEBUG
        if config.demo { await Diagnostics.deliverArmedAlertsIfAsked(scheduler.armed) }
        #endif
    }

    // MARK: Realtime while visible

    /// The main window (Mac) or the app's scene (iPhone, iPad).
    static let sceneSurface = "scene"

    /// A surface showing the answer appeared or went away: `scene` (the
    /// iPhone or iPad scene while active, or the Mac's main window while it is
    /// on screen) and `popover` (the Mac menu-bar window while it is open). The
    /// overlay is polled at the manifest's interval while any is visible, and
    /// not at all otherwise.
    func setVisible(_ surface: String, _ visible: Bool) {
        // A surface that comes into view is a new visit: clock rules apply again, and a pick it shows is renewed.
        if visible, !visibleSurfaces.contains(surface) { showVisit() }
        if visible { visibleSurfaces.insert(surface) } else { visibleSurfaces.remove(surface) }
        // Advisories show in the main view only (not in the menu-bar popover), and fixes are taken only then.
        if surface == Self.sceneSurface { mainViewVisible(visible) }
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

    /// Picks up what another process saved (an App Intent). Demo mode keeps its own settings.
    func reloadSettings() {
        guard !config.demo else { return }
        var stored = settingsStore.load()
        if let forced = config.forcedClock { stored.clock = forced }
        if let pair = config.fixedPair { stored = pair.shape(stored) }
        if stored != settings { settings = stored }
    }

    private func intentChanged() {
        reloadSettings()
        takePendingPick()
        #if os(iOS) && !WOODSTOCK
        lockScreenKeys = LiveActivities.keys
        #endif
        recompute()
    }

    /// Moves Live Activity timers onto the real clock while the app's clock is pinned or offset; else 0.
    var timerOffset: TimeInterval { config.timerOffset }

    /// The app left the screen: transient views end, the commute comes back.
    func movedToBackground() {
        guard transientRoute != nil else { return }
        transientRoute = nil
        recompute()
    }

    func refresh() async {
        guard !config.demo, !syncing else { return }
        syncing = true
        defer { syncing = false }
        let outcome = await sync.refresh(now: config.clock.now())
        if case .failed = outcome, store.isEmpty {
            notice = "Couldn't download the timetable. Check your connection — \(config.appName) works offline once it has one."
        }
        // The manifest may have just advertised realtime (or a new interval).
        if case .failed = outcome {} else { startRealtimePolling() }
        await afterDataChange()
    }

    private func afterDataChange() async {
        recompute()
        await reconcileReminders()
        reloadWidgets()
        // Route counts: never in v1 (`Telemetry.available` is false), opt-in when a build has them (`routeUsed`
        // checks both), never in demo mode; the unordered pair, never whether location or a pick chose it.
        if Telemetry.available, settings.shareRouteCounts, !config.demo, let s = state {
            await telemetry.routeUsed(
                region: s.board.region, between: s.from.id, and: s.to.id, today: WBTime.localDate(now, s.board.timeZone),
                enabled: settings.shareRouteCounts)
        }
    }

    func reconcileReminders() async {
        let result = await scheduler.reconcile(store: store, now: config.clock.now(), style: settings.clockStyle)
        let found = result.notices
        remindersDeliverable = !found.contains { $0.action == .turnOnNotifications }
        // A renamed trip is the same reminder: what states it follows it silently.
        await followRekeys(result.rekeyed)
        // Newest first; one notice per reminder (or per problem).
        let ids = Set(found.map(\.id))
        reminderNotices = found + reminderNotices.filter { !ids.contains($0.id) && $0.action == .none }
        await rescheduleHeadsUps()
        #if os(iOS) && !WOODSTOCK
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

    // MARK: Intent

    /// One-handed flip: a pick (`YOUR CHOICE`), which always wins.
    func flipDirection() {
        if let r = transientRoute {
            transientRoute = r.flipped
            recompute()
            return
        }
        guard let s = state else { return }
        pickTrip(TripPair(from: s.to.id, to: s.from.id))
    }

    /// A pair the rider chose (the picker, a widget's link, Woodstock's switch): a pick.
    func browse(from: String, to: String) {
        let (from, to) = followedPair(from, to)
        // Woodstock remembers the tap as its direction too (`FixedPair.choosing`), for a rider with no memory yet.
        if let pair = config.fixedPair, let way = pair.way(from: from, to: to) { settings = pair.choosing(way, in: settings) }
        pickTrip(TripPair(from: from, to: to))
    }

    /// Back to the trip WhenBoat picks: a transient pair ends.
    func returnToCommute() {
        guard transientRoute != nil else { return }
        transientRoute = nil
        recompute()
    }
    /// Whether the screen shows a pair for a moment (a tapped alert) instead of the rider's trip.
    var isAwayFromCommute: Bool { transientRoute != nil }
    /// Shows a pair (as the timetable names it now) without persisting
    /// anything (a reminder alternative): never a pick, never a look.
    func show(from: String, to: String) {
        let (from, to) = followedPair(from, to)
        if let s = state, s.from.id == from, s.to.id == to { return }
        transientRoute = .init(from: from, to: to)
        recompute()
    }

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
        if case .armed(let text) = outcome { showArmedConfirmation(text, key: plan.key) }
        if case .armed = outcome { remindersDeliverable = true }
        switch outcome {
        case .armed, .armedSilently:
            // An alert the rider sets is a look that counts as a pick (memory only), then the Lock Screen.
            alertSetForTrip(s)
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
            #if DEBUG
            await Diagnostics.dumpPendingNotifications()
            #endif
        }
    }

    /// Removes everything this device stored for the rider, the once-a-day
    /// route-count markers included. Every choice goes back to its default
    /// (route counts off: they are opt-in).
    func resetEverything() {
        Task {
            await scheduler.removeAll()
            recompute()
        }
        #if os(iOS) && !WOODSTOCK
        Task { [defaults] in
            await LiveActivities.endAll(defaults: defaults)
            lockScreenKeys = []
        }
        #endif
        Telemetry.removeMarkers(from: defaults)
        // Every choice back to its default, stored at once: `settings` saves
        // only a change, so the store is written here, never left to the next
        // load (`reloadSettings` on activation, the Mac's popover and window too).
        let fresh = settingsStore.reset()
        // The memory, the pick, the record of having asked and the decision go too: the ask comes back.
        tripDevice = TripDevice()
        deviceStore.remove()
        decisionStore.remove()
        TripFiles.pendingPick(appGroup: config.appGroup, demo: config.demo).remove()
        lastDecision = nil
        tripVisit.reset()
        visitSlot = nil
        location.reset()
        advisoryModel.reset()
        // Back to the timetable the app ships with, switched in one step: a
        // widget or App Intent reading meanwhile never finds an empty store.
        if config.demo {
            DemoData.install(into: store, now: config.clock.now(), network: config.demoNetwork)
        } else if !Self.reinstallBundledTimetable(into: store, now: config.clock.now()) {
            store.removeAll()
        }
        transientRoute = nil
        reminderNotices = []
        reminderToast = nil
        // Woodstock: back to Towards Oakland, with no dock times (`FixedPair.shape`).
        settings = keepingDriverDefaults(fresh)
        setupStage = tripDevice.setup.askedAt == nil ? resetStage() : .none
        recompute()
        writeDecision()
        Task { await refresh() }
    }
}

// MARK: Live Activity (iOS)

extension AppModel {
    /// Whether "Show on Lock Screen" can be offered for a boat leaving then.
    func canShowOnLockScreen(departure: Date) -> Bool {
        #if os(iOS) && !WOODSTOCK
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
        #if os(iOS) && !WOODSTOCK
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

    /// Reminders a renamed trip re-keyed: a confirmation or notice on screen
    /// follows each one (`followRekey`), and so does its Live Activity, or the
    /// rider's choice to have none (`LiveActivities.rekey`).
    func followRekeys(_ rekeyed: [ReminderScheduler.Rekeyed]) async {
        for k in rekeyed { followRekey(k) }
        #if os(iOS) && !WOODSTOCK
        guard !rekeyed.isEmpty else { return }
        for k in rekeyed {
            await LiveActivities.rekey(from: k.old, to: k.reminder, store: store, at: liveMoment, defaults: defaults)
        }
        lockScreenKeys = LiveActivities.keys
        #endif
    }

    fileprivate func endLiveActivity(key: String) async {
        #if os(iOS) && !WOODSTOCK
        await LiveActivities.end(key: key)
        lockScreenKeys = LiveActivities.keys
        #endif
    }

    #if os(iOS) && !WOODSTOCK
    /// The app's instant, the rider's clock style and the timer offset.
    fileprivate var liveMoment: LiveActivityMoment {
        LiveActivityMoment(now: config.clock.now(), style: settings.clockStyle, offset: timerOffset)
    }
    #endif
}
