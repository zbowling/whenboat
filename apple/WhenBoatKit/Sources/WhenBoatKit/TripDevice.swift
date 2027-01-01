import Foundation

// The commute model's two device-only files (docs/domain/commute-model.md
// "Stored shape", "Trip memory" and "Widgets, the watch and the Mac"):
//
// - the device file: whether setup was shown, the trip memory and the pick.
//   Application Support, `isExcludedFromBackup`, never synced, read by the
//   app only;
// - the decision file: the trip the app would show, as at most four legs.
//   The App Group container, `isExcludedFromBackup`, read by the widgets and
//   intents and sent to the rider's own watch. Never the memory.
//
// Neither is ever written to UserDefaults (App Group defaults are in iCloud
// and device backups).

/// The device file.
public struct TripDevice: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripDevice"

    public struct Setup: Codable, Hashable, Sendable {
        /// When the ask was answered on this device; nil shows it (once).
        public var askedAt: Date?
        public init(askedAt: Date? = nil) { self.askedAt = askedAt }
    }

    /// `Not your trip? Tap to change.`: the visits it has shown on, and whether the rider has used the picker.
    public struct Hint: Codable, Hashable, Sendable {
        public var visits: Int
        public var done: Bool
        public init(visits: Int = 0, done: Bool = false) { self.visits = visits; self.done = done }

        /// The hint shows on at most this many visits (commute-model.md "The one-tap override").
        public static let maxVisits = 3

        /// Whether the hint shows under `choice` (as on Android and the web
        /// board): only under a trip the app picked, by location or from what
        /// it learned, never under the rider's own (On my way, a pick, or the
        /// seed from setup or migration), until the rider has used the picker or it has
        /// shown on `maxVisits` visits. `counted`: this visit was counted
        /// already, and keeps the hint to its end.
        public func shows(_ choice: TripChoice?, memory: [TripEntry], counted: Bool = false) -> Bool {
            guard let choice, choice.pair != nil, ![.trip, .pick].contains(choice.source) else { return false }
            let appPicked = choice.source == .near || memory.contains { !$0.seeded }
            return appPicked && !done && visits - (counted ? 1 : 0) < Self.maxVisits
        }
    }

    public var setup: Setup
    public var trips: [TripEntry]
    public var pick: TripPick?
    public var hint: Hint
    /// The travel table (`tt-…`) the trips' estimates came from; nil before one was kept.
    public var estimatesTable: String?
    /// Where the rider leaves from, where they go and by when (docs/design/arrive-by.md).
    public var ends = TripEnds()

    public init(
        setup: Setup = Setup(), trips: [TripEntry] = [], pick: TripPick? = nil, hint: Hint = Hint(), estimatesTable: String? = nil
    ) {
        self.setup = setup; self.trips = trips; self.pick = pick; self.hint = hint; self.estimatesTable = estimatesTable
    }

    /// Whether any trip is known on this device: a remembered one, a pick or
    /// the `seed` (trip/cases.json `setup`'s `known`).
    public func knowsTrip(seed: TripPair?) -> Bool { !trips.isEmpty || pick != nil || seed != nil }

    enum CodingKeys: String, CodingKey { case setup, trips, pick, hint, estimatesTable, ends }

    /// Learned usual times come from the trips' estimates, which are only as
    /// good as the travel table that gave them (travel-time.md "Usual time
    /// and the travel table"). When the loaded table isn't the one they came
    /// from, the estimates go, once, and the table is kept; a device with none
    /// kept counts as a change. The trips themselves stay. True when it changed anything.
    public mutating func keepEstimates(fromTable version: String) -> Bool {
        guard estimatesTable != version else { return false }
        trips = trips.map {
            var e = $0
            e.est = nil
            return e
        }
        estimatesTable = version
        return true
    }

    /// Tolerant: a damaged part reads as empty, never as a crash.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        setup = (try? c.decodeIfPresent(Setup.self, forKey: .setup)) ?? Setup()
        trips = (try? c.decodeIfPresent([TripEntry].self, forKey: .trips)) ?? []
        pick = try? c.decodeIfPresent(TripPick.self, forKey: .pick)
        hint = (try? c.decodeIfPresent(Hint.self, forKey: .hint)) ?? Hint()
        estimatesTable = try? c.decodeIfPresent(String.self, forKey: .estimatesTable)
        ends = (try? c.decodeIfPresent(TripEnds.self, forKey: .ends)) ?? TripEnds()
    }
}

/// One leg of the decision: from `at`, this trip with these minutes.
public struct TripLeg: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripLeg"
    public var at: Date
    public var from: String
    public var to: String
    /// `usual(from)`: never a live estimate.
    public var minutes: Int
    /// The learned usual time's way of getting there, else nil.
    public var mode: TravelMode?
    /// The learned usual time's `pastDate` as of the leg's start `at`. Nil in
    /// a decision written before it existed: read as false until the app
    /// writes the decision again. A leg still showing on a later day than
    /// `at` keeps it too: the words lag until the next decision (the minutes
    /// don't), where Android works it out again on each render.
    public var pastDate: Bool?

    public init(at: Date, from: String, to: String, minutes: Int, mode: TravelMode?, pastDate: Bool = false) {
        self.at = at; self.from = from; self.to = to; self.minutes = minutes; self.mode = mode; self.pastDate = pastDate
    }

    public var pair: TripPair { TripPair(from: from, to: to) }
    /// The usual time this leg carries (the footnote reads `Your usual …` only with a mode and a date before today).
    public var usual: UsualTime {
        UsualTime(minutes: minutes, source: mode == nil ? .typed : .learned, mode: mode, pastDate: mode != nil && pastDate == true)
    }
}

/// What the widgets, the watch and the intents follow.
public struct TripDecision: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripDecision"
    public static let maxLegs = 4
    /// The most instants looked at for them: a step that keeps the trip adds no leg.
    static let maxSteps = 12

    public var madeAt: Date
    public var timeline: [TripLeg]
    /// The phone has location and it was off when the app decided: a time the
    /// rider never set is no time (`TripSurface.untimed`). Nil when it was on,
    /// and in a decision written before this existed.
    public var locationOff: Bool?
    /// With location on, the terminals no look has ever timed the trip to and
    /// the rider has no time for (`Pace.neverTimed`): ids only, sorted. Nil for
    /// none, and in a decision written before this existed.
    public var neverTimed: [String]?

    public init(madeAt: Date, timeline: [TripLeg], locationOff: Bool? = nil, neverTimed: [String]? = nil) {
        self.madeAt = madeAt; self.timeline = timeline; self.locationOff = locationOff; self.neverTimed = neverTimed
    }

    /// Another timeline, with what this decision says about location.
    func following(madeAt: Date, timeline: [TripLeg]) -> Self {
        Self(madeAt: madeAt, timeline: timeline, locationOff: locationOff, neverTimed: neverTimed)
    }

    /// The last leg whose `at` ≤ now; the last leg stays until the app decides again.
    public func leg(at now: Date) -> TripLeg? { timeline.last { $0.at <= now } ?? timeline.first }

    /// The next instant a later leg takes over, or nil.
    public func nextChange(after now: Date) -> Date? { timeline.map(\.at).filter { $0 > now }.min() }
}

/// One JSON file outside every backup.
public final class TripFileStore<Value: Codable & Sendable>: Sendable {
    public let url: URL
    private let lock = NSLock()

    public init(url: URL) { self.url = url }

    public func load() -> Value? {
        lock.withLock {
            guard let data = try? Data(contentsOf: url) else { return nil }
            return try? JSONDecoder.wb.decode(Value.self, from: data)
        }
    }

    /// Writes atomically, then marks the file excluded from backup (an
    /// atomic write replaces the file, so the flag is set again every time).
    /// On a full disk the old file stays and the app answers from memory, unless
    /// `erases`: the old file holds what the rider deleted, so the value is
    /// written over it, which needs no more room, or the file goes.
    /// False when the value isn't on disk.
    @discardableResult
    public func save(_ value: Value, erases: Bool = false) -> Bool {
        lock.withLock {
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            guard let data = try? JSONEncoder.wb.encode(value) else { return false }
            if (try? data.write(to: url, options: .atomic)) == nil {
                guard erases else { return false }
                guard (try? data.write(to: url)) != nil else {
                    try? FileManager.default.removeItem(at: url)
                    return false
                }
            }
            var target = url
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? target.setResourceValues(values)
            return true
        }
    }

    public func remove() {
        lock.withLock { try? FileManager.default.removeItem(at: url) }
    }

    public var exists: Bool { FileManager.default.fileExists(atPath: url.path) }

    public var isExcludedFromBackup: Bool {
        var u = url
        u.removeAllCachedResourceValues()
        return (try? u.resourceValues(forKeys: [.isExcludedFromBackupKey]))?.isExcludedFromBackup ?? false
    }
}

public enum TripFiles {
    public static let deviceFile = "trips.json"
    public static let decisionFile = "trip-decision.json"

    /// The device file: this app's own Application Support (never the App
    /// Group: only the app reads it). Demo mode keeps its own.
    public static func device(demo: Bool = false) -> TripFileStore<TripDevice> {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return TripFileStore(
            url: base.appendingPathComponent(demo ? "WhenBoatDemo" : "WhenBoat", isDirectory: true).appendingPathComponent(deviceFile))
    }

    /// The Route alerts switch and routes (`RouteAlertsModel`), beside the device file.
    public static func routeAlerts(demo: Bool = false) -> TripFileStore<RouteAlertState> {
        TripFileStore(url: device(demo: demo).url.deletingLastPathComponent().appendingPathComponent("route-alerts.json"))
    }

    /// `More exact times` (`ExactTimes`), beside the device file.
    public static func exactTimes(demo: Bool = false) -> TripFileStore<ExactState> {
        TripFileStore(url: device(demo: demo).url.deletingLastPathComponent().appendingPathComponent("exact-times.json"))
    }

    /// A pick made outside the app (the widget's flip, Switch Direction),
    /// left for the app, where the memory lives: the App Group container,
    /// outside backups like the decision.
    public static func pendingPick(appGroup: String?, demo: Bool = false) -> TripFileStore<TripPair> {
        TripFileStore(
            url: decision(appGroup: appGroup, demo: demo).url.deletingLastPathComponent().appendingPathComponent("trip-pick.json"))
    }

    /// The decision file: the App Group container, where the widgets and
    /// intents read it (Application Support without a group: tests, previews).
    public static func decision(appGroup: String?, demo: Bool = false) -> TripFileStore<TripDecision> {
        let base =
            appGroup.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        var directory = base.appendingPathComponent(demo ? "WhenBoatDemoTrip" : "WhenBoatTrip", isDirectory: true)
        if demo, !SnapshotStore.isWritable(directory) {
            directory = FileManager.default.temporaryDirectory.appendingPathComponent("WhenBoatDemoTrip", isDirectory: true)
        }
        return TripFileStore(url: directory.appendingPathComponent(decisionFile))
    }
}

/// What `chooseTrip` reads of the timetable: the catalog and each pair's days.
public struct TripScene: Hashable, Sendable {
    public var catalog: TripCatalog
    public var boards: [TripBoard]
    public var timeZone: String

    public init(catalog: TripCatalog, boards: [TripBoard], timeZone: String) {
        self.catalog = catalog; self.boards = boards; self.timeZone = timeZone
    }

    /// From the local timetable: every served pair (only `pair`'s two ways
    /// for a single-route companion), with yesterday and the next eight
    /// dates. Nil with no timetable.
    public static func make(store: SnapshotStore, now: Date, only pair: FixedPair? = nil) -> Self? {
        guard let manifest = store.manifest, let terminals = store.terminals else { return nil }
        var list = terminals.terminals
        if let pair { list = list.filter { $0.id == pair.a || $0.id == pair.b } }
        let ids = Set(list.map(\.id))
        let pairs = list.flatMap { t in t.destinations.filter(ids.contains).map { TripPair(from: t.id, to: $0) } }
        var replaced: [String: String] = [:]
        for r in terminals.retired { if let to = r.replacedBy { replaced[r.id] = to } }
        let today = WBTime.localDate(now, manifest.timeZone)
        let start = WBTime.addDays(today, -1)
        let boards = pairs.compactMap { p -> TripBoard? in
            guard let board = store.board(from: p.from, to: p.to, windowStart: start, days: 9, now: now, marked: false) else { return nil }
            let days = board.dates.map { d -> TripBoardDay in
                let count = board.sailings.filter { $0.serviceDate == d.date && $0.boarding != .none && $0.alighting != .none }.count
                var last: Date?
                if case .at(let at) = TripChooser.lastDeparture(board: board, serviceDate: d.date) { last = at }
                return TripBoardDay(date: d.date, status: d.status, sailings: count, lastDeparture: last)
            }
            return TripBoard(from: p.from, to: p.to, days: days)
        }
        return Self(
            catalog: TripCatalog(terminals: list.map(\.ref), pairs: pairs, replacedBy: replaced), boards: boards,
            timeZone: manifest.timeZone)
    }

    /// Whether the timetable has boats for `pair`: a link to any other changes nothing.
    public func serves(_ pair: TripPair) -> Bool { catalog.pairs.contains(pair) }

    /// The pair on screen instead of the rider's `trip`, or nil for the trip:
    /// the one shown for a `moment`, but while a reminder sheet is open its
    /// `boat`'s own, so the trip never changes under the sheet.
    /// Flow: docs/flows/trip.md#hold-the-trip-on-screen
    public func shownInstead(of trip: TripPair?, moment: UserSettings.Route?, sheet boat: String?) -> TripPair? {
        let moment = moment.map { TripPair(from: $0.from, to: $0.to) }
        guard let boat, let at = SailingAddress(sailingId: boat) else { return moment }
        let own = TripPair(from: catalog.current(at.from), to: catalog.current(at.to))
        return serves(own) && own != moment ?? trip ? own : moment
    }

    /// A key that changes when the scene can: the timetable version and the day.
    /// The timetable alone, without the day: a new one chooses the trip again; midnight doesn't.
    public static func dataKey(store: SnapshotStore) -> String {
        "\(store.manifest?.schedule.version ?? "")|\(store.terminals?.scheduleVersion ?? "")"
    }

    public static func key(store: SnapshotStore, now: Date) -> String? {
        guard let manifest = store.manifest else { return nil }
        return "\(manifest.schedule.version)|\(store.terminals?.scheduleVersion ?? "")|\(WBTime.localDate(now, manifest.timeZone))"
    }
}

extension TripChooser {
    /// What one decision reads.
    public struct DecisionInput: Sendable {
        public var scene: TripScene
        public var now: Date
        public var pick: TripPick?
        public var memory: [TripEntry]
        public var seed: TripPair?
        /// `usual(from, at)`: the usual time to a terminal as of `at`, a leg's
        /// start. A leg tomorrow morning dates the memory against tomorrow, so
        /// today's looks are a date before its day (`pastDate`).
        public var usual: @Sendable (String, Date) -> UsualTime
        /// The device has location and it is off (`TripDecision.locationOff`).
        public var locationOff = false
        /// `TripDecision.neverTimed`.
        public var neverTimed: [String] = []

        public init(
            scene: TripScene, now: Date, pick: TripPick?, memory: [TripEntry], seed: TripPair?,
            locationOff: Bool = false, neverTimed: [String] = [], usual: @escaping @Sendable (String, Date) -> UsualTime
        ) {
            self.scene = scene; self.now = now; self.pick = pick; self.memory = memory; self.seed = seed; self.usual = usual
            self.locationOff = locationOff; self.neverTimed = neverTimed
        }
    }

    /// `tripDecision(input)`: `choose` with no located terminal at `now`,
    /// then again at each `nextChange`, at most `maxLegs` legs or `maxSteps`
    /// steps. A leg's minutes are the usual time to its FROM, never a live
    /// estimate. No trip at all gives an empty timeline. Pinned by
    /// trip/cases.json `decision`.
    public static func decision(_ input: DecisionInput) -> TripDecision {
        var legs: [TripLeg] = []
        var at: Date? = input.now
        var steps = 0
        while let t = at, legs.count < TripDecision.maxLegs, steps < TripDecision.maxSteps {
            steps += 1
            let choice = choose(
                Input(
                    catalog: input.scene.catalog, boards: input.scene.boards, timeZone: input.scene.timeZone, now: t, trip: nil,
                    pick: settle(input.pick, located: nil, now: t), located: nil, memory: input.memory, seed: input.seed))
            if let pair = choice.pair, legs.last?.pair != pair {
                let usual = input.usual(pair.from, t)
                legs.append(
                    TripLeg(
                        at: t, from: pair.from, to: pair.to, minutes: usual.minutes, mode: usual.source == .learned ? usual.mode : nil,
                        pastDate: usual.pastDate))
            }
            at = choice.nextChange.flatMap { $0 > t ? $0 : nil }
        }
        return TripDecision(
            madeAt: input.now, timeline: legs, locationOff: input.locationOff ? true : nil,
            neverTimed: input.neverTimed.isEmpty ? nil : input.neverTimed)
    }
}

extension TripMemory {
    /// The migration's seeded entries (`TripSetup.Pending`), dated the day
    /// before it runs: an entry of today's date would read as a trip looked
    /// at today (rule 4's `recent`), and the evening one would hold the
    /// screen all morning. The spec doesn't say which date.
    public static func seeded(_ entries: [TripSetup.SeedEntry], now: Date, timeZone: String) -> [TripEntry] {
        let date = WBTime.addDays(WBTime.localDate(now, timeZone), -1)
        let parts = WBTime.parts(now, timeZone)
        let minute = parts.hour * 60 + parts.minute
        let nowAt = minute - minute % TripConstants.roundToMinutes
        return entries.map { e in
            TripEntry(
                date: date, near: nil, from: e.from, to: e.to, firstAt: e.at ?? nowAt, lastAt: e.at ?? nowAt, boatAt: nil,
                picked: e.picked, guessed: false, est: nil, seeded: true)
        }
    }
}
