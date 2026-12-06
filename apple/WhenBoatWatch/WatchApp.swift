import SwiftUI
import WatchConnectivity
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// A minimal watch app: the answer for the active commute, readable at a glance.
/// Settings arrive from the phone; the watch downloads its own timetable.
@main
struct WhenBoatWatchApp: App {
    @State private var model = WatchModel()
    var body: some Scene {
        WindowGroup {
            WatchClockView().environment(model).task { await model.refresh() }
        }
    }
}

@MainActor
@Observable
final class WatchModel: NSObject, WCSessionDelegate {
    let appGroup = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
    let demo = UserDefaults.standard.bool(forKey: "WBDemo")
    let fixedNow = UserDefaults.standard.string(forKey: "WBFixedNow").flatMap(WBTime.parse)
    let store: SnapshotStore
    let settingsStore: SettingsStore
    private(set) var state: ClockState?

    override init() {
        store = SnapshotStore.shared(appGroup: appGroup, demo: false)
        settingsStore = SettingsStore.shared(appGroup: appGroup)
        super.init()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
        if demo {
            DemoData.install(into: store, now: fixedNow ?? Date())
            var s = settingsStore.load()
            if s.commutes.isEmpty { s.commutes = [DemoData.commute]; s.defaultCommuteId = DemoData.commute.id }
            settingsStore.save(s)
        }
        recompute()
    }

    func recompute() {
        store.invalidate()
        state = ClockState.make(settings: settingsStore.load(), store: store, now: fixedNow ?? Date())
    }

    func refresh() async {
        if !demo {
            let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "WBAPIBase") as? String ?? "http://localhost:8787")!
            await SyncEngine(config: .init(baseURL: base, windowDays: 3), store: store).refresh(now: Date())
        }
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: (any Error)?)
    {}

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        guard let data = context["settings"] as? Data else { return }
        let settings = SettingsCodec.decode(data)
        Task { @MainActor in
            self.settingsStore.save(settings)
            self.recompute()
            WidgetCenter.shared.reloadAllTimelines()
        }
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
