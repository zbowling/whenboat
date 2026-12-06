#if os(iOS)
import ActivityKit
import Foundation
import WhenBoatKit

/// The Live Activity for one dated sailing the rider is catching
/// (docs/design/surfaces.md). Local updates only: no push token, no server.
/// Every string comes from `CatchGlance` (WhenBoatKit); the views lay it out.
struct CatchActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable, Sendable {
        var phase: CatchGlance.Phase
        /// The system timer runs over `timerStart...leaveBy`.
        var timerStart: Date
        var leaveBy: Date
        /// When the boat really leaves; the activity ends then.
        var departure: Date
        /// `Leave by 5:00`.
        var leaveByText: String
        /// `5:20` (the compact Dynamic Island strikes it through when cancelled).
        var departureTime: String
        /// `5:20 ferry`.
        var ferry: String
        /// `Time to leave`, `5:20 ferry cancelled`; nil while counting down.
        var message: String?
    }

    /// The reminder key (`region|date|trip|origin`): one activity per dated
    /// sailing and boarding terminal, shared with its leave alert.
    var key: String
    var sailingId: String
    var fromId: String
    var toId: String
    /// `San Francisco → Alameda Seaplane`.
    var route: String
    var accessMinutes: Int
    var marginMinutes: Int
    /// Demo timetable: the activity shows the visible marker.
    var synthetic: Bool
}

/// When and how an activity is computed: the app's instant, the rider's clock
/// style, and `offset`, which moves the system timer onto the real clock when
/// the app's clock is pinned (`-WBFixedNow` screenshots; 0 otherwise).
struct LiveActivityMoment {
    var now: Date
    var style: ClockStyle
    var offset: TimeInterval
}

/// Starts, refreshes and ends the catch activities from local data. Called by
/// the app (arming an alert, "Show on Lock Screen", every data refresh and
/// background refresh) and by the Remind Me to Leave intent, which runs in
/// the app's process (`LiveActivityIntent`).
@MainActor
enum LiveActivities {
    typealias State = CatchActivityAttributes.ContentState

    /// Reminder keys whose activity has been shown once: an activity the rider
    /// swiped away is never brought back by itself (`LiveActivityPlanner`).
    private static let shownKey = "whenboat.liveActivities.shown"

    static var available: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    static var running: [Activity<CatchActivityAttributes>] {
        Activity<CatchActivityAttributes>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    static var keys: Set<String> { Set(running.map(\.attributes.key)) }

    /// Whether a boat leaving at `departure` can have an activity now (iOS
    /// keeps one running for at most 8 hours).
    static func canShow(departure: Date, now: Date) -> Bool {
        available && LiveActivityPlanner.inWindow(departure: departure, now: now)
    }

    /// Shows (or refreshes) the activity for one sailing with the rider's plan.
    @discardableResult
    static func show(
        key: String, board: DepartureBoard, sailingId: String, plan: Plan, at m: LiveActivityMoment, defaults: UserDefaults
    ) async -> Bool {
        guard let g = CatchGlance.make(board: board, sailingId: sailingId, plan: plan, now: m.now, style: m.style),
            g.phase == .leave || g.phase == .timeToLeave, canShow(departure: g.departure, now: m.now)
        else { return false }
        // A plan the rider just chose replaces the old one (no "never later" here:
        // that rule is for data changes, handled in `reconcile`).
        let state = content(g, start: m.now, offset: m.offset, previous: nil)
        markShown(key, defaults: defaults)
        if let existing = running.first(where: { $0.attributes.key == key }) {
            var kept = state
            kept.timerStart = existing.content.state.timerStart
            await update(key: key, ActivityContent(state: kept, staleDate: kept.leaveBy))
            return true
        }
        let attributes = CatchActivityAttributes(
            key: key, sailingId: sailingId, fromId: board.from.id, toId: board.to.id, route: g.route,
            accessMinutes: plan.accessMinutes, marginMinutes: plan.marginMinutes, synthetic: g.synthetic)
        return request(attributes, state)
    }

    /// Starts an activity (local updates only). False when iOS refuses it.
    private static func request(_ attributes: CatchActivityAttributes, _ state: State) -> Bool {
        do {
            _ = try Activity.request(
                attributes: attributes, content: ActivityContent(state: state, staleDate: state.leaveBy, relevanceScore: 100),
                pushType: nil)
            return true
        } catch {
            return false
        }
    }

    /// Starts the activity for each armed leave alert that has come within the
    /// window and was never shown (an alert armed the evening before starts
    /// the next time WhenBoat is open). Only the foreground app can start one.
    static func showDue(armed: [ArmedReminder], store: SnapshotStore, at m: LiveActivityMoment, defaults: UserDefaults) async {
        guard available else { return }
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? [])
        for r in LiveActivityPlanner.due(armed, shown: shown, now: m.now) {
            guard let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: m.now) else { continue }
            let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
            await show(key: r.key, board: board, sailingId: r.sailingId, plan: plan, at: m, defaults: defaults)
        }
        // Forget keys whose reminder and activity are both gone.
        let live = Set(armed.map(\.key)).union(keys)
        defaults.set(Array(shown.intersection(live).union(keys)), forKey: shownKey)
    }

    /// A renamed trip (its reminder was re-keyed): the rider's choice follows
    /// the boat. An activity shown under the old key counts as shown under
    /// the new one, so one the rider swiped away isn't brought back by
    /// `showDue`. A running one moves to the new key and sailing, with its own
    /// minutes, and keeps its timer start and a leave-by kept earlier (never
    /// later), so the Lock Screen keeps showing the same countdown. Only the
    /// foreground app can start one; when it can't, the old activity is left
    /// to `reconcile`, which ends it as gone.
    static func rekey(
        from old: String, to r: ArmedReminder, store: SnapshotStore, at m: LiveActivityMoment, defaults: UserDefaults
    )
        async
    {
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? [])
        defaults.set(Array(LiveActivityPlanner.shown(shown, rekeyedFrom: old, to: r.key)), forKey: shownKey)
        guard let activity = running.first(where: { $0.attributes.key == old }), !keys.contains(r.key) else { return }
        let (a, previous) = (activity.attributes, activity.content.state)
        let plan = Plan(accessMinutes: a.accessMinutes, marginMinutes: a.marginMinutes, placeLabel: nil)
        guard let board = store.board(from: a.fromId, to: a.toId, windowStart: r.serviceDate, days: 2, now: m.now),
            let g = CatchGlance.make(board: board, sailingId: r.sailingId, plan: plan, now: m.now, style: m.style),
            g.phase == .leave || g.phase == .timeToLeave, canShow(departure: g.departure, now: m.now)
        else { return }
        let attributes = CatchActivityAttributes(
            key: r.key, sailingId: r.sailingId, fromId: a.fromId, toId: a.toId, route: g.route,
            accessMinutes: a.accessMinutes, marginMinutes: a.marginMinutes, synthetic: g.synthetic)
        if request(attributes, content(g, start: m.now, offset: m.offset, previous: previous)) { await end(key: old) }
    }

    /// Re-plans every running activity against local data: a departed boat
    /// ends it; a cancellation says so and ends it after 10 minutes; a fresh
    /// earlier estimate moves leave-by earlier, and a delay never moves it
    /// later; data that doesn't cover the date keeps it as it is.
    static func reconcile(store: SnapshotStore, at m: LiveActivityMoment) async {
        let (now, style, offset) = (m.now, m.style, m.offset)
        for (a, previous) in running.map({ ($0.attributes, $0.content.state) }) {
            guard let address = SailingAddress(sailingId: a.sailingId),
                let board = store.board(from: a.fromId, to: a.toId, windowStart: address.serviceDate, days: 2, now: now),
                ReminderScheduler.covers(board, address.serviceDate)
            else { continue }  // missing data is not a cancellation
            let plan = Plan(accessMinutes: a.accessMinutes, marginMinutes: a.marginMinutes, placeLabel: nil)
            guard let g = CatchGlance.make(board: board, sailingId: a.sailingId, plan: plan, now: now, style: style) else {
                // Gone from a timetable that covers its date.
                await end(key: a.key)
                continue
            }
            switch g.phase {
            case .departed:
                await end(key: a.key)
            case .cancelled:
                let state = content(g, start: now, offset: offset, previous: previous)
                await end(
                    key: a.key, ActivityContent(state: state, staleDate: nil),
                    dismissal: .after(now.addingTimeInterval(offset + CatchGlance.cancelledLinger)))
            case .leave, .timeToLeave:
                let state = content(g, start: now, offset: offset, previous: previous)
                if state != previous { await update(key: a.key, ActivityContent(state: state, staleDate: state.leaveBy)) }
            }
        }
    }

    /// The earliest departure among running activities: background refresh is
    /// asked for then, so the activity can end when the boat leaves.
    static var nextDeparture: Date? { running.map(\.content.state.departure).min() }

    static func endAll(defaults: UserDefaults) async {
        for key in keys { await end(key: key) }
        defaults.removeObject(forKey: shownKey)
    }

    // `Activity` isn't Sendable: it is looked up and changed off the main actor, by key.

    nonisolated static func update(key: String, _ content: ActivityContent<State>) async {
        for a in Activity<CatchActivityAttributes>.activities where a.attributes.key == key { await a.update(content) }
    }

    nonisolated static func end(
        key: String, _ content: ActivityContent<State>? = nil, dismissal: ActivityUIDismissalPolicy = .immediate
    ) async {
        for a in Activity<CatchActivityAttributes>.activities where a.attributes.key == key {
            await a.end(content, dismissalPolicy: dismissal)
        }
    }

    private static func markShown(_ key: String, defaults: UserDefaults) {
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? []).union([key])
        defaults.set(Array(shown), forKey: shownKey)
    }

    /// The content for a glance. With a previous state the timer keeps its
    /// start and leave-by never moves later (delays never add time).
    static func content(_ g: CatchGlance, start: Date, offset: TimeInterval, previous: State?) -> State {
        var s = State(
            phase: g.phase, timerStart: start.addingTimeInterval(offset), leaveBy: g.leaveBy.addingTimeInterval(offset),
            departure: g.departure.addingTimeInterval(offset), leaveByText: g.leaveByText, departureTime: g.departureTime,
            ferry: g.ferry, message: g.message)
        if let p = previous {
            s.timerStart = p.timerStart
            if p.leaveBy < s.leaveBy {
                s.leaveBy = p.leaveBy
                s.leaveByText = p.leaveByText
            }
        }
        if s.timerStart > s.leaveBy { s.timerStart = s.leaveBy }
        return s
    }
}
#endif
