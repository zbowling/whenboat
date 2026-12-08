import SwiftUI
import WatchConnectivity
import WatchKit
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// A minimal watch app: the answer for the trip the phone would show, readable
/// at a glance. Settings and the decision (never the trip memory) arrive from
/// the phone; the watch downloads its own timetable.
@main
struct WhenBoatWatchApp: App {
    @State private var model = WatchModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WatchClockView().environment(model)
                // One trigger per activation, launch included (`initial`): a
                // launch task as well would refresh and start polling twice.
                .onChange(of: phase, initial: true) { _, p in
                    if p == .active { Task { await model.becameActive() } } else { model.stopRealtime() }
                }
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
    /// The decision the phone last sent: a file outside backups, which the complications read too.
    let decisionStore: TripFileStore<TripDecision>
    /// Nil in demo mode, which never reaches the network.
    let sync: SyncEngine?
    private(set) var state: ClockState?
    private var tick: Task<Void, Never>?
    private var realtimePoll: Task<Void, Never>?
    /// The activation in progress: another that arrives meanwhile joins it.
    private var activation: Task<Void, Never>?
    /// Whether the app is on screen: polling never starts otherwise (the
    /// wrist can drop while a refresh is still in flight).
    private var active = false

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
        decisionStore = TripFiles.decision(appGroup: appGroup, demo: demo)
        let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "WBAPIBase") as? String ?? "https://api.whenboat.com")!
        sync = demo ? nil : SyncEngine(config: .init(baseURL: base, windowDays: Self.windowDays), store: store)
        super.init()
        if !demo {
            // The timetable that ships with the app, so the watch answers before
            // its first download (a week ahead is plenty on the wrist).
            BundledTimetable.installIfNeeded(into: store, from: .main, now: clock.now(), maxDays: Self.windowDays + 1)
        }
        if demo {
            DemoData.install(into: store, now: clock.now())
            settingsStore.save(DemoData.tripSettings(settingsStore.load()))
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
        let settings = settingsStore.load()
        state =
            demo
            ? TripSurface.demoState(settings: settings, store: store, now: now)
            : TripSurface.state(settings: settings, store: store, decision: decisionStore.load(), now: now)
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

    /// Wrist raise, relaunch or first launch: a fresh answer, data when stale,
    /// and the realtime overlay (cancellations, estimates) while the app is up.
    /// Overlapping calls share one activation: one manifest check, one poll.
    func becameActive() async {
        active = true
        if let activation { return await activation.value }
        let task = Task { await activate() }
        activation = task
        await task.value
        activation = nil
    }

    private func activate() async {
        recompute()
        let stale = store.state.lastSync.map { clock.now().timeIntervalSince($0) > 3 * 3600 } ?? true
        if stale || store.isEmpty { await refresh() }
        startRealtime()
        scheduleBackgroundRefresh()
    }

    func refresh() async {
        if let sync { await sync.refresh(now: clock.now()) }
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// Polls the overlay at the manifest's interval while the app is active
    /// (the manifest sync above may just have turned realtime on).
    private func startRealtime() {
        realtimePoll?.cancel()
        realtimePoll = nil
        guard let sync, active else { return }
        realtimePoll = Task { [weak self] in
            await sync.pollRealtime {
                await MainActor.run {
                    self?.recompute()
                    WidgetCenter.shared.reloadAllTimelines()
                }
            }
        }
    }

    func stopRealtime() {
        active = false
        realtimePoll?.cancel()
        realtimePoll = nil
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

    private func apply(_ data: Data, decision: TripDecision?) {
        settingsStore.save(SettingsCodec.decode(data))
        // No decision with the settings means the phone has none (`Forget my trips`, a reset).
        if let decision { decisionStore.save(decision) } else { decisionStore.remove() }
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: (any Error)?)
    {
        guard activationState == .activated else { return }
        // The latest context the phone sent, then ask for the current settings.
        let latest = Self.payload(session.receivedApplicationContext)
        if let latest { Task { @MainActor in self.apply(latest.settings, decision: latest.decision) } }
        guard session.isReachable else { return }
        session.sendMessage(
            [Self.requestKey: "settings"],
            replyHandler: { reply in
                guard let p = Self.payload(reply) else { return }
                Task { @MainActor in self.apply(p.settings, decision: p.decision) }
            }, errorHandler: nil)
    }

    nonisolated static let requestKey = "request"

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        guard let p = Self.payload(context) else { return }
        Task { @MainActor in self.apply(p.settings, decision: p.decision) }
    }

    /// The settings and the decision of one message, as Sendable values.
    nonisolated static func payload(_ context: [String: Any]) -> (settings: Data, decision: TripDecision?)? {
        guard let data = context["settings"] as? Data else { return nil }
        return (data, (context["decision"] as? Data).flatMap { try? JSONDecoder.wb.decode(TripDecision.self, from: $0) })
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
                    // The text keeps the system's side margins so nothing slides under
                    // the rounded corners; the wave below still runs edge to edge.
                    VStack(alignment: .leading, spacing: 0) {
                        Text("\(s.from.shortName) → \(s.to.shortName)")
                            .font(.helvetica(14, .medium, relativeTo: .footnote))
                            .foregroundStyle(WB.ink2)
                            .lineLimit(2)
                            .fixedSize(horizontal: false, vertical: true)
                        // Demo data is always marked, on the first screen (not below the scroll).
                        if s.synthetic {
                            Text("Demo timetable").font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                        }
                        AnswerText(answer: s.answer, style: s.style, numberSize: 44, compact: true)
                            .padding(.top, 6)
                    }
                    .scenePadding(.horizontal)
                    WaveFoot(showsBoat: false, height: 18).padding(.top, 6)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Text("Getting the timetable…")
                    .font(.helvetica(15, .medium, relativeTo: .body))
                    .foregroundStyle(WB.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .scenePadding(.horizontal)
            }
        }
        .background(WB.bg.ignoresSafeArea())
    }
}
