import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if os(iOS) && !WOODSTOCK
struct ClockActions<Reminder: View>: View {
    @Environment(AppModel.self) private var model
    @State private var working = false
    @State private var failed = false
    let state: ClockState
    let reminder: Reminder?

    /// The trip in progress, also while the panel shows another boat: past
    /// the leave time the answer moves on, and the rider is still on the way.
    private var trip: LiveActivityRun.ActiveTrip? {
        let trips = model.lockScreenTrips
        return trips.first { $0.sailingId == state.answer.primary?.sailing.id } ?? trips.first
    }

    var body: some View {
        Group {
            if let trip {
                VStack(alignment: .leading, spacing: 0) {
                    if trip.sailingId != state.answer.primary?.sailing.id { otherBoat(trip) }
                    actions {
                        Button("Stop") { model.stopTrip(trip) }
                            .accessibilityIdentifier("clock-stop-trip")
                    }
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

    /// `On my way · 5:20 ferry`: which boat `Stop` is about.
    private func otherBoat(_ trip: LiveActivityRun.ActiveTrip) -> some View {
        let label = String(localized: "On my way")
        return DotSeparatedText(label + DotSeparatedText.separator + trip.ferry.text)
            .font(.wbNext).foregroundStyle(WB.ink)
            .padding(.top, 8)
            .accessibilityLabel(Text(verbatim: "\(label), \(trip.ferry.spoken)"))
            .accessibilityIdentifier("clock-trip-boat")
    }

    private func actions(@ViewBuilder _ trip: () -> some View) -> some View {
        let button = trip().buttonStyle(WBPanelButtonStyle()).fixedSize(horizontal: false, vertical: true)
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
        // A boat on a crest reaches past the panel's gap above the wave: this keeps it clear of the button.
        .padding(.bottom, 8)
    }
}
#endif
