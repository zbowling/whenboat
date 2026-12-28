import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

/// Woodstock by WhenBoat: the WhenBoat app for the Oakland–Alameda Water
/// Shuttle alone (docs/design/woodstock.md). The same model, engine,
/// reminders, advisories and background refresh as WhenBoat's iPhone and iPad
/// app; only the screen around the answer differs. No watch, Mac, Live
/// Activity, controls or WhenBoat's App Intents in v1 (the `WOODSTOCK` build
/// condition leaves them out of the shared code); its own two App Shortcuts
/// are `Woodstock/Intents`.
@main
struct WoodstockApp: App {
    @State private var model = AppModel()
    @UIApplicationDelegateAdaptor(PushAppDelegate.self) private var appDelegate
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
                .onAppear { router.ready(model) }
                .task { await model.becameActive() }
                // Realtime and advisories are polled only while the answer is on screen.
                .modifier(AnswerVisibility(model: model, phase: phase))
                .modifier(ReviewPrompt(model: model))
                .modifier(AgeCheckPrompt(model: model))
                .modifier(SharingCover(model: model))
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
        let covered = model.setupStage != .none
        // The tabs, as in WhenBoat: the answer, where the shuttle is now, and Settings.
        TabView(selection: $model.mainTab) {
            Tab("Next boat", systemImage: "clock", value: AppModel.MainTab.next) {
                Group {
                    if size == .regular { WideWoodstockScreen() } else { WoodstockScreen() }
                }
                .wbArrives(model.mainTab)
                .underSetup(covered)
            }
            Tab("Live boat", systemImage: "location.north", value: AppModel.MainTab.live) {
                LiveBoatsView(defaults: model.defaults, api: model.config.demo ? nil : model.config.apiBase, scope: Woodstock.liveBoats)
                    .underSetup(covered)
            }
            Tab("Settings", systemImage: "gearshape", value: AppModel.MainTab.settings) {
                WoodstockSettingsView().wbArrives(model.mainTab).underSetup(covered)
            }
        }
        // Under the first run nothing can be tapped or read (`underSetup` hides each tab's content).
        .allowsHitTesting(!covered)
        .accessibilityHidden(covered)
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.accent)
        // First run: the one ask (`Which dock are you nearer?`), over the screen.
        .overlay { SetupCover() }
        .alert(
            TripSetup.Note.title,
            isPresented: Binding(
                get: { model.migrationNote != nil && model.setupStage == .none }, set: { if !$0 { model.migrationNote = nil } })
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.migrationNote?.message ?? "")
        }
        .sheet(item: $model.presentedSheet, onDismiss: model.sheetClosed) { sheet in
            Group {
                switch sheet {
                case .timetable: TimetableView(showsClose: true)
                case .reminder(let id): ReminderSheet(sailingId: id)
                case .notices: NoticesView()
                case .turnOnLocation(let reason): LocationSheet(reason: reason)
                case .route, .pickFrom, .pickTo, .settings, .leavingFrom, .arriveBy:
                    // WhenBoat's terminal picker (Woodstock has its switch), its trip's two ends, and the Mac's Settings.
                    Color.clear.onAppear { model.presentedSheet = nil }
                }
            }
            .environment(model)
            .environment(\.terminalLabels, Woodstock.dockLabels)
        }
        .wbAllowsMoves(still: AppModel.stillTrack)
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
        CommandGroup(replacing: .appSettings) {
            Button("Settings") { model.mainTab = .settings }.keyboardShortcut(",")
        }
    }
}
