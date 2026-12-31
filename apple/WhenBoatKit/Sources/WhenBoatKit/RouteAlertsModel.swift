import Foundation
import Observation

// Route alerts on this device (docs/domain/route-alerts.md): the rider's
// switch and routes, kept in step with the push Worker's row for this device.
// Nothing here asks for a push token or contacts the Worker until the switch
// is on, and turning it off deletes the row.

/// The switch, the picks and what the Worker was last told. One file outside every backup, so a restored phone starts with it off.
public struct RouteAlertState: Codable, Hashable, Sendable {
    public var on = false
    public var picked: [RoutePair] = []
    /// The token the Worker may hold: written before it is sent, cleared once the Worker has forgotten it.
    public var token: String?
    /// The route ids of the last registration the Worker accepted, and when.
    public var routes: [String] = []
    public var registeredAt: Date?

    public init() {}
}

/// The system's side: asks for a push token, which arrives at `RouteAlertsModel.tokenArrived`.
@MainActor
public protocol PushDevice {
    func register()
    func unregister()
}

public struct RouteRegistration: Codable, Hashable, Sendable {
    public var token: String
    public var app: String
    /// Which of Apple's push services issued the token: `sandbox` or `production`.
    public var environment: String
    public var region: String
    public var routes: [String]
}

/// The push Worker (service/contracts/push.yaml). Each call throws when it wasn't accepted.
public protocol RouteAlertServer: Sendable {
    func register(_ registration: RouteRegistration) async throws
    func forget(token: String) async throws
}

public struct RouteAlertClient: RouteAlertServer {
    let base: URL
    let session: URLSession

    public init(base: URL, session: URLSession = URLSession(configuration: .ephemeral)) {
        self.base = base
        self.session = session
    }

    public func register(_ registration: RouteRegistration) async throws { try await send("PUT", registration) }

    public func forget(token: String) async throws { try await send("DELETE", ["token": token]) }

    private func send(_ method: String, _ body: some Encodable) async throws {
        var request = URLRequest(url: base.appendingPathComponent("v1/subscriptions"))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (_, response) = try await session.data(for: request)
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw URLError(.badServerResponse)
        }
    }
}

@MainActor
@Observable
public final class RouteAlertsModel {
    /// What stays the same for one app.
    public struct App: Sendable {
        /// `whenboat` or `woodstock`.
        public var name: String
        public var sandbox: Bool
        /// Woodstock's one route: always the pick, with nothing to choose.
        public var fixed: RoutePair?

        public init(name: String, sandbox: Bool, fixed: RoutePair? = nil) { self.name = name; self.sandbox = sandbox; self.fixed = fixed }
    }

    /// The Worker takes at most this many routes for a device.
    static let maxRoutes = 40
    static let confirmEvery: TimeInterval = 30 * 86_400

    public private(set) var state: RouteAlertState
    /// Every route the timetable has, for the picker (`load`).
    public private(set) var choices: [RoutePair] = []
    /// Woodstock has one route, so nothing to list.
    public var lists: Bool { app.fixed == nil }
    /// On, and the Worker hasn't confirmed the routes.
    public var waiting: Bool { state.on && !state.picked.isEmpty && state.registeredAt == nil }

    @ObservationIgnored private let app: App
    @ObservationIgnored private let store: TripFileStore<RouteAlertState>
    @ObservationIgnored private let server: any RouteAlertServer
    @ObservationIgnored private let device: any PushDevice
    @ObservationIgnored private let clock: WBClock
    @ObservationIgnored private let timetable: @Sendable () -> RouteTimetable?
    /// This launch's token. The system may give another one at any launch.
    @ObservationIgnored private var token: String?
    @ObservationIgnored private var syncing = false
    @ObservationIgnored private var again = false

    public init(
        app: App, store: TripFileStore<RouteAlertState>, server: any RouteAlertServer, device: any PushDevice, clock: WBClock,
        timetable: @escaping @Sendable () -> RouteTimetable?
    ) {
        self.app = app
        self.store = store
        self.server = server
        self.device = device
        self.clock = clock
        self.timetable = timetable
        state = store.load() ?? RouteAlertState()
    }

    private func update(_ change: (inout RouteAlertState) -> Void) {
        var next = state
        change(&next)
        guard next != state else { return }
        state = next
        store.save(next)
    }

    private func readTimetable() async -> RouteTimetable? {
        let timetable = timetable
        return await Task.detached(priority: .userInitiated) { timetable() }.value
    }

    // MARK: The rider's choices

    /// The routes to pick from, without those picked.
    public func load() async {
        guard lists, let t = await readTimetable() else { return }
        let picked = Set(state.picked.map(t.current))
        choices = RouteAlerts.choices(t.trips).filter { !picked.contains($0) }
    }

    /// The rider turned the switch on, with the remembered trips' routes picked, or the one on screen (`shown`).
    /// Flow: docs/flows/route-alerts.md#pick-routes
    public func turnOn(memory: [TripEntry], shown: RoutePair? = nil) async {
        update { $0.on = true }
        if let fixed = app.fixed {
            update { $0.picked = [fixed] }
        } else if state.picked.isEmpty, let t = await readTimetable() {
            let suggested = RouteAlerts.suggested(t.trips, memory: memory, shown: shown?.current(in: t.terminals))
            // The rider may have picked one meanwhile.
            if state.picked.isEmpty { update { $0.picked = suggested } }
        }
        await load()
    }

    /// Notifications stop at once; the Worker's row goes at the next `sync` that reaches it.
    public func turnOff() {
        guard state.on else { return }
        update { $0.on = false }
        token = nil
        device.unregister()
    }

    public func add(_ pair: RoutePair) async {
        guard !state.picked.contains(pair) else { return }
        update { $0.picked.append(pair) }
        await load()
    }

    public func remove(_ pair: RoutePair) async {
        update { $0.picked.removeAll { $0 == pair } }
        await load()
    }

    /// Whether the bell beside `pair` is filled: alerts are on, and it is picked under either of its names.
    /// Flow: docs/flows/route-alerts.md#tap-the-bell
    public func follows(_ pair: RoutePair, catalog: TerminalCatalog?) -> Bool {
        state.on && state.picked.contains { $0.current(in: catalog) == pair.current(in: catalog) }
    }

    /// Alerts on for exactly these routes and any already on: the bell, or a list the rider confirmed.
    /// Nothing is suggested, and no pair changes nothing. The caller asks for permission and calls `sync`.
    public func follow(_ pairs: [RoutePair], catalog: TerminalCatalog?) async {
        let next = RouteAlerts.following(
            pairs.map { $0.current(in: catalog) }, on: state.on, picked: state.picked.map { $0.current(in: catalog) })
        update { ($0.on, $0.picked) = next }
        await load()
    }

    /// The route out; with none left, alerts go off as the switch does.
    public func unfollow(_ pair: RoutePair, catalog: TerminalCatalog?) async {
        let next = RouteAlerts.unfollowing(
            pair.current(in: catalog), on: state.on, picked: state.picked.map { $0.current(in: catalog) })
        if !next.on { turnOff() }
        update { $0.picked = next.picked }
        await load()
    }

    /// Reset: off, with no routes remembered.
    public func reset() {
        turnOff()
        update { $0.picked = [] }
    }

    // MARK: The Worker

    public func tokenArrived(_ data: Data) async {
        guard state.on else { return }
        token = data.map { String(format: "%02x", $0) }.joined()
        await sync()
    }

    /// Makes the Worker's row match the switch and the picks. Called after
    /// every change, and with each data refresh: a new timetable may have
    /// renamed the routes, and a failed call is tried again then.
    /// Flow: docs/flows/route-alerts.md#register-the-device
    public func sync() async {
        guard !syncing else {
            again = true
            return
        }
        syncing = true
        defer { syncing = false }
        repeat {
            again = false
            do {
                if state.on { try await register() } else { try await forget() }
            } catch {
                // Offline, or refused: `state` still says what is owed.
            }
        } while again
    }

    private func register() async throws {
        guard let token else { return device.register() }
        guard let t = await readTimetable(), state.on else { return }
        let routes = Array(RouteAlerts.routes(t.trips, picked: state.picked.map(t.current)).prefix(Self.maxRoutes))
        guard !routes.isEmpty else { return try await forget() }
        // A clock set back counts as stale too.
        let fresh = state.registeredAt.map { abs(clock.now().timeIntervalSince($0)) < Self.confirmEvery } ?? false
        if fresh, state.token == token, state.routes == routes { return }
        if let old = state.token, old != token { try await forget() }
        update { $0.token = token }
        try await server.register(
            RouteRegistration(
                token: token, app: app.name, environment: app.sandbox ? "sandbox" : "production", region: t.region, routes: routes))
        update {
            $0.routes = routes
            $0.registeredAt = clock.now()
        }
    }

    private func forget() async throws {
        guard let held = state.token else { return }
        try await server.forget(token: held)
        update {
            $0.token = nil
            $0.routes = []
            $0.registeredAt = nil
        }
    }

    // MARK: A notification

    /// The picked route a push about `routes` opens, as the timetable names its terminals now.
    public func pair(for routes: [String]) async -> RoutePair? {
        guard let t = await readTimetable() else { return state.picked.first }
        return RouteAlerts.opens(t.trips, picked: state.picked.map(t.current), routes: routes)
    }
}
