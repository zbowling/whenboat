import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Says why a greyed control needs location, how to allow it in the Settings
/// app, and offers a custom time without it (docs/design/mode-picker.md "With
/// location off"). The title is `Turn on location`. The words are the engine's
/// (`location.*`).
/// Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
struct LocationSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var height: CGFloat = 420
    let reason: LocationReason

    private enum Missing {
        /// The switch, or an answer iOS would still ask for.
        case ask
        /// iOS won't ask again.
        case permission
        case precise
    }

    private var missing: Missing {
        if model.location.refused { return .permission }
        return model.location.approximate ? .precise : .ask
    }

    private var place: String { model.config.fixedPair == nil ? "terminal" : "dock" }

    private func words(_ key: String) -> String { L10n.tr(model.lang, "location.\(key)", ["app": model.config.appName]) }

    private var why: String {
        if missing == .precise { return words("preciseReason.\(place)") }
        return words(reason == .onMyWay ? "reason.onMyWay" : "reason.\(place)")
    }

    private var steps: [String] {
        switch missing {
        case .ask: []
        case .permission: [words("ios.location"), words("ios.whileUsing"), words("ios.precise")]
        case .precise: [words("ios.location"), words("ios.precise")]
        }
    }

    var body: some View {
        ScrollView {
            content
                .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { height = $0 })
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.bg.ignoresSafeArea())
        .presentationDetents([.height(height), .large])
        .presentationDragIndicator(.visible)
        // Allowed here or in the Settings app: nothing left to ask.
        .onChange(of: model.locationOff) { _, off in if !off { dismiss() } }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(words(missing == .precise ? "preciseTitle" : "title"))
                .font(.wbTitle).foregroundStyle(WB.ink)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("location-sheet-title")
            Text(why).font(.wbBody).foregroundStyle(WB.ink).padding(.top, 8)
            Text(words("promise")).font(.wbZone).foregroundStyle(WB.ink2).padding(.top, 8)
            if !steps.isEmpty { stepList.padding(.top, 16) }
            if missing == .permission {
                Text(words("ios.notListed")).font(.wbZone).foregroundStyle(WB.ink2).padding(.top, 12)
            }
            buttons.padding(.top, 24)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, WB.Metric.gutter)
        .padding(.top, 28)
        .padding(.bottom, 12)
    }

    private var stepList: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, step in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(verbatim: "\(i + 1)").foregroundStyle(WB.ink2).monospacedDigit()
                    Text(step).foregroundStyle(WB.ink)
                }
                .font(.wbBody)
                .accessibilityElement(children: .combine)
            }
        }
    }

    /// Room above and below the words when large text wraps them.
    private func primaryLabel(_ key: String) -> some View { Text(words(key)).padding(.vertical, 10) }

    private var buttons: some View {
        VStack(alignment: .leading, spacing: 0) {
            if missing == .ask {
                Button {
                    model.setUseLocation(true)
                } label: {
                    primaryLabel("use")
                }
                .buttonStyle(WBPrimaryButtonStyle())
                .accessibilityIdentifier("location-use")
            } else {
                Button {
                    model.openLocationSettings()
                } label: {
                    primaryLabel("openSettings")
                }
                .buttonStyle(WBPrimaryButtonStyle())
                .accessibilityIdentifier("location-open-settings")
            }
            Button(words("custom")) {
                model.customTimeAsk = .afterSheet
                dismiss()
            }
            .buttonStyle(WBLinkButtonStyle())
            .padding(.top, 8)
            .accessibilityIdentifier("location-custom-time")
            Button(words("notNow")) { dismiss() }
                .buttonStyle(WBLinkButtonStyle())
                .keyboardShortcut(.cancelAction)
        }
    }
}
