import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

@main
struct WhenBoatApp: App {
    @State private var model = AppModel()
    #if os(macOS)
    @NSApplicationDelegateAdaptor(MacAppDelegate.self) private var appDelegate
    #endif
    @Environment(\.scenePhase) private var phase
    private let router = NotificationRouter()

    init() {
        UNUserNotificationCenter.current().delegate = router
        #if os(iOS)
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
                .onAppear { router.model = model }
                .onOpenURL { model.open($0) }
                .task { await model.becameActive() }
                // Realtime is polled only while the answer is on screen.
                .modifier(AnswerVisibility(model: model, phase: phase))
                .onChange(of: phase) { _, p in
                    if p == .active { Task { await model.becameActive() } }
                    if p == .background { model.movedToBackground() }
                }
        }
        #if os(macOS)
        .defaultSize(width: 860, height: 640)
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
            MenuBarPopover().environment(model).frame(width: 340)
        } label: {
            MenuBarLabel(model: model)
        }
        .menuBarExtraStyle(.window)

        Settings {
            SettingsView().environment(model).frame(width: 520, height: 620)
        }
        #endif
    }

    /// The main window (Mac) or the app's scene (iPhone, iPad).
    static let sceneSurface = "scene"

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

/// Tells the model whether the main scene shows the answer (realtime is
/// polled only then). iPhone and iPad follow the app-wide phase, so an iPad
/// window closing while another stays open doesn't stop polling. The Mac
/// follows the window itself: the app stays active when its window closes in
/// menu-bar mode.
struct AnswerVisibility: ViewModifier {
    let model: AppModel
    let phase: ScenePhase

    func body(content: Content) -> some View {
        #if os(macOS)
        content.background(WindowVisibility { model.setVisible(WhenBoatApp.sceneSurface, $0) })
        #else
        content
            .onAppear { model.setVisible(WhenBoatApp.sceneSurface, phase == .active) }
            .onChange(of: phase) { _, p in model.setVisible(WhenBoatApp.sceneSurface, p == .active) }
        #endif
    }
}

/// Chooses the compact (iPhone, popover) or two-column (iPad, Mac window) layout.
struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        @Bindable var model = model
        Group {
            #if os(macOS)
            WideClockScreen()
            #else
            if size == .regular { WideClockScreen() } else { ClockScreen() }
            #endif
        }
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.blue)
        .sheet(item: $model.presentedSheet) { sheet in
            Group {
                switch sheet {
                case .timetable: TimetableView(showsClose: true)
                case .settings: SettingsView()
                case .setup:
                    // In a stack so "Time my walk" and the walking estimate can open.
                    NavigationStack {
                        CommuteSetupView().toolbar {
                            ToolbarItem(placement: .cancellationAction) { Button("Close") { model.presentedSheet = nil } }
                        }
                    }
                case .route: RoutePickerView()
                case .reminder(let id): ReminderSheet(sailingId: id)
                case .notices: NoticesView()
                }
            }
            .environment(model)
            #if os(macOS)
            .frame(minWidth: 440, minHeight: 520)
            #endif
        }
    }
}

/// How a control asks for a sheet. The main window presents it in place; the
/// Mac menu-bar popover first brings the main window forward, where sheets attach.
struct PresentSheetAction: Sendable {
    let action: @MainActor @Sendable (AppModel.Sheet) -> Void
    @MainActor func callAsFunction(_ sheet: AppModel.Sheet) { action(sheet) }
}

extension EnvironmentValues {
    @Entry var presentSheet: PresentSheetAction?
}

/// Keyboard commands: the Mac menu bar, and the iPad's hardware-keyboard menu.
struct WhenBoatCommands: Commands {
    let model: AppModel
    var body: some Commands {
        CommandGroup(after: .newItem) {
            Button("Refresh Timetable") { Task { await model.refresh() } }.keyboardShortcut("r")
            Button("Switch Direction") { model.flipDirection() }.keyboardShortcut("d")
            Button("Full Timetable") { model.presentedSheet = .timetable }.keyboardShortcut("t")
        }
    }
}
