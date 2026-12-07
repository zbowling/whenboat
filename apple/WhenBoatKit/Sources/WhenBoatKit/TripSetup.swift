import Foundation

// Migration from today's commutes (docs/domain/commute-model.md section 8, a
// DRAFT built on its recommended defaults): the saved commutes, the browse
// settings and Woodstock's dock times become the seed, the typed times, the
// buffer and the way of getting there. Pure: no clock, no catalog, no files.
//
// UNPINNED: the spec's `migration/cases.json` (fixture plan H) is not
// written yet, so this follows the section's table and that plan's rows by
// hand (`TripSetupTests`). Where the table leaves a choice open the reading
// here is the one that can't make a leave time later.

public enum TripDefaults {
    /// The middle step (100%).
    public static let pace = Pace.steps.first { $0.isDefault }?.id ?? "usual"
}

/// A time the rider chose for one terminal.
public struct TerminalTime: Codable, Hashable, Sendable {
    /// The rider's minutes to this terminal, or one migration carried over.
    public var typedMinutes: Int?
    /// The rider gets to this terminal their own way (bike, bus): never an estimate there.
    public var ownTime: Bool
    /// The typed time came from a commute leg that drove (migration), so it
    /// keeps the terminal's boarding-line allowance as that leg had it,
    /// whatever `Getting there` says. Not in the spec's stored shape: a
    /// mixed walk-and-drive commuter would otherwise lose the line on the
    /// drive leg (or gain it on the walk leg). Encoded only when true.
    public var drove: Bool

    public init(typedMinutes: Int? = nil, ownTime: Bool = false, drove: Bool = false) {
        self.typedMinutes = typedMinutes; self.ownTime = ownTime; self.drove = drove
    }

    enum CodingKeys: String, CodingKey { case typedMinutes, ownTime, drove }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        typedMinutes = try? c.decodeIfPresent(Int.self, forKey: .typedMinutes)
        ownTime = (try? c.decodeIfPresent(Bool.self, forKey: .ownTime)) ?? false
        drove = (try? c.decodeIfPresent(Bool.self, forKey: .drove)) ?? false
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(typedMinutes, forKey: .typedMinutes)
        try c.encode(ownTime, forKey: .ownTime)
        if drove { try c.encode(true, forKey: .drove) }
    }
}

/// What the migration reads, in one platform-neutral shape.
public struct LegacyCommuteSettings: Hashable, Sendable {
    public struct Leg: Hashable, Sendable {
        /// The terminal this leg leaves from.
        public var from: String
        /// Door to gate; a drive's parking is included.
        public var minutes: Int
        public var marginMinutes: Int
        public var mode: AccessMode
        /// `HH:MM`, start inclusive and end exclusive.
        public var start: String
        public var end: String

        public init(from: String, minutes: Int, marginMinutes: Int, mode: AccessMode, start: String, end: String) {
            self.from = from; self.minutes = minutes; self.marginMinutes = marginMinutes; self.mode = mode
            self.start = start; self.end = end
        }
    }

    public struct LegacyCommute: Hashable, Sendable {
        public var id: String
        public var home: String
        public var work: String
        public var morning: Leg
        public var evening: Leg

        public init(id: String, home: String, work: String, morning: Leg, evening: Leg) {
            self.id = id; self.home = home; self.work = work; self.morning = morning; self.evening = evening
        }
    }

    public var commutes: [LegacyCommute]
    public var defaultCommuteId: String?
    /// The pair shown while browsing (Woodstock: the remembered direction).
    public var browse: TripPair?
    /// True while the rider is browsing a pair instead of following a commute.
    public var browsing: Bool
    public var browseMinutes: Int
    public var browseMarginMinutes: Int
    /// A single-route companion's minutes to each dock (Woodstock), else nil.
    public var dockMinutes: [String: Int]?
    public var headsUp: Bool
    /// `Estimate from my location`.
    public var locationOn: Bool
    /// `Getting there when browsing`.
    public var browseMode: TravelMode
    public var walkSamples: Int

    public init(
        commutes: [LegacyCommute], defaultCommuteId: String?, browse: TripPair?, browsing: Bool, browseMinutes: Int,
        browseMarginMinutes: Int, dockMinutes: [String: Int]?, headsUp: Bool, locationOn: Bool, browseMode: TravelMode = .walk,
        walkSamples: Int = 0
    ) {
        self.commutes = commutes; self.defaultCommuteId = defaultCommuteId; self.browse = browse; self.browsing = browsing
        self.browseMinutes = browseMinutes; self.browseMarginMinutes = browseMarginMinutes; self.dockMinutes = dockMinutes
        self.headsUp = headsUp; self.locationOn = locationOn; self.browseMode = browseMode; self.walkSamples = walkSamples
    }

    /// Apple's schema 2 settings.
    public init(_ s: UserSettings) {
        func leg(_ c: Commute, _ d: Direction) -> Leg {
            let w = c.window(d)
            return Leg(from: c.from(d), minutes: w.accessMinutes, marginMinutes: w.marginMinutes, mode: w.mode, start: w.start, end: w.end)
        }
        self.init(
            commutes: s.commutes.map {
                LegacyCommute(id: $0.id, home: $0.home, work: $0.work, morning: leg($0, .morning), evening: leg($0, .evening))
            },
            defaultCommuteId: s.defaultCommute?.id, browse: TripPair(from: s.browseRoute.from, to: s.browseRoute.to),
            browsing: s.browsing, browseMinutes: s.browseAccessMinutes, browseMarginMinutes: s.browseMarginMinutes,
            dockMinutes: s.accessMinutesByTerminal, headsUp: s.routineHeadsUp, locationOn: s.estimateFromLocation,
            browseMode: s.browseTravelMode, walkSamples: s.walkSamples.count)
    }
}

public enum TripSetup {
    /// One memory entry the migration seeds, without its date (the app
    /// stamps the terminal-local date when it writes the device file).
    public struct SeedEntry: Codable, Hashable, Sendable {
        public var from: String
        public var to: String
        /// Minutes of the day, rounded down to 15; nil for "when it's applied".
        public var at: Int?
        public var picked: Bool

        public init(from: String, to: String, at: Int?, picked: Bool) {
            self.from = from; self.to = to; self.at = at; self.picked = picked
        }
    }

    /// What the settings blob can't hold: it goes to the device file once.
    public struct Pending: Codable, Hashable, Sendable {
        public var entries: [SeedEntry]
        /// Location was already on: setup counts as shown, no ask.
        public var setupShown: Bool
        /// What the rider is told once: `headsUpRetired`.
        public var notes: [String]
        /// What was read and let go, for the listing.
        public var dropped: [String]

        public init(entries: [SeedEntry], setupShown: Bool, notes: [String], dropped: [String]) {
            self.entries = entries; self.setupShown = setupShown; self.notes = notes; self.dropped = dropped
        }
    }

    public struct Result: Hashable, Sendable {
        public var useLocation: Bool
        public var bufferMinutes: Int
        public var gettingThere: String
        public var gettingThereAsked: Bool
        public var terminals: [String: TerminalTime]
        public var seed: TripPair?
        public var pending: Pending
    }

    public static let headsUpRetired = "headsUpRetired"

    static func minutes(_ hhmm: String) -> Int? {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : nil
    }

    /// The middle of a window, rounded down to 15 minutes (a window that
    /// wraps midnight is read forwards).
    static func middle(_ leg: LegacyCommuteSettings.Leg) -> Int? {
        guard let a = minutes(leg.start), var b = minutes(leg.end) else { return nil }
        if b < a { b += 1440 }
        let mid = ((a + b) / 2) % 1440
        return mid - mid % TripConstants.roundToMinutes
    }

    /// `tripFromCommutes(legacy)`.
    public static func migrate(_ legacy: LegacyCommuteSettings) -> Result {
        var terminals: [String: TerminalTime] = [:]
        var entries: [SeedEntry] = []
        var dropped: [String] = []
        var notes: [String] = []
        let primary = legacy.commutes.first { $0.id == legacy.defaultCommuteId } ?? legacy.commutes.first
        let ordered = (primary.map { [$0] } ?? []) + legacy.commutes.filter { $0.id != primary?.id }

        func fill(_ leg: LegacyCommuteSettings.Leg) {
            guard terminals[leg.from] == nil else { return }
            let own = leg.mode != .walk && leg.mode != .drive
            terminals[leg.from] = TerminalTime(typedMinutes: max(0, leg.minutes), ownTime: own, drove: leg.mode == .drive)
        }
        for c in ordered {
            fill(c.morning)
            fill(c.evening)
        }

        var seed: TripPair?
        if let c = primary {
            seed = TripPair(from: c.home, to: c.work)
            entries.append(SeedEntry(from: c.home, to: c.work, at: middle(c.morning), picked: false))
            entries.append(SeedEntry(from: c.work, to: c.home, at: middle(c.evening), picked: false))
            dropped += ["name", "days", "windows", "labels"]
        }
        for c in ordered.dropFirst() { dropped.append("commute:\(c.id)") }

        // Woodstock's dock times.
        for (id, m) in (legacy.dockMinutes ?? [:]).sorted(by: { $0.key < $1.key }) where terminals[id] == nil {
            terminals[id] = TerminalTime(typedMinutes: max(0, m), ownTime: false)
        }

        // The browse pair: the seed when there is no commute, else one picked entry when the rider was on it.
        if let browse = legacy.browse, browse.from != browse.to {
            if seed == nil {
                seed = browse
                entries.append(SeedEntry(from: browse.from, to: browse.to, at: nil, picked: false))
            } else if legacy.browsing, browse != seed {
                entries.append(SeedEntry(from: browse.from, to: browse.to, at: nil, picked: true))
            }
            // Its minutes fill a terminal not set yet (the default 10 is nothing
            // to carry). Both ends: a flip of the browsed pair used the same
            // minutes from the other end, so neither way moves later.
            if legacy.dockMinutes == nil, legacy.browseMinutes != PaceConstants.defaultMinutes {
                for end in [browse.from, browse.to] where terminals[end] == nil {
                    terminals[end] = TerminalTime(typedMinutes: max(0, legacy.browseMinutes), ownTime: false)
                }
            }
        }

        // The way of getting there: every walk or drive leg agrees, else auto.
        let modes = Set(
            ordered.flatMap { [$0.morning.mode, $0.evening.mode] }.compactMap { m -> GettingThere? in
                m == .walk ? .walk : m == .drive ? .drive : nil
            })
        var gettingThere = GettingThere.walk
        var asked = !modes.isEmpty
        if modes.count == 1, let only = modes.first {
            gettingThere = only
        } else if modes.count > 1 {
            gettingThere = .auto
        } else if legacy.commutes.isEmpty, legacy.locationOn, legacy.browseMode == .drive {
            // A rider who browsed with `Drive` and location on has said they drive.
            gettingThere = .drive
            asked = true
        }

        // The buffer: a rider who already has a margin keeps it. A commuter
        // who was browsing when they updated keeps the browse margin too
        // when it is the larger, so the pair on their screen never moves later.
        var buffer = primary.map { max($0.morning.marginMinutes, $0.evening.marginMinutes) } ?? legacy.browseMarginMinutes
        if primary != nil, legacy.browsing { buffer = max(buffer, legacy.browseMarginMinutes) }

        if legacy.headsUp { notes.append(headsUpRetired) }
        if legacy.walkSamples > 0 { dropped.append("walkSamples") }

        return Result(
            useLocation: legacy.locationOn, bufferMinutes: max(0, buffer), gettingThere: gettingThere.rawValue,
            gettingThereAsked: asked, terminals: terminals, seed: seed,
            pending: Pending(entries: entries, setupShown: legacy.locationOn, notes: notes, dropped: dropped))
    }
}

extension UserSettings {
    /// What the usual time reads. `locationOn` is the wish AND the grant.
    public func usualSettings(locationOn: Bool) -> UsualSettings {
        UsualSettings(
            locationOn: locationOn, gettingThere: gettingThere,
            terminals: terminals.mapValues { UsualSettings.Terminal(typedMinutes: $0.typedMinutes, ownTime: $0.ownTime) })
    }

    /// `T` for a terminal: typed, learned from `memory`, or the default 10.
    public func usualTime(terminal: String, memory: [TripEntry], locationOn: Bool) -> UsualTime {
        Pace.usualMinutes(terminal: terminal, settings: usualSettings(locationOn: locationOn), memory: memory, pace: pace)
    }

    /// `T` for a terminal with every stored id followed through the
    /// catalog's retirements first (commute-model.md section 1, Pinned): the
    /// typed times, the terminal asked about and each remembered trip. So a
    /// terminal renamed before or after the update keeps the rider's own
    /// minutes, and no leave-by moves later. Every surface reads `T` here.
    public func usualTime(terminal: String, memory: [TripEntry], locationOn: Bool, catalog: TerminalCatalog?) -> UsualTime {
        guard let catalog, !catalog.retired.isEmpty else { return usualTime(terminal: terminal, memory: memory, locationOn: locationOn) }
        func current(_ id: String) -> String { catalog.resolved(id) ?? id }
        let followed = memory.map { e in
            var e = e
            e.from = current(e.from)
            e.to = current(e.to)
            e.near = e.near.map(current)
            return e
        }
        return following(catalog).usualTime(terminal: current(terminal), memory: followed, locationOn: locationOn)
    }
}
