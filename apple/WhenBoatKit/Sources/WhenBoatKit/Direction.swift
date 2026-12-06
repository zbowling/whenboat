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

    public init(start: String, end: String, accessMinutes: Int, marginMinutes: Int, mode: AccessMode, placeLabel: String) {
        self.start = start; self.end = end; self.accessMinutes = accessMinutes
        self.marginMinutes = marginMinutes; self.mode = mode; self.placeLabel = placeLabel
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
    public func plan(_ d: Direction) -> Plan {
        let w = window(d)
        return Plan(
            accessMinutes: w.accessMinutes, marginMinutes: w.marginMinutes, placeLabel: w.placeLabel, mode: w.mode, ownMinutes: true)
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
    public static func caption(_ choice: DirectionChoice, zone: String, style: ClockStyle) -> String {
        let name = choice.direction == .morning ? "MORNING" : "EVENING"
        if let until = choice.overrideExpiresAt { return "\(name) · UNTIL \(WBTime.clock(until, zone, style))" }
        return choice.inWindow ? "\(name) · AUTOMATIC" : "\(name) · OUTSIDE COMMUTE HOURS"
    }

    /// The caption for a route the rider picked without a commute.
    public static let browsingCaption = "BROWSING"

    /// Problems that block saving a commute, in display order (empty = valid).
    /// Windows are same-day `[start, end)` with start < end, and the evening
    /// window starts at or after the morning one ends. The ordering check runs
    /// only when both windows are individually valid. Pinned by the `validation`
    /// cases in service/fixtures/direction/cases.json.
    public static func validateCommute(
        days: [Int], home: String, work: String, morning: CommuteWindow, evening: CommuteWindow
    ) -> [String] {
        var errors: [String] = []
        if days.isEmpty { errors.append("Pick at least one day") }
        if home == work { errors.append("Home and work need different terminals") }
        let morningOk = morning.startMinutes < morning.endMinutes
        let eveningOk = evening.startMinutes < evening.endMinutes
        if !morningOk { errors.append("The morning window must end after it starts, on the same day") }
        if !eveningOk { errors.append("The evening window must end after it starts, on the same day") }
        if morningOk, eveningOk, evening.startMinutes < morning.endMinutes {
            errors.append("The evening window must start after the morning window ends")
        }
        return errors
    }
}

public extension Commute {
    /// `DirectionChooser.validateCommute` for a saved commute.
    var validationErrors: [String] {
        DirectionChooser.validateCommute(days: days, home: home, work: work, morning: morning, evening: evening)
    }
}
