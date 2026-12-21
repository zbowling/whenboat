import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if os(iOS) && !WOODSTOCK
struct ClockActions<Reminder: View>: View {
    @Environment(AppModel.self) private var model
    @State private var working = false
    @State private var failed = false
    let state: ClockState
    let sailing: Sailing
    let reminder: Reminder?

    var body: some View {
        Group {
            if let trip = model.lockScreenTrips.first(where: { $0.sailingId == sailing.id }) {
                actions {
                    Button("Stop") { model.stopTrip(trip) }
                        .accessibilityIdentifier("clock-stop-trip")
                }
            } else if let trip = model.panelTrip(state) {
                actions {
                    Button("On my way") {
                        working = true
                        Task {
                            failed = await !model.startPanelTrip(trip)
                            working = false
                        }
                    }
                    .disabled(working)
                    .accessibilityIdentifier("clock-on-my-way")
                }
            } else {
                reminder
            }
        }
        .alert("On my way", isPresented: $failed) {
            Button("Close", role: .cancel) {}
        } message: {
            Text("Try again")
        }
    }

    private func actions(@ViewBuilder _ trip: () -> some View) -> some View {
        let button = trip().buttonStyle(WBPrimaryButtonStyle()).fixedSize(horizontal: false, vertical: true)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) {
                button.fixedSize()
                reminder.fixedSize()
            }
            VStack(alignment: .leading, spacing: 6) {
                button
                reminder
            }
        }
        .padding(.top, 8)
    }
}
#endif
