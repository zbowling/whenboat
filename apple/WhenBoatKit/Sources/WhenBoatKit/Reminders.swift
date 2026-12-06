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

    public static func plan(
        board: DepartureBoard, sailingId: String, now: Date, accessMinutes: Int, marginMinutes: Int,
        sound: ReminderSound, style: ClockStyle
    ) -> ReminderPlan {
        let tz = board.timeZone
        let empty = ReminderPlan.Text(title: nil, body: nil, confirmation: nil, summary: nil, message: nil)
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else {
            var t = empty
            t.message = "That sailing is no longer in the timetable"
            return ReminderPlan(result: .unknownSailing, key: "", fireAt: nil, alternatives: [], text: t)
        }
        let plan = Plan(accessMinutes: accessMinutes, marginMinutes: marginMinutes, placeLabel: nil)
        let k = key(region: board.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: board.from.id)
        let e = Engine.evaluate(s, now: now, plan: plan)
        let alternatives = Engine.catchable(board, now: now, plan: plan)
            .filter { $0.sailing.id != s.id && $0.scheduled > e.scheduled }
            .prefix(2).map(\.sailing.id)
        let dep = WBTime.full(e.scheduled, tz, style)
        if s.status != .scheduled {
            var t = empty
            t.message = "The \(dep) ferry was cancelled, so its reminder was removed."
            return ReminderPlan(result: .cancelled, key: k, fireAt: nil, alternatives: Array(alternatives), text: t)
        }
        if e.leaveBy <= now {
            var t = empty
            t.message = "Time to leave now"
            return ReminderPlan(result: .tooLate, key: k, fireAt: e.leaveBy, alternatives: Array(alternatives), text: t)
        }
        let fire = WBTime.full(e.leaveBy, tz, style)
        return ReminderPlan(
            result: .armed, key: k, fireAt: e.leaveBy, alternatives: [],
            text: .init(
                title: "Time to leave for the ferry",
                body: "Leave now for the \(dep) ferry from \(board.from.shortName) to \(board.to.shortName).",
                confirmation: sound == .horn ? "Boat horn set for \(fire)" : "Quiet alert set for \(fire)",
                summary:
                    "\(board.from.shortName) → \(board.to.shortName) · \(dep) ferry · \(accessMinutes) min travel + \(marginMinutes) min margin · alert at \(fire)",
                message: nil))
    }
}
