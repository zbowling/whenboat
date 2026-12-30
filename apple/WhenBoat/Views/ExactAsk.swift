import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Want more exact times?` (docs/domain/travel-time.md "More exact times"):
/// asked once, under the answer, so the answer doesn't move. The words are
/// the engine's.
struct ExactAsk: View {
    @Environment(AppModel.self) private var model
    var gutter: CGFloat = WB.Metric.gutter

    var body: some View {
        if model.asksExactTimes {
            VStack(alignment: .leading, spacing: 6) {
                Text(L10n.tr(model.lang, "exact.title"))
                    .font(.wbAction).foregroundStyle(WB.ink)
                    .accessibilityAddTraits(.isHeader)
                Text(Self.about(model)).font(.wbNote).foregroundStyle(WB.ink2)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 20) { buttons }
                    VStack(alignment: .leading, spacing: 4) { buttons }
                }
                .padding(.top, 4)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 14)
            .padding(.bottom, 6)
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(WB.rule))
            .padding(.horizontal, gutter)
            .padding(.top, 16)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("exact-ask")
            .wbPops()
        }
    }

    @ViewBuilder private var buttons: some View {
        Button(L10n.tr(model.lang, "exact.yes")) { model.location.exact.choose(true) }
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .accessibilityIdentifier("exact-yes")
        Button(L10n.tr(model.lang, "exact.no")) { model.location.exact.choose(false) }
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .accessibilityIdentifier("exact-no")
    }

    /// What is sent and kept, as the question and Settings say it.
    @MainActor
    static func about(_ model: AppModel) -> String {
        L10n.tr(model.lang, model.config.fixedPair == nil ? "exact.body.terminal" : "exact.body.dock", ["app": model.config.appName])
    }
}

/// `More exact times`, under `Use my location`.
struct ExactSwitch: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if model.offersExactTimes {
            Toggle(isOn: Binding(get: { model.location.exact.on == true }, set: { model.location.exact.choose($0) })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(L10n.tr(model.lang, "exact.switch"))
                    Text(ExactAsk.about(model)).font(.wbZone).foregroundStyle(WB.ink2)
                }
            }
            .accessibilityIdentifier("timing-exact")
        }
    }
}
