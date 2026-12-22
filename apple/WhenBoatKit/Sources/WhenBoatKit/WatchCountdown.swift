import Foundation

/// The watch's countdown (docs/surfaces.md "Watch countdown"): a tap on a
/// complication, or `Start countdown` in the watch app, follows the answer's
/// boat. The complications then count down to its leave-by, and the watch
/// alerts when a leave alert does, 5 minutes before it. It is a leave alert planned as the iPhone plans one
/// without location (`ReminderPlanner`, the typed minutes), kept on the watch
/// only and never sent to the phone.
public struct WatchCountdown: Codable, Hashable, Sendable {
    /// The alert: its boat, instant (`fireAt`), leave-by, minutes and the engine's words.
    public var reminder: ArmedReminder
    /// When the rider started it: the ring's full mark on the circular complication.
    public var startedAt: Date
    /// The leave-by as last reconciled, where an estimate moved it before the alert's own (`reminder.leaveBy`).
    public var earlierLeaveBy: Date?
    /// When the boat leaves as last reconciled: the engine's effective
    /// departure while a fresh earlier estimate holds. Nil: the timetable time.
    public var leaves: Date?
    /// When the estimate behind `leaves` goes stale (`Evaluated.estimateExpiry`). Nil: no known expiry.
    public var leavesUntil: Date?

    /// What it counts down to. Only ever moves earlier.
    public var leaveBy: Date { min(earlierLeaveBy ?? reminder.leaveBy, reminder.leaveBy) }

    /// When the countdown ends: the boat leaving. An earlier estimate counts
    /// only if it is still fresh when that time comes; one that goes stale
    /// first leaves the timetable time.
    public var departure: Date {
        guard let leaves, leaves < reminder.scheduledDeparture, leavesUntil.map({ leaves < $0 }) ?? true else {
            return reminder.scheduledDeparture
        }
        return leaves
    }

    public init(reminder: ArmedReminder, startedAt: Date) {
        self.reminder = reminder
        self.startedAt = startedAt
    }

    /// Where it stands at an instant.
    public enum Phase: Hashable, Sendable {
        /// Counting down to leave-by.
        case counting(to: Date)
        /// Leave-by has passed and the boat hasn't left: `Leave now`.
        case leaveNow
        /// The boat has left: the complications show the usual answer again.
        case ended
    }

    public func phase(at now: Date) -> Phase {
        if now < leaveBy { return .counting(to: leaveBy) }
        if now < departure { return .leaveNow }
        return .ended
    }

    /// The instants where `phase` changes after `now`: a widget timeline's entries.
    public func changes(after now: Date) -> [Date] {
        [leaveBy, departure].filter { $0 > now }
    }

    /// Whether the app's fresh too-far flag names this countdown's own
    /// terminal in `mode` (`TooFarFlag.way` for that terminal): too far to
    /// walk or bike there, so there is no leave time to count to. Read from
    /// the flag, not the trip on screen, which may be another one.
    public func tooFar(_ flag: TooFarFlag?, mode: TravelMode?, now: Date) -> Bool {
        tooFarUntil(flag, mode: mode, now: now) != nil
    }

    /// Where that flag stops counting, while it counts at `now`; nil otherwise.
    public func tooFarUntil(_ flag: TooFarFlag?, mode: TravelMode?, now: Date) -> Date? {
        TooFarFlag.tooFar(flag, terminal: reminder.from.id, mode: mode, now: now)?.until
    }

    /// The engine's words a countdown shows: `Leave here in` before the system
    /// timer, `Leave now` after leave-by, `5:20 ferry`, the destination, and
    /// the confirmation (`Boat horn set for 4:57 PM`).
    public struct Words: Hashable, Sendable {
        public var lead: String
        public var leaveNow: String
        public var ferry: String
        public var destination: String
        public var confirmation: String
    }

    public func words(style: ClockStyle, lang: String) -> Words {
        let r = reminder
        return Words(
            lead: L10n.tr(lang, "live.leaveIn"), leaveNow: L10n.tr(lang, "answer.leaveNow"),
            ferry: L10n.vehicle(lang, .ferry, .timeStart, time: WBTime.clock(r.scheduledDeparture, r.timeZone, style)),
            destination: r.to.shortName,
            confirmation: ReminderPlanner.confirmation(r.sound, WBTime.full(r.fireAt, r.timeZone, style, lang: lang), lang))
    }

    /// The outcome of a start: a countdown, or the engine's reason there is none
    /// (`Leave now`, `5:20 PM ferry cancelled`, …).
    public enum Start: Hashable, Sendable {
        case counting(WatchCountdown, confirmation: String)
        case none(message: String?)
    }

    /// A countdown for the boat `state` answers with, its leave-by the answer's
    /// (the plan's typed minutes, as the iPhone's sheet without location). No
    /// boat to leave for (`No more boats today`, too far, a pending answer):
    /// none, with no words.
    public static func start(_ state: ClockState, sound: ReminderSound = .horn, now: Date) -> Start {
        guard let p = state.answer.primary, state.answer.state == .leave || state.answer.state == .leaveNow else {
            return .none(message: nil)
        }
        let board = state.board
        let sailing = p.sailing
        let access = ReminderPlanner.typedAccessMinutes(board: board, sailingId: sailing.id, plan: state.plan, now: now)
        let plan = ReminderPlanner.plan(
            board: board, sailingId: sailing.id, now: now, accessMinutes: access, marginMinutes: state.plan.marginMinutes,
            sound: sound, style: state.style, lang: state.lang)
        guard plan.result == .armed, let fireAt = plan.fireAt, fireAt > now,
            let departure = WBTime.parse(sailing.scheduledDeparture)
        else { return .none(message: plan.text.message) }
        let reminder = ArmedReminder(
            key: plan.key, region: board.region, sailingId: sailing.id, serviceDate: sailing.serviceDate, tripId: sailing.tripId,
            from: board.from, to: board.to, scheduledDeparture: departure, fireAt: fireAt, accessMinutes: access,
            marginMinutes: state.plan.marginMinutes, sound: sound, timeZone: board.timeZone, title: plan.text.title,
            body: plan.text.body, leadMinutes: plan.leadMinutes)
        var countdown = Self(reminder: reminder, startedAt: now)
        // A boat already estimated to leave early ends the countdown then.
        let typed = Plan(accessMinutes: access, marginMinutes: state.plan.marginMinutes, placeLabel: nil)
        let e = Engine.evaluate(sailing, now: now, plan: typed)
        if e.effectiveDeparture < departure {
            countdown.leaves = e.effectiveDeparture
            countdown.leavesUntil = e.estimateExpiry
        }
        return .counting(countdown, confirmation: plan.text.confirmation ?? "")
    }

    /// What new data does to a running countdown (`ReminderPlanner.reconcile`,
    /// its terminals followed through `catalog`): nil ends it (the boat left,
    /// was cancelled or is gone from a timetable that verifies its date);
    /// otherwise the countdown, its alert and leave-by moved only earlier and its
    /// sailing re-keyed if the timetable renamed it. Missing data keeps it.
    public func reconciled(
        following catalog: TerminalCatalog?, now: Date, style: ClockStyle, lang: String,
        board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> Self? {
        // Ended stays ended: an estimate that lapses afterwards never brings it back.
        if now >= departure { return nil }
        let r = ReminderPlanner.reconcile(reminder, following: catalog, now: now, style: style, lang: lang, board: board)
        var out = self
        if let rekey = r.rekey { out.reminder = reminder.rekeyed(rekey) }
        switch r.action {
        case .departed, .remove: return nil
        case .moveEarlier, .fireNow:
            if let fire = r.fireAt { out.reminder.fireAt = fire }
            if let title = r.text.title { out.reminder.title = title }
            if let body = r.text.body { out.reminder.body = body }
        case .keep: break
        }
        // The boat's own departure: a fresh earlier estimate ends the countdown sooner.
        let kept = out.reminder
        if let b = board(kept.from.id, kept.to.id), let sailing = b.sailings.first(where: { $0.id == kept.sailingId }) {
            let plan = Plan(accessMinutes: kept.accessMinutes, marginMinutes: kept.marginMinutes, placeLabel: nil)
            let e = Engine.evaluate(sailing, now: now, plan: plan)
            let early = e.effectiveDeparture < kept.scheduledDeparture
            out.leaves = early ? e.effectiveDeparture : nil
            out.leavesUntil = early ? e.estimateExpiry : nil
            // A due alert sounds at once, with less than its lead to go: the leave-by is the board's.
            let leave = min(leaveBy, e.leaveBy)
            out.earlierLeaveBy = leave < kept.leaveBy ? leave : nil
        }
        return out
    }
}

/// Where the watch keeps its countdown: the App Group's defaults, which the
/// complications read. One countdown at a time.
public struct WatchCountdownStore: Sendable {
    public static let key = "watchCountdown"
    private let suite: String?

    /// `appGroup` nil: the standard defaults (demo mode keeps its own suite).
    public init(suite: String?) { self.suite = suite }

    private var defaults: UserDefaults { suite.flatMap(UserDefaults.init(suiteName:)) ?? .standard }

    public func load() -> WatchCountdown? {
        defaults.data(forKey: Self.key).flatMap { try? JSONDecoder.wb.decode(WatchCountdown.self, from: $0) }
    }

    public func save(_ c: WatchCountdown?) {
        if let c, let data = try? JSONEncoder.wb.encode(c) {
            defaults.set(data, forKey: Self.key)
        } else {
            defaults.removeObject(forKey: Self.key)
        }
    }
}
