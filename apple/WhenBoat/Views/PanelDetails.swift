import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Under the answer panel: what parking costs at the terminal, for a rider who
/// drives, then how full the ferry usually is.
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
