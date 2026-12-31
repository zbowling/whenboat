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

    /// Reminder keys whose activity has been shown once: an activity the rider
    /// swiped away is never brought back by itself (`LiveActivityPlanner`).
    private static let shownKey = "whenboat.liveActivities.shown"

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

    /// The activities that end with the removed leave alert (`LiveActivityRun.endsWithAlert`).
    static func keys(endingWithAlert removedKey: String, sailingId: String?) -> [String] {
        running.filter {
            LiveActivityRun.endsWithAlert(
                key: $0.attributes.key, follow: $0.content.state.follow, removedKey: removedKey, sailingId: sailingId)
        }.map(\.attributes.key)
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
    /// way of getting there, replace it (attributes can't change).
    @discardableResult
    static func show(
        key: String, board: DepartureBoard, sailingId: String, plan: Plan, pace: String = "usual", way: GettingThere,
        routeLabel: String? = nil, armed: [ArmedReminder] = [], at m: LiveActivityMoment, defaults: UserDefaults
    ) async -> Bool {
        let attributes = CatchActivityAttributes(
            key: key, fromId: board.from.id, toId: board.to.id, routeLabel: routeLabel, accessMinutes: plan.accessMinutes,
            marginMinutes: plan.marginMinutes, pace: pace, mode: way.liveMode.rawValue, way: way.rawValue,
            variant: (AppConfig.current.fixedPair == nil ? LiveVariant.whenboat : .woodstock).rawValue)
        if let existing = activity(key), existing.attributes.accessMinutes == plan.accessMinutes,
            existing.attributes.marginMinutes == plan.marginMinutes,
            LiveActivityRun.keepsWay(existing.attributes.gettingThere, way, onTrip: existing.content.state.follow.trip != nil)
        {
            markShown(key, defaults: defaults)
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
        markShown(key, defaults: defaults)
        let old = activity(key)?.id
        guard request(attributes, state, staleDate: stale) else { return false }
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

    /// Starts the activity for each armed leave alert that has come within the
    /// window and was never shown (an alert armed the evening before starts
    /// the next time the app is open). Only the foreground app can start one.
    static func showDue(
        armed: [ArmedReminder], store: SnapshotStore, pace: String, way: (ArmedReminder) -> GettingThere,
        routeLabel: (ArmedReminder) -> String?,
        at m: LiveActivityMoment, defaults: UserDefaults
    ) async {
        guard available else { return }
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? [])
        for r in LiveActivityPlanner.due(armed, shown: shown, now: m.now) {
            guard let board = store.board(from: r.from.id, to: r.to.id, windowStart: r.serviceDate, days: 2, now: m.now, marked: false)
            else { continue }
            let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
            await show(
                key: r.key, board: board, sailingId: r.sailingId, plan: plan, pace: pace, way: way(r), routeLabel: routeLabel(r),
                armed: armed, at: m, defaults: defaults)
        }
        // Forget keys whose reminder and activity are both gone.
        let live = Set(armed.map(\.key)).union(keys)
        defaults.set(Array(shown.intersection(live).union(keys)), forKey: shownKey)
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
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? [])
        defaults.set(Array(LiveActivityPlanner.shown(shown, rekeyedFrom: old, to: r.key)), forKey: shownKey)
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
    /// again (`LiveActivityPlanner.due`).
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
    }

    /// The rider's `Stop`: the activity under `key`, and every countdown
    /// showing the same boat (`LiveActivityRun.stops`), so none is left in its
    /// place. Their keys stay shown, so `showDue` doesn't bring them back.
    static func stop(key: String) async {
        let sailingId = activity(key)?.content.state.follow.sailingId
        let ending = running.filter {
            LiveActivityRun.stops(
                key: $0.attributes.key, follow: $0.content.state.follow, stoppedKey: key, sailingId: sailingId)
        }.map(\.id)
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

    private static func markShown(_ key: String, defaults: UserDefaults) {
        let shown = Set(defaults.stringArray(forKey: shownKey) ?? []).union([key])
        defaults.set(Array(shown), forKey: shownKey)
    }
}
#endif
