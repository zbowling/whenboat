import Foundation

// The trip memory (docs/domain/commute-model.md section 1, "Trip memory", a
// DRAFT built on its recommended defaults): what the rider looked at, by
// terminal-local date, on this device only. Pure, with the injected `now`.
// Pinned by service/fixtures/trip/cases.json `recordLook`.
//
// THE OPEN OWNER CHOICES LIVE IN ONE PLACE: `TripConstants` (the tuning, and
// `memoryShape`, owner question 4).

/// What the trip memory keeps (owner question 4). `nearAndEst` (recommended)
/// keeps the terminal the rider was nearest and the estimate's minutes;
/// `pairsAndTimes` would drop both, and habit is then keyed by FROM.
public enum TripMemoryShape: String, Codable, Hashable, Sendable {
    case nearAndEst, pairsAndTimes
}

/// The pinned tuning (`trip/cases.json` `constants`; all UNVERIFIED).
public enum TripConstants {
    public static let memoryShape = TripMemoryShape.nearAndEst
    /// A look, and a pick, are kept this long after they were last shown.
    public static let keepHours = 2
    /// A pick can't be undone by location for this long after it is made.
    public static let pickGraceMinutes = 15
    public static let noonMinutes = 720
    /// The way back applies until the last boat back, and at least until this.
    public static let eveningFloorMinutes = 1200
    public static let weightPicked = 3
    public static let weightGuessed = 0
    public static let weightLooked = 1
    public static let scoreDays = 56
    public static let memoryMaxEntries = 120
    /// A new habit: picked on this many dates of the last `withinDates`.
    public static let newHabitPicks = 2
    public static let newHabitWithinDates = 14
    public static let roundToMinutes = 15
    /// Seeded entries go once this many real ones exist.
    public static let seededGoAtRealEntries = 5
    /// Rule 5: TO is plainly nearer than FROM by more than max(3 × accuracy, 150 m)...
    public static let directionMarginAccuracyTimes = 3
    public static let directionMarginMinMeters = 150
    /// ...and TO within 20 km (farther, `nearestTerminal` calls the rider far: at neither end)...
    public static let directionNearWithinMeters = 20_000
    /// ...from a fix at most 15 min old, and not more than 5 s from the future...
    public static let directionFixMaxAgeMinutes = 15
    public static let directionFutureToleranceSeconds = 5
    /// ...on land, at walking pace or slower: 2 m/s (7.2 km/h, a brisk walk).
    /// A bike, a car, a train or a boat under way is faster, and the rider
    /// isn't waiting there.
    public static let directionMovingAboveMps = 2.0
}

/// The largest estimate used for a trip that day: minutes only.
public struct TripEstimate: Codable, Hashable, Sendable {
    public var mode: TravelMode
    public var hi: Int
    public var floor: Int

    public init(mode: TravelMode, hi: Int, floor: Int) { self.mode = mode; self.hi = hi; self.floor = floor }
}

/// One remembered trip. Never coordinates, accuracy, a distance, a fix's
/// time, a speed or a sailing id.
public struct TripEntry: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripEntry"
    /// The terminal-local date, YYYY-MM-DD.
    public var date: String
    /// The terminal the rider was nearest when they looked, or nil.
    public var near: String?
    public var from: String
    public var to: String
    /// Minutes of the day, rounded down to 15.
    public var firstAt: Int
    public var lastAt: Int
    /// Minutes of the day, rounded up to 15: the departure of the boat shown
    /// at the last look, when it leaves that date.
    public var boatAt: Int?
    /// The rider chose this pair.
    public var picked: Bool
    /// Every look was at the app's default guess, and the rider didn't pick.
    public var guessed: Bool
    public var est: TripEstimate?
    /// Written by migration, not by a visit.
    public var seeded: Bool

    public init(
        date: String, near: String?, from: String, to: String, firstAt: Int, lastAt: Int, boatAt: Int?, picked: Bool,
        guessed: Bool, est: TripEstimate?, seeded: Bool
    ) {
        self.date = date; self.near = near; self.from = from; self.to = to; self.firstAt = firstAt; self.lastAt = lastAt
        self.boatAt = boatAt; self.picked = picked; self.guessed = guessed; self.est = est; self.seeded = seeded
    }
}

/// One look at a trip, for `TripMemory.record`.
public struct TripLook: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripLook"

    /// An entry's key within a date.
    public struct Slot: Hashable, Sendable {
        public var near: String?
        public var from: String
        public var to: String
        public init(near: String?, from: String, to: String) { self.near = near; self.from = from; self.to = to }
    }

    public var near: String?
    public var from: String
    public var to: String
    public var picked: Bool
    public var guessed: Bool
    /// The departure of the boat shown, or nil.
    public var boatAt: Date?
    public var est: TripEstimate?
    /// Sent with a picked look: the unpicked entry this visit created for the
    /// trip the pick corrects.
    public var replaces: Slot?

    public init(
        near: String?, from: String, to: String, picked: Bool, guessed: Bool, boatAt: Date? = nil, est: TripEstimate? = nil,
        replaces: Slot? = nil
    ) {
        self.near = near; self.from = from; self.to = to; self.picked = picked; self.guessed = guessed; self.boatAt = boatAt
        self.est = est; self.replaces = replaces
    }
}

public enum TripMemory {
    /// `Forget my trips`: an empty memory (the platform clears the pick and
    /// the decision with it).
    public static let forgotten: [TripEntry] = []

    /// `recordLook(memory, look, now, timeZone)`: one entry per (date, near,
    /// from, to), moved to the end of the list, then pruned (56 days, entries
    /// dated after today, seeded entries once five real ones exist, at most
    /// 120).
    public static func record(_ memory: [TripEntry], look: TripLook, now: Date, timeZone: String) -> [TripEntry] {
        let keeps = TripConstants.memoryShape == .nearAndEst
        let slot = TripLook.Slot(near: keeps ? look.near : nil, from: look.from, to: look.to)
        let est = keeps ? look.est : nil
        let date = WBTime.localDate(now, timeZone)
        let round = TripConstants.roundToMinutes
        let p = WBTime.parts(now, timeZone)
        let at = (p.hour * 60 + p.minute) / round * round

        var boatAt: Int?
        if let boat = look.boatAt, WBTime.localDate(boat, timeZone) == date {
            let b = WBTime.parts(boat, timeZone)
            let whole = b.second == 0 && WBTime.millis(boat) % 1000 == 0
            boatAt = (b.hour * 60 + b.minute + (whole ? 0 : 1) + round - 1) / round * round
        }

        func holds(_ e: TripEntry, _ k: TripLook.Slot) -> Bool { e.date == date && e.near == k.near && e.from == k.from && e.to == k.to }
        var list = memory
        if look.picked, let replaces = look.replaces, replaces != slot {
            list.removeAll { !$0.picked && holds($0, replaces) }
        }
        var entry = TripEntry(
            date: date, near: slot.near, from: slot.from, to: slot.to, firstAt: at, lastAt: at, boatAt: boatAt, picked: look.picked,
            guessed: look.guessed && !look.picked, est: est, seeded: false)
        if let i = list.firstIndex(where: { holds($0, slot) }) {
            let stored = list.remove(at: i)
            entry.firstAt = min(stored.firstAt, at)
            entry.lastAt = max(stored.lastAt, at)
            entry.picked = stored.picked || look.picked
            entry.guessed = stored.guessed && look.guessed && !look.picked
            // A nil estimate never clears one; an equal one keeps the stored one.
            if let had = stored.est, !(est.map { $0.hi > had.hi } ?? false) { entry.est = had }
        }
        list.append(entry)
        return pruned(list, today: date)
    }

    static func pruned(_ entries: [TripEntry], today: String) -> [TripEntry] {
        // Entries older than 56 days go, and so do entries dated after today (a wrong device clock).
        var list = entries.filter { (0...TripConstants.scoreDays).contains(WBTime.daysBetween($0.date, today)) }
        if list.filter({ !$0.seeded }).count >= TripConstants.seededGoAtRealEntries { list.removeAll { $0.seeded } }
        while list.count > TripConstants.memoryMaxEntries {
            // The oldest goes first: by date, then list order.
            var oldest = 0
            for (i, e) in list.enumerated() where e.date < list[oldest].date { oldest = i }
            list.remove(at: oldest)
        }
        return list
    }
}
