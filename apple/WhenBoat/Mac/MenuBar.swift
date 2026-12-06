#if os(macOS)
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "12 min" while the countdown is under an hour and data is fresh; otherwise
/// the stable absolute "Leave 5:00". Updates only at text-change instants.
struct MenuBarLabel: View {
    let model: AppModel
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "ferry")
            Text(model.state?.compactTitle(now: model.now) ?? "WhenBoat").monospacedDigit()
        }
        .accessibilityLabel(model.state.map { Engine.spokenSummary($0.answer, style: $0.style) } ?? "WhenBoat")
    }
}

struct MenuBarPopover: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        VStack(spacing: 0) {
            ClockScreen(inPopover: true).frame(height: 560)
            Divider()
            HStack {
                Button("Open WhenBoat") {
                    NSApp.activate(); NSApp.windows.first?.makeKeyAndOrderFront(nil)
                }
                Spacer()
                Button("Quit") { NSApp.terminate(nil) }
            }
            .buttonStyle(.plain)
            .font(.footnote)
            .padding(10)
        }
        .background(WB.paper)
    }
}
#endif
