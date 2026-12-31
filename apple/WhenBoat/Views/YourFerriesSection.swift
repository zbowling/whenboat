import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Your ferries` (docs/flows/welcome.md): the routes the rider pinned, at the
/// top of the `Leaving from` picker. A tap on a name switches to it, the bell
/// is its alerts and the star unpins it.
struct YourFerriesSection: View {
    @Environment(AppModel.self) private var model
    /// Closes the picker after a switch.
    let done: () -> Void

    var body: some View {
        let pins = model.pins
        let shown = model.state.map { RoutePair($0.from.id, $0.to.id) }
        let bells = model.welcomeOffer.alerts
        Section {
            ForEach(pins, id: \.self) { row(model.ferryRow($0), bell: bells) }
            if let shown, !pins.contains(shown) {
                Button {
                    model.pin([shown])
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(tr("yours.pinThis")).foregroundStyle(WB.accent)
                            Text(model.ferryLabel(shown)).font(.wbZone).foregroundStyle(WB.ink2)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "star").foregroundStyle(WB.accent).accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("pin-this")
            }
        } header: {
            Text(tr("yours")).wbFormNote()
        } footer: {
            if !pins.isEmpty { Text(tr(bells ? "yours.explain" : "yours.explainNoAlerts")).font(.wbZone).wbFormNote() }
        }
        .listRowBackground(WB.panel)
    }

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, "welcome." + key, params) }

    private func row(_ ferry: FerryRow, bell: Bool) -> some View {
        HStack(spacing: 0) {
            Button {
                model.openFerry(ferry.pair)
                done()
            } label: {
                Text(ferry.label).foregroundStyle(WB.ink)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .accessibilityIdentifier("pinned-\(ferry.pair.a)-\(ferry.pair.b)")
            if bell {
                let on = model.alertsOn(ferry.pair)
                icon(on ? "bell.fill" : "bell", "\(RouteAlerts.Bell("", "", lang: model.lang).label), \(ferry.label)") {
                    if on { await model.unfollowRoute(ferry.pair) } else { await model.followTelling([ferry.pair]) }
                }
                .accessibilityAddTraits(on ? .isSelected : [])
            }
            icon("star.fill", tr("yours.unpin", ["a": model.shortName(ferry.pair.a), "b": model.shortName(ferry.pair.b)])) {
                await model.unpin(ferry.pair)
            }
        }
        // Each button takes its own taps, not the row's.
        .buttonStyle(.borderless)
    }

    private func icon(_ name: String, _ label: String, _ act: @escaping @MainActor () async -> Void) -> some View {
        Button {
            Task { await act() }
        } label: {
            Image(systemName: name).foregroundStyle(WB.accent)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(label)
    }
}
