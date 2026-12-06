import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

@main
struct WhenBoatApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var phase
    private let router = NotificationRouter()

    init() {
        UNUserNotificationCenter.current().delegate = router
        #if os(iOS)
        WatchBridge.shared.activate()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .onAppear { router.model = model }
                .onOpenURL { model.open($0) }
                .task { await model.becameActive() }
                .onChange(of: phase) { _, p in if p == .active { Task { await model.becameActive() } } }
        }
        #if os(macOS)
        .defaultSize(width: 860, height: 640)
        .commands { WhenBoatCommands(model: model) }
        #endif

        #if os(macOS)
        MenuBarExtra(isInserted: Binding(get: { model.settings.showInMenuBar }, set: { model.settings.showInMenuBar = $0 })) {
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
        .background(WB.paper.ignoresSafeArea())
        .tint(WB.ink)
        .sheet(item: $model.presentedSheet) { sheet in
            Group {
                switch sheet {
                case .timetable: TimetableView(showsClose: true)
                case .settings: SettingsView()
                case .setup: CommuteSetupView()
                case .route: RoutePickerView()
                case .reminder(let id): ReminderSheet(sailingId: id)
                }
            }
            .environment(model)
            #if os(macOS)
            .frame(minWidth: 440, minHeight: 520)
            #endif
        }
    }
}

#if os(macOS)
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
#endif
