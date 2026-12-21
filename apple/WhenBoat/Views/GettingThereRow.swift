import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The mode row under the route (docs/design/mode-picker.md): Settings'
/// `Getting there`, one tap away, shown under Settings' own rule
/// (`AppModel.choosesGettingThere`; the caller checks it). A tap writes what
/// Settings writes (`AppModel.chooseGettingThere`) and the answer follows at
/// once. Tapping the chosen way does nothing, except `Bus or another way`,
/// which has no estimate: every tap on it asks `Time to {FROM}` with Settings'
/// choices, the minutes in use checked (closing it keeps them).
/// WhenBoat and Woodstock (after the dock route).
struct GettingThereRow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    let state: ClockState
    @State private var asking = false

    /// The route block (or Woodstock's dock route) to the row, and the row to the answer panel.
    static let routeToRow: CGFloat = 16
    static let rowToPanel: CGFloat = 24

    private var from: String { state.from.id }

    var body: some View {
        let options = Pace.gettingThereChoices(model.lang)
        TravelModeRow(options: options, selected: model.shownGettingThere, label: String(localized: "Getting there")) { choose($0) }
            .padding(.horizontal, WB.Metric.panelMargin)
            .overlay {
                // `Time to {FROM}` comes from its segment itself: an invisible twin
                // of each segment (they are equal width) with the popover on that one, so
                // its arrow points at the segment that asked.
                HStack(spacing: 0) {
                    ForEach(options, id: \.id) { option in
                        if option.id == .other {
                            Color.clear.popover(isPresented: $asking) {
                                TypedTimeChoice(
                                    title: String(localized: "Time to \(state.from.label(labels))"),
                                    choices: TimingSettingsSection.typedChoices(model.settings, terminal: from),
                                    current: model.settings.typedTime(from)?.typedMinutes ?? PaceConstants.defaultMinutes
                                ) { minutes in
                                    model.setTypedMinutes(minutes, terminal: from)
                                    asking = false
                                }
                            }
                        } else {
                            Color.clear
                        }
                    }
                }
                .padding(.horizontal, WB.Metric.panelMargin)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
    }

    private func choose(_ way: GettingThere) {
        if way != model.shownGettingThere { model.chooseGettingThere(way) }
        if way == .other { asking = true }
    }
}

/// The mode row's `Time to {FROM}`: Settings' minutes (5 to 60, and the
/// rider's own number), the current one checked and heard as selected, as
/// Android's radio rows mark it. A popover from the segment, on iPhone
/// too; choosing writes and closes it, and a tap outside closes it with the
/// mode kept and the time unchanged (the default 10 if there was none).
struct TypedTimeChoice: View {
    let title: String
    let choices: [Int]
    let current: Int
    let onChoose: (Int) -> Void

    var body: some View {
        // Whole when it fits; scrolling at the largest text sizes.
        ViewThatFits(in: .vertical) {
            list
            ScrollView { list }
        }
        .frame(width: 280)
        .presentationCompactAdaptation(.popover)
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title)
                .font(.wbBody.weight(.semibold))
                .foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .padding(.horizontal, 20)
                .padding(.top, 18)
                .padding(.bottom, 6)
            ForEach(choices, id: \.self) { minutes in
                let on = minutes == current
                Button {
                    onChoose(minutes)
                } label: {
                    HStack {
                        Text("\(minutes) min").font(.wbBody).foregroundStyle(WB.ink)
                        Spacer(minLength: 8)
                        if on {
                            Image(systemName: "checkmark").font(.wbBody.weight(.semibold)).foregroundStyle(WB.accent)
                                .accessibilityHidden(true)
                        }
                    }
                    .frame(minHeight: WB.Metric.tapTarget)
                    .padding(.horizontal, 20)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                if minutes != choices.last { Divider().padding(.leading, 20) }
            }
        }
        .padding(.bottom, 8)
    }
}
