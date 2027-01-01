import Foundation

// Migration from the saved commutes (docs/domain/commute-model.md section 8):
// the saved commutes, the browse
// settings and Woodstock's dock times become the seed, the typed times, the
// buffer and the way of getting there. Pure: no clock, no catalog, no files.
// What the settings can't hold is owed (`TripSetup.Pending`) until the app has
// stored it and the rider has read the note.
//
// Pinned by service/fixtures/migration/cases.json (fixture plan H), which the
// web's and Android's `tripFromCommutes` run too. Every rule keeps section 8's
// promise that no route's leave time moves later on the day of the update.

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
    /// stays a drive's time, whatever `Getting there` says. Not in the spec's
    /// stored shape: a mixed walk-and-drive commuter would otherwise have the
    /// drive leg's time read as a walk's. The boarding line adds no minutes
    /// either way. Encoded only when true.
    public var drove: Bool
    /// The rider's way of getting to this terminal: the mode row and
    /// Settings write it for the trip's FROM.
    /// Nil: the app-wide `gettingThere`, the default (`GettingThere(own:default:)`).
    /// A value this build doesn't know is kept as stored and read as walk.
    public var gettingThere: String?

    public init(typedMinutes: Int? = nil, ownTime: Bool = false, drove: Bool = false, gettingThere: String? = nil) {
        self.typedMinutes = typedMinutes; self.ownTime = ownTime; self.drove = drove; self.gettingThere = gettingThere
    }

    enum CodingKeys: String, CodingKey { case typedMinutes, ownTime, drove, gettingThere }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        typedMinutes = try? c.decodeIfPresent(Int.self, forKey: .typedMinutes)
        ownTime = (try? c.decodeIfPresent(Bool.self, forKey: .ownTime)) ?? false
        drove = (try? c.decodeIfPresent(Bool.self, forKey: .drove)) ?? false
        gettingThere = try? c.decodeIfPresent(String.self, forKey: .gettingThere)
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(typedMinutes, forKey: .typedMinutes)
        try c.encode(ownTime, forKey: .ownTime)
        if drove { try c.encode(true, forKey: .drove) }
        try c.encodeIfPresent(gettingThere, forKey: .gettingThere)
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
    /// The browse margin every other route used; nil when no browse settings
    /// were ever stored (a guard: every build has one), so the buffer is the
    /// new-install default rather than a 0 the rider never chose.
    public var browseMarginMinutes: Int?
    /// A single-route companion's minutes to each dock (Woodstock), else nil.
    public var dockMinutes: [String: Int]?
    public var headsUp: Bool
    /// `Estimate from my location`.
    public var locationOn: Bool
    /// `Getting there when browsing`.
    public var browseMode: TravelMode
    public var walkSamples: Int
    /// With no default id the first commute seeds (the apps), or none does (the web board).
    public var firstIsDefault: Bool

    public init(
        commutes: [LegacyCommute], defaultCommuteId: String?, browse: TripPair?, browsing: Bool, browseMinutes: Int,
        browseMarginMinutes: Int?, dockMinutes: [String: Int]?, headsUp: Bool, locationOn: Bool, browseMode: TravelMode = .walk,
        walkSamples: Int = 0, firstIsDefault: Bool = true
    ) {
        self.commutes = commutes; self.defaultCommuteId = defaultCommuteId; self.browse = browse; self.browsing = browsing
        self.browseMinutes = browseMinutes; self.browseMarginMinutes = browseMarginMinutes; self.dockMinutes = dockMinutes
        self.headsUp = headsUp; self.locationOn = locationOn; self.browseMode = browseMode; self.walkSamples = walkSamples
        self.firstIsDefault = firstIsDefault
    }

    /// Apple's schema 2 settings, with the saved commutes, the heads-up's switch and the number of timed walks, which
    /// `UserSettings` has no fields for.
    init(_ s: UserSettings, commutes: [Commute], defaultCommuteId: String?, headsUp: Bool, walkSamples: Int) {
        func leg(_ c: Commute, _ d: Direction) -> Leg {
            let w = c.window(d)
            return Leg(from: c.from(d), minutes: w.accessMinutes, marginMinutes: w.marginMinutes, mode: w.mode, start: w.start, end: w.end)
        }
        self.init(
            commutes: commutes.map {
                LegacyCommute(id: $0.id, home: $0.home, work: $0.work, morning: leg($0, .morning), evening: leg($0, .evening))
            },
            // The browse pair a commuter never moved from the default isn't one they browsed.
            defaultCommuteId: defaultCommuteId,
            browse: commutes.isEmpty || s.browsing || s.browseRoute != UserSettings().browseRoute
                ? TripPair(from: s.browseRoute.from, to: s.browseRoute.to) : nil,
            browsing: s.browsing, browseMinutes: s.browseAccessMinutes, browseMarginMinutes: s.browseMarginMinutes,
            dockMinutes: s.accessMinutesByTerminal, headsUp: headsUp, locationOn: s.estimateFromLocation,
            browseMode: s.browseTravelMode, walkSamples: walkSamples)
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
    /// Until it is there, or a note is closed, the settings keep that part.
    public struct Pending: Codable, Hashable, Sendable {
        public var entries: [SeedEntry]
        /// Location was already on: setup counts as shown, no ask.
        public var setupShown: Bool
        /// What the rider is told once: `headsUpRetired`.
        public var notes: [String]
        /// What was read and let go, for the listing. It names the commutes that weren't kept.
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
        /// A browse time the rider changed from the default 10: every terminal with no time of its own reads it.
        public var carriedMinutes: Int?
        public var seed: TripPair?
        public var pending: Pending
    }

    public static let headsUpRetired = "headsUpRetired"

    /// The one-time note after the move from commutes (UI label, spec copy):
    /// the same words as Android's dialog and the web board's Settings
    /// (commute-model.md "Cross-platform parity").
    public struct Note: Hashable, Sendable, Identifiable {
        public var title: String
        public var message: String
        public var id: String { message }

        public static let title = "Commutes are now trips"
        public static let kept =
            "WhenBoat now picks your trip for you, so saved commutes are gone. Your minutes to each terminal were kept (the longer one where you had two), and your largest boarding margin is now Arrive early."
        public static let keptWoodstock =
            "Woodstock now picks your side for you, and your times are kept as your usual time to each dock."
        public static let headsUp = "The routine heads-up is retired. Leave alerts you set for a boat work as before."

        /// The note for `pending`'s notes and dropped list, or nil when there
        /// is nothing to say. `name` gives a terminal's name for an id.
        public static func make(_ pending: Pending, woodstock: Bool, name: (String) -> String) -> Self? {
            var gone: [String] = []
            if pending.dropped.contains(where: { ["name", "days", "windows", "labels"].contains($0) }) {
                gone += ["commute windows", "commute days", "place names"]
            }
            if pending.dropped.contains("walkSamples") { gone.append("timed walks") }
            for d in pending.dropped where d.hasPrefix("commute ") {
                let ends = d.dropFirst("commute ".count).components(separatedBy: " ⇄ ")
                if ends.count == 2 { gone.append("your commute between \(name(ends[0])) and \(name(ends[1]))") }
            }
            let headsUp = pending.notes.contains(TripSetup.headsUpRetired)
            guard headsUp || !gone.isEmpty else { return nil }
            var lines = [woodstock ? keptWoodstock : kept]
            if headsUp { lines.append(Self.headsUp) }
            if !gone.isEmpty { lines.append("Not carried over: \(gone.joined(separator: ", ")).") }
            return Self(title: title, message: lines.joined(separator: " "))
        }
    }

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

    static let noon = 12 * 60

    /// `tripFromCommutes(legacy)`: migration/cases.json's rules, in order.
    public static func migrate(_ legacy: LegacyCommuteSettings) -> Result {
        var terminals: [String: TerminalTime] = [:]
        var entries: [SeedEntry] = []
        var dropped: [String] = []
        var notes: [String] = []
        let primary =
            legacy.commutes.first { $0.id == legacy.defaultCommuteId } ?? (legacy.firstIsDefault ? legacy.commutes.first : nil)
        let ordered = (primary.map { [$0] } ?? []) + legacy.commutes.filter { $0.id != primary?.id }

        // Each terminal keeps the longest time any leg had (a tie keeps the earlier), with that leg's own way
        // there, and the line when any leg from it drove: neither commute's leave-by moves later.
        func fill(_ leg: LegacyCommuteSettings.Leg) {
            let time = TerminalTime(
                typedMinutes: max(0, leg.minutes), ownTime: leg.mode != .walk && leg.mode != .drive, drove: leg.mode == .drive)
            let had = terminals[leg.from]
            var longer = had.map { (time.typedMinutes ?? 0) > ($0.typedMinutes ?? 0) ? time : $0 } ?? time
            longer.drove = time.drove || (had?.drove ?? false)
            terminals[leg.from] = longer
        }
        for c in ordered {
            fill(c.morning)
            fill(c.evening)
        }

        // Woodstock's dock times fill a dock not set yet.
        let docks = legacy.dockMinutes ?? [:]
        for (id, m) in docks.sorted(by: { $0.key < $1.key }) where terminals[id] == nil {
            terminals[id] = TerminalTime(typedMinutes: max(0, m), ownTime: false)
        }

        // A browse time the rider changed applied to every route: both browsed ends, and carried to every
        // other terminal with no time of its own. Woodstock's docks have their own.
        let carried = docks.isEmpty && legacy.browseMinutes != PaceConstants.defaultMinutes ? max(0, legacy.browseMinutes) : nil
        if let carried, let browse = legacy.browse {
            for end in [browse.from, browse.to] where terminals[end] == nil {
                terminals[end] = TerminalTime(typedMinutes: carried, ownTime: false)
            }
        }

        // The seed and its entries: the seed commute's two directions at the middle of their windows, and a
        // browsed pair that is neither as a picked entry at noon (never the first trip). A browse-only rider
        // gets the seed alone: their screen doesn't change until their first look.
        var seed: TripPair?
        if let c = primary {
            seed = TripPair(from: c.home, to: c.work)
            entries.append(SeedEntry(from: c.home, to: c.work, at: middle(c.morning) ?? 8 * 60, picked: false))
            entries.append(SeedEntry(from: c.work, to: c.home, at: middle(c.evening) ?? 17 * 60, picked: false))
            if let b = legacy.browse, b.from != b.to, !entries.contains(where: { $0.from == b.from && $0.to == b.to }) {
                entries.append(SeedEntry(from: b.from, to: b.to, at: noon, picked: true))
            }
            dropped += ["name", "days", "windows", "labels"]
        } else if let b = legacy.browse, b.from != b.to {
            seed = b
        }
        for c in ordered where c.id != primary?.id { dropped.append("commute \(c.home) ⇄ \(c.work)") }

        // The way of getting there: every commute's walk and drive legs, else a rider who browsed by Drive
        // with location on has said they drive.
        let modes = Set(
            legacy.commutes.flatMap { [$0.morning.mode, $0.evening.mode] }.compactMap { m -> GettingThere? in
                m == .walk ? .walk : m == .drive ? .drive : nil
            })
        // Drive only when every one drove; a mix is the walk (never assume a car; `Walk or drive` was removed in
        // 1.1). A drive leg's terminal keeps `drove`, so its boarding line stays.
        var gettingThere = GettingThere.walk
        var asked = !modes.isEmpty
        if modes == [.drive] {
            gettingThere = .drive
        } else if legacy.locationOn, modes.isEmpty, legacy.browseMode == .drive {
            gettingThere = .drive
            asked = true
        } else if modes.contains(.drive) {
            // A mix: a terminal whose walk and drive legs all drove gets its own Drive (a rider may
            // drive to Seaplane and walk from the Ferry Building); one walked to as well
            // stays on the default walk, its time marked a drive's by `drove`.
            var drives: [String: Bool] = [:]
            for c in legacy.commutes {
                for leg in [c.morning, c.evening] where leg.mode == .walk || leg.mode == .drive {
                    drives[leg.from] = (drives[leg.from] ?? true) && leg.mode == .drive
                }
            }
            for (id, all) in drives where all { terminals[id]?.gettingThere = GettingThere.drive.rawValue }
        }

        // The buffer: the largest margin anywhere (every commute leg, and the browse margin every other route used),
        // 0 included: a margin the rider had is kept. With none ever stored, the new-install default.
        var margins = legacy.commutes.flatMap { [$0.morning.marginMinutes, $0.evening.marginMinutes] }
        if let browse = legacy.browseMarginMinutes { margins.append(browse) }
        let buffer = margins.max() ?? PaceConstants.bufferDefaultMinutes

        if legacy.headsUp { notes.append(headsUpRetired) }
        if legacy.walkSamples > 0 { dropped.append("walkSamples") }

        return Result(
            useLocation: legacy.locationOn, bufferMinutes: max(0, buffer), gettingThere: gettingThere.rawValue,
            gettingThereAsked: asked, terminals: terminals, carriedMinutes: carried, seed: seed,
            pending: Pending(entries: entries, setupShown: legacy.locationOn, notes: notes, dropped: dropped))
    }
}

extension TripSetup.Pending {
    /// One start's part of the move: the seeded trips and the answered setup go to the device file through `store`,
    /// which says whether they were written. Returns what is still owed, or nil. The trips seed only an empty memory, so
    /// a start that ended before the settings were saved never doubles them. With no timetable yet (no `timeZone` to
    /// date them in) they wait. `hasNote`: the note says something, so its list stays until the rider closes it.
    /// Flow: docs/flows/trip.md#delete-what-an-older-version-stored
    public func settled(
        in device: inout TripDevice, now: Date, timeZone: String?, hasNote: Bool, store: (TripDevice) -> Bool
    ) -> Self? {
        var left = self
        if !hasNote { (left.notes, left.dropped) = ([], []) }
        if !entries.isEmpty || setupShown {
            var seeded = !device.trips.isEmpty || entries.isEmpty
            if !seeded, let timeZone {
                device.trips = TripMemory.seeded(entries, now: now, timeZone: timeZone)
                seeded = true
            }
            if setupShown, device.setup.askedAt == nil { device.setup.askedAt = now }
            if store(device) {
                left.setupShown = false
                if seeded { left.entries = [] }
            }
        }
        return left.unlessDone
    }

    /// `Forget my trips` forgets the trips still owed too.
    public var tripsForgotten: Self? { Self(entries: [], setupShown: setupShown, notes: notes, dropped: dropped).unlessDone }

    /// The rider closed the note: its list goes.
    public var noteClosed: Self? { Self(entries: entries, setupShown: setupShown, notes: [], dropped: []).unlessDone }

    private var unlessDone: Self? { entries.isEmpty && !setupShown && notes.isEmpty && dropped.isEmpty ? nil : self }
}

extension TripSetup {
    /// A stored app-wide `Getting there` in the per-terminal model
    /// (migration/cases.json `gettingThere`). A stored `auto` (`Walk or drive`, removed in 1.1): the
    /// default becomes walk, and every terminal the rider has driven to
    /// (`drove`, or a look in the trip memory that used the drive estimate)
    /// with no way of its own gets Drive. Any other value is the default as
    /// it is. Pure; a second run changes nothing.
    public static func gettingThereMigration(
        gettingThere: String, terminals: [String: TerminalTime], memory: [TripEntry]
    ) -> (gettingThere: String, terminals: [String: TerminalTime]) {
        guard gettingThere == "auto" else { return (gettingThere, terminals) }
        var out = terminals
        let driven = Set(terminals.filter(\.value.drove).map(\.key)).union(memory.filter { $0.est?.mode == .drive }.map(\.from))
        for id in driven where out[id]?.gettingThere == nil {
            var t = out[id] ?? TerminalTime()
            t.gettingThere = GettingThere.drive.rawValue
            out[id] = t
        }
        return (GettingThere.walk.rawValue, out)
    }
}

extension UserSettings {
    /// What the usual time reads. `locationOn` is the wish AND the grant.
    public func usualSettings(locationOn: Bool) -> UsualSettings {
        UsualSettings(
            locationOn: locationOn, gettingThere: gettingThere,
            terminals: terminals.mapValues {
                UsualSettings.Terminal(typedMinutes: $0.typedMinutes, ownTime: $0.ownTime, gettingThere: $0.gettingThere)
            })
    }

    /// The way of getting to `terminal`: its own choice, else the default
    /// (pace/cases.json `gettingThereFor`). Every reader of `Getting there`
    /// reads it through this for the leg's FROM.
    /// Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
    public func gettingThere(from terminal: String) -> GettingThere {
        GettingThere(own: terminals[terminal]?.gettingThere, default: gettingThere)
    }

    /// `gettingThere(from:)` as estimates read it: `Custom time` where the rider goes their own way.
    func shownWay(from terminal: String) -> GettingThere {
        terminals[terminal]?.ownTime == true ? .other : gettingThere(from: terminal)
    }

    /// Sets the way of getting to `terminal` (the mode row and Settings): its
    /// own choice, never the default (with no terminal, the default). Away
    /// from `Custom time` the row also clears "my own way" there
    /// (`clearsOwnTime`); the time stays the usual time.
    public mutating func setGettingThere(_ way: GettingThere, from terminal: String?, clearsOwnTime: Bool = true) {
        gettingThereAsked = true
        guard let terminal else {
            gettingThere = way.rawValue
            return
        }
        var t = terminals[terminal] ?? TerminalTime()
        t.gettingThere = way.rawValue
        if way != .other, clearsOwnTime { t.ownTime = false }
        terminals[terminal] = t
    }

    /// A terminal's typed time: its own, else the one carried over for every terminal without one (`carriedMinutes`).
    public func typedTime(_ terminal: String) -> TerminalTime? {
        if let own = terminals[terminal], own.typedMinutes != nil { return own }
        return carriedMinutes.map {
            TerminalTime(
                typedMinutes: $0, ownTime: terminals[terminal]?.ownTime ?? false, gettingThere: terminals[terminal]?.gettingThere)
        } ?? terminals[terminal]
    }

    /// `T` for a terminal: typed (or carried), learned from `memory`, or the
    /// default 10. `now` in `timeZone` (the timetable's, as the memory dates a
    /// look) says which remembered dates are before today.
    public func usualTime(terminal: String, memory: [TripEntry], locationOn: Bool, now: Date, timeZone: String) -> UsualTime {
        var s = usualSettings(locationOn: locationOn)
        if let t = typedTime(terminal) {
            s.terminals[terminal] = UsualSettings.Terminal(typedMinutes: t.typedMinutes, ownTime: t.ownTime, gettingThere: t.gettingThere)
        }
        return Pace.usualMinutes(terminal: terminal, settings: s, memory: memory, pace: pace, now: now, timeZone: timeZone)
    }

    /// `T` for a surface without the memory: typed (or carried), or the
    /// default 10. With no memory no date is read, so no clock is needed.
    public func usualTime(terminal: String, locationOn: Bool, catalog: TerminalCatalog? = nil) -> UsualTime {
        usualTime(terminal: terminal, memory: [], locationOn: locationOn, catalog: catalog, now: .distantPast, timeZone: "UTC")
    }

    /// `T` for a terminal with every stored id followed through the
    /// catalog's retirements first (commute-model.md section 2, Pinned): the
    /// typed times, the terminal asked about and each remembered trip. So a
    /// terminal renamed before or after the update keeps the rider's own
    /// minutes, and no leave-by moves later. Every surface reads `T` here.
    public func usualTime(
        terminal: String, memory: [TripEntry], locationOn: Bool, catalog: TerminalCatalog?, now: Date, timeZone: String
    ) -> UsualTime {
        guard let catalog, !catalog.retired.isEmpty else {
            return usualTime(terminal: terminal, memory: memory, locationOn: locationOn, now: now, timeZone: timeZone)
        }
        func current(_ id: String) -> String { catalog.resolved(id) ?? id }
        let followed = memory.map { e in
            var e = e
            e.from = current(e.from)
            e.to = current(e.to)
            e.near = e.near.map(current)
            return e
        }
        return following(catalog).usualTime(
            terminal: current(terminal), memory: followed, locationOn: locationOn, now: now, timeZone: timeZone)
    }
}
