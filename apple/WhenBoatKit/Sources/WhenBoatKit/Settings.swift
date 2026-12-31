import Foundation

/// Everything the rider chose. Lives only on the device (App Group defaults so
/// widgets and the watch bridge can read it). Never sent to a server.
public struct UserSettings: Codable, Hashable, Sendable {
    public static let currentSchema = 6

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
    /// An older build's `Parking and walk to the gate` while browsing by car.
    /// Still decoded so stored settings load, and never read: browsing uses
    /// the terminal's usual value from the travel table, as Android and the
    /// web board do.
    public var parkAndWalkMinutes: Int?
    /// `Wave motion` (Settings → Display): the answer panel's wave drifts and
    /// its boat bobs while the times are current. On by default; off gives the
    /// Reduce Motion pose for the ambient only (minute steps and sail-offs stay).
    public var waveMotion: Bool = true
    /// `Light on the 3D map` (Settings → Display). A light this build doesn't know reads as daylight.
    public var mapLight: MapLight = .day
    /// Not a choice: each terminal's usual parking and boarding-line windows,
    /// copied from the travel table by the app (`DriverDefaults`,
    /// travel-time.md "Driver defaults") and kept here so the widgets, the
    /// watch, App Intents and the heads-up plan with the same numbers as the
    /// main screen. Nil until an app with a table has run; nil is never encoded.
    public var driverDefaults: DriverDefaults?

    // MARK: The commute model (docs/domain/commute-model.md "Stored shape")
    // New keys, decoded tolerantly; a changed shape never reuses an old key.
    // `commutes`, `defaultCommuteId`, `routineHeadsUp` and the old margins
    // above stay as a legacy passthrough for one release.

    /// `Use my location`: the rider's wish. The OS grant is never stored, so
    /// the switch reads on only with both (`TripChooser.setupState`).
    public var useLocation: Bool = false {
        // The legacy key mirrors the wish, so a downgraded build shows the switch as the rider last set it.
        didSet { estimateFromLocation = useLocation }
    }
    /// `Your pace`: a step id of `Pace.steps` (not a label).
    public var pace: String = TripDefaults.pace
    /// `Arrive early`, whole minutes. A new install, Reset or a blob without
    /// the key starts at `newInstallBufferMinutes` (5; Woodstock 2). A 0
    /// stored by build 3 (schema 3, whose default was 0) becomes that default
    /// once (`SettingsCodec.toV4`); any other stored value, and a 0 chosen
    /// since, is kept. A migrated rider keeps their old margin.
    public var bufferMinutes: Int = Self.newInstallBufferMinutes
    /// `Getting there`: `walk`, `bike`, `drive` or `other` (`GettingThere`),
    /// the DEFAULT for a terminal with no way of its own
    /// (`terminals[id].gettingThere`, read through `gettingThere(from:)`). A stored `auto` (`Walk or drive`,
    /// removed in 1.1) becomes per-terminal choices once (`SettingsCodec.toV6`
    /// and `pendingGettingThereMigration`), and any value this build doesn't
    /// know reads as walk (`GettingThere(setting:)`).
    public var gettingThere: String = GettingThere.walk.rawValue
    /// The rider has chosen a way of getting there (Settings or the mode row).
    public var gettingThereAsked: Bool = false
    /// A time the rider chose for a terminal (or one migration carried
    /// over), and whether they get there their own way.
    public var terminals: [String: TerminalTime] = [:]
    /// A browse time a migrated rider had changed from the default 10: every
    /// terminal with no time of its own reads it as its typed time
    /// (migration/cases.json `browse-time-carried`). Nil: none.
    public var carriedMinutes: Int?
    /// The fallback's pick or the migrated commute: the trip until the
    /// memory has entries. Terminal ids the rider chose; never from location.
    public var seed: TripPair?
    /// What the 2 → 3 migration still owes the device file (the seeded
    /// memory entries, whether setup counts as shown) and the rider (the
    /// notes). Cleared once the app has applied it; nil is never encoded.
    public var pendingTripMigration: TripSetup.Pending?
    /// What the schema 6 step still owes: a stored `auto` became walk, with
    /// Drive at every `drove` terminal; Drive at each terminal the trip memory
    /// (the device file, which the codec can't read) shows the rider drove to
    /// is applied by the app once (`TripSetup.gettingThereMigration`). Until
    /// then those terminals read the walk, as any `auto` does.
    public var pendingGettingThereMigration: Bool = false
    /// Settings → `Directions open in` (iPhone and iPad; docs/design/directions.md):
    /// `appleMaps`, `googleMaps` or `waze`, the map app a directions tap
    /// opens. Nil: ask next time. A value another build wrote reads as
    /// nothing saved (`Directions.tap`). Never on the Mac; nil is never encoded.
    public var directionsApp: String?
    /// `Help improve WhenBoat` (docs/flows/sharing.md): nothing until the rider
    /// chooses. Reset asks again.
    public var sharing = SharingChoice()
    /// How far the first launch got, and the news of an update seen (docs/flows/welcome.md). Reset starts over.
    public var welcome = WelcomeState()
    /// `Your ferries`: the routes the rider pinned, in the order they did. Read through `YourFerries.current`.
    public var pins: [RoutePair] = []

    public init() {}

    /// `Arrive early` for a rider with nothing stored: WhenBoat's
    /// `PaceConstants.bufferDefaultMinutes` (5), or Woodstock's own (2) in the
    /// Woodstock app and its widgets, the only bundles whose Info.plist sets
    /// `WBVariant: woodstock` (read as WhenBoatUI's `WBVariant` reads it).
    public static let newInstallBufferMinutes: Int =
        newInstallBufferMinutes(variant: Bundle.main.object(forInfoDictionaryKey: "WBVariant") as? String)

    /// The default for a bundle's `WBVariant` value: Woodstock's for
    /// `woodstock`, WhenBoat's for anything else (none, or `whenboat`).
    static func newInstallBufferMinutes(variant: String?) -> Int {
        variant == "woodstock" ? PaceConstants.woodstockBufferDefaultMinutes : PaceConstants.bufferDefaultMinutes
    }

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
        mapLight = (try? c.decodeIfPresent(MapLight.self, forKey: .mapLight)) ?? d.mapLight
        // Damaged or from a newer format: none, never the loss of the rider's settings.
        driverDefaults = try? c.decodeIfPresent(DriverDefaults.self, forKey: .driverDefaults)
        useLocation = (try? c.decodeIfPresent(Bool.self, forKey: .useLocation)) ?? d.useLocation
        pace = (try? c.decodeIfPresent(String.self, forKey: .pace)) ?? d.pace
        bufferMinutes = max(0, (try? c.decodeIfPresent(Int.self, forKey: .bufferMinutes)) ?? d.bufferMinutes)
        gettingThere = (try? c.decodeIfPresent(String.self, forKey: .gettingThere)) ?? d.gettingThere
        gettingThereAsked = (try? c.decodeIfPresent(Bool.self, forKey: .gettingThereAsked)) ?? d.gettingThereAsked
        terminals = (try? c.decodeIfPresent([String: TerminalTime].self, forKey: .terminals)) ?? d.terminals
        carriedMinutes = try? c.decodeIfPresent(Int.self, forKey: .carriedMinutes)
        seed = try? c.decodeIfPresent(TripPair.self, forKey: .seed)
        pendingTripMigration = try? c.decodeIfPresent(TripSetup.Pending.self, forKey: .pendingTripMigration)
        pendingGettingThereMigration = (try? c.decodeIfPresent(Bool.self, forKey: .pendingGettingThereMigration)) ?? false
        directionsApp = try? c.decodeIfPresent(String.self, forKey: .directionsApp)
        // Damaged or from a newer format: not chosen, so nothing is shared.
        sharing = (try? c.decodeIfPresent(SharingChoice.self, forKey: .sharing)) ?? d.sharing
        welcome = (try? c.decodeIfPresent(WelcomeState.self, forKey: .welcome)) ?? d.welcome
        pins = (try? c.decodeIfPresent([RoutePair].self, forKey: .pins)) ?? d.pins
    }

    public var defaultCommute: Commute? {
        commutes.first { $0.id == defaultCommuteId } ?? commutes.first
    }

    /// These settings with every saved terminal id as `catalog` names it now
    /// (`TerminalCatalog.resolved`): a commute or browsed pair saved before a
    /// terminal was renamed keeps answering, with its own minutes, instead of
    /// dropping to the browsing defaults (the web board's `resolveSaved`).
    /// Read-time only, never saved back: each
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
        // The commute model's ids too: a typed time and the seed follow the rename.
        var times: [String: TerminalTime] = [:]
        for (id, time) in terminals.sorted(by: { $0.key < $1.key }) {
            let now = catalog.resolved(id) ?? id
            if times[now] == nil || now == id { times[now] = time }
        }
        s.terminals = times
        if let seed {
            let from = catalog.resolved(seed.from) ?? seed.from
            let to = catalog.resolved(seed.to) ?? seed.to
            if from != to { s.seed = TripPair(from: from, to: to) }
        }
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

    /// The schema steps, oldest first; `migrate` runs every one from the
    /// stored version up (a test checks that each version has a step).
    /// A step may return a later version than the next one, to skip steps
    /// that don't apply to what it wrote (`toV3`).
    static let steps: [Int: @Sendable ([String: Any]) -> [String: Any]] = [1: toV2, 2: toV3, 3: { toV4($0) }, 4: toV6, 5: toV6]

    static func migrate(_ input: [String: Any]) -> [String: Any] {
        var raw = input
        var version = raw["schemaVersion"] as? Int ?? 1
        while version < UserSettings.currentSchema, let step = steps[version] {
            raw = step(raw)
            version = max(version + 1, raw["schemaVersion"] as? Int ?? 0)
            raw["schemaVersion"] = version
        }
        return raw
    }

    /// v1 (pre-release) stored a single `commute` object; v2 stores `commutes` + `defaultCommuteId`.
    static func toV2(_ input: [String: Any]) -> [String: Any] {
        var raw = input
        if let single = raw.removeValue(forKey: "commute") as? [String: Any] {
            raw["commutes"] = [single]
            raw["defaultCommuteId"] = single["id"]
        }
        return raw
    }

    /// v3 is the commute model (docs/domain/commute-model.md section 8): the
    /// saved commutes, browse settings and Woodstock dock times become the
    /// seed, the typed times, the buffer and the way of getting there
    /// (`TripSetup.migrate`). Triggered by the stored version, so a blob an
    /// older build saved again (it writes its own version and drops the new
    /// keys) migrates again from the legacy keys, which every build keeps.
    static func toV3(_ input: [String: Any]) -> [String: Any] {
        var raw = input
        raw["schemaVersion"] = 2
        guard let data = try? JSONSerialization.data(withJSONObject: raw),
            let legacy = try? JSONDecoder.wb.decode(UserSettings.self, from: data)
        else { return input }
        let result = TripSetup.migrate(LegacyCommuteSettings(legacy))
        raw["useLocation"] = result.useLocation
        raw["bufferMinutes"] = result.bufferMinutes
        raw["gettingThere"] = result.gettingThere
        raw["gettingThereAsked"] = result.gettingThereAsked
        raw["terminals"] = result.terminals.mapValues { t -> [String: Any] in
            var o: [String: Any] = ["ownTime": t.ownTime]
            if let m = t.typedMinutes { o["typedMinutes"] = m }
            if t.drove { o["drove"] = true }
            if let way = t.gettingThere { o["gettingThere"] = way }
            return o
        }
        if let carried = result.carriedMinutes { raw["carriedMinutes"] = carried } else { raw.removeValue(forKey: "carriedMinutes") }
        if let seed = result.seed { raw["seed"] = ["from": seed.from, "to": seed.to] } else { raw.removeValue(forKey: "seed") }
        // A pick is `pick` now (the device file); the old override is deleted.
        raw.removeValue(forKey: "directionOverride")
        if let pending = try? JSONSerialization.jsonObject(with: JSONEncoder.wb.encode(result.pending)) {
            raw["pendingTripMigration"] = pending
        }
        // Straight to 4: this buffer follows today's rule (a 0 is a margin
        // the rider chose), so `toV4`'s reset doesn't apply to it.
        raw["schemaVersion"] = 4
        return raw
    }

    /// v4: build 3 started `Arrive early` at 0, so a 0 it stored is almost always
    /// that untouched default. It becomes the variant's default once (5;
    /// Woodstock 2); any other value is kept. Decoding is pure, so every
    /// reader of a schema 3 blob (the app, widgets, intents, the watch) reads
    /// the same default until the next save writes it with schema 4 in the
    /// same blob; from then on a 0 the rider chooses is kept.
    static func toV4(_ input: [String: Any], defaultBuffer: Int = UserSettings.newInstallBufferMinutes) -> [String: Any] {
        var raw = input
        if raw["bufferMinutes"] as? Int == 0 { raw["bufferMinutes"] = defaultBuffer }
        return raw
    }

    /// v6 (1.1: `Walk or drive` is gone, and the way of getting there is remembered per terminal): a stored `auto`
    /// becomes per-terminal choices once (migration/cases.json `gettingThere`):
    /// the default walk, and Drive at every terminal a migrated drive leg left
    /// from (`drove`). The trip memory's drives live in the device file, so
    /// `pendingGettingThereMigration` asks the app to add those once
    /// (`AppModel.startTrips`). Every other value is the default as it was,
    /// and `gettingThereAsked` stays. Pure, like `toV4`: every reader of an
    /// older blob reads the same until the next save writes schema 6. Step 4
    /// and step 5 both run it: schema 5 (the walk-only step) was never
    /// released, and a blob of it holds no `auto`.
    static func toV6(_ input: [String: Any]) -> [String: Any] {
        var raw = input
        raw["schemaVersion"] = 6
        guard raw["gettingThere"] as? String == "auto" else { return raw }
        var terminals = raw["terminals"] as? [String: Any] ?? [:]
        for (id, value) in terminals {
            guard var t = value as? [String: Any], t["drove"] as? Bool == true, t["gettingThere"] == nil else { continue }
            t["gettingThere"] = GettingThere.drive.rawValue
            terminals[id] = t
        }
        raw["terminals"] = terminals
        raw["gettingThere"] = GettingThere.walk.rawValue
        raw["pendingGettingThereMigration"] = true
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
