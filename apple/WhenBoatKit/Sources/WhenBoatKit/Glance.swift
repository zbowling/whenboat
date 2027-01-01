import Foundation

// Text and small decisions for the surfaces beyond the main screen
// (docs/design/surfaces.md): the widgets and complications, when a Live
// Activity starts, and the App Intents. Built here, beside the engine,
// so views and intents only lay the strings out and never compose them.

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

/// Which armed leave alert's Live Activity shows, when it starts by itself,
/// and how the rider's choice follows a renamed trip
/// (docs/domain/live-activity.md "One countdown at a time"). ActivityKit
/// stays in the app; the rules are here, tested.
public enum LiveActivityPlanner {
    /// iOS keeps a Live Activity running for at most 8 hours, so one starts
    /// only for a boat leaving within that.
    public static let window: TimeInterval = 8 * 3600

    /// A boat leaving at `departure` is within the window at `now`.
    public static func inWindow(departure: Date, now: Date) -> Bool {
        departure > now && departure.timeIntervalSince(now) <= window
    }

    /// An armed leave alert, as `countdownAlert` reads it.
    public struct Alert: Hashable, Sendable {
        public var key: String
        public var leaveBy: Date
        /// When it sounds.
        public var fireAt: Date
        /// Its own boat's, never that of a boat its countdown rolled on to.
        public var departure: Date

        public init(key: String, leaveBy: Date, fireAt: Date, departure: Date) {
            self.key = key; self.leaveBy = leaveBy; self.fireAt = fireAt; self.departure = departure
        }

        /// An armed reminder, with its boat's departure on `board` (`ReminderPlanner.departure`).
        public init(_ r: ArmedReminder, board: DepartureBoard?, now: Date) {
            self.init(
                key: r.key, leaveBy: r.leaveBy, fireAt: r.fireAt, departure: ReminderPlanner.departure(r, board: board, now: now))
        }

        /// The soonest leave-by, then the soonest boat, then the key by its bytes.
        static func sooner(_ a: Self, _ b: Self) -> Bool {
            if a.leaveBy != b.leaveBy { return a.leaveBy < b.leaveBy }
            if a.departure != b.departure { return a.departure < b.departure }
            return a.key.utf8.lexicographicallyPrecedes(b.key.utf8)
        }
    }

    /// The key of the one alert whose countdown may show, or nil (live/holder.json). `showing` is the alert whose
    /// countdown is up, and `busyUntil` the departure of the boat the rider's own countdown is for, which comes
    /// first while that boat is ahead. Then the soonest alert that hasn't sounded, or that sounded with its countdown
    /// up and whose boat is still ahead. It says whose turn it is, not when to start (`inWindow`).
    /// Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
    public static func countdownAlert(_ alerts: [Alert], showing: String?, busyUntil: Date?, now: Date) -> String? {
        if let busyUntil, busyUntil > now { return nil }
        return alerts.filter { $0.fireAt > now || ($0.key == showing && $0.departure > now) }.min(by: Alert.sooner)?.key
    }

    /// A countdown or trip on the Lock Screen now.
    public struct Running: Hashable, Sendable {
        public enum Kind: Hashable, Sendable {
            /// A leave alert started it.
            case alert
            /// `Show on Lock Screen`, for the boat that departs then.
            case own(departure: Date)
            /// On my way, on the boat that departs then.
            case trip(departure: Date)
        }

        public var key: String
        public var kind: Kind
        /// The other alert whose boat it has rolled on to (`LiveActivityRun.rolledTo`), or nil.
        public var rolledTo: String?

        public init(key: String, kind: Kind, rolledTo: String? = nil) { self.key = key; self.kind = kind; self.rolledTo = rolledTo }

        /// When the rider's own boat leaves; nil for an alert's.
        var busyUntil: Date? {
            switch kind {
            case .alert: nil
            case .own(let departure), .trip(let departure): departure
            }
        }
    }

    /// What the app does so that one alert's countdown shows.
    public struct Turn: Hashable, Sendable {
        /// The alert whose countdown starts now.
        public var start: String?
        /// The countdowns that give way: once `start`'s is up, or at once without one.
        public var end: [String]

        static let nothing = Self(start: nil, end: [])
    }

    /// Whose countdown starts and which ones give way. `shown` is `Shown.keys`: a countdown the rider removed or
    /// swiped away never comes back by itself, though its alert keeps its turn. Nothing gives way to an alert whose
    /// own countdown can't start yet, and a countdown that rolled on to the next boat stays while no alert waits. That
    /// boat's own alert takes over from it. A trip ends only by its own rules.
    /// Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
    public static func turn(_ alerts: [Alert], running: [Running], shown: Set<String>, now: Date) -> Turn {
        let up = running.filter { $0.kind == .alert }.map(\.key)
        let busyUntil = running.compactMap(\.busyUntil).max()
        if let busyUntil, busyUntil > now { return Turn(start: nil, end: up) }
        let showing = alerts.filter { up.contains($0.key) && $0.departure > now }.min(by: Alert.sooner)?.key
        guard let next = countdownAlert(alerts, showing: showing, busyUntil: busyUntil, now: now) else { return .nothing }
        let others = running.filter {
            if case .trip = $0.kind { return false }
            return $0.key != next
        }.map(\.key)
        if up.contains(next) { return Turn(start: nil, end: others) }
        guard !shown.contains(next), let alert = alerts.first(where: { $0.key == next }), inWindow(departure: alert.departure, now: now)
        else { return .nothing }
        return Turn(start: next, end: others)
    }

    /// What the app remembers of the boats that have been on the Lock Screen, so that one the rider stopped or swiped
    /// away doesn't come back by itself. iOS doesn't say when one is swiped away: each look compares with the last.
    /// Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
    public struct Shown: Hashable, Sendable {
        /// The alerts whose countdown doesn't start by itself: it has been up, or the rider stopped or swiped away
        /// another one that showed its boat.
        public private(set) var keys: Set<String>
        /// The countdowns that showed another alert's boat at the last look, each with that alert's key
        /// (`Running.rolledTo`). While one is up, that alert can still start its own.
        public private(set) var rolled: [String: String]

        public init(keys: Set<String> = [], rolled: [String: String] = [:]) { self.keys = keys; self.rolled = rolled }

        /// A look at the countdowns that are up. One that is gone and never gave way was swiped away: the boat it
        /// showed doesn't come back, unless another still shows it (a renamed trip's goes on under a new key).
        public mutating func look(_ running: [Running]) {
            let up = Set(running.map(\.key))
            let now = Dictionary(running.compactMap { r in r.rolledTo.map { (r.key, $0) } }, uniquingKeysWith: { $1 })
            keys.formUnion(Set(rolled.filter { !up.contains($0.key) }.values).subtracting(now.values))
            rolled = now
        }

        /// The countdown under `key` is up.
        public mutating func started(_ key: String) { keys.insert(key) }

        /// The rider stopped these: the boats they showed don't come back.
        public mutating func stopped(_ ended: [Running]) {
            keys.formUnion(ended.compactMap(\.rolledTo))
            forget(ended.map(\.key))
        }

        /// The countdowns under these keys gave way to another alert's, or to what the rider started: they can start
        /// again, and so can the alerts of the boats they showed, unless the rider had stopped theirs.
        public mutating func gaveWay(_ ended: [String]) {
            keys.subtract(ended)
            forget(ended)
        }

        /// The countdowns under these keys end with the alert the rider removed: the boats they showed can have their
        /// own, unless the rider had stopped it.
        public mutating func alertRemoved(_ ended: [String]) { forget(ended) }

        /// The rider set the alert under `key`, again or for the first time.
        public mutating func alertSet(_ key: String) { keys.remove(key) }

        /// A renamed trip re-keyed a reminder from `old` to `new`: an activity shown under the old key counts as shown
        /// under the new one, so the rider's choice follows the boat.
        public mutating func rekey(from old: String, to new: String) {
            if keys.contains(old) { keys.insert(new) }
            rolled = rolled.mapValues { $0 == old ? new : $0 }
        }

        /// Forgets the alerts with neither a reminder nor an activity left.
        public mutating func keep(_ live: Set<String>) {
            keys.formIntersection(live)
            rolled = rolled.filter { live.contains($0.value) }
        }

        private mutating func forget(_ ended: [String]) {
            for key in ended { rolled[key] = nil }
        }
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
