#if os(iOS)
import ActivityKit
import Foundation
import WhenBoatKit

// Starts, refreshes and ends the Live Activities on this phone, from local data
// (docs/domain/live-activity.md). Nothing is pushed.

/// When and how an activity is computed: the app's instant, the rider's clock
/// style, and `offset`, which moves every engine instant onto the real clock
/// when the app's clock is pinned (`-WBFixedNow` screenshots; 0 otherwise).
struct LiveActivityMoment {
    var now: Date
    var style: ClockStyle
    var offset: TimeInterval
}

/// Everything that starts, changes or ends an activity goes through here. The
/// app calls it (arming an alert, "Show on Lock Screen", On my way, every data
/// refresh, the foreground and background refresh), and so do the Remind Me to
/// Leave and Stop intents, which run in the app's process
/// (`LiveActivityIntent`). It never sees location: a trip with location is
/// evaluated by the app's `LiveTripController`, which hands the result to
/// `apply`.
@MainActor
enum LiveActivities {
    typealias State = LiveActivityState
    typealias Running = Activity<CatchActivityAttributes>

    /// What is remembered of the activities that have been up, so that one the
    /// rider stopped or swiped away is never brought back by itself
    /// (`LiveActivityPlanner.Shown`): the reminder keys, and for each countdown
    /// that has rolled on to another alert's boat that alert's key.
    private static let shownKey = "whenboat.liveActivities.shown"
    private static let rolledKey = "whenboat.liveActivities.rolled"

    /// Live Activities are on for this app. Woodstock's next shuttle (decision
    /// 13a) is off while `LiveFeatures.woodstockCountdown` is false.
    static var available: Bool {
        #if WOODSTOCK
        guard LiveFeatures.woodstockCountdown else { return false }
        #endif
        return ActivityAuthorizationInfo().areActivitiesEnabled
    }

    static var running: [Running] {
        Running.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    static var keys: Set<String> { Set(running.map(\.attributes.key)) }

    static var trips: Set<LiveActivityRun.ActiveTrip> {
        Set(running.compactMap { trip($0, state: $0.content.state) })
    }

    /// The countdowns without a trip, and the boat each one shows now.
    static var countdowns: Set<LiveActivityRun.ActiveCountdown> {
        Set(
            running.compactMap {
                LiveActivityRun.ActiveCountdown(
                    activityId: $0.id, key: $0.attributes.key, follow: $0.content.state.follow, ferry: $0.content.state.face.ferry)
            })
    }

    static func trip(_ a: Running, state: State) -> LiveActivityRun.ActiveTrip? {
        LiveActivityRun.ActiveTrip(activityId: a.id, key: a.attributes.key, follow: state.follow, ferry: state.face.ferry)
    }

    /// ActivityKit can return from `update` or `end` before `content` and
    /// `activityState` show the change. Waits for `done`, for at most 3 seconds.
    @discardableResult
    static func settle(_ done: () -> Bool) async -> Bool {
        for _ in 0..<60 where !done() { try? await Task.sleep(for: .milliseconds(50)) }
        return done()
    }

    static func activity(_ key: String) -> Running? { running.first { $0.attributes.key == key } }

    /// The rider removed the leave alert `removedKey`: its countdown ends with it (`LiveActivityRun.endsWithAlert`).
    /// The alert of a boat it had rolled on to can then start its own, unless the rider had stopped that one.
    static func end(withAlert removedKey: String, sailingId: String?, defaults: UserDefaults) async {
        let ending = running.filter {
            LiveActivityRun.endsWithAlert(
                key: $0.attributes.key, follow: $0.content.state.follow, removedKey: removedKey, sailingId: sailingId)
        }.map(\.attributes.key)
        remember(defaults) { $0.alertRemoved(ending) }
        for key in ending { await end(key: key) }
        // Gone before the next look, which would take one still listed for a countdown that is up.
        await settle { keys.isDisjoint(with: ending) }
    }

    /// An activity as `LiveActivityPlanner` reads it.
    private static func planned(_ a: Running, kind: LiveActivityPlanner.Running.Kind, armed: [ArmedReminder]) -> LiveActivityPlanner.Running
    {
        let key = a.attributes.key
        return .init(key: key, kind: kind, rolledTo: LiveActivityRun.rolledTo(key: key, follow: a.content.state.follow, armed: armed))
    }

    /// Whether a boat leaving at `departure` can have an activity now (iOS
    /// keeps one running for at most 8 hours).
    static func canShow(departure: Date, now: Date) -> Bool {
        available && LiveActivityPlanner.inWindow(departure: departure, now: now)
    }

    static func settings(_ a: CatchActivityAttributes, style: ClockStyle) -> LiveSettings {
        LiveActivityRun.settings(
            accessMinutes: a.accessMinutes, marginMinutes: a.marginMinutes, mode: a.travelMode, pace: a.pace, variant: a.liveVariant,
            deviceZone: TimeZone.current.identifier, style: style, lang: EngineLanguage.current)
    }

    /// The board an activity is evaluated against: the picked boat's service
    /// date and the next, so the next boat and tomorrow's first are on it.
    static func board(_ a: CatchActivityAttributes, follow: LiveFollow, store: SnapshotStore, now: Date) -> DepartureBoard? {
        guard let date = SailingAddress(sailingId: follow.picked)?.serviceDate else { return nil }
        return store.board(from: a.fromId, to: a.toId, windowStart: date, days: 2, now: now, marked: false)
    }

    /// The engine's content for an activity without location.
    static func evaluate(
        _ a: CatchActivityAttributes, follow: LiveFollow, store: SnapshotStore, armed: [ArmedReminder], at m: LiveActivityMoment
    ) -> LiveResult {
        evaluate(a, follow: follow, board: board(a, follow: follow, store: store, now: m.now), armed: armed, at: m)
    }

    static func evaluate(
        _ a: CatchActivityAttributes, follow: LiveFollow, board: DepartureBoard?, armed: [ArmedReminder], at m: LiveActivityMoment
    ) -> LiveResult {
        LiveContent.make(
            board: board, follow: follow, now: m.now, settings: settings(a, style: m.style),
            alert: LiveActivityRun.alert(armed, sailingId: follow.sailingId))
    }

    /// Shows (or refreshes) the activity for one sailing with the rider's
    /// minutes. A running one with the same minutes keeps its follow state
    /// (its next-boat switch, its floor, a trip); other minutes, or another
    /// way of getting there, replace it (attributes can't change). `byAlert`:
    /// a leave alert starts it, not the rider (`showDue`).
    @discardableResult
    static func show(
        key: String, board: DepartureBoard, sailingId: String, plan: Plan, pace: String = "usual", way: GettingThere,
        routeLabel: String? = nil, byAlert: Bool = false, armed: [ArmedReminder] = [], at m: LiveActivityMoment, defaults: UserDefaults
    ) async -> Bool {
        let attributes = CatchActivityAttributes(
            key: key, fromId: board.from.id, toId: board.to.id, routeLabel: routeLabel, accessMinutes: plan.accessMinutes,
            marginMinutes: plan.marginMinutes, pace: pace, mode: way.liveMode.rawValue, way: way.rawValue,
            variant: (AppConfig.current.fixedPair == nil ? LiveVariant.whenboat : .woodstock).rawValue, byAlert: byAlert ? true : nil)
        if let existing = activity(key), existing.attributes.accessMinutes == plan.accessMinutes,
            existing.attributes.marginMinutes == plan.marginMinutes,
            LiveActivityRun.keepsWay(existing.attributes.gettingThere, way, onTrip: existing.content.state.follow.trip != nil)
        {
            remember(defaults) { $0.started(key) }
            let previous = existing.content.state
            let r = evaluate(existing.attributes, follow: previous.follow, board: board, armed: armed, at: m)
            await apply(LiveActivityRun.action(r, now: m.now, offset: m.offset, previous: previous), key: key)
            return activity(key) != nil
        }
        let r = LiveContent.make(
            board: board, follow: LiveFollow(picked: sailingId), now: m.now, settings: settings(attributes, style: m.style),
            alert: LiveActivityRun.alert(armed, sailingId: sailingId))
        guard case .update(let state, let stale, _) = LiveActivityRun.action(r, now: m.now, offset: m.offset, previous: nil),
            canShow(departure: state.face.endAt, now: m.now)
        else { return false }
        let old = activity(key)?.id
        // Marked once iOS accepts it: one refused in the background still starts when the app is opened.
        guard request(attributes, state, staleDate: stale) else { return false }
        remember(defaults) { $0.started(key) }
        if let old { await end(id: old) }
        return true
    }

    /// Starts an activity (local updates only). False when iOS refuses it.
    private static func request(_ attributes: CatchActivityAttributes, _ state: State, staleDate: Date?) -> Bool {
        do {
            _ = try Running.request(
                attributes: attributes,
                content: ActivityContent(state: state, staleDate: staleDate, relevanceScore: LiveActivityRun.relevanceScore),
                pushType: nil)
            return true
        } catch {
            return false
        }
    }

    /// What every activity started for a leave alert needs besides the alert.
    struct AlertStart {
        var armed: [ArmedReminder]
        var store: SnapshotStore
        var pace: String
        var way: (ArmedReminder) -> GettingThere
        var moment: LiveActivityMoment
        var defaults: UserDefaults

        /// The board of the alert's date and the next, from the newest data.
        @MainActor
        func board(_ r: ArmedReminder) -> DepartureBoard? {
            store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: moment.now, marked: false)
        }
    }

    /// The rider set the leave alert under `key`: its boat's activity takes
    /// its minutes if one is up, and one the rider had removed may start
    /// again. Then the soonest alert's shows (`showDue`). A trip keeps the
    /// minutes it started with.
    static func alertSet(_ key: String, _ s: AlertStart) async {
        guard available else { return }
        if let a = activity(key) {
            if a.content.state.follow.trip == nil, let r = s.armed.first(where: { $0.key == key }) {
                await show(r, byAlert: a.attributes.byAlert == true, s)
            }
        } else {
            remember(s.defaults) { $0.alertSet(key) }
        }
        await showDue(s)
    }

    /// One leave alert's activity at a time: starts the soonest alert's, once
    /// its boat is within the window, and ends the ones that give way
    /// (`LiveActivityPlanner.turn`): to a sooner alert's, or to what the rider
    /// started. Only the foreground app can start one, so after the first
    /// alert's boat has left, the next one's waits until WhenBoat is open.
    static func showDue(_ s: AlertStart) async {
        guard available else { return }
        let now = s.moment.now
        let up = running.map { a in
            let board = board(a.attributes, follow: a.content.state.follow, store: s.store, now: now)
            let kind = LiveActivityRun.kind(a.content.state, byAlert: a.attributes.byAlert == true, board: board, now: now)
            return planned(a, kind: kind, armed: s.armed)
        }
        let shown = remember(s.defaults) { $0.look(up) }
        let turn = LiveActivityPlanner.turn(
            s.armed.map { LiveActivityPlanner.Alert($0, board: s.board($0), now: now) }, running: up, shown: shown.keys, now: now)
        var started = true
        if let key = turn.start {
            if let r = s.armed.first(where: { $0.key == key }) { started = await show(r, byAlert: true, s) } else { started = false }
        }
        if started, !turn.end.isEmpty {
            for key in turn.end { await end(key: key) }
            await settle { keys.isDisjoint(with: turn.end) }
            remember(s.defaults) { $0.gaveWay(turn.end) }
        }
        remember(s.defaults) { $0.keep(Set(s.armed.map(\.key)).union(keys)) }
    }

    /// Shows (or refreshes) the activity for an alert's boat with the alert's minutes.
    @discardableResult
    private static func show(_ r: ArmedReminder, byAlert: Bool, _ s: AlertStart) async -> Bool {
        guard let board = s.board(r) else { return false }
        return await show(
            key: r.key, board: board, sailingId: r.sailingId,
            plan: Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil), pace: s.pace, way: s.way(r),
            byAlert: byAlert, armed: s.armed, at: s.moment, defaults: s.defaults)
    }

    /// A renamed trip (its reminder was re-keyed): the rider's choice follows
    /// the boat. An activity shown under the old key counts as shown under the
    /// new one, so one the rider swiped away isn't brought back by `showDue`.
    /// A running one moves to the new key with its follow state, which the
    /// engine re-keys to the new trip id (`follow-rekeyed`). Only the
    /// foreground app can start one; when it can't, the old activity is left
    /// to `reconcile`.
    static func rekey(
        from old: String, to r: ArmedReminder, store: SnapshotStore, armed: [ArmedReminder], at m: LiveActivityMoment,
        defaults: UserDefaults
    ) async {
        remember(defaults) { $0.rekey(from: old, to: r.key) }
        guard let activity = activity(old), !keys.contains(r.key) else { return }
        var attributes = activity.attributes
        attributes.key = r.key
        let previous = activity.content.state
        let result = evaluate(attributes, follow: previous.follow, store: store, armed: armed, at: m)
        guard case .update(let state, let stale, _) = LiveActivityRun.action(result, now: m.now, offset: m.offset, previous: previous)
        else { return }
        if request(attributes, state, staleDate: stale) { await end(key: old) }
    }

    /// Evaluates every running activity against local data. Keys in
    /// `skipping` belong to a trip with location, which the app evaluates.
    /// While the app's too-far flag is fresh for an activity's terminal and
    /// way, the countdown ends instead of counting down to a leave time the
    /// rider can't make (a trip the rider started with On my way is left to
    /// them); the leave alert stays armed, and the activity isn't started
    /// again (`LiveActivityPlanner.turn`).
    static func reconcile(
        store: SnapshotStore, armed: [ArmedReminder], at m: LiveActivityMoment, skipping: Set<String> = [],
        tooFarFlag: TooFarFlag? = nil
    ) async {
        for a in running where !skipping.contains(a.attributes.key) {
            let previous = a.content.state
            if previous.follow.trip == nil,
                LiveActivityRun.endsForTooFar(tooFarFlag, from: a.attributes.fromId, mode: a.attributes.travelMode, now: m.now)
            {
                await apply(.endNow, key: a.attributes.key)
                continue
            }
            let r = evaluate(a.attributes, follow: previous.follow, store: store, armed: armed, at: m)
            await apply(LiveActivityRun.action(r, now: m.now, offset: m.offset, previous: previous), key: a.attributes.key)
        }
    }

    /// Carries out one action on the activity under `key`. An update that
    /// changes nothing isn't posted, unless it alerts.
    nonisolated static func apply(_ action: LiveActivityAction, key: String) async {
        guard let a = Running.activities.first(where: { $0.attributes.key == key }) else { return }
        switch action {
        case .keep:
            return
        case .endNow:
            await a.end(nil, dismissalPolicy: .immediate)
        case .end(let state, let dismissAt):
            let content = ActivityContent(state: state, staleDate: nil, relevanceScore: LiveActivityRun.relevanceScore)
            await a.end(content, dismissalPolicy: dismissAt.map { .after($0) } ?? .default)
        case .update(let state, let stale, let alert):
            let previous = a.content.state
            // The evaluation instant alone (the still bar's fraction) is no reason to post.
            guard alert != nil || !LiveActivityRun.same(state, previous) || a.content.staleDate != stale else { return }
            let content = ActivityContent(state: state, staleDate: stale, relevanceScore: LiveActivityRun.relevanceScore)
            if let alert {
                // Its title and body show on Apple Watch; on iPhone it lights up the activity, whose claim slot carries the words.
                await a.update(
                    content,
                    alertConfiguration: AlertConfiguration(
                        title: LocalizedStringResource(stringLiteral: alert.title),
                        body: LocalizedStringResource(stringLiteral: alert.body),
                        sound: .default))
            } else {
                await a.update(content)
            }
        }
    }

    /// On my way: the trip starts on the activity's follow state (the engine
    /// undoes a next-boat switch the rider hadn't seen, Pinned 15). Returns
    /// the follow state to evaluate with.
    static func tripFollow(key: String, located: Bool, now: Date) -> LiveFollow? {
        guard var f = activity(key)?.content.state.follow, f.trip == nil else { return nil }
        f.trip = LiveTrip(startedAt: now, located: located)
        return f
    }

    /// When the app should look again (the device clock): the earliest
    /// `nextChangeAt` or end of the running activities.
    static var nextLook: Date? {
        running.compactMap { a in LiveActivityRun.nextLook([a.content.state]).map(a.content.state.wall) }.min()
    }

    static func endAll(defaults: UserDefaults) async {
        for key in keys { await end(key: key) }
        defaults.removeObject(forKey: shownKey)
        defaults.removeObject(forKey: rolledKey)
    }

    /// The rider's `Stop`: the activity under `key`, and every countdown
    /// showing the same boat (`LiveActivityRun.stops`), so none is left in its
    /// place. Their keys stay shown, with the alert's of a boat one had rolled
    /// on to, so `showDue` doesn't bring that boat back.
    static func stop(key: String, defaults: UserDefaults) async {
        let sailingId = activity(key)?.content.state.follow.sailingId
        let stopped = running.filter {
            LiveActivityRun.stops(
                key: $0.attributes.key, follow: $0.content.state.follow, stoppedKey: key, sailingId: sailingId)
        }
        let armed = ArmedReminder.load(from: defaults)
        remember(defaults) { $0.stopped(stopped.map { planned($0, kind: .alert, armed: armed) }) }
        let ending = stopped.map(\.id)
        for id in ending { await end(id: id) }
        await settle { !running.contains { ending.contains($0.id) } }
    }

    // `Activity` isn't Sendable: it is looked up and changed by key.

    nonisolated static func end(key: String) async {
        for a in Running.activities where a.attributes.key == key { await a.end(nil, dismissalPolicy: .immediate) }
    }

    /// One activity by its own id (a replaced one shares its key with the new one).
    nonisolated static func end(id: String) async {
        for a in Running.activities where a.id == id { await a.end(nil, dismissalPolicy: .immediate) }
    }

    /// Changes what is remembered of the activities that have been up, and gives the result.
    @discardableResult
    private static func remember(
        _ defaults: UserDefaults, _ change: (inout LiveActivityPlanner.Shown) -> Void
    ) -> LiveActivityPlanner.Shown {
        var shown = LiveActivityPlanner.Shown(
            keys: Set(defaults.stringArray(forKey: shownKey) ?? []),
            rolled: defaults.dictionary(forKey: rolledKey) as? [String: String] ?? [:])
        change(&shown)
        defaults.set(Array(shown.keys), forKey: shownKey)
        defaults.set(shown.rolled, forKey: rolledKey)
        return shown
    }
}
#endif
