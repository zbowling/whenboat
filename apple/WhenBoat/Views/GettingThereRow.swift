import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The mode row between the journey line and FROM (docs/design/mode-picker.md): Settings'
/// `Getting there`, one tap away, shown under Settings' own rule
/// (`AppModel.choosesGettingThere`; the caller checks it) or greyed with location off. A tap writes what
/// Settings writes (`AppModel.chooseGettingThere`) and the answer follows at
/// once. Tapping the chosen way does nothing, except `Custom time`,
/// which has no estimate: every tap on it asks `Time to {FROM}` with Settings'
/// choices, the minutes in use checked (closing it keeps them).
/// WhenBoat and Woodstock (in the dock route).
///
/// With location off (`AppModel.locationOff`) `Turn on location` sits above it,
/// the ways that need an estimate are greyed and open the location sheet, and
/// `Custom time` asks its minutes without changing the saved way.
/// Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
struct GettingThereRow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    @Environment(\.dynamicTypeSize) private var typeSize
    let state: ClockState
    /// `Turn on location` above the greyed ways. Not under the rider's own minutes, where `Set manually` sits.
    var invites = true
    @State private var asking = false

    private var from: String { state.from.id }
    private var typed: Int? { model.settings.typedTime(from)?.typedMinutes }

    var body: some View {
        if model.locationOff {
            VStack(alignment: .leading, spacing: 0) {
                if invites {
                    Button(L10n.tr(model.lang, "location.title")) { model.presentedSheet = .turnOnLocation(.distance) }
                        .buttonStyle(WBLinkButtonStyle(font: .wbZone))
                        .padding(.leading, TravelModeRow.capsuleInset)
                        .accessibilityIdentifier("turn-on-location")
                        // Its words sit where the `You` line's would: the 44 pt target reaches past them, over
                        // the greyed ways, which open the same sheet. Larger text fills the target itself.
                        .padding(.vertical, typeSize.isAccessibilitySize ? 0 : -12)
                        .zIndex(1)
                }
                row(selected: typed == nil ? nil : .other, needsLocation: L10n.tr(model.lang, "location.needed"))
            }
        } else {
            row(selected: model.shownGettingThere, needsLocation: nil)
        }
    }

    private func row(selected: GettingThere?, needsLocation: String?) -> some View {
        let options = Pace.gettingThereChoices(model.lang)
        return TravelModeRow(
            options: options, selected: selected, label: String(localized: "Getting there"), needsLocation: needsLocation
        ) { choose($0) }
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
                                current: typed ?? (model.locationOff ? nil : PaceConstants.defaultMinutes)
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
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
        .onChange(of: model.customTimeAsk, initial: true) { _, ask in
            guard ask == .now else { return }
            model.customTimeAsk = .none
            asking = true
        }
    }

    private func choose(_ way: GettingThere) {
        if model.locationOff {
            if way != .other { model.presentedSheet = .turnOnLocation(.distance) }
        } else if way != model.shownGettingThere {
            model.chooseGettingThere(way)
        }
        if way == .other { asking = true }
    }
}

/// The mode row's `Time to {FROM}`: Settings' minutes (5 to 60, and the
/// rider's own number), the current one checked and heard as selected, as
/// Android's radio rows mark it. A popover from the segment, on iPhone
/// too; choosing writes and closes it, and a tap outside closes it with the
/// mode kept and the time unchanged (the default 10 if there was none, or
/// none checked with location off).
struct TypedTimeChoice: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let title: String
    let choices: [Int]
    let current: Int?
    let onChoose: (Int) -> Void

    var body: some View {
        // Whole when it fits; scrolling at the largest text sizes.
        ViewThatFits(in: .vertical) {
            list
            ScrollView { list }
        }
        // At the largest text sizes it opens beside the row, where 250 pt fit.
        .frame(width: typeSize.isAccessibilitySize ? 250 : 280)
        .presentationCompactAdaptation(.popover)
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title)
                .font(.wbBody.weight(.semibold))
                .foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .padding(.horizontal, typeSize.isAccessibilitySize ? 14 : 20)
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
                    .padding(.horizontal, typeSize.isAccessibilitySize ? 14 : 20)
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
