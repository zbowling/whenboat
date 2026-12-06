import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

/// Woodstock by WhenBoat: the WhenBoat app for the Oakland–Alameda Water
/// Shuttle alone (docs/design/woodstock.md). The same model, engine,
/// reminders, advisories and background refresh as WhenBoat's iPhone and iPad
/// app; only the screen around the answer differs. No watch, Mac, Live
/// Activity, controls or App Intents in v1 (the `WOODSTOCK` build condition
/// leaves them out of the shared code).
@main
struct WoodstockApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var phase
    private let router = NotificationRouter()

    init() {
        UNUserNotificationCenter.current().delegate = router
        // The palette (WhenBoatUI) and the route (AppConfig) both follow Info.plist's WBVariant.
        assert(WBVariant.current == .woodstock && AppConfig.current.fixedPair == Woodstock.pair, "WBVariant must be woodstock")
    }

    var body: some Scene {
        WindowGroup(id: "main") {
            WoodstockRootView()
                .environment(model)
                .environment(\.terminalLabels, Woodstock.dockLabels)
                .onAppear { router.model = model }
                .task { await model.becameActive() }
                // Realtime and advisories are polled only while the answer is on screen.
                .modifier(AnswerVisibility(model: model, phase: phase))
                .onChange(of: phase) { _, p in
                    if p == .active { Task { await model.becameActive() } }
                    if p == .background { model.movedToBackground() }
                }
        }
        .commands { WoodstockCommands(model: model) }
        // System-scheduled refresh, a few times a day: data, reminder reconcile, widgets.
        .backgroundTask(.appRefresh(AppModel.backgroundRefreshIdentifier)) { [model] in await model.backgroundRefresh() }
    }
}

/// The compact screen (iPhone) or the two columns (iPad), and the sheets.
struct WoodstockRootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        @Bindable var model = model
        Group {
            if size == .regular { WideWoodstockScreen() } else { WoodstockScreen() }
        }
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.accent)
        .sheet(item: $model.presentedSheet) { sheet in
            Group {
                switch sheet {
                case .timetable: TimetableView(showsClose: true)
                case .settings: WoodstockSettingsView()
                case .reminder(let id): ReminderSheet(sailingId: id)
                case .notices: NoticesView()
                case .setup, .route:
                    // WhenBoat's commute and route pickers: Woodstock has neither.
                    Color.clear.onAppear { model.presentedSheet = nil }
                }
            }
            .environment(model)
            .environment(\.terminalLabels, Woodstock.dockLabels)
        }
    }
}

/// The iPad's hardware-keyboard menu: ⌘R and ⌘T as in WhenBoat. Space
/// switches direction (`DirectionSwitch`), Esc closes a sheet.
struct WoodstockCommands: Commands {
    let model: AppModel
    var body: some Commands {
        CommandGroup(after: .newItem) {
            Button("Refresh Timetable") { Task { await model.refresh() } }.keyboardShortcut("r")
            Button("Full Timetable") { model.presentedSheet = .timetable }.keyboardShortcut("t")
        }
    }
}
