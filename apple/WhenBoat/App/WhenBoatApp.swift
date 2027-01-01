// The app's tabs, sheets and keyboard commands, and on the Mac its menu bar and its
// Settings window (docs/surfaces.md "Tabs").

import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

@main
struct WhenBoatApp: App {
    @State private var model = AppModel()
    #if os(macOS)
    @NSApplicationDelegateAdaptor(MacAppDelegate.self) private var appDelegate
    #else
    @UIApplicationDelegateAdaptor(PushAppDelegate.self) private var appDelegate
    #endif
    @Environment(\.scenePhase) private var phase
    private let router = NotificationRouter()

    init() {
        UNUserNotificationCenter.current().delegate = router
        #if os(iOS)
        // The leave alert's `On my way` action, and the answers to the question after a trip.
        UNUserNotificationCenter.current().setNotificationCategories([LeaveAlertCategory.category, TripCheckAlert.category])
        let config = AppConfig.current
        WatchBridge.shared.activate(
            settingsStore: config.demo
                ? nil : SettingsStore(defaults: config.settingsSuite.flatMap(UserDefaults.init(suiteName:)) ?? .standard))
        #endif
    }

    var body: some Scene {
        WindowGroup(id: "main") {
            RootView()
                .environment(model)
                .onAppear { router.ready(model) }
                .onOpenURL { model.open($0) }
                // A window that is already open takes the link. The Mac would open another for each one, with its own map.
                .handlesExternalEvents(preferring: ["*"], allowing: ["*"])
                .task { await model.becameActive() }
                // Realtime is polled only while the answer is on screen.
                .modifier(AnswerVisibility(model: model, phase: phase))
                .modifier(ReviewPrompt(model: model))
                .modifier(AgeCheckPrompt(model: model))
                .modifier(SharingCover(model: model))
                .onChange(of: phase) { _, p in
                    if p == .active { Task { await model.becameActive() } }
                    if p == .background { model.movedToBackground() }
                }
        }
        #if os(macOS)
        .defaultSize(width: 860, height: 840)
        // Menu-bar app by default: no window at launch unless the rider chose "Show in Dock".
        .defaultLaunchBehavior(model.settings.showInDock ? .presented : .suppressed)
        #endif
        .commands { WhenBoatCommands(model: model) }
        #if os(iOS)
        // System-scheduled refresh, a few times a day: data, reminder reconcile, widgets.
        .backgroundTask(.appRefresh(AppModel.backgroundRefreshIdentifier)) { [model] in await model.backgroundRefresh() }
        #endif

        #if os(macOS)
        MenuBarExtra(isInserted: menuBarInserted) {
            MenuBarPopover().environment(model).frame(width: 340).modifier(AgeCheckPrompt(model: model))
        } label: {
            // With no window at launch, the menu bar is what makes an alert's tap land.
            MenuBarLabel(model: model).onAppear { router.ready(model) }
        }
        .menuBarExtraStyle(.window)

        Settings {
            SettingsView().environment(model).frame(width: 520, height: 620).modifier(AgeCheckPrompt(model: model))
        }
        #endif
    }

    #if os(macOS)
    /// Always inserted while WhenBoat has no Dock icon (it would be unreachable
    /// otherwise). Writes only on a real change: MenuBarExtra writes this binding
    /// while it is being built.
    private var menuBarInserted: Binding<Bool> {
        Binding(
            get: { model.settings.showInMenuBar || !model.settings.showInDock },
            set: { inserted in
                guard model.settings.showInDock, inserted != model.settings.showInMenuBar else { return }
                model.settings.showInMenuBar = inserted
            })
    }
    #endif
}

/// Chooses the compact (iPhone) or wide (iPad, Mac window) layout.
struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var size
    #if os(macOS)
    @Environment(\.openWindow) private var openWindow
    #endif

    var body: some View {
        @Bindable var model = model
        let covered = model.isCovered
        TabView(selection: $model.mainTab) {
            Tab("Next boat", systemImage: "clock", value: AppModel.MainTab.next) {
                Group {
                    #if os(macOS)
                    WideClockScreen()
                    #else
                    if size == .regular { WideClockScreen() } else { ClockScreen() }
                    #endif
                }
                .wbArrives(model.mainTab)
                .underSetup(covered)
            }
            Tab("Live boats", systemImage: "location.north", value: AppModel.MainTab.live) {
                LiveBoatsView(defaults: model.defaults, api: model.config.demo ? nil : model.config.apiBase).underSetup(covered)
            }
            #if os(iOS)
            Tab("Settings", systemImage: "gearshape", value: AppModel.MainTab.settings) {
                SettingsView().wbArrives(model.mainTab).underSetup(covered)
            }
            #endif
        }
        // Under the first run nothing can be tapped or read (`underSetup` hides each tab's content).
        .allowsHitTesting(!covered)
        .accessibilityHidden(covered)
        #if os(macOS)
        // With the menu-bar icon off, this window is what can open the main window again after it closes.
        .onAppear {
            guard MenuBarContextMenu.shared.openMain == nil else { return }
            let openWindow = openWindow
            MenuBarContextMenu.shared.openMain = { MenuBarPopover.showMainWindow(openWindow) }
        }
        #endif
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.blue)
        // The first run covers the main screen until it's answered (commute-model.md "Setting up").
        .overlay { SetupCover() }
        .alert(
            TripSetup.Note.title,
            isPresented: Binding(
                get: { model.migrationNote != nil && !model.isCovered }, set: { if !$0 { model.closeMigrationNote() } })
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.migrationNote?.message ?? "")
        }
        .sheet(item: $model.presentedSheet, onDismiss: model.sheetClosed) { sheet in
            Group {
                switch sheet {
                case .timetable: TimetableView()
                case .settings: SettingsView()
                case .route, .pickFrom: TripPickerSheet(stop: .from)
                case .pickTo: TripPickerSheet(stop: .to)
                case .reminder(let id): ReminderSheet(sailingId: id)
                case .notices: NoticesView()
                case .turnOnLocation(let reason): LocationSheet(reason: reason)
                case .leavingFrom: LeavingFromSheet()
                case .arriveBy: ArriveBySheet()
                }
            }
            .environment(model)
            #if os(macOS)
            // Arrive by has room for the places above its pinned answer.
            // The picker has room for its map beside the list.
            .frame(minWidth: sheet.isPicker ? 760 : 440, minHeight: sheet == .arriveBy ? 680 : sheet.isPicker ? 560 : 520)
            #endif
        }
        .wbAllowsMoves(still: AppModel.stillTrack)
    }
}

/// Keyboard commands: the Mac menu bar, and the iPad's hardware-keyboard menu.
struct WhenBoatCommands: Commands {
    let model: AppModel
    var body: some Commands {
        CommandGroup(after: .newItem) {
            Button("Refresh Timetable") { Task { await model.refresh() } }.keyboardShortcut("r")
            Button("Switch Direction") { model.flipDirection() }.keyboardShortcut("d").disabled(model.heldTrip != nil)
            Button("Full Timetable") { model.presentedSheet = .timetable }.keyboardShortcut("t")
        }
        #if os(iOS)
        CommandGroup(replacing: .appSettings) {
            Button("Settings") { model.mainTab = .settings }.keyboardShortcut(",")
        }
        #endif
        #if DIRECT_DISTRIBUTION
        CommandGroup(after: .appInfo) {
            CheckForUpdatesButton()
        }
        #endif
    }
}
