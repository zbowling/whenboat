import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The mode row under the route (docs/design/mode-picker.md): Settings'
/// `Getting there`, one tap away, shown under Settings' own rule
/// (`AppModel.choosesGettingThere`; the caller checks it). A tap writes what
/// Settings writes (`AppModel.chooseGettingThere`) and the answer follows at
/// once. Tapping the chosen way does nothing, except `Bus or another way`,
/// which has no estimate: chosen at a FROM with no time of the rider's own,
/// or tapped again, it asks `Time to {FROM}` with Settings' choices, so a
/// 40-minute bus ride never quietly becomes the default 10 (closing it keeps it).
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
                // `Time to {FROM}` comes from the Bus segment itself: an invisible twin
                // of each segment (they are equal width) with the popover on Bus's, so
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
        let shown = model.shownGettingThere
        if way != shown { model.chooseGettingThere(way) }
        guard way == .other else { return }
        // Tapped again, or chosen where the rider has no minutes of their own.
        if way == shown || model.settings.typedTime(from)?.typedMinutes == nil { asking = true }
    }
}

/// The mode row's `Time to {FROM}`: Settings' minutes (5 to 60, and the
/// rider's own number), the current one checked and heard as selected, as
/// Android's radio rows mark it. A popover from the Bus segment, on iPhone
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
