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
            MenuBarContextMenu.shared.openSettings = { openSettings() }
            // `-WBOpen settings` (or `settings/<page>`) opens the Settings window once at launch.
            if let open = model.config.openSheet, open == "settings" || open.hasPrefix("settings/"), !Self.openedSettings {
                Self.openedSettings = true
                openSettings()
                NSApp.activate()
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

/// The compact screen in the menu-bar window. Its controls work even with the
/// main window closed: sheets open on the main window, which is brought forward
/// (or reopened) first.
struct MenuBarPopover: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        VStack(spacing: 0) {
            ClockScreen(inPopover: true).frame(height: 640).environment(\.inMenuBarPopover, true)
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
        // kept while the window closes and opens again).
        .background(
            WindowVisibility { visible in
                model.setVisible("popover", visible)
                if visible { Task { await model.becameActive() } }
            }
        )
        .environment(
            \.presentSheet,
            PresentSheetAction { [model, openWindow] sheet in
                Self.showMainWindow(openWindow)
                model.presentedSheet = sheet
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
}
#endif
