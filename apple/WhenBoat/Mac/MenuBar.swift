#if os(macOS)
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "12 min" while the countdown is under an hour; otherwise the stable absolute
/// "Leave 5:00", or the engine's headline when there is nothing to leave for.
/// Updates only at text-change instants.
struct MenuBarLabel: View {
    let model: AppModel
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "ferry")
            Text(model.state?.compactTitle(now: model.now) ?? "WhenBoat").monospacedDigit()
        }
        .accessibilityLabel(model.state.map { Engine.spokenSummary($0.answer, style: $0.style) } ?? "WhenBoat")
        // "Times in Pacific Time" when the Mac is in another zone.
        .help(model.state?.answer.text.zoneNote ?? "")
    }
}

/// The compact screen in the menu-bar window. Its controls work even with the
/// main window closed: sheets open on the main window, which is brought forward
/// (or reopened) first.
struct MenuBarPopover: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        VStack(spacing: 0) {
            ClockScreen(inPopover: true).frame(height: 560)
            Divider()
            HStack {
                Button("Open WhenBoat") { showMainWindow() }
                Spacer()
                Button("Quit") { NSApp.terminate(nil) }
            }
            .buttonStyle(.plain)
            .font(.footnote)
            .padding(10)
        }
        .background(WB.paper)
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
