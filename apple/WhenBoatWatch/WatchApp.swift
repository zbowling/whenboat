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
            let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "WBAPIBase") as? String ?? "http://localhost:8787")!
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

struct WatchClockView: View {
    @Environment(WatchModel.self) private var model
    var body: some View {
        ScrollView {
            if let s = model.state {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(s.from.shortName) → \(s.to.shortName)").font(.footnote).foregroundStyle(WB.ink2).lineLimit(2)
                    Text(s.answer.text.headline).font(.system(.title2, weight: .bold).monospacedDigit()).foregroundStyle(WB.ink)
                        .minimumScaleFactor(0.7)
                    Text(s.answer.text.detail).font(.footnote.monospacedDigit()).foregroundStyle(WB.ink)
                    if let n = s.answer.text.next { Text(n).font(.footnote.monospacedDigit()).foregroundStyle(WB.ink2) }
                    ForEach(s.answer.text.notes, id: \.self) { Text($0).font(.caption2) }
                    if let zone = s.answer.text.zoneNote { Text(zone).font(.caption2).foregroundStyle(WB.ink2) }
                    if s.synthetic { Text("Demo timetable").font(.caption2.weight(.semibold)).foregroundStyle(WB.accent) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Engine.spokenSummary(s.answer, style: s.style))
            } else {
                Text("Open WhenBoat on your iPhone, or wait for the timetable to download.").font(.footnote)
            }
        }
        .containerBackground(WB.paper, for: .navigation)
    }
}
