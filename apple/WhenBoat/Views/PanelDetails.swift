import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// What parking costs at the terminal, for a rider who drives, then how full
/// the ferry usually is, under the answer panel.
/// Rules: docs/design/components.md "Parking" and "How full the boat usually is".
struct PanelDetails: View {
    /// Which are open. The screen's, so a change of its layout (the text size, a turn) keeps them open.
    struct Open {
        var parking = false
        /// The ferry whose past trips are open: on any other they are closed.
        var busy: String?
    }

    @Environment(AppModel.self) private var model
    let state: ClockState
    let gutter: CGFloat
    @Binding var open: Open

    private var ferry: String { [state.from.id, state.to.id, state.answer.primary?.sailing.id ?? ""].joined(separator: "|") }

    private var pastTrips: Binding<Bool> {
        Binding(get: { open.busy == ferry }, set: { open.busy = $0 ? ferry : nil })
    }

    var body: some View {
        if let text = model.parking.line {
            ParkingLine(text: text, lang: model.lang, open: $open.parking).padding(.horizontal, gutter).padding(.top, 12).wbPops()
        }
        if let text = model.busyText(state) {
            BusySection(text: text, lang: model.lang, open: pastTrips).padding(.horizontal, gutter).padding(.top, 12).wbPops()
                // Closed on the way back to the first ferry too.
                .onChange(of: ferry) { open.busy = nil }
        }
    }
}

/// One line under the answer panel: a summary, its details on a tap, and a rule below.
struct PanelRow<Summary: View, Details: View>: View {
    let spoken: String
    let identifier: String
    @Binding var open: Bool
    @ViewBuilder let summary: Summary
    @ViewBuilder let details: () -> Details

    @Environment(\.wbMoves) private var moves

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(moves ? (open ? WBMoves.settleAfter : WBMoves.settle) : nil) { open.toggle() }
            } label: {
                HStack(spacing: 12) {
                    summary.frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.down")
                        .rotationEffect(.degrees(open ? -180 : 0))
                        .wbGlides(open)
                        .font(.wbAction)
                        .foregroundStyle(WB.accent)
                }
                .padding(.vertical, 8)
                .frame(minHeight: WB.Metric.tapTarget)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(spoken)
            .accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
            .accessibilityIdentifier(identifier)
            if open { details().wbUnfolds() }
            Rectangle().fill(WB.rule).frame(height: 1)
        }
    }
}
