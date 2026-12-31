import Foundation
import UserNotifications
import WhenBoatKit

// Route alerts (docs/domain/route-alerts.md): opt-in, from Settings only.
extension AppModel {
    /// Nil in a build with no push Worker (`WB_PUSH_BASE`) and in demo mode: Settings then has no switch.
    func makeRouteAlerts() -> RouteAlertsModel? {
        let fixed = config.fixedPair.map { RoutePair($0.a, $0.b) }
        #if DEBUG
        let app = RouteAlertsModel.App(name: fixed == nil ? "whenboat" : "woodstock", sandbox: true, fixed: fixed)
        // `-WBDemoRouteAlerts YES`: the setting on the demo timetable, with nobody to contact.
        if config.demo, UserDefaults.standard.bool(forKey: "WBDemoRouteAlerts") {
            let store = TripFiles.routeAlerts(demo: true)
            store.remove()
            return RouteAlertsModel(
                app: app, store: store, server: DemoRouteAlertServer(), device: DemoPushDevice(model: self), clock: config.clock,
                timetable: { [store = self.store] in store.routeTimetable() })
        }
        #else
        let app = RouteAlertsModel.App(name: fixed == nil ? "whenboat" : "woodstock", sandbox: false, fixed: fixed)
        #endif
        guard !config.demo, let base = config.pushBase else { return nil }
        let model = RouteAlertsModel(
            app: app, store: TripFiles.routeAlerts(), server: RouteAlertClient(base: base), device: RemotePush.shared,
            clock: config.clock, timetable: { [store] in store.routeTimetable() })
        RemotePush.shared.tokenArrived = { token in Task { await model.tokenArrived(token) } }
        return model
    }

    /// The Settings switch. Turning it on asks for permission, never before.
    /// Flow: docs/flows/route-alerts.md#pick-routes
    func setRouteAlerts(_ on: Bool) async {
        guard let routeAlerts else { return }
        if on {
            let memory = tripDevice.trips.map { entry in
                var entry = entry
                (entry.from, entry.to) = followedPair(entry.from, entry.to)
                return entry
            }
            await routeAlerts.turnOn(memory: memory)
            _ = await scheduler.requestPermission()
        } else {
            routeAlerts.turnOff()
            await clearShownRouteAlerts()
        }
        await routeAlerts.sync()
    }

    func resetRouteAlerts() {
        guard let routeAlerts else { return }
        routeAlerts.reset()
        Task {
            await clearShownRouteAlerts()
            await routeAlerts.sync()
        }
    }

    /// The route alerts still in Notification Center go with the switch.
    private func clearShownRouteAlerts() async {
        let center = UNUserNotificationCenter.current()
        let shown = await center.deliveredNotifications().filter { RouteAlerts.pushedRoutes($0.request.content.userInfo) != nil }
        center.removeDeliveredNotifications(withIdentifiers: shown.map(\.request.identifier))
    }

    /// A tapped route alert: the main screen with its banner, on the way the
    /// rider is already shown when it runs between the same two terminals,
    /// else the way whose boat leaves next.
    /// Navigation only, never a pick.
    /// Flow: docs/flows/route-alerts.md#open-the-route
    func openRouteAlert(_ routes: [String]) {
        mainTab = .next
        presentedSheet = nil
        #if os(macOS)
        // The menu-bar app may have no window open.
        MenuBarContextMenu.shared.showMain()
        #endif
        Task { await advisoryModel.fetchNow() }
        Task {
            guard let pair = await routeAlerts?.pair(for: routes) else { return }
            if let shown = state, RoutePair(shown.from.id, shown.to.id) == pair { return }
            let way = nextWay(pair)
            show(from: way.from, to: way.to)
            // A route with boats one way only, and none on the timetable's days ahead.
            if state.map({ RoutePair($0.from.id, $0.to.id) }) != pair { show(from: way.to, to: way.from) }
        }
    }

    private func nextWay(_ pair: RoutePair) -> (from: String, to: String) {
        let now = config.clock.now()
        // Yesterday's service day too: its last boats can leave after midnight.
        let start = store.manifest.map { WBTime.addDays(WBTime.localDate(now, $0.timeZone), -1) }
        func boats(_ from: String, _ to: String) -> [Sailing] {
            start.flatMap { store.board(from: from, to: to, windowStart: $0, days: 9, now: now, marked: false) }?.sailings ?? []
        }
        return RouteAlerts.way(pair, there: boats(pair.a, pair.b), back: boats(pair.b, pair.a), now: now)
    }
}

#if DEBUG
private struct DemoRouteAlertServer: RouteAlertServer {
    func register(_ registration: RouteRegistration) async throws {}
    func forget(token: String) async throws {}
}

@MainActor
private struct DemoPushDevice: PushDevice {
    weak var model: AppModel?

    func register() {
        Task { [weak model] in await model?.routeAlerts?.tokenArrived(Data(repeating: 0, count: 32)) }
    }

    func unregister() {}
}
#endif
