import Foundation

/// Something reconcile tells the rider about a leave alert
/// (docs/domain/leave-time.md "Reconcile"): it was removed, with the next
/// sailings as one-tap reminders, it moved earlier, or none can sound.
public struct ReminderNotice: Codable, Hashable, Identifiable, Sendable {
    public enum Action: String, Codable, Sendable { case none, turnOnNotifications }

    /// The reminder's key; one notice per reminder.
    public var id: String
    public var message: String
    /// A quiet second line: the planner's summary after an alert moved earlier.
    public var detail: String?
    /// The boat a removal is about, and its pair, which the alternatives share.
    public var sailingId: String?
    public var from: String?
    public var to: String?
    /// That boat's timetable departure. Nil in a removal an earlier build saved.
    public var departure: Date?
    /// The sailings offered instead. Their words name a day, so they are made when shown (`offers`).
    public var alternatives: [String]
    public var action: Action
    /// For a confirmation (`Boat horn set for 4:57 PM`): the alert it states.
    /// It's shown only while that alert is armed as stated, has yet to sound,
    /// and its boat hasn't gone (`ReminderPlanner.confirmationHolds`).
    public var confirms: ArmedReminder?

    public init(
        id: String, message: String, detail: String? = nil, action: Action = .none, confirms: ArmedReminder? = nil
    ) {
        self.id = id; self.message = message; self.detail = detail; self.action = action; self.confirms = confirms
        alternatives = []
    }

    /// Reconcile's removal of `r`: its message, with the next sailings.
    public init(removed r: ArmedReminder, message: String, alternatives: [String]) {
        self.init(id: r.key, message: message)
        (sailingId, from, to, departure) = (r.sailingId, r.from.id, r.to.id, r.scheduledDeparture)
        self.alternatives = alternatives
    }

    /// One of the sailings offered, in the engine's words: `Use the 6:05 PM ferry`.
    public struct Offer: Hashable, Sendable {
        public var sailingId: String
        public var label: String
    }

    /// The alternatives as they are now. One that has left, or that no longer runs, is not offered.
    public func offers(store: SnapshotStore, now: Date, style: ClockStyle, lang: String) -> [Offer] {
        offered(store: store, now: now).map { e, zone in
            Offer(
                sailingId: e.sailing.id,
                label: Labels.alternative(departure: e.scheduled, now: now, timeZone: zone, style: style, lang: lang))
        }
    }

    private func offered(store: SnapshotStore, now: Date) -> [(Evaluated, timeZone: String)] {
        guard let from, let to else { return [] }
        return alternatives.compactMap { id in
            guard let date = SailingAddress(sailingId: id)?.serviceDate,
                let board = store.board(from: from, to: to, windowStart: date, days: 1, now: now),
                let sailing = board.sailings.first(where: { $0.id == id })
            else { return nil }
            let e = Engine.evaluate(sailing, now: now, plan: Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil))
            guard e.usable, e.effectiveDeparture > now else { return nil }
            return (e, board.timeZone)
        }
    }

    /// Whether a removal's message still shows. It names a time and no day, so
    /// it ends with the day its boat departs, and before that once the boat's
    /// timetable departure has passed and none of the `offers` is still to leave.
    static func removalHolds(departure: Date, offers: Int, now: Date, timeZone: String) -> Bool {
        WBTime.localDate(now, timeZone) <= WBTime.localDate(departure, timeZone) && (now < departure || offers > 0)
    }

    /// The next instant that could end a removal's message, or nil once it has
    /// ended (`removalHolds`). One saved without its boat's departure ends with
    /// the service date in the boat's id.
    /// Flow: docs/flows/reminder.md#reconcile-with-new-data
    public func removalEnd(store: SnapshotStore, now: Date) -> Date? {
        let zone = store.manifest?.timeZone ?? TimeZone.current.identifier
        let midnight = WBTime.nextMidnight(after: now, zone)
        guard let departure else {
            let day = sailingId.flatMap { SailingAddress(sailingId: $0)?.serviceDate }
            return day.map { WBTime.localDate(now, zone) <= $0 } == true ? midnight : nil
        }
        let leaving = offered(store: store, now: now).map(\.0.effectiveDeparture)
        guard Self.removalHolds(departure: departure, offers: leaving.count, now: now, timeZone: zone) else { return nil }
        return ([departure, midnight] + leaving).filter { $0 > now }.min()
    }

    /// A confirmation follows its alert to a renamed trip's key (`ReminderPlanner.followRekey`).
    public mutating func follow(_ rekey: ReminderRekey, from old: String) {
        guard let confirmed = confirms, confirmed.key == old else { return }
        confirms = ReminderPlanner.followRekey(confirmed, from: old, to: rekey)
        if id == old { id = rekey.key }
    }

    /// A removal, which is also said outside the app while it is closed. A
    /// confirmation or a problem waits on the main screen.
    public var isRemoval: Bool { sailingId != nil }
}

/// The notices on the main screen, in the shared settings defaults, so one
/// found while the app was closed is there when the rider opens it. Only
/// the app writes them.
public struct SavedNotices: Sendable {
    static let key = "whenboat.reminders.notices"
    nonisolated(unsafe) let defaults: UserDefaults

    public init(defaults: UserDefaults) { self.defaults = defaults }

    public func load() -> [ReminderNotice] {
        defaults.data(forKey: Self.key).flatMap { try? JSONDecoder.wb.decode([ReminderNotice].self, from: $0) } ?? []
    }

    /// Saves all but the ones about the app's settings now (notifications are off), which every reconcile checks again.
    public func save(_ notices: [ReminderNotice]) {
        let kept = notices.filter { $0.action == .none }
        guard !kept.isEmpty, let data = try? JSONEncoder.wb.encode(kept) else { return defaults.removeObject(forKey: Self.key) }
        defaults.set(data, forKey: Self.key)
    }
}
