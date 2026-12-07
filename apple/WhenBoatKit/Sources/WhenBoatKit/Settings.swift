import Foundation

/// Everything the rider chose. Lives only on the device (App Group defaults so
/// widgets and the watch bridge can read it). Never sent to a server.
public struct UserSettings: Codable, Hashable, Sendable {
    public static let currentSchema = 2

    public enum ClockPreference: String, Codable, Sendable, CaseIterable { case system, h12, h24 }

    public struct Route: Codable, Hashable, Sendable {
        public var region: String
        public var from: String
        public var to: String
        public init(region: String = "sfbay", from: String, to: String) { self.region = region; self.from = from; self.to = to }
        public var flipped: Self { Self(region: region, from: to, to: from) }

        /// This pair as `catalog` names its terminals now (`UserSettings.following`).
        public func following(_ catalog: TerminalCatalog?) -> Self {
            guard let catalog, !catalog.retired.isEmpty else { return self }
            let from = catalog.resolved(self.from) ?? self.from
            let to = catalog.resolved(self.to) ?? self.to
            return from == to ? self : Self(region: region, from: from, to: to)
        }
    }

    /// A door-to-terminal stopwatch observation the rider chose to keep.
    public struct WalkSample: Codable, Hashable, Sendable, Identifiable {
        public var id: UUID
        public var direction: Direction
        public var seconds: Int
        public var recordedAt: Date
        public init(id: UUID = UUID(), direction: Direction, seconds: Int, recordedAt: Date) {
            self.id = id; self.direction = direction; self.seconds = seconds; self.recordedAt = recordedAt
        }
    }

    public var schemaVersion: Int = currentSchema
    public var commutes: [Commute] = []
    public var defaultCommuteId: String?
    /// The route shown while browsing (no commute, or a manual pick).
    public var browseRoute: Route = Route(from: "sf-ferry-building", to: "alameda-seaplane")
    public var browsing: Bool = false
    public var browseAccessMinutes: Int = 10
    public var browseMarginMinutes: Int = 5
    public var directionOverride: DirectionOverride?
    public var clock: ClockPreference = .system
    public var reminderSound: ReminderSound = .horn
    /// Optional quiet heads-up before routine commute departures (off by default).
    public var routineHeadsUp: Bool = false
    /// Anonymous route counts, opt-in: off until the rider turns them on, and
    /// read only when the build has them (`Telemetry.available`, false in v1).
    /// Builds before 2026-12-06 stored `telemetryEnabled`, on by default; that
    /// key is never read, so no earlier setting opts anyone in.
    public var shareRouteCounts: Bool = false
    public var showInMenuBar: Bool = true
    /// macOS: WhenBoat is a menu-bar app by default; this brings back the Dock icon and window.
    public var showInDock: Bool = false
    public var walkSamples: [WalkSample] = []
    /// A single-route companion app's minutes to each of its two terminals,
    /// keyed by terminal id (Woodstock: the time to each dock, `FixedPair`).
    /// Nil in WhenBoat, which keeps minutes per commute direction and for
    /// browsing; nil is never encoded, so WhenBoat's stored settings don't change.
    public var accessMinutesByTerminal: [String: Int]?
    /// `Estimate from my location` (docs/domain/travel-time.md): off until the
    /// rider turns it on in Settings, the only place that asks for location.
    /// Only the switch, the mode and the parking minutes are stored; the
    /// position, band and hold live in memory (`HereController`).
    public var estimateFromLocation: Bool = false
    /// `Getting there when browsing` (Woodstock: `Getting there`): walk or
    /// drive. A commute window uses its own way of getting there.
    public var browseTravelMode: TravelMode = .walk
    /// `Parking and walk to the gate` with drive; nil until the rider sets it
    /// (the terminal's usual value from the travel table).
    public var parkAndWalkMinutes: Int?
    /// `Wave motion` (Settings → Display): the answer panel's wave drifts and
    /// its boat bobs while the times are current. On by default; off gives the
    /// Reduce Motion pose for the ambient only (minute steps and sail-offs stay).
    public var waveMotion: Bool = true
    /// Not a choice: each terminal's usual parking and boarding-line windows,
    /// copied from the travel table by the app (`DriverDefaults`,
    /// travel-time.md "Driver defaults") and kept here so the widgets, the
    /// watch, App Intents and the heads-up plan with the same numbers as the
    /// main screen. Nil until an app with a table has run; nil is never encoded.
    public var driverDefaults: DriverDefaults?

    public init() {}

    /// Tolerant decoding: a missing key keeps its default, so adding a field
    /// never wipes a rider's saved commutes. Structural changes go in
    /// `SettingsCodec.migrate`.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = Self()
        schemaVersion = try c.decodeIfPresent(Int.self, forKey: .schemaVersion) ?? d.schemaVersion
        commutes = try c.decodeIfPresent([Commute].self, forKey: .commutes) ?? d.commutes
        defaultCommuteId = try c.decodeIfPresent(String.self, forKey: .defaultCommuteId)
        browseRoute = try c.decodeIfPresent(Route.self, forKey: .browseRoute) ?? d.browseRoute
        browsing = try c.decodeIfPresent(Bool.self, forKey: .browsing) ?? d.browsing
        browseAccessMinutes = try c.decodeIfPresent(Int.self, forKey: .browseAccessMinutes) ?? d.browseAccessMinutes
        browseMarginMinutes = try c.decodeIfPresent(Int.self, forKey: .browseMarginMinutes) ?? d.browseMarginMinutes
        directionOverride = try c.decodeIfPresent(DirectionOverride.self, forKey: .directionOverride)
        clock = try c.decodeIfPresent(ClockPreference.self, forKey: .clock) ?? d.clock
        reminderSound = try c.decodeIfPresent(ReminderSound.self, forKey: .reminderSound) ?? d.reminderSound
        routineHeadsUp = try c.decodeIfPresent(Bool.self, forKey: .routineHeadsUp) ?? d.routineHeadsUp
        shareRouteCounts = try c.decodeIfPresent(Bool.self, forKey: .shareRouteCounts) ?? d.shareRouteCounts
        showInMenuBar = try c.decodeIfPresent(Bool.self, forKey: .showInMenuBar) ?? d.showInMenuBar
        showInDock = try c.decodeIfPresent(Bool.self, forKey: .showInDock) ?? d.showInDock
        walkSamples = try c.decodeIfPresent([WalkSample].self, forKey: .walkSamples) ?? d.walkSamples
        accessMinutesByTerminal = try c.decodeIfPresent([String: Int].self, forKey: .accessMinutesByTerminal)
        estimateFromLocation = try c.decodeIfPresent(Bool.self, forKey: .estimateFromLocation) ?? d.estimateFromLocation
        browseTravelMode = (try? c.decodeIfPresent(TravelMode.self, forKey: .browseTravelMode)) ?? d.browseTravelMode
        parkAndWalkMinutes = try c.decodeIfPresent(Int.self, forKey: .parkAndWalkMinutes)
        waveMotion = try c.decodeIfPresent(Bool.self, forKey: .waveMotion) ?? d.waveMotion
        // Damaged or from a newer format: none, never the loss of the rider's settings.
        driverDefaults = try? c.decodeIfPresent(DriverDefaults.self, forKey: .driverDefaults)
    }

    public var defaultCommute: Commute? {
        commutes.first { $0.id == defaultCommuteId } ?? commutes.first
    }

    /// These settings with every saved terminal id as `catalog` names it now
    /// (`TerminalCatalog.resolved`): a commute or browsed pair saved before a
    /// terminal was renamed keeps answering, with its own minutes, instead of
    /// dropping to the browsing defaults (review 2026-12-06 b, finding 1; the
    /// web board's `resolveSaved`). Read-time only, never saved back: each
    /// surface follows with its own catalog, so a watch or widget still on
    /// the older timetable keeps the id it knows. An id the catalog can't
    /// place stays as saved (then the existing fallback applies), and so does
    /// a pair whose two ends would become the same terminal.
    public func following(_ catalog: TerminalCatalog?) -> Self {
        guard let catalog, !catalog.retired.isEmpty else { return self }
        var s = self
        s.commutes = commutes.map { c in
            var c = c
            let home = catalog.resolved(c.home) ?? c.home
            let work = catalog.resolved(c.work) ?? c.work
            if home != work { c.home = home; c.work = work }
            return c
        }
        s.browseRoute = browseRoute.following(catalog)
        return s
    }

    /// The rider's minutes for a pair: the default commute's for one of its
    /// directions, with the commute's terminals as `catalog` names them now
    /// (a pair asked for by its current ids still matches a commute saved
    /// before a rename), the browsing minutes for any other pair. What an App
    /// Intent plans with (`IntentContext.plan`).
    public func plan(from: String, to: String, catalog: TerminalCatalog?) -> Plan {
        if let c = following(catalog).defaultCommute, let d = Direction.allCases.first(where: { c.from($0) == from && c.to($0) == to }) {
            return c.plan(d, driverDefaults: driverDefaults)
        }
        return Plan(accessMinutes: browseAccessMinutes, marginMinutes: browseMarginMinutes, placeLabel: nil)
    }

    public var clockStyle: ClockStyle {
        switch clock {
        case .system: .device
        case .h12: .h12
        case .h24: .h24
        }
    }
}

/// Reads, migrates and writes settings. Schema changes add a step to `migrate`.
public enum SettingsCodec {
    public static func decode(_ data: Data) -> UserSettings {
        guard var raw = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return UserSettings() }
        raw = migrate(raw)
        guard let migrated = try? JSONSerialization.data(withJSONObject: raw),
            let settings = try? JSONDecoder.wb.decode(UserSettings.self, from: migrated)
        else { return UserSettings() }
        return settings
    }

    public static func encode(_ s: UserSettings) -> Data { (try? JSONEncoder.wb.encode(s)) ?? Data() }

    /// v1 (pre-release) stored a single `commute` object; v2 stores `commutes` + `defaultCommuteId`.
    static func migrate(_ input: [String: Any]) -> [String: Any] {
        var raw = input
        let version = raw["schemaVersion"] as? Int ?? 1
        if version < 2 {
            if let single = raw.removeValue(forKey: "commute") as? [String: Any] {
                raw["commutes"] = [single]
                raw["defaultCommuteId"] = single["id"]
            }
            raw["schemaVersion"] = 2
        }
        return raw
    }
}

public extension JSONEncoder {
    static var wb: JSONEncoder {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        e.outputFormatting = [.sortedKeys]
        return e
    }
}

public extension JSONDecoder {
    static var wb: JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }
}

/// UserDefaults-backed settings shared through the App Group.
public final class SettingsStore: @unchecked Sendable {
    private let defaults: UserDefaults
    private let key = "whenboat.settings"
    private let lock = NSLock()

    public init(defaults: UserDefaults) { self.defaults = defaults }

    public static func shared(appGroup: String?) -> SettingsStore {
        SettingsStore(defaults: appGroup.flatMap(UserDefaults.init(suiteName:)) ?? .standard)
    }

    public func load() -> UserSettings {
        lock.withLock { defaults.data(forKey: key).map(SettingsCodec.decode) ?? UserSettings() }
    }

    public func save(_ s: UserSettings) {
        lock.withLock { defaults.set(SettingsCodec.encode(s), forKey: key) }
    }

    /// Reset: every stored choice back to its default (route counts off, as
    /// they are opt-in), written at once so the store is never left empty:
    /// whatever loads next (the app's next activation, a widget, the next
    /// launch) finds the defaults. Returns what it stored.
    @discardableResult
    public func reset() -> UserSettings {
        lock.withLock {
            let fresh = UserSettings()
            defaults.set(SettingsCodec.encode(fresh), forKey: key)
            return fresh
        }
    }
}
