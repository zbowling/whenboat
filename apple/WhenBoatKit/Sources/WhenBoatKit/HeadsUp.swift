import Foundation

// The optional quiet routine heads-up (off by default). Same semantics as
// Android's HeadsUp: one per commute window, on commute days only, ten minutes
// before the leave time of the first boat you can catch once the window opens
// (never before the window opens), and only when it falls inside the window.
// Its text is the engine's answer at the instant it fires. Pure: the app hands
// the requests to the OS (iOS can't run code at fire time, so it plans ahead).

/// One planned heads-up for one dated sailing.
public struct HeadsUp: Hashable, Sendable {
    /// The sailing's reminder key (`ReminderPlanner.key`), shared with one-off reminders.
    public var key: String
    public var fireAt: Date
    public var title: String
    public var body: String
    public var sailingId: String
    public var from: String
    public var to: String
    public var direction: Direction

    /// The OS request identifier. Arming a one-off reminder for the same
    /// sailing removes it.
    public var identifier: String { HeadsUpPlanner.identifierPrefix + key }
}

public enum HeadsUpPlanner {
    public static let leadMinutes = 10
    /// Today plus this many days are planned.
    public static let lookaheadDays = 2
    public static let identifierPrefix = "routine|"

    /// A local board: (from, to, windowStart, days, now) → board.
    public typealias BoardLookup = (String, String, String, Int, Date) -> DepartureBoard?

    /// Every heads-up still ahead of `now` for the next few days, earliest
    /// first. Sailings in `armedKeys` already have a one-off reminder and are
    /// skipped, so the rider never gets both for the same sailing.
    public static func plan(
        commute c: Commute, driverDefaults: DriverDefaults? = nil, now: Date, deviceTimeZone: String, style: ClockStyle,
        armedKeys: Set<String>, board: BoardLookup
    ) -> [HeadsUp] {
        let today = WBTime.localDate(now, c.timeZone)
        var out: [HeadsUp] = []
        for offset in 0...lookaheadDays {
            let day = WBTime.addDays(today, offset)
            guard c.days.contains(WBTime.isoWeekday(day)) else { continue }
            for dir in Direction.allCases {
                if let h = headsUp(
                    c, driverDefaults: driverDefaults, day: day, direction: dir, now: now, deviceTimeZone: deviceTimeZone, style: style,
                    board: board),
                    h.fireAt > now, !armedKeys.contains(h.key)
                {
                    out.append(h)
                }
            }
        }
        return out.sorted { $0.fireAt < $1.fireAt }
    }

    /// Ten minutes before the first boat catchable once `direction`'s window opens on `day`.
    static func headsUp(
        _ c: Commute, driverDefaults: DriverDefaults? = nil, day: String, direction dir: Direction, now: Date, deviceTimeZone: String,
        style: ClockStyle, board: BoardLookup
    ) -> HeadsUp? {
        let w = c.window(dir)
        guard w.startMinutes < w.endMinutes else { return nil }
        let start = WBTime.instant(date: day, hour: w.startMinutes / 60, minute: w.startMinutes % 60, zone: c.timeZone)
        let end = WBTime.instant(date: day, hour: w.endMinutes / 60, minute: w.endMinutes % 60, zone: c.timeZone)
        let plan = c.plan(dir, driverDefaults: driverDefaults)
        let from = c.from(dir)
        let to = c.to(dir)
        guard let b = board(from, to, day, 1, now),
            let first = Engine.catchable(b, now: start, plan: plan).first(where: { $0.leaveBy < end })
        else { return nil }
        let fireAt = max(start, first.leaveBy.addingTimeInterval(-Double(leadMinutes * 60)))
        // The routine fires only in-window, on the direction the app would show then.
        let choice = DirectionChooser.choose(c, now: fireAt, override: nil)
        guard choice.direction == dir, choice.inWindow else { return nil }
        // The text is the engine's answer at the instant the heads-up fires.
        guard let shown = board(from, to, WBTime.addDays(day, -1), 3, fireAt) else { return nil }
        let a = Engine.answer(board: shown, now: fireAt, plan: plan, deviceTimeZone: deviceTimeZone, style: style)
        guard a.state == .leave || a.state == .leaveNow, a.primary?.sailing.id == first.sailing.id else { return nil }
        return HeadsUp(
            key: ReminderPlanner.key(
                region: b.region, serviceDate: first.sailing.serviceDate, tripId: first.sailing.tripId, originId: from),
            fireAt: fireAt, title: a.text.headline, body: a.text.detail, sailingId: first.sailing.id, from: from, to: to,
            direction: dir)
    }
}
