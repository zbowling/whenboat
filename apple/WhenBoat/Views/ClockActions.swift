// The answer panel's buttons for the reminder, `On my way` and the countdown on the Lock
// Screen (docs/domain/live-activity.md "Starting a trip").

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

    /// The countdowns on the Lock Screen, but not one on the trip's boat: the trip's `Stop` ends it.
    private var countdowns: [LiveActivityRun.ActiveCountdown] {
        LiveActivityRun.listed(model.lockScreenCountdowns).filter { $0.sailingId != trip?.sailingId }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // A pick adds a link, which can move them all: they come again in their new places.
            tripActions.id(state.answer.picked)
            ForEach(countdowns, id: \.sailingId) { countdown($0) }
        }
        .alert("On my way", isPresented: $failed) {
            Button("Close", role: .cancel) {}
        } message: {
            Text("Try again")
        }
    }

    @ViewBuilder private var tripActions: some View {
        Group {
            if let trip {
                VStack(alignment: .leading, spacing: 0) {
                    if trip.sailingId != state.answer.primary?.sailing.id { otherBoat(trip) }
                    actions {
                        Button("Stop") { model.stopTrip(trip) }
                            .accessibilityIdentifier("clock-stop-trip")
                    }
                }
                .wbSwaps()
            } else if let trip = model.panelTrip(state) {
                actions {
                    Button("On my way") {
                        if model.locationOff {
                            model.presentedSheet = .turnOnLocation(.onMyWay)
                            return
                        }
                        working = true
                        Task {
                            failed = await !model.startPanelTrip(trip)
                            working = false
                        }
                    }
                    .disabled(working)
                    // Greyed, never disabled: with location off the tap says what it needs.
                    // Faded as one, so the label stays white on the button.
                    .compositingGroup()
                    .opacity(model.locationOff ? TravelModeRow.greyed : 1)
                    .accessibilityValue(model.locationOff ? L10n.tr(model.lang, "location.needed") : "")
                    .accessibilityIdentifier("clock-on-my-way")
                }
                .wbSwaps()
            } else {
                reminder.wbSwaps()
            }
        }
    }

    /// `5:20 ferry` and `Remove from Lock Screen`: the boat a running countdown shows, whichever one the panel shows.
    private func countdown(_ c: LiveActivityRun.ActiveCountdown) -> some View {
        let remove = Button("Remove from Lock Screen") { model.stopCountdown(c) }
            .buttonStyle(WBLinkButtonStyle())
            .accessibilityIdentifier("clock-remove-lock-screen")
        let ferry = Text(verbatim: c.ferry.text)
            .font(.wbNext).foregroundStyle(WB.ink)
            .accessibilityLabel(Text(verbatim: c.ferry.spoken))
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                ferry.fixedSize()
                remove.fixedSize()
            }
            VStack(alignment: .leading, spacing: 0) {
                ferry
                remove
            }
        }
    }

    /// `On my way · 5:20 ferry`: which boat `Stop` is about.
    private func otherBoat(_ trip: LiveActivityRun.ActiveTrip) -> some View {
        let label = String(localized: "On my way")
        return DotSeparatedText(label + DotSeparatedText.separator + trip.ferry.text)
            .font(.wbNext).foregroundStyle(WB.ink)
            .padding(.top, 8)
            .accessibilityLabel(Text(verbatim: [label, trip.ferry.spoken].joined(separator: L10n.tr(model.lang, "punct.spokenSeparator"))))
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
