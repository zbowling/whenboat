import Foundation

/// Everything a surface (app, widget, menu bar, watch, App Intent) needs to
/// render the answer, computed purely from settings + local data + now.
public struct ClockState: Sendable {
    public var route: UserSettings.Route
    public var direction: DirectionChoice?
    public var caption: String?
    public var from: TerminalRef
    public var to: TerminalRef
    public var plan: Plan
    public var board: DepartureBoard
    public var answer: Answer
    public var style: ClockStyle
    public var synthetic: Bool
    /// `Engine.nextTextChange`: when the answer's text can next change.
    public var nextChange: Date

    /// Upcoming sailings for the rows under the answer (and the timetable).
    public func rows(limit: Int?, armed: Set<String>, now: Date) -> [SailingRowData] {
        let tz = board.timeZone
        let selected = answer.primary?.sailing.id
        // A sailing stays listed until it has really left (a fresh delay keeps it),
        // so the "Past your usual leave time" note always has its row.
        var list = board.sailings
            .map { Engine.evaluate($0, now: now, plan: plan) }
            .filter { $0.retainUntil > now }
        if let limit { list = Array(list.prefix(limit)) }
        return list.map { e in
            let key = ReminderPlanner.key(
                region: board.region, serviceDate: e.sailing.serviceDate, tripId: e.sailing.tripId, originId: board.from.id)
            var status: String?
            switch e.sailing.status {
            case .cancelled: status = "cancelled"
            case .skipped: status = "skips this stop"
            case .scheduled:
                if e.sailing.boarding == .none {
                    status = "no boarding here"
                } else if e.sailing.alighting == .none {
                    status = "no drop-off at \(board.to.shortName)"
                } else if e.leaveBy < now {
                    status = "past leave time"
                }
            }
            return SailingRowData(
                sailing: e.sailing, departure: WBTime.clock(e.scheduled, tz, style),
                day: Labels.rowDay(departure: e.scheduled, now: now, timeZone: tz), leaveBy: WBTime.clock(e.leaveBy, tz, style),
                spokenDeparture: WBTime.full(e.scheduled, tz, style), spokenLeaveBy: WBTime.full(e.leaveBy, tz, style),
                status: status, selected: e.sailing.id == selected, reminderKey: key, armed: armed.contains(key),
                serviceDate: e.sailing.serviceDate, departureDate: WBTime.localDate(e.scheduled, tz))
        }
    }

    /// The menu-bar string: `12 min` within the hour, `Leave 5:00` further out,
    /// and the engine's headline in every other state (`Timetable expired`,
    /// `No more boats today`, …), never a bare time without its context.
    public func compactTitle(now: Date) -> String {
        guard let p = answer.primary, answer.state == .leave || answer.state == .leaveNow else { return answer.text.headline }
        if answer.state == .leaveNow { return "Leave now" }
        if p.secondsRemaining < 3600 { return "\(p.secondsRemaining / 60) min" }
        return "Leave \(WBTime.clock(p.leaveBy, board.timeZone, style))"
    }

    /// The earliest instant anything this state shows can change without new
    /// data: the answer's text (`nextChange`, which includes local midnight), the
    /// commute's next direction change, and each listed row's leave-by passing
    /// or its sailing leaving. Surfaces that tick (app, watch app) wake here.
    public func nextRefresh(now: Date) -> Date {
        var wake = nextChange
        if let d = direction?.nextAutoChange, d < wake { wake = d }
        for s in board.sailings {
            let e = Engine.evaluate(s, now: now, plan: plan)
            for t in [e.leaveBy.addingTimeInterval(0.001), e.retainUntil] where t > now && t < wake { wake = t }
        }
        return max(wake, now.addingTimeInterval(0.05))
    }

    /// Stable absolute text for surfaces that cannot update every minute
    /// (`Leave 5:00`, or the engine's headline): `Answer.absoluteTitle`.
    public var absoluteTitle: String { answer.absoluteTitle(style: style) }

    /// `5:20 ferry` in leave states, otherwise nil: `Answer.ferry`.
    public var ferry: String? { answer.ferry(style: style) }

    public static func make(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String = TimeZone.current.identifier,
        routeOverride: UserSettings.Route? = nil
    ) -> Self? {
        guard let manifest = store.manifest else { return nil }
        let style = settings.clockStyle
        var route = settings.browseRoute
        var plan = Plan(accessMinutes: settings.browseAccessMinutes, marginMinutes: settings.browseMarginMinutes, placeLabel: nil)
        var choice: DirectionChoice?
        var caption = DirectionChooser.browsingCaption
        if routeOverride == nil, !settings.browsing, let c = settings.defaultCommute {
            let ch = DirectionChooser.choose(c, now: now, override: settings.directionOverride)
            choice = ch
            route = .init(region: c.region, from: ch.from, to: ch.to)
            plan = c.plan(ch.direction)
            caption = DirectionChooser.caption(ch, zone: c.timeZone, style: style)
        } else if let r = routeOverride {
            route = r
        }
        // Retired terminals → fall back to browsing defaults rather than crash.
        guard store.terminal(route.from) != nil, store.terminal(route.to) != nil else {
            if let t = store.terminals?.terminals, let a = t.first, let b = t.first(where: { a.destinations.contains($0.id) }) {
                route = .init(region: manifest.region, from: a.id, to: b.id)
            } else {
                return nil
            }
            return make(
                settings: {
                    var s = settings; s.browsing = true; s.browseRoute = route; return s
                }(), store: store, now: now, deviceTimeZone: deviceTimeZone)
        }
        let today = WBTime.localDate(now, manifest.timeZone)
        // Include yesterday so after-midnight trips of the previous service day appear.
        guard let board = store.board(from: route.from, to: route.to, windowStart: WBTime.addDays(today, -1), days: 9, now: now) else {
            return nil
        }
        let answer = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: deviceTimeZone, style: style)
        return Self(
            route: route, direction: choice, caption: caption, from: board.from, to: board.to, plan: plan,
            board: board, answer: answer, style: style, synthetic: board.schedule.synthetic,
            nextChange: Engine.nextTextChange(answer, now: now))
    }
}

public struct SailingRowData: Identifiable, Hashable, Sendable {
    public var sailing: Sailing
    public var departure: String
    /// `tomorrow`, `Mon`, `Mon Dec 14` under the time when the boat departs on
    /// another terminal-local day than today; nil today (`Labels.rowDay`).
    public var day: String?
    public var leaveBy: String
    public var spokenDeparture: String
    public var spokenLeaveBy: String
    public var status: String?
    public var selected: Bool
    public var reminderKey: String
    public var armed: Bool
    public var serviceDate: String
    /// The terminal-local date the boat departs (a GTFS 24:30 trip departs
    /// the day after its service date).
    public var departureDate: String
    public var id: String { sailing.id }
}
