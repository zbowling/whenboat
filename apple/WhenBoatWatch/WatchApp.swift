import SwiftUI
import WatchConnectivity
import WatchKit
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// A minimal watch app: the answer for the active commute, readable at a glance.
/// Settings arrive from the phone; the watch downloads its own timetable.
@main
struct WhenBoatWatchApp: App {
    @State private var model = WatchModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WatchClockView().environment(model)
                .task { await model.becameActive() }
                .onChange(of: phase) { _, p in if p == .active { Task { await model.becameActive() } } }
        }
        // System-scheduled refresh, a few times a day: data and complications.
        .backgroundTask(.appRefresh(WatchModel.refreshIdentifier)) { [model] in await model.backgroundRefresh() }
    }
}

@MainActor
@Observable
final class WatchModel: NSObject, WCSessionDelegate {
    static let refreshIdentifier = "refresh"
    /// Days of timetable the watch keeps (from yesterday).
    static let windowDays = 7

    let appGroup = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
    let demo = UserDefaults.standard.bool(forKey: "WBDemo")
    let clock: WBClock
    /// `-WBFixedNow`: screenshots and tests pin the clock, so nothing ticks.
    let pinned: Bool
    let store: SnapshotStore
    let settingsStore: SettingsStore
    private(set) var state: ClockState?
    private var tick: Task<Void, Never>?

    override init() {
        let fixed = UserDefaults.standard.string(forKey: "WBFixedNow").flatMap(WBTime.parse)
        clock = fixed.map(WBClock.fixed) ?? .system
        pinned = fixed != nil
        // Demo mode never touches the watch's real cache or settings.
        store = SnapshotStore.shared(appGroup: appGroup, demo: demo)
        settingsStore =
            demo
            ? SettingsStore(defaults: UserDefaults(suiteName: "whenboat.demo") ?? .standard)
            : SettingsStore.shared(appGroup: appGroup)
        super.init()
        if !demo {
            // The timetable that ships with the app, so the watch answers before
            // its first download (a week ahead is plenty on the wrist).
            BundledTimetable.installIfNeeded(into: store, from: .main, now: clock.now(), maxDays: Self.windowDays + 1)
        }
        if demo {
            DemoData.install(into: store, now: clock.now())
            var s = settingsStore.load()
            if s.commutes.isEmpty { s.commutes = [DemoData.commute]; s.defaultCommuteId = DemoData.commute.id }
            settingsStore.save(s)
        } else if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
        recompute()
    }

    /// Recomputes, then wakes once at the next instant anything shown can change.
    func recompute() {
        store.invalidate()
        let now = clock.now()
        state = ClockState.make(settings: settingsStore.load(), store: store, now: now)
        tick?.cancel()
        guard !pinned else { return }
        let wake = state?.nextRefresh(now: now) ?? now.addingTimeInterval(3600)
        let delay = max(0.05, wake.timeIntervalSince(now))
        tick = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.recompute()
        }
    }

    /// Wrist raise, relaunch or first launch: a fresh answer, and data when stale.
    func becameActive() async {
        recompute()
        let stale = store.state.lastSync.map { clock.now().timeIntervalSince($0) > 3 * 3600 } ?? true
        if stale || store.isEmpty { await refresh() }
        scheduleBackgroundRefresh()
    }

    func refresh() async {
        if !demo {
            let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "WBAPIBase") as? String ?? "https://api.whenboat.com")!
            await SyncEngine(config: .init(baseURL: base, windowDays: Self.windowDays), store: store).refresh(now: clock.now())
        }
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    func backgroundRefresh() async {
        await refresh()
        scheduleBackgroundRefresh()
    }

    func scheduleBackgroundRefresh() {
        guard !demo else { return }
        // The userInfo names the SwiftUI `.appRefresh` task that handles it.
        WKApplication.shared().scheduleBackgroundRefresh(
            withPreferredDate: clock.now().addingTimeInterval(4 * 3600), userInfo: Self.refreshIdentifier as NSString
        ) { _ in }
    }

    private func apply(_ data: Data) {
        settingsStore.save(SettingsCodec.decode(data))
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: (any Error)?)
    {
        guard activationState == .activated else { return }
        // The latest context the phone sent, then ask for the current settings.
        if let data = session.receivedApplicationContext["settings"] as? Data {
            Task { @MainActor in self.apply(data) }
        }
        guard session.isReachable else { return }
        session.sendMessage(
            [Self.requestKey: "settings"],
            replyHandler: { reply in
                guard let data = reply["settings"] as? Data else { return }
                Task { @MainActor in self.apply(data) }
            }, errorHandler: nil)
    }

    nonisolated static let requestKey = "request"

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        guard let data = context["settings"] as? Data else { return }
        Task { @MainActor in self.apply(data) }
    }
}

/// The short route, the answer (44 pt number with its unit), the detail and
/// the next line, then the wave without the boat. Always the dark tokens.
struct WatchClockView: View {
    @Environment(WatchModel.self) private var model

    var body: some View {
        ScrollView {
            if let s = model.state {
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(s.from.shortName) → \(s.to.shortName)")
                        .font(.helvetica(14, .medium, relativeTo: .footnote))
                        .foregroundStyle(WB.ink2)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    AnswerText(answer: s.answer, style: s.style, numberSize: 44, compact: true)
                        .padding(.top, 6)
                    WaveFoot(showsBoat: false, height: 18).padding(.top, 6)
                    if s.synthetic {
                        Text("Demo timetable").font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                            .padding(.top, 2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Text("Getting the timetable…")
                    .font(.helvetica(15, .medium, relativeTo: .body))
                    .foregroundStyle(WB.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .background(WB.bg.ignoresSafeArea())
    }
}
