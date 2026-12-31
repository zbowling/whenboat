import Foundation

// Text and small decisions for the surfaces beyond the main screen
// (docs/design/surfaces.md): the Live Activity and Dynamic Island, the
// widgets' flip button and the App Intents. Built here, beside the engine,
// so views and intents only lay the strings out and never compose them.

/// One sailing the rider is catching, as the Live Activity shows it:
/// `San Francisco → Alameda Seaplane`, `Leave by 5:00 · 5:20 ferry`, and a
/// system timer to leave-by. After leave-by it says `Time to leave` until the
/// boat leaves; a cancellation says `5:20 ferry cancelled`.
public struct CatchGlance: Hashable, Sendable {
    public enum Phase: String, Codable, Hashable, Sendable {
        /// Counting down to leave-by.
        case leave
        /// Leave-by has passed and the boat hasn't left yet.
        case timeToLeave
        /// Cancelled, skipping this stop, or no longer boarding here.
        case cancelled
        /// The boat has left: the activity ends.
        case departed
    }

    /// Shown once leave-by has passed, until departure.
    public static let timeToLeave = "Time to leave"
    /// The lead before a countdown, as in the engine's `Leave here in 12 min`
    /// (`HeadlineParts.lead`), so the timer never reads as a time of day.
    public static let countdownLead = "Leave here in"
    /// How long a cancelled sailing stays on the Lock Screen before it ends.
    public static let cancelledLinger: TimeInterval = 600

    public var phase: Phase
    /// The engine's conservative leave-by (a fresh earlier estimate moves it
    /// earlier; a delay never moves it later).
    public var leaveBy: Date
    /// When the boat really leaves: the timetable time, or a fresh later estimate.
    public var departure: Date
    /// Short terminal names.
    public var from: String
    public var to: String
    /// `Leave by 5:00`.
    public var leaveByText: String
    /// `5:20`: the timetable departure, compact.
    public var departureTime: String
    /// `5:20 ferry`.
    public var ferry: String { "\(departureTime) ferry" }
    /// `Time to leave`, `5:20 ferry cancelled`, `5:20 ferry skips this stop`;
    /// nil while counting down.
    public var message: String?
    public var synthetic: Bool

    /// `San Francisco → Alameda Seaplane`.
    public var route: String { "\(from) → \(to)" }
    /// `Leave by 5:00 · 5:20 ferry`.
    public var line: String { "\(leaveByText) · \(ferry)" }

    /// Nil when the board doesn't list the sailing (missing data is not a
    /// cancellation: the caller keeps what it showed).
    public static func make(board: DepartureBoard, sailingId: String, plan: Plan, now: Date, style: ClockStyle) -> Self? {
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else { return nil }
        let e = Engine.evaluate(s, now: now, plan: plan)
        let tz = board.timeZone
        let time = WBTime.clock(e.scheduled, tz, style)
        let ferry = "\(time) ferry"
        var phase = Phase.leave
        var message: String?
        if s.status == .cancelled {
            phase = .cancelled
            message = "\(ferry) cancelled"
        } else if s.status == .skipped {
            phase = .cancelled
            message = "\(ferry) skips this stop"
        } else if s.boarding == .none {
            phase = .cancelled
            message = "\(ferry) · no boarding here"
        } else if s.alighting == .none {
            phase = .cancelled
            message = "\(ferry) · no drop-off at \(board.to.shortName)"
        } else if e.retainUntil <= now {
            phase = .departed
        } else if e.leaveBy <= now {
            phase = .timeToLeave
            message = timeToLeave
        }
        return Self(
            phase: phase, leaveBy: e.leaveBy, departure: e.retainUntil, from: board.from.shortName, to: board.to.shortName,
            leaveByText: "Leave by \(WBTime.clock(e.leaveBy, tz, style))", departureTime: time, message: message,
            synthetic: board.schedule.synthetic)
    }
}

/// A glance's lines as heard, with day periods: `Leave 5:00 PM`, `5:20 PM
/// ferry`, `Next option: leave 5:45 PM`. In leave states `detail` is the
/// ferry, to which a surface adds where it goes. Pinned by
/// service/fixtures/glance `spoken`.
public struct SpokenGlance: Hashable, Sendable {
    public var title: String
    public var detail: String
    public var next: String?
}

public extension Answer {
    /// The glance title for surfaces that can't tick (widgets, complications,
    /// the Lock Screen): `Leave 5:00` (leave-by without day period, never a
    /// countdown) in `leave` **and** `leaveNow`; `Departs at 5:20` with no time
    /// to the terminal; otherwise the engine headline (`No more boats today`,
    /// `Timetable expired`, …). Pinned by service/fixtures/glance `answers`.
    /// Flow: docs/flows/glance.md#say-it-as-a-clock-time
    func absoluteTitle(style: ClockStyle, lang: String = "en") -> String {
        glanceTitle(lang) { WBTime.clock($0, timeZone, style) }
    }

    /// The line under a glance title: the zone note, else the next line.
    /// With no time to the terminal the next line leaves out its arrival: `Then 6:05 ferry` (pinned by
    /// service/fixtures/glance `third`).
    func glanceThird(style: ClockStyle, lang: String = "en") -> String? {
        if let zone = text.zoneNote { return zone }
        if let then = glanceThen {
            let time = WBTime.clock(then.departure, timeZone, style)
            return L10n.tr(lang, "gate.then", ["ferry": L10n.vehicle(lang, .ferry, .time, time: time)])
        }
        return text.next
    }

    /// `5:20 ferry`: the primary's timetable departure (never the estimate),
    /// in `leave` and `leaveNow` only. Otherwise nil: a time with no day label
    /// must not describe another day's boat.
    /// Flow: docs/flows/glance.md#say-it-as-a-clock-time
    func ferry(style: ClockStyle, lang: String = "en") -> String? {
        guard let p = primary, state == .leave || state == .leaveNow else { return nil }
        return Self.glanceFerry(WBTime.clock(p.departure, timeZone, style), lang)
    }

    /// The line under the title when there is no `ferry`: `5:20 ferry` with no
    /// time to the terminal, else the engine's detail, which names the next
    /// boat with its day. Nil in leave states.
    /// Flow: docs/flows/glance.md#say-it-as-a-clock-time
    func glanceDetail(style: ClockStyle, lang: String = "en") -> String? {
        guard let p = primary else { return text.detail }
        switch state {
        case .leave, .leaveNow: return nil
        case .untimed: return Self.glanceFerry(WBTime.clock(p.departure, timeZone, style), lang)
        default: return text.detail
        }
    }

    /// What a screen reader says for a glance: the lines above with day periods, never a countdown.
    func spokenGlance(style: ClockStyle, lang: String = "en") -> SpokenGlance {
        let full = { (d: Date) in WBTime.full(d, timeZone, style, lang: lang) }
        var out = SpokenGlance(title: glanceTitle(lang, full), detail: heardDetail, next: heardNext)
        if let p = primary, [.leave, .leaveNow, .untimed].contains(state) { out.detail = Self.glanceFerry(full(p.departure), lang) }
        if let then = glanceThen {
            let ferry = L10n.vehicle(lang, .ferry, .theTime, time: full(then.departure))
            out.next = L10n.tr(lang, "gate.spoken.then", ["ferry": ferry])
        }
        return out
    }

    /// When a glance redraws: the next terminal-local midnight, just after the
    /// boat's leave-by, a fresh estimate going stale, a boat in port leaving or
    /// a suspended boat's leave-by, whichever is first. It leaves out what a
    /// glance doesn't show: the minute countdown and the departed row's arrival.
    /// Flow: docs/flows/glance.md#redraw-when-the-glance-changes
    func glanceNextChange(after now: Date) -> Date {
        let leaves = primary.map { $0.leaveBy.addingTimeInterval(0.001) }
        return (changes + [leaves].compactMap { $0 }).filter { $0 > now }.reduce(WBTime.nextMidnight(after: now, timeZone), min)
    }

    private func glanceTitle(_ lang: String, _ time: (Date) -> String) -> String {
        guard let p = primary else { return text.headline }
        switch state {
        // The row's words with a capital, in every language: `Sal a las 5:00`, `Alis 5:00`.
        case .leave, .leaveNow: return liveCapitalized(L10n.tr(lang, "row.leave", ["time": time(p.leaveBy)]))
        case .untimed: return L10n.tr(lang, "gate.departsAt", ["time": time(p.departure)])
        default: return text.headline
        }
    }

    private static func glanceFerry(_ time: String, _ lang: String) -> String { L10n.vehicle(lang, .ferry, .timeStart, time: time) }

    /// The boat an untimed answer's next line names: the one after it on the same service date.
    private var glanceThen: Pick? {
        guard state == .untimed, let next, next.sailing.serviceDate == primary?.sailing.serviceDate else { return nil }
        return next
    }
}

public extension ClockState {
    /// What a screen reader hears for a widget or a complication, as one stop:
    /// `Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane. Next option: leave
    /// 5:45 PM.` `to` is the surface's words for where the boat goes, said
    /// only where the lines are about one boat; `demo` marks synthetic data.
    func glanceSpoken(to: String, demo: String) -> String {
        let heard = answer.spokenGlance(style: style, lang: lang)
        let oneBoat = [.leave, .leaveNow, .untimed].contains(answer.state)
        let lines = [
            heard.title, oneBoat ? "\(heard.detail) \(to)" : heard.detail, answer.text.zoneNote ?? heard.next, synthetic ? demo : nil,
        ]
        return L10n.sentences(lang, lines.compactMap { $0 })
    }

    /// Everything a widget draws from this state and its `rows`, as one value:
    /// a timeline needs an entry only when it differs from the last one.
    func glanceKey(_ rows: [SailingRowData]) -> [String?] {
        [answer.primary?.sailing.id, answer.state.rawValue, route.from, route.to, absoluteTitle, ferry, glanceDetail, glanceThird]
            + rows.flatMap { [$0.id, $0.day, $0.statusText] }
    }

    /// When a widget looks again: the glance's next change, the trip's next
    /// leg, the end of a too-far flag, or a listed boat leaving.
    func glanceNextChange(_ rows: [SailingRowData], after now: Date) -> Date {
        let gone = rows.map { Engine.evaluate($0.sailing, now: now, plan: plan).retainUntil }
        return ([tripNextChange, plan.tooFar?.until].compactMap { $0 } + gone).filter { $0 > now }
            .reduce(answer.glanceNextChange(after: now), min)
    }
}

/// When an armed leave alert's Live Activity starts by itself, and how the
/// rider's choice follows a renamed trip (docs/platforms/apple.md "Live
/// Activity"). ActivityKit stays in the app; the rules are here, tested.
public enum LiveActivityPlanner {
    /// iOS keeps a Live Activity running for at most 8 hours, so one starts
    /// only for a boat leaving within that.
    public static let window: TimeInterval = 8 * 3600

    /// A boat leaving at `departure` is within the window at `now`.
    public static func inWindow(departure: Date, now: Date) -> Bool {
        departure > now && departure.timeIntervalSince(now) <= window
    }

    /// The armed alerts whose activity starts now (an alert armed the evening
    /// before, once its boat comes within the window): never shown before
    /// under its key, so an activity the rider swiped away or removed is
    /// never brought back by itself, and its alert still ahead.
    public static func due(_ armed: [ArmedReminder], shown: Set<String>, now: Date) -> [ArmedReminder] {
        armed.filter { !shown.contains($0.key) && inWindow(departure: $0.scheduledDeparture, now: now) && $0.fireAt > now }
    }

    /// The shown keys after a renamed trip re-keyed a reminder from `old` to
    /// `new`: an activity shown under the old key counts as shown under the
    /// new one, so the rider's choice follows the boat.
    public static func shown(_ shown: Set<String>, rekeyedFrom old: String, to new: String) -> Set<String> {
        shown.contains(old) ? shown.union([new]) : shown
    }
}

/// The parts of a sailing id (`region:date:trip:from:to`, written by
/// `BoardBuilder`), so an intent can find a chosen sailing again.
public struct SailingAddress: Hashable, Sendable {
    public var region: String
    public var serviceDate: String
    public var tripId: String
    public var from: String
    public var to: String

    public init?(sailingId: String) {
        let parts = sailingId.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
        guard parts.count >= 5, parts[1].count == 10 else { return nil }
        region = parts[0]
        serviceDate = parts[1]
        tripId = parts[2..<(parts.count - 2)].joined(separator: ":")
        from = parts[parts.count - 2]
        to = parts[parts.count - 1]
    }
}

public extension ArmedReminder {
    /// Where the armed reminders live in the shared settings defaults, so
    /// widgets can show the bell without the app's scheduler.
    static let defaultsKey = "whenboat.reminders"

    static func load(from defaults: UserDefaults) -> [ArmedReminder] {
        defaults.data(forKey: defaultsKey).flatMap { try? JSONDecoder.wb.decode([ArmedReminder].self, from: $0) } ?? []
    }
}
