import Foundation

// Which way is the rider going? Pinned by service/fixtures/direction/cases.json.

public enum Direction: String, Codable, Sendable, CaseIterable {
    case morning, evening
    public var flipped: Self { self == .morning ? .evening : .morning }
}

public enum AccessMode: String, Codable, Sendable, CaseIterable {
    case walk, bike, drive, transit, other
}

public struct CommuteWindow: Codable, Hashable, Sendable {
    /// "HH:MM" in the commute's (operator's) zone. Start inclusive, end exclusive.
    public var start: String
    public var end: String
    public var accessMinutes: Int
    public var marginMinutes: Int
    public var mode: AccessMode
    public var placeLabel: String
    /// Drive only: the part of `accessMinutes` that is parking and the walk to
    /// the gate, when the rider gave it as its own number (the editor's `Add
    /// to travel time`); nil when the minutes already include it or it was
    /// never asked. The footnote names it (` + 20 min parking`) and the
    /// estimate from location takes it in place of the terminal's usual
    /// parking (travel-time.md "Lookup", `parking`; code review 2026-12-06
    /// finding 2). Older saved windows read as nil.
    public var parkingMinutes: Int?

    public init(
        start: String, end: String, accessMinutes: Int, marginMinutes: Int, mode: AccessMode, placeLabel: String,
        parkingMinutes: Int? = nil
    ) {
        self.start = start; self.end = end; self.accessMinutes = accessMinutes
        self.marginMinutes = marginMinutes; self.mode = mode; self.placeLabel = placeLabel
        self.parkingMinutes = parkingMinutes
    }

    /// The editor's `Add to travel time`: a drive's minutes that leave out
    /// parking and the walk to the gate take the rider's `minutes` more, kept
    /// apart as `parkingMinutes`. Added again, it adds again (the rider said
    /// the minutes leave it out), so nothing here makes them shorter. Any
    /// other way of getting there is unchanged.
    public func addingParking(_ minutes: Int) -> Self {
        guard mode == .drive else { return self }
        var w = self
        w.accessMinutes =
            AccessEstimator.total(mode: mode, minutes: accessMinutes, includesParkingAndWalk: false, parkingAndWalkMinutes: minutes)
            .totalMinutes
        w.parkingMinutes = (parkingMinutes ?? 0) + minutes
        return w
    }

    /// The editor's `Getting there` picker. The parking stays with the
    /// minutes that include it: `driveParkingMinutes` already counts it for a
    /// drive only, and a switch away from Drive and back (a mis-tap) must not
    /// leave 32 min with the 20 min parking in them forgotten (the band would
    /// take the terminal's usual parking again and let the rider leave later).
    public func changingMode(to mode: AccessMode) -> Self {
        var w = self
        w.mode = mode
        return w
    }

    /// The rider's own parking for a drive, never more than the whole
    /// minutes; nil for any other way of getting there.
    public var driveParkingMinutes: Int? {
        guard mode == .drive, let p = parkingMinutes else { return nil }
        return min(max(0, p), accessMinutes)
    }

    /// The minutes without a drive's own parking: what the editor's `Travel
    /// time` shows and steps while the parking is kept apart (the footnote's
    /// `Drive 12 min + 20 min parking`). The whole minutes otherwise.
    public var travelMinutes: Int { accessMinutes - (driveParkingMinutes ?? 0) }

    /// The editor's `Travel time`: `minutes` of travel, and a drive's own
    /// parking stays on top of it, so stepping the travel time down never
    /// eats into the parking (it used to leave `Drive 0 min + 15 min
    /// parking`; review 2026-12-06 b, finding 2).
    ///
    /// Any other way of getting there has no parking in its minutes. One
    /// kept from a drive (`changingMode` keeps it for a mis-tap) stops
    /// applying once the rider changes the minutes there: they are the
    /// rider's whole minutes now, and switching back to Drive with the old
    /// parking still attached gave `Drive 0 min + 10 min parking` (12 + 20,
    /// Walk, down to 10, Drive; third review 2026-12-06).
    public func settingTravelMinutes(_ minutes: Int) -> Self {
        var w = self
        if mode != .drive {
            w.accessMinutes = max(0, minutes)
            if w.accessMinutes != accessMinutes { w.parkingMinutes = nil }
            return w
        }
        let parking = driveParkingMinutes
        w.accessMinutes = max(0, minutes) + (parking ?? 0)
        if let parking { w.parkingMinutes = parking }
        return w
    }

    /// The editor's `Parking and walk` once it is kept apart: the rider
    /// changes it (the whole minutes follow), or clears it with nil (the
    /// minutes go back to the travel time alone, and a drive's band takes the
    /// terminal's usual parking again). Any other way of getting there is
    /// unchanged. After `Add to travel time` there used to be no way to do
    /// either short of deleting the commute.
    public func settingParking(_ minutes: Int?) -> Self {
        guard mode == .drive, parkingMinutes != nil else { return self }
        var w = self
        let travel = travelMinutes
        w.parkingMinutes = minutes.map { max(0, $0) }
        w.accessMinutes = travel + (w.parkingMinutes ?? 0)
        return w
    }

    var startMinutes: Int { Self.minutes(start) }
    var endMinutes: Int { Self.minutes(end) }
    static func minutes(_ s: String) -> Int { (Int(s.prefix(2)) ?? 0) * 60 + (Int(s.suffix(2)) ?? 0) }
}

public struct Commute: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var region: String
    public var timeZone: String
    /// ISO weekdays, Monday = 1.
    public var days: [Int]
    public var home: String
    public var work: String
    public var morning: CommuteWindow
    public var evening: CommuteWindow

    public init(
        id: String, name: String, region: String = "sfbay", timeZone: String, days: [Int], home: String, work: String,
        morning: CommuteWindow, evening: CommuteWindow
    ) {
        self.id = id; self.name = name; self.region = region; self.timeZone = timeZone; self.days = days
        self.home = home; self.work = work; self.morning = morning; self.evening = evening
    }

    public func window(_ d: Direction) -> CommuteWindow { d == .morning ? morning : evening }
    public func from(_ d: Direction) -> String { d == .morning ? home : work }
    public func to(_ d: Direction) -> String { d == .morning ? work : home }
    /// The rider's plan for `d`, carrying the boarding-line windows
    /// `driverDefaults` keeps for the terminal that direction leaves from
    /// (travel-time.md "Driver defaults"); the engine adds them only to a
    /// drive whose parking is kept apart.
    public func plan(_ d: Direction, driverDefaults: DriverDefaults? = nil) -> Plan {
        let w = window(d)
        return Plan(
            accessMinutes: w.accessMinutes, marginMinutes: w.marginMinutes, placeLabel: w.placeLabel, mode: w.mode,
            parkingMinutes: w.driveParkingMinutes, ownMinutes: true,
            line: DriverDefaults.planLine(driverDefaults, terminal: from(d), timeZone: timeZone))
    }
}

public struct DirectionOverride: Codable, Hashable, Sendable {
    public var direction: Direction
    public var setAt: Date
    public init(direction: Direction, setAt: Date) { self.direction = direction; self.setAt = setAt }
}

public struct DirectionChoice: Hashable, Sendable {
    public var direction: Direction
    public var from: String
    public var to: String
    public var inWindow: Bool
    public var overridden: Bool
    public var overrideExpiresAt: Date?
    public var nextAutoChange: Date
}

public enum DirectionChooser {
    static func autoDirection(_ c: Commute, at: Date) -> Direction {
        let p = WBTime.parts(at, c.timeZone)
        let mins = Double(p.hour * 60 + p.minute) + Double(p.second) / 60
        return mins >= Double(c.morning.endMinutes) && mins < Double(c.evening.endMinutes) ? .evening : .morning
    }

    /// The first window end strictly after `at`.
    public static func nextAutoChange(_ c: Commute, after at: Date) -> Date {
        let today = WBTime.localDate(at, c.timeZone)
        var candidates: [Date] = []
        for day in [today, WBTime.addDays(today, 1)] {
            for w in [c.morning, c.evening] {
                candidates.append(WBTime.instant(date: day, hour: w.endMinutes / 60, minute: w.endMinutes % 60, zone: c.timeZone))
            }
        }
        return candidates.filter { $0 > at }.min()!
    }

    static func inWindow(_ c: Commute, _ d: Direction, at: Date) -> Bool {
        let day = WBTime.localDate(at, c.timeZone)
        guard c.days.contains(WBTime.isoWeekday(day)) else { return false }
        let w = c.window(d)
        let start = WBTime.instant(date: day, hour: w.startMinutes / 60, minute: w.startMinutes % 60, zone: c.timeZone)
        let end = WBTime.instant(date: day, hour: w.endMinutes / 60, minute: w.endMinutes % 60, zone: c.timeZone)
        return at >= start && at < end
    }

    public static func choose(_ c: Commute, now: Date, override: DirectionOverride?) -> DirectionChoice {
        var direction = autoDirection(c, at: now)
        var overridden = false
        var expires: Date?
        if let o = override {
            let e = nextAutoChange(c, after: o.setAt)
            if now < e && o.direction != direction {
                direction = o.direction
                overridden = true
                expires = e
            }
        }
        return DirectionChoice(
            direction: direction, from: c.from(direction), to: c.to(direction),
            inWindow: inWindow(c, direction, at: now), overridden: overridden,
            overrideExpiresAt: expires, nextAutoChange: nextAutoChange(c, after: now))
    }

    /// The caption above the route for a commute: `EVENING · AUTOMATIC` in
    /// window, `MORNING · UNTIL 7:30` after a manual flip, and `EVENING · OUTSIDE
    /// COMMUTE HOURS` otherwise. Pinned by service/fixtures/direction/cases.json.
    public static func caption(_ choice: DirectionChoice, zone: String, style: ClockStyle, lang: String = "en") -> String {
        let d = choice.direction == .morning ? "morning" : "evening"
        if let until = choice.overrideExpiresAt {
            return L10n.tr(lang, "direction.\(d).until", ["time": WBTime.clock(until, zone, style)])
        }
        return L10n.tr(lang, "direction.\(d).\(choice.inWindow ? "automatic" : "outside")")
    }

    /// The caption for a route the rider picked without a commute.
    public static let browsingCaption = "BROWSING"

    /// `browsingCaption` in `lang`.
    public static func browsingWords(_ lang: String) -> String { L10n.tr(lang, "direction.browsing") }

    /// Problems that block saving a commute, in display order (empty = valid).
    /// Windows are same-day `[start, end)` with start < end, and the evening
    /// window starts at or after the morning one ends. The ordering check runs
    /// only when both windows are individually valid. Pinned by the `validation`
    /// cases in service/fixtures/direction/cases.json.
    public static func validateCommute(
        days: [Int], home: String, work: String, morning: CommuteWindow, evening: CommuteWindow, lang: String = "en"
    ) -> [String] {
        var errors: [String] = []
        func error(_ key: String) { errors.append(L10n.tr(lang, "commute.error.\(key)")) }
        if days.isEmpty { error("noDays") }
        if home == work { error("sameTerminal") }
        let morningOk = morning.startMinutes < morning.endMinutes
        let eveningOk = evening.startMinutes < evening.endMinutes
        if !morningOk { error("morningWindow") }
        if !eveningOk { error("eveningWindow") }
        if morningOk, eveningOk, evening.startMinutes < morning.endMinutes { error("order") }
        return errors
    }
}

public extension Commute {
    /// `DirectionChooser.validateCommute` for a saved commute.
    var validationErrors: [String] {
        DirectionChooser.validateCommute(days: days, home: home, work: work, morning: morning, evening: evening)
    }
}
