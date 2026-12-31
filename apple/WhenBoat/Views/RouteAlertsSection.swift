import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

/// Settings → Route alerts (docs/domain/route-alerts.md "Opt-in"): the switch,
/// off until the rider turns it on, and the routes it is about. WhenBoat and
/// Woodstock share it; Woodstock has one route and only the switch. Empty in a
/// build without route alerts, and for an age group that has none.
struct RouteAlertsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @Environment(\.dynamicTypeSize) private var typeSize
    /// Read again each time the app comes back: it changes only in the system's settings.
    @State private var notificationsOff = false

    /// Flow: docs/flows/age.md#decide-what-to-offer
    var body: some View {
        if let alerts = model.routeAlerts, model.age.group.allowsAlerts { section(alerts, words: RouteAlerts.Words(lang: model.lang)) }
    }

    /// Flow: docs/flows/route-alerts.md#pick-routes
    private func section(_ alerts: RouteAlertsModel, words: RouteAlerts.Words) -> some View {
        Section {
            Toggle(
                isOn: Binding(
                    get: { alerts.state.on },
                    set: { on in
                        Task {
                            await model.setRouteAlerts(on)
                            await readPermission()
                        }
                    })
            ) {
                Text(words.title)
                Text(words.explain)
            }
            if alerts.state.on {
                if notificationsOff {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Notifications are off for \(model.config.appName).")
                        Button("Turn on notifications") { Task { await model.turnOnNotifications() } }
                    }
                }
                if alerts.lists {
                    ForEach(alerts.state.picked) { pair in row(pair, alerts, words) }
                }
                if alerts.state.picked.isEmpty {
                    Text(words.none).font(.wbNote)
                } else if alerts.waiting {
                    Text(words.waiting).font(.wbNote)
                }
                if alerts.lists, !alerts.choices.isEmpty {
                    Menu {
                        ForEach(alerts.choices.map { (pair: $0, label: label($0)) }.sorted { $0.label < $1.label }, id: \.pair) { choice in
                            Button(choice.label) { change { await alerts.add(choice.pair) } }
                        }
                    } label: {
                        #if os(macOS)
                        Text(words.add)
                        #else
                        // The whole row opens it, as a button's row does.
                        Text(words.add)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        #endif
                    }
                }
            }
        } header: {
            Text(words.title).wbFormNote()
        } footer: {
            Text(words.server).font(.wbZone).wbFormNote()
        }
        .task(id: phase) {
            await readPermission()
            await alerts.load()
        }
    }

    /// At accessibility sizes the button goes under the name: side by side, both break inside words.
    private func row(_ pair: RoutePair, _ alerts: RouteAlertsModel, _ words: RouteAlerts.Words) -> some View {
        let large = typeSize.isAccessibilitySize
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout())
        return layout {
            Text(label(pair))
            if !large { Spacer() }
            Button(words.remove) { change { await alerts.remove(pair) } }
                .buttonStyle(.borderless)
                .accessibilityLabel(
                    Text(verbatim: [words.remove, label(pair)].joined(separator: L10n.tr(model.lang, "punct.spokenSeparator"))))
        }
    }

    /// The list changes at once; the Worker hears about it after.
    private func change(_ edit: @escaping @MainActor () async -> Void) {
        Task {
            await edit()
            await model.routeAlerts?.sync()
        }
    }

    private func label(_ pair: RoutePair) -> String {
        let catalog = model.store.terminals
        let name = { (id: String) in
            let now = catalog?.resolved(id) ?? id
            return catalog?.terminals.first { $0.id == now }?.shortName ?? id
        }
        return RouteAlerts.label(name(pair.a), name(pair.b), lang: model.lang)
    }

    private func readPermission() async { notificationsOff = await model.scheduler.authorizationStatus() == .denied }
}
