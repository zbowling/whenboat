import Foundation

// Which trip is on screen (docs/domain/commute-model.md sections 1 and 2):
// the shapes, the captions, the manual pick, one end picked, the default
// destination, the last departure, the one spoken announcement and setup. `TripChooser.choose` itself is in
// TripChooser.swift. Pure, with the injected `now`; every date and time of
// day is the terminal's (`timeZone`), never the device's. Pinned by
// service/fixtures/trip/cases.json.
//
// Each choice lives in one place: `TripConstants`
// (TripMemory.swift) and `TripCaption` (the caption's words).

public struct TripPair: Codable, Hashable, Sendable {
    public var from: String
    public var to: String

    public init(from: String, to: String) { self.from = from; self.to = to }

    public var reversed: Self { Self(from: to, to: from) }
}

/// The end of the trip the rider picks a terminal for: `Leaving from` or `Going to`.
public enum TripStop: Hashable, Sendable { case from, to }

/// Terminals in catalog order, the pairs with service, and the feed's retired ids.
public struct TripCatalog: Codable, Hashable, Sendable {
    public var terminals: [TerminalRef]
    public var pairs: [TripPair]
    public var replacedBy: [String: String]

    public init(terminals: [TerminalRef], pairs: [TripPair], replacedBy: [String: String]) {
        self.terminals = terminals; self.pairs = pairs; self.replacedBy = replacedBy
    }

    /// A stored terminal id, followed to its replacement when the feed retired it.
    public func current(_ id: String) -> String {
        var out = id
        for _ in 0..<8 {
            guard let next = replacedBy[out], next != out else { break }
            out = next
        }
        return out
    }
}

/// What `choose` needs of a pair's board for one service date.
public struct TripBoardDay: Hashable, Sendable {
    public var date: String
    public var status: DateStatus
    /// Timetable sailings a rider can board and leave (realtime ignored).
    public var sailings: Int
    /// `TripChooser.lastDeparture`'s instant, or nil.
    public var lastDeparture: Date?

    public init(date: String, status: DateStatus, sailings: Int, lastDeparture: Date?) {
        self.date = date; self.status = status; self.sailings = sailings; self.lastDeparture = lastDeparture
    }
}

public struct TripBoard: Hashable, Sendable {
    public var from: String
    public var to: String
    public var days: [TripBoardDay]

    public init(from: String, to: String, days: [TripBoardDay]) { self.from = from; self.to = to; self.days = days }
}

/// A manual pick, stored until it lapses.
public struct TripPick: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripPick"
    public var from: String
    public var to: String
    public var setAt: Date
    public var lastShownAt: Date
    /// Where the rider was when they picked: one terminal, several
    /// candidates, or none known yet.
    public var at: [String]

    public init(from: String, to: String, setAt: Date, lastShownAt: Date, at: [String]) {
        self.from = from; self.to = to; self.setAt = setAt; self.lastShownAt = lastShownAt; self.at = at
    }
}

public enum TripSource: String, Codable, Hashable, Sendable {
    case trip, pick, near, usual, recent, timeOfDay, none
    case wayBack = "return"
}

/// The caption above the route and its spoken form (engine strings; no
/// times, so the same in 12 h and 24 h).
public struct TripCaption: Hashable, Sendable {
    public var caption: String?
    public var spokenCaption: String?

    public static let near = Self(caption: "NEAR YOU", spokenCaption: "Near you")
    public static let demo = Self(caption: "DEMO LOCATION", spokenCaption: "Demo location")
    public static let trip = Self(caption: "ON YOUR WAY", spokenCaption: "On your way")
    public static let wayBack = Self(caption: "YOUR WAY BACK", spokenCaption: "Your way back")
    public static let none = Self(caption: nil, spokenCaption: nil)
}

public struct TripChoice: Hashable, Sendable {
    public var from: String?
    public var to: String?
    public var source: TripSource
    /// True only for a located terminal's default destination.
    public var guessed: Bool
    public var caption: String?
    public var spokenCaption: String?
    /// The next instant a rule that needs no location may change the answer.
    public var nextChange: Date?

    public init(
        from: String?, to: String?, source: TripSource, guessed: Bool, caption: String?, spokenCaption: String?, nextChange: Date?
    ) {
        self.from = from; self.to = to; self.source = source; self.guessed = guessed; self.caption = caption
        self.spokenCaption = spokenCaption; self.nextChange = nextChange
    }

    public var pair: TripPair? {
        guard let from, let to else { return nil }
        return TripPair(from: from, to: to)
    }
}

/// A pair's last departure on a service date. Missing data is never "no boat".
public enum LastDeparture: Hashable, Sendable {
    case unknown
    case none
    case at(Date)
}

public enum TripChooser {
    /// The freshest fix, as `choose` reads it (rule 5): its time, its
    /// accuracy, its speed (`speedMps`, nil when unknown), whether it lies on
    /// land (`onLand`, `Travel.onLand`) and the straight line from it to each
    /// terminal `Journey.crowMm` can measure, in whole mm. Never coordinates.
    /// In memory only, never stored; it never decides a terminal, only which
    /// end of a trip is FROM.
    public struct Fix: Hashable, Sendable, LocationRedacted {
        public static let redactedName = "TripChooser.Fix"
        public var observedAt: Date
        public var accuracyMeters: Double
        public var speedMps: Double?
        public var onLand: Bool
        public var crowMm: [String: Int64]
        public var demo: TravelDemo

        public init(
            observedAt: Date, accuracyMeters: Double, speedMps: Double? = nil, onLand: Bool = true, crowMm: [String: Int64],
            demo: TravelDemo = .none
        ) {
            self.observedAt = observedAt; self.accuracyMeters = accuracyMeters; self.speedMps = speedMps; self.onLand = onLand
            self.crowMm = crowMm; self.demo = demo
        }
    }

    public struct Input: Hashable, Sendable {
        public var catalog: TripCatalog
        public var boards: [TripBoard]
        public var timeZone: String
        public var now: Date
        /// A trip in progress.
        public var trip: TripPair?
        /// The stored pick, after `settle`.
        public var pick: TripPick?
        /// `NearHold.located`.
        public var located: Located?
        /// The most recently recorded last.
        public var memory: [TripEntry]
        /// The fallback's pick or the migrated commute, until memory has entries.
        public var seed: TripPair?
        /// The language of the captions (docs/localization.md).
        public var lang: String
        /// The freshest fix (rule 5), or nil.
        public var fix: Fix?

        public init(
            catalog: TripCatalog, boards: [TripBoard], timeZone: String, now: Date, trip: TripPair?, pick: TripPick?,
            located: Located?, memory: [TripEntry], seed: TripPair?, lang: String = "en", fix: Fix? = nil
        ) {
            self.catalog = catalog; self.boards = boards; self.timeZone = timeZone; self.now = now; self.trip = trip
            self.pick = pick; self.located = located; self.memory = memory; self.seed = seed; self.lang = lang; self.fix = fix
        }
    }

    /// What a pick stores and records. The platform adds `boatAt`, `est` and
    /// `replaces` to the look.
    public struct Picked: Hashable, Sendable {
        public var pick: TripPick?
        public var look: TripLook?
    }

    public struct Setup: Hashable, Sendable {
        /// Show the ask.
        public var ask: Bool
        public var locationOn: Bool
        /// Finding the terminal isn't finished: the ask is answered, location is on and no trip is known yet.
        public var find: Bool
    }

    // MARK: Captions

    /// `tripCaption(source, located)`. Invariant 6: a demo location is always
    /// labelled, even on a carried terminal.
    public static func caption(source: TripSource, located: Located?, lang: String = "en") -> TripCaption {
        func said(_ id: String) -> TripCaption {
            TripCaption(caption: L10n.tr(lang, "trip.\(id).caption"), spokenCaption: L10n.tr(lang, "trip.\(id).spoken"))
        }
        switch source {
        case .near:
            if let located, located.demo.table || located.demo.location { return said("demo") }
            return located?.confirmed == true ? said("near") : .none
        case .trip: return said("trip")
        case .wayBack: return said("return")
        // A pick has none: the rider chose it, and FROM and TO are the controls that change it.
        case .pick, .usual, .recent, .timeOfDay, .none: return .none
        }
    }

    // MARK: The default destination and the last departure

    /// The destination a first visit at a terminal shows: the one with the
    /// most sailings on today's date; when none has one today, on the next
    /// later date that has; ties, and no such date at all, go to the
    /// catalog's terminal order. Nil when the catalog has no pair from it.
    /// Flow: docs/flows/trip.md#guess-the-destination
    public static func defaultDestination(
        catalog: TripCatalog, boards: [TripBoard], terminal: String, now: Date, timeZone: String
    )
        -> String?
    {
        let from = catalog.current(terminal)
        func order(_ id: String) -> Int { catalog.terminals.firstIndex { $0.id == id } ?? Int.max }
        var destinations: [String] = []
        for p in catalog.pairs where p.from == from && !destinations.contains(p.to) { destinations.append(p.to) }
        let ordered = destinations.enumerated().sorted { (order($0.element), $0.offset) < (order($1.element), $1.offset) }.map(\.element)
        guard let first = ordered.first else { return nil }

        func days(_ to: String) -> [TripBoardDay] { boards.first { $0.from == from && $0.to == to }?.days ?? [] }
        func count(_ to: String, _ date: String) -> Int {
            days(to).first { $0.date == date }.map { $0.status == .service ? $0.sailings : 0 } ?? 0
        }
        func most(_ date: String) -> String? {
            var best: String?
            for to in ordered where count(to, date) > (best.map { count($0, date) } ?? 0) { best = to }
            return best
        }
        let today = WBTime.localDate(now, timeZone)
        if let todays = most(today) { return todays }
        let next = ordered.flatMap(days).filter { $0.date > today && $0.status == .service && $0.sailings > 0 }.map(\.date).min()
        return next.flatMap(most) ?? first
    }

    /// A pair's last timetable departure on a SERVICE date. `unknown` when
    /// the date isn't covered; `none` for no service or no sailing a rider
    /// can board and leave. Status and predictions are ignored, so realtime
    /// never moves the direction.
    /// Flow: docs/flows/trip.md#choose-without-a-location
    public static func lastDeparture(board: DepartureBoard, serviceDate: String) -> LastDeparture {
        guard let status = board.dates.first(where: { $0.date == serviceDate })?.status, status != .notCovered, status != .unknown
        else { return .unknown }
        if status == .noService { return .none }
        let departures = board.sailings.compactMap { s in
            s.serviceDate == serviceDate && s.boarding != .none && s.alighting != .none ? WBTime.parse(s.scheduledDeparture) : nil
        }
        return departures.max().map(LastDeparture.at) ?? .none
    }

    // MARK: A manual pick

    /// On every show and every fix, before `choose`; the platform stores
    /// what it returns, and erases the stored pick when that is nil. A pick
    /// that has lapsed (two hours after it was last shown) is nil, so where
    /// the rider was and the exact time of the tap don't stay on the device.
    /// Otherwise it fills in where the rider was when they picked, once
    /// location knows.
    /// Flow: docs/flows/trip.md#settle-a-pick
    public static func settle(_ pick: TripPick?, located: Located?, now: Date) -> TripPick? {
        guard var settled = pick else { return nil }
        if WBTime.millis(now) >= WBTime.millis(settled.lastShownAt) + Int64(TripConstants.keepHours) * 3_600_000 { return nil }
        guard let located, let terminal = located.terminal, located.confirmed else { return pick }
        guard settled.at.isEmpty || (settled.at.count > 1 && settled.at.contains(terminal)) else { return pick }
        settled.at = [terminal]
        return settled
    }

    /// A flip, a pick in the sheet, Woodstock's switch or an explicit open of
    /// a pair. A choice is always a pick, also when it is the trip already
    /// shown: a manual pick always wins. `choice` nil is `Closest to me`:
    /// back to automatic, nothing to record. `at` is where the rider was: a
    /// confirmed terminal, else the candidates, else unknown (a terminal
    /// only carried from an earlier visit doesn't count; `settle` fills it
    /// in).
    /// Flow: docs/flows/trip.md#settle-a-pick
    public static func pick(_ input: Input, choice: TripPair?) -> Picked {
        guard let choice else { return Picked(pick: nil, look: nil) }
        var at: [String] = []
        var near: String?
        if let located = input.located {
            if let terminal = located.terminal {
                at = located.confirmed ? [terminal] : []
                near = terminal
            } else {
                at = located.candidates
                near = located.candidates.first
            }
        }
        return Picked(
            pick: TripPick(from: choice.from, to: choice.to, setAt: input.now, lastShownAt: input.now, at: at),
            look: TripLook(near: near, from: choice.from, to: choice.to, picked: true, guessed: false))
    }

    /// The trip once the rider picks `terminal` as one end of the trip `shown`; nil changes nothing. The other end
    /// stays while the timetable has the pair, whatever boats run today. Picking the terminal at the other end
    /// swaps the trip. A FROM with no boats to TO goes to its likely destination.
    /// Flow: docs/flows/trip.md#settle-a-pick
    public static func pickStop(
        catalog: TripCatalog, boards: [TripBoard], shown: TripPair?, stop: TripStop, terminal: String, now: Date, timeZone: String
    ) -> TripPair? {
        let picked = catalog.current(terminal)
        let shown = shown.map { TripPair(from: catalog.current($0.from), to: catalog.current($0.to)) }
        func served(_ pair: TripPair) -> TripPair? { catalog.pairs.contains(pair) ? pair : nil }
        switch stop {
        case .to:
            return shown.flatMap { served(picked == $0.from ? $0.reversed : TripPair(from: $0.from, to: picked)) }
        case .from:
            if let trip = shown.flatMap({ served(picked == $0.to ? $0.reversed : TripPair(from: picked, to: $0.to)) }) { return trip }
            return defaultDestination(catalog: catalog, boards: boards, terminal: picked, now: now, timeZone: timeZone)
                .map { TripPair(from: picked, to: $0) }
        }
    }

    // MARK: The spoken announcement and setup

    /// What a screen reader hears, once, when the trip changes on its own:
    /// `Now showing … to …, near you.` Nil on the first draw and when FROM
    /// and TO are unchanged. Spoken only, with no times.
    public static func announcement(previous: TripChoice?, next: TripChoice, catalog: TripCatalog, lang: String = "en") -> String? {
        guard let was = previous?.pair, let now = next.pair, was != now else { return nil }
        func name(_ id: String) -> String { catalog.terminals.first { $0.id == id }?.name ?? id }
        let near = next.caption == L10n.tr(lang, "trip.near.caption")
        return L10n.tr(lang, near ? "trip.nowShowingNear" : "trip.nowShowing", ["from": name(now.from), "to": name(now.to)])
    }

    /// Whether to show the ask, and whether location is on. `askedAt` is on
    /// this device only, so a restore asks again, once; the switch shows
    /// what's true, so a restored wish with no grant behaves as location off.
    /// `find`: with no trip `known`, finding the terminal isn't finished.
    public static func setupState(useLocation: Bool, askedAt: Date?, granted: Bool, known: Bool) -> Setup {
        let locationOn = useLocation && granted
        return Setup(ask: askedAt == nil, locationOn: locationOn, find: askedAt != nil && locationOn && !known)
    }
}
