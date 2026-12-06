import Foundation
import Observation
import SwiftUI
import UserNotifications
import WhenBoatKit

#if canImport(WidgetKit)
import WidgetKit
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

    var settings: UserSettings {
        didSet {
            settingsStore.save(settings)
            recompute()
            #if os(iOS)
            WatchBridge.shared.push(settings: settings)
            #endif
        }
    }
    private(set) var state: ClockState?
    private(set) var now: Date
    private(set) var syncing = false
    var notice: String?
    var reminderToast: String?
    var focusedSailingId: String?
    var presentedSheet: Sheet?

    enum Sheet: Identifiable, Hashable {
        case timetable, settings, setup, route
        case reminder(sailingId: String)
        var id: String { "\(self)" }
    }

    private var tick: Task<Void, Never>?

    init(config: AppConfig = .current) {
        self.config = config
        // Demo mode never touches the rider's real settings or cache.
        let suite = config.demo ? "whenboat.demo" : config.appGroup
        let defaults = suite.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        settingsStore = SettingsStore(defaults: defaults)
        store = SnapshotStore.shared(appGroup: config.appGroup, demo: config.demo)
        sync = SyncEngine(config: .init(baseURL: config.apiBase), store: store)
        scheduler = ReminderScheduler(defaults: defaults)
        telemetry = Telemetry(baseURL: config.apiBase, platform: config.platform, appVersion: config.appVersion, suiteName: suite)
        let start = config.clock.now()
        now = start
        var s = settingsStore.load()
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
        settings = s
        recompute()
        if let open = config.openSheet { presentedSheet = Self.sheet(from: open, state: state) }
    }

    // MARK: Time

    func recompute() {
        now = config.clock.now()
        store.invalidate()
        state = ClockState.make(settings: settings, store: store, now: now)
        scheduleNextTick()
    }

    private func scheduleNextTick() {
        tick?.cancel()
        guard config.fixedNow == nil else { return }
        var wake = state?.nextChange ?? now.addingTimeInterval(3600)
        if let d = state?.direction?.nextAutoChange, d < wake { wake = d }
        let delay = max(0.05, wake.timeIntervalSince(now))
        tick = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.recompute()
        }
    }

    // MARK: Data

    func becameActive() async {
        recompute()
        if !config.demo {
            let stale = store.state.lastSync.map { now.timeIntervalSince($0) > 3 * 3600 } ?? true
            if stale || store.isEmpty { await refresh() }
            await sync.refreshRealtime()
        }
        await afterDataChange()
    }

    func refresh() async {
        guard !config.demo, !syncing else { return }
        syncing = true
        defer { syncing = false }
        let outcome = await sync.refresh(now: config.clock.now())
        if case .failed = outcome, store.isEmpty {
            notice = "Couldn't download the timetable. Check your connection — WhenBoat works offline once it has one."
        }
        await afterDataChange()
    }

    private func afterDataChange() async {
        recompute()
        let messages = await scheduler.reconcile(store: store, now: now, style: settings.clockStyle)
        if let m = messages.first { notice = m }
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
        if let s = state {
            await telemetry.routeUsed(
                region: s.board.region, from: s.from.id, to: s.to.id,
                source: s.direction == nil ? "browse" : "commute",
                today: WBTime.localDate(now, s.board.timeZone), enabled: settings.telemetryEnabled)
        }
    }

    // MARK: Intent

    /// One-handed flip. Lasts until the next window end, shown in the caption.
    func flipDirection() {
        if settings.browsing || settings.defaultCommute == nil {
            settings.browseRoute = settings.browseRoute.flipped
            return
        }
        guard let current = state?.direction else { return }
        settings.directionOverride = DirectionOverride(direction: current.direction.flipped, setAt: config.clock.now())
    }

    func browse(from: String, to: String) {
        settings.browseRoute = .init(from: from, to: to)
        settings.browsing = true
    }

    func returnToCommute() {
        settings.browsing = false
        settings.directionOverride = nil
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
        recompute()
        #if DEBUG
        await Diagnostics.dumpPendingNotifications()
        #endif
        return outcome
    }

    func removeReminder(key: String) {
        scheduler.remove(key: key)
        recompute()
    }

    func resetEverything() {
        scheduler.removeAll()
        settingsStore.reset()
        store.removeAll()
        settings = UserSettings()
        Task { await refresh() }
    }

    static func sheet(from arg: String, state: ClockState?) -> Sheet? {
        switch arg {
        case "timetable": return .timetable
        case "settings": return .settings
        case "setup": return .setup
        case "reminder": return state?.answer.primary.map { .reminder(sailingId: $0.sailing.id) }
        default: return nil
        }
    }

    /// whenboat://board?from=…&to=… and whenboat://sailing/<id>
    func open(_ url: URL) {
        guard url.scheme == "whenboat" else { return }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let q = { (n: String) in items.first { $0.name == n }?.value }
        switch url.host {
        case "board":
            if let f = q("from"), let t = q("to") { browse(from: f, to: t) }
        case "commute":
            returnToCommute()
        case "sailing":
            if let f = q("from"), let t = q("to") { browse(from: f, to: t) }
            focusedSailingId = url.pathComponents.dropFirst().first
            presentedSheet = .timetable
        default: break
        }
    }
}

/// Opens the right sailing when a leave alert is tapped.
final class NotificationRouter: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    weak var model: AppModel?

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        guard let id = info["sailingId"] as? String, let from = info["from"] as? String, let to = info["to"] as? String else { return }
        let url = URL(string: "whenboat://sailing/\(id)?from=\(from)&to=\(to)")!
        await MainActor.run { model?.open(url) }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }
}
