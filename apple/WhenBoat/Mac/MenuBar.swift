// The Mac's menu-bar icon with its short time, and the popover it opens
// (docs/design/surfaces.md "Mac menu bar").

#if os(macOS)
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The WhenBoat mark alone, plus only a short time when there is one to leave for:
/// "12 min" under an hour, otherwise the stable "Leave 5:00", or "Leave now".
/// Never the app name or a long sentence; the popover has the details.
/// Updates only at text-change instants.
struct MenuBarLabel: View {
    let model: AppModel
    @MainActor private static var openedSettings = false
    @Environment(\.openWindow) private var openWindow
    @Environment(\.openSettings) private var openSettings

    var body: some View {
        HStack(spacing: 4) {
            Image(nsImage: Self.mark)
            if let title = shortTitle { Text(title).monospacedDigit() }
        }
        .accessibilityLabel(model.state.map(\.answer.spoken) ?? "WhenBoat")
        // "Times in Pacific Time" when the Mac is in another zone.
        .help(model.state?.answer.text.zoneNote ?? "WhenBoat")
        // The right-click menu reaches the main window and Settings through these.
        .onAppear {
            let (openWindow, openSettings) = (openWindow, openSettings)
            MenuBarContextMenu.shared.openMain = { MenuBarPopover.showMainWindow(openWindow) }
            MenuBarContextMenu.shared.openSettings = { MenuBarPopover.openSettingsAlone(openSettings) }
            // `-WBOpen settings` (or `settings/<page>`) opens the Settings window once at launch.
            if let open = model.config.openSheet, open == "settings" || open.hasPrefix("settings/"), !Self.openedSettings {
                Self.openedSettings = true
                MenuBarPopover.openSettingsAlone(openSettings)
            }
            #if DEBUG
            // `-WBStoreShot <folder>`: the store screenshots' in-process capture.
            StoreShot.start(openWindow: openWindow, model: model)
            #endif
        }
    }

    private var shortTitle: String? {
        guard let s = model.state, s.answer.state == .leave || s.answer.state == .leaveNow else { return nil }
        return s.compactTitle(now: model.now)
    }

    /// The mark as a template image sized for the menu bar (2:1, 14 pt tall).
    static let mark: NSImage = {
        let source = NSImage(named: "Mark") ?? NSImage(systemSymbolName: "ferry", accessibilityDescription: "WhenBoat")!
        let size = NSSize(width: 28, height: 14)
        let image = NSImage(size: size, flipped: false) { rect in
            source.draw(in: rect)
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = "WhenBoat"
        return image
    }()
}

/// The compact screen in the menu-bar window. Everything it opens stays in
/// it: a sheet (a stop's picker, a reminder, the timetable, notices) shows
/// in place of the clock and closes back to it, and Settings opens its own
/// window. Only `Open WhenBoat` brings the main window forward.
struct MenuBarPopover: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow
    @Environment(\.openSettings) private var openSettings
    @State private var inPlace = PopoverSheet()

    var body: some View {
        VStack(spacing: 0) {
            Group {
                if let sheet = inPlace.shown {
                    PopoverSheetContent(sheet: sheet)
                        .environment(\.closeInPlace, CloseInPlaceAction { [inPlace] in inPlace.shown = nil })
                } else {
                    ClockScreen(inPopover: true).environment(\.inMenuBarPopover, true)
                }
            }
            .frame(height: 640)
            Rectangle().fill(WB.rule).frame(height: 1)
            HStack {
                Button("Open WhenBoat") { showMainWindow() }
                    .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                Spacer()
                Button("Quit") { NSApp.terminate(nil) }
                    .buttonStyle(.plain)
                    .font(.wbAction)
                    .foregroundStyle(WB.ink2)
                    .keyboardShortcut("q")
            }
            .padding(.horizontal, WB.Metric.narrowGutter)
        }
        .background(WB.bg)
        .tint(WB.blue)
        // The popover shows the answer: fresh data each time it opens, realtime
        // while it is open. Its window, not the view, says when (the view is
        // kept while the window closes and opens again). Closing it also
        // closes whatever it showed in place, so it opens on the clock.
        .background(
            WindowVisibility { visible in
                model.setVisible("popover", visible)
                if visible { Task { await model.becameActive() } } else { inPlace.shown = nil }
            }
        )
        // The likely boats are asked for only while sailings show.
        .onChange(of: inPlace.shown) { _, sheet in model.popoverShowsRows = sheet == nil || sheet == .timetable }
        // Dismissing the last advisory leaves no notices to show: back to the clock.
        .onChange(of: model.advisories.list.isEmpty) { _, empty in
            if empty, inPlace.shown == .notices { inPlace.shown = nil }
        }
        .environment(
            \.presentSheet,
            PresentSheetAction { [inPlace, openSettings] sheet in
                if sheet == .settings {
                    Self.openSettingsAlone(openSettings)
                } else {
                    inPlace.shown = sheet
                }
            })
    }

    private func showMainWindow() { Self.showMainWindow(openWindow) }

    /// Brings the main window forward, reopening it when it was closed.
    @MainActor
    static func showMainWindow(_ openWindow: OpenWindowAction) {
        if let window = NSApp.windows.first(where: { $0.identifier?.rawValue.hasPrefix("main") == true }) {
            window.makeKeyAndOrderFront(nil)
        } else {
            openWindow(id: "main")
        }
        NSApp.activate()
    }

    /// Opens the Settings window on its own. Activating the app brings its
    /// main and key windows forward, so the Settings window is made key (and
    /// main) first: it is the one that comes forward, and the main window
    /// stays where it was. The app activates only once that window is there
    /// (it can take a few run-loop turns to appear); without it, nothing
    /// activates.
    @MainActor
    static func openSettingsAlone(_ openSettings: OpenSettingsAction) {
        openSettings()
        bringSettingsForward(tries: 20)
    }

    @MainActor
    private static func bringSettingsForward(tries: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.025) {
            guard let settings = NSApp.windows.first(where: { $0.identifier?.rawValue.contains("Settings") == true && $0.isVisible })
            else {
                if tries > 1 { bringSettingsForward(tries: tries - 1) }
                return
            }
            settings.makeKeyAndOrderFront(nil)
            NSRunningApplication.current.activate(options: [])
            settings.makeKeyAndOrderFront(nil)
        }
    }
}

/// What the popover shows in place of its clock, if anything.
@MainActor @Observable
final class PopoverSheet {
    var shown: AppModel.Sheet?
}

/// A sheet's view, shown in the popover in place of the clock, under a
/// `Back` that returns to it (the popover has no title bar for the sheet's
/// own toolbar). Escape goes back too.
private struct PopoverSheetContent: View {
    let sheet: AppModel.Sheet
    @Environment(\.closeInPlace) private var close

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                close?()
            } label: {
                Label("Back", systemImage: "chevron.left")
            }
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .keyboardShortcut(.cancelAction)
            .padding(.horizontal, WB.Metric.narrowGutter)
            .padding(.vertical, 6)
            content
        }
    }

    @ViewBuilder private var content: some View {
        switch sheet {
        // No advisories in the popover (advisories.md): the timetable leaves its banner out too.
        case .timetable: TimetableView(showsClose: true, showsAdvisory: false)
        case .route, .pickFrom: TripPickerSheet(stop: .from)
        case .pickTo: TripPickerSheet(stop: .to)
        // A new sailing is a new sheet: its own state, not the last one's.
        case .reminder(let id): ReminderSheet(sailingId: id).id(id)
        case .notices: NoticesView()
        // Settings opens its own window (`openSettingsAlone`), never in the popover. The Mac never uses location.
        case .settings, .turnOnLocation, .leavingFrom, .arriveBy: EmptyView()
        }
    }
}
#endif
