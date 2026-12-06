import Foundation

// "Catch this boat": planning only. Scheduling with the OS lives in the app.
// Pinned by service/fixtures/reminders/cases.json.

public enum ReminderSound: String, Codable, Sendable, CaseIterable { case horn, quiet }

public struct ReminderPlan: Sendable {
    public enum Result: String, Sendable { case armed, tooLate, cancelled, unknownSailing }
    public struct Text: Hashable, Sendable {
        public var title: String?
        public var body: String?
        public var confirmation: String?
        public var summary: String?
        public var message: String?
    }
    public var result: Result
    public var key: String
    public var fireAt: Date?
    public var alternatives: [String]
    public var text: Text
}

/// A reminder the rider armed. Persisted locally; survives route changes.
public struct ArmedReminder: Codable, Hashable, Sendable, Identifiable {
    public var key: String
    public var region: String
    public var sailingId: String
    public var serviceDate: String
    public var tripId: String
    public var from: TerminalRef
    public var to: TerminalRef
    public var scheduledDeparture: Date
    public var fireAt: Date
    public var accessMinutes: Int
    public var marginMinutes: Int
    public var sound: ReminderSound
    public var timeZone: String
    /// The planner's notification text, kept so the alert can be re-armed (after
    /// a restore, or when the OS dropped it) without re-planning. Absent in
    /// reminders saved by older builds.
    public var title: String?
    public var body: String?
    public var id: String { key }

    public init(
        key: String, region: String, sailingId: String, serviceDate: String, tripId: String, from: TerminalRef, to: TerminalRef,
        scheduledDeparture: Date, fireAt: Date, accessMinutes: Int, marginMinutes: Int, sound: ReminderSound, timeZone: String,
        title: String? = nil, body: String? = nil
    ) {
        self.key = key; self.region = region; self.sailingId = sailingId; self.serviceDate = serviceDate; self.tripId = tripId
        self.from = from; self.to = to; self.scheduledDeparture = scheduledDeparture; self.fireAt = fireAt
        self.accessMinutes = accessMinutes; self.marginMinutes = marginMinutes; self.sound = sound; self.timeZone = timeZone
        self.title = title; self.body = body
    }
}

public enum ReminderPlanner {
    public static func key(region: String, serviceDate: String, tripId: String, originId: String) -> String {
        "\(region)|\(serviceDate)|\(tripId)|\(originId)"
    }

    /// Alternatives offered after a cancellation, a removal or a deadline that
    /// has passed: at most this many.
    public static let maxAlternatives = 2

    public static func plan(
        board: DepartureBoard, sailingId: String, now: Date, accessMinutes: Int, marginMinutes: Int,
        sound: ReminderSound, style: ClockStyle
    ) -> ReminderPlan {
        let tz = board.timeZone
        let empty = ReminderPlan.Text(title: nil, body: nil, confirmation: nil, summary: nil, message: nil)
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else {
            var t = empty
            t.message = goneMessage
            return ReminderPlan(result: .unknownSailing, key: "", fireAt: nil, alternatives: [], text: t)
        }
        let plan = Plan(accessMinutes: accessMinutes, marginMinutes: marginMinutes, placeLabel: nil)
        let k = key(region: board.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: board.from.id)
        let e = Engine.evaluate(s, now: now, plan: plan)
        let alternatives = Self.alternatives(board, after: e.scheduled, excluding: s.id, now: now, plan: plan).map(\.sailing.id)
        let dep = WBTime.full(e.scheduled, tz, style)
        if s.status != .scheduled {
            var t = empty
            t.message = cancelledMessage(dep)
            return ReminderPlan(result: .cancelled, key: k, fireAt: nil, alternatives: alternatives, text: t)
        }
        if e.leaveBy <= now {
            var t = empty
            t.message = "Time to leave now"
            return ReminderPlan(result: .tooLate, key: k, fireAt: e.leaveBy, alternatives: alternatives, text: t)
        }
        let fire = WBTime.full(e.leaveBy, tz, style)
        return ReminderPlan(
            result: .armed, key: k, fireAt: e.leaveBy, alternatives: [],
            text: .init(
                title: title, body: body(dep, board), confirmation: confirmation(sound, fire),
                summary: summary(dep, board, access: accessMinutes, margin: marginMinutes, fire: fire), message: nil))
    }

    // MARK: Reconcile

    /// Reconciles one armed reminder with a board built from newly arrived data
    /// for its pair, with the reminder's own saved minutes and sound
    /// (docs/domain/leave-time.md, "Reconcile"). The first matching rule wins:
    /// the boat has left (its effective departure: a fresh earlier estimate,
    /// else the timetable time; the saved departure when the board doesn't list
    /// it) → `departed`; data that doesn't verify its date → `keep` (missing
    /// data is never a cancellation); gone from a board that verifies its date,
    /// or cancelled or skipping the stop → `remove`, with alternatives; a new
    /// leave-by at or before now → `fireNow` once while the saved alert is
    /// still ahead (else `keep`); a new leave-by earlier than the saved alert →
    /// `moveEarlier`; otherwise `keep`. Never later, and the same data twice
    /// gives `keep` the second time. Pinned by service/fixtures/reminders
    /// `reconcile`.
    public static func reconcile(_ r: ArmedReminder, board: DepartureBoard?, now: Date, style: ClockStyle) -> ReminderReconcile {
        let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
        let sailing = board?.sailings.first { $0.serviceDate == r.serviceDate && $0.tripId == r.tripId }
        let e = sailing.map { Engine.evaluate($0, now: now, plan: plan) }
        let keep = ReminderReconcile(action: .keep, fireAt: r.fireAt)
        // 1. The boat has gone: end the reminder, and never say "Leave now" for it.
        if now >= departure(r, board: board, now: now) { return ReminderReconcile(action: .departed, fireAt: nil) }
        // 2. Missing data is never a cancellation.
        guard let board, verifies(board, r.serviceDate) else { return keep }
        let tz = board.timeZone
        func remove(_ message: String) -> ReminderReconcile {
            let options = alternatives(board, after: e?.scheduled ?? r.scheduledDeparture, excluding: sailing?.id, now: now, plan: plan)
            return ReminderReconcile(
                action: .remove, fireAt: nil, alternatives: options.map(\.sailing.id),
                text: .init(
                    message: message,
                    alternatives: options.map { Labels.alternative(departure: $0.scheduled, now: now, timeZone: tz, style: style) }))
        }
        // 3. Gone from a timetable that verifies its date.
        guard let sailing, let e else { return remove(goneMessage) }
        let dep = WBTime.full(e.scheduled, tz, style)
        // 4. Cancelled, or skipping this stop: the same words.
        if sailing.status == .cancelled || sailing.status == .skipped { return remove(cancelledMessage(dep)) }
        // 5. The new deadline has passed: sound the alert once, now, if it hasn't yet.
        if e.leaveBy <= now {
            guard r.fireAt > now else { return keep }
            return ReminderReconcile(action: .fireNow, fireAt: now, text: .init(title: title, body: body(dep, board)))
        }
        // 6. Only earlier: a delay, an estimate that went away or the same data again keeps it.
        guard e.leaveBy < r.fireAt else { return keep }
        let fire = WBTime.full(e.leaveBy, tz, style)
        return ReminderReconcile(
            action: .moveEarlier, fireAt: e.leaveBy,
            text: .init(
                title: title, body: body(dep, board), confirmation: confirmation(r.sound, fire),
                summary: summary(dep, board, access: r.accessMinutes, margin: r.marginMinutes, fire: fire)))
    }

    /// Rule 1's instant, when the reminder ends: the sailing's effective
    /// departure on `board` (a fresh earlier estimate, else the timetable
    /// time), or the saved departure when the board doesn't list it.
    public static func departure(_ r: ArmedReminder, board: DepartureBoard?, now: Date) -> Date {
        let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
        let sailing = board?.sailings.first { $0.serviceDate == r.serviceDate && $0.tripId == r.tripId }
        return sailing.map { Engine.evaluate($0, now: now, plan: plan).effectiveDeparture } ?? r.scheduledDeparture
    }

    /// Whether a confirmation shown for `confirmed` (`Boat horn set for 4:57
    /// PM` and its summary) still says what is armed: the same reminder is in
    /// `armed` with the same alert instant, sound and minutes, and its boat
    /// hasn't gone (rule 1). Removing the reminder, re-arming it differently,
    /// an alert sounded early (`fireNow`), Reset or the boat leaving all end
    /// it, so the screen never confirms an alert that isn't set.
    public static func confirmationHolds(
        _ confirmed: ArmedReminder, armed: [ArmedReminder], board: DepartureBoard?, now: Date
    )
        -> Bool
    {
        guard let r = armed.first(where: { $0.key == confirmed.key }), r.fireAt == confirmed.fireAt, r.sound == confirmed.sound,
            r.accessMinutes == confirmed.accessMinutes, r.marginMinutes == confirmed.marginMinutes
        else { return false }
        return now < departure(r, board: board, now: now)
    }

    /// The board verifies `date` (its per-pair status is service or no service).
    public static func verifies(_ board: DepartureBoard, _ date: String) -> Bool {
        guard let status = board.dates.first(where: { $0.date == date })?.status else { return false }
        return status == .service || status == .noService
    }

    /// Up to two catchable sailings departing after `after` (by timetable time).
    static func alternatives(_ board: DepartureBoard, after: Date, excluding id: String?, now: Date, plan: Plan) -> [Evaluated] {
        Array(Engine.catchable(board, now: now, plan: plan).filter { $0.sailing.id != id && $0.scheduled > after }.prefix(maxAlternatives))
    }

    // MARK: Text

    static let title = "Time to leave for the ferry"
    static let goneMessage = "That sailing is no longer in the timetable"

    static func cancelledMessage(_ dep: String) -> String { "The \(dep) ferry was cancelled, so its reminder was removed." }

    static func body(_ dep: String, _ board: DepartureBoard) -> String {
        "Leave now for the \(dep) ferry from \(board.from.shortName) to \(board.to.shortName)."
    }

    static func confirmation(_ sound: ReminderSound, _ fire: String) -> String {
        sound == .horn ? "Boat horn set for \(fire)" : "Quiet alert set for \(fire)"
    }

    static func summary(_ dep: String, _ board: DepartureBoard, access: Int, margin: Int, fire: String) -> String {
        "\(board.from.shortName) → \(board.to.shortName) · \(dep) ferry · \(access) min travel + \(margin) min margin · alert at \(fire)"
    }
}

/// What reconciling one armed reminder with new data decided, and the words
/// the rider sees (docs/domain/leave-time.md, "Reconcile").
public struct ReminderReconcile: Hashable, Sendable {
    public enum Action: String, Sendable {
        /// The boat has left: end the reminder silently.
        case departed
        /// Nothing changes (and nothing is said).
        case keep
        /// Gone, cancelled or skipping the stop: remove it, say why, offer alternatives.
        case remove
        /// The revised deadline has passed and the alert hasn't sounded: deliver it once, now.
        case fireNow
        /// A fresh earlier estimate: replace the OS request at the earlier instant.
        case moveEarlier
    }

    public struct Text: Hashable, Sendable {
        /// The alert's title and body (`fireNow`, `moveEarlier`).
        public var title: String?
        public var body: String?
        /// `Boat horn set for 4:57 PM` and the summary (`moveEarlier`), shown
        /// only after the OS accepted the new request.
        public var confirmation: String?
        public var summary: String?
        /// Why it was removed (`remove`).
        public var message: String?
        /// `Use the 6:05 PM ferry`, one per alternative, in order.
        public var alternatives: [String]

        public init(
            title: String? = nil, body: String? = nil, confirmation: String? = nil, summary: String? = nil, message: String? = nil,
            alternatives: [String] = []
        ) {
            self.title = title; self.body = body; self.confirmation = confirmation; self.summary = summary
            self.message = message; self.alternatives = alternatives
        }
    }

    public var action: Action
    /// The alert instant after reconciling: `now` after `fireNow`, the new
    /// leave-by after `moveEarlier`, unchanged after `keep`; nil once removed or ended.
    public var fireAt: Date?
    /// Sailing ids offered instead (`remove` only).
    public var alternatives: [String]
    public var text: Text

    public init(action: Action, fireAt: Date?, alternatives: [String] = [], text: Text = .init()) {
        self.action = action; self.fireAt = fireAt; self.alternatives = alternatives; self.text = text
    }
}
