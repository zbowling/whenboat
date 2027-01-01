import Foundation

// What the app keeps in a Live Activity and what it does with each
// `LiveContent.make` result (docs/domain/live-activity.md, "Keeping it
// current without push"). ActivityKit stays in the app; the rules are here,
// tested (`LiveActivityRunTests`).

/// The Live Activity's content state: the engine's content, the follow state
/// the next call needs (iOS keeps it in the activity, so a relaunch finds it
/// again), and the demo offset. Never a fix, a band or the pending "can't":
/// `LiveMemory` stays in process memory. Under 4 KB (`LiveActivityRunTests`).
public struct LiveActivityState: Codable, Hashable, Sendable {
    public var face: LiveFace
    /// Shown from `face.staleAt` until the next update, on every presentation.
    public var fallback: LiveFace?
    public var stopLocation: Bool
    public var follow: LiveFollow
    /// Seconds added to every engine instant before the OS draws or schedules
    /// it (the demo clock, `-WBFixedNow`); 0 otherwise.
    public var offset: TimeInterval
    /// The engine instant this state was posted at: the bar's static fill
    /// under Reduce Motion (the last update's fraction). Nil in a state
    /// posted by an older build.
    public var postedAt: Date?
    /// The way of getting there a trip with location reads it for, chosen at
    /// the rider's tap (`LiveTripMode`): a mode, never a location. A relaunch
    /// resumes location only with it (`LiveTripSession.resume(_:)`), so a
    /// trip never changes mode with the settings (a drive is never resumed
    /// as a walk). Nil without a trip, or posted by an older build.
    public var tripMode: TravelMode?

    public init(
        face: LiveFace, fallback: LiveFace?, stopLocation: Bool, follow: LiveFollow, offset: TimeInterval, postedAt: Date? = nil,
        tripMode: TravelMode? = nil
    ) {
        self.face = face; self.fallback = fallback; self.stopLocation = stopLocation; self.follow = follow; self.offset = offset
        self.postedAt = postedAt; self.tripMode = tripMode
    }

    /// What a presentation draws: the fallback once the OS says the content is stale.
    public func shown(stale: Bool) -> LiveFace { stale ? (fallback ?? face) : face }

    /// An engine instant on the device clock, for an OS timer, bar or date.
    public func wall(_ d: Date) -> Date { d.addingTimeInterval(offset) }

    /// The bar's fill drawn still (Reduce Motion): the fraction of `progress`
    /// at the instant of the last update, so `Leave now` never shows an empty
    /// bar. 0…1; a bar with no length is full.
    public func stillFraction(_ progress: LiveProgress) -> Double {
        let total = progress.end.timeIntervalSince(progress.start)
        guard total > 0 else { return 1 }
        let at = postedAt ?? progress.start
        return min(1, max(0, at.timeIntervalSince(progress.start) / total))
    }
}

/// What the app does with one evaluation.
public enum LiveActivityAction: Hashable, Sendable {
    /// Post this state; the OS shows its fallback from `staleDate` (device clock).
    /// `alert` lights up the activity once (the trip's first `cannot` move).
    case update(LiveActivityState, staleDate: Date?, alert: LiveAlertText?)
    /// Leave the activity as it is (no board, or one that doesn't verify the date).
    case keep
    /// End with final content, dismissed at `dismissAt` (device clock).
    case end(LiveActivityState, dismissAt: Date?)
    /// End at once (a boat gone after its departure, a late relaunch).
    case endNow
}

public enum LiveActivityRun {
    /// Every update carries this score (`update` otherwise resets it to 0).
    public static let relevanceScore = 100.0
    /// A claim is renewed this long before its `staleAt` when a newer usable band exists (tuning).
    public static let renewSeconds = 45.0

    /// The engine's settings for an activity: its own minutes, the rider's
    /// pace and way of getting there, the variant and the clock style.
    public static func settings(
        accessMinutes: Int, marginMinutes: Int, mode: TravelMode, pace: String, variant: LiveVariant, deviceZone: String,
        style: ClockStyle, lang: String = "en"
    ) -> LiveSettings {
        LiveSettings(
            accessMinutes: accessMinutes, marginMinutes: marginMinutes, mode: mode, pace: pace, variant: variant, noun: "ferry",
            deviceZone: deviceZone, style: style, lang: lang)
    }

    /// The armed alert for the floor: the one for the boat the activity
    /// follows now (after a next-boat switch, the new boat's own alert), as
    /// on Android. The engine sets no floor from an alert with other minutes.
    public static func alert(_ armed: [ArmedReminder], sailingId: String) -> LiveAlert? {
        armed.first { $0.sailingId == sailingId }.map {
            LiveAlert(
                sailingId: $0.sailingId, fireAt: $0.fireAt, leadMinutes: $0.leadMinutes ?? 0, accessMinutes: $0.accessMinutes,
                marginMinutes: $0.marginMinutes)
        }
    }

    /// Stop follows the dated sailing (including both terminals). Its activity
    /// keeps the original reminder key even after a switch to the next boat.
    public struct ActiveTrip: Hashable, Sendable {
        public let activityId: String
        public let key: String
        public let sailingId: String
        /// The boat as the activity names it (`5:20 ferry`), for a panel that shows another one.
        public let ferry: LiveLine

        public init?(activityId: String, key: String, follow: LiveFollow, ferry: LiveLine) {
            guard follow.trip != nil else { return nil }
            self.activityId = activityId
            self.key = key
            self.sailingId = follow.sailingId
            self.ferry = ferry
        }
    }

    /// A countdown with no trip, and the boat it shows now (after a next-boat
    /// switch, not the one its key names).
    public struct ActiveCountdown: Hashable, Sendable {
        public let activityId: String
        public let key: String
        public let sailingId: String
        /// The boat as the activity names it (`5:20 ferry`).
        public let ferry: LiveLine

        public init?(activityId: String, key: String, follow: LiveFollow, ferry: LiveLine) {
            guard follow.trip == nil else { return nil }
            self.activityId = activityId
            self.key = key
            self.sailingId = follow.sailingId
            self.ferry = ferry
        }
    }

    /// The countdowns the app lists, each boat once, in a stable order.
    public static func listed(_ countdowns: Set<ActiveCountdown>) -> [ActiveCountdown] {
        var seen: Set<String> = []
        return countdowns.sorted { ($0.sailingId, $0.key) < ($1.sailingId, $1.key) }.filter { seen.insert($0.sailingId).inserted }
    }

    /// The countdown a boat's reminder sheet can remove: the one showing that
    /// boat now, else the one started for it (`key`).
    public static func countdown(_ countdowns: Set<ActiveCountdown>, key: String, sailingId: String) -> ActiveCountdown? {
        let all = countdowns.sorted { $0.key < $1.key }
        return all.first { $0.sailingId == sailingId } ?? all.first { $0.key == key }
    }

    /// What the activity is, for `LiveActivityPlanner.turn`. `byAlert`: a leave alert started it. A trip's boat is
    /// the one it is on; `Show on Lock Screen`'s is the one it was opened for, not one it rolled on to.
    public static func kind(
        _ state: LiveActivityState, byAlert: Bool, board: DepartureBoard?, now: Date
    ) -> LiveActivityPlanner.Running.Kind {
        let follow = state.follow
        if follow.trip == nil, byAlert { return .alert }
        let id = follow.trip == nil ? follow.picked : follow.sailingId
        let plan = Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil)
        let listed = board?.sailings.first { $0.id == id }.map { Engine.evaluate($0, now: now, plan: plan).effectiveDeparture }
        let departure = listed ?? follow.boats[id]?.scheduledDeparture ?? state.face.departure
        return follow.trip == nil ? .own(departure: departure) : .trip(departure: departure)
    }

    /// The armed alert for the boat the activity under `key` shows now, when it isn't its own: a next-boat switch
    /// moved it on to a boat with an alert set. `LiveActivityPlanner.turn` lets that alert take over, and a stopped or
    /// swiped countdown isn't started again as that alert's (`LiveActivityPlanner.Shown`).
    /// Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
    public static func rolledTo(key: String, follow: LiveFollow, armed: [ArmedReminder]) -> String? {
        armed.first { $0.sailingId == follow.sailingId && $0.key != key }?.key
    }

    /// Whether the activity under `key` ends when the rider stops the one
    /// under `stoppedKey`, which showed `sailingId`: that one, and every
    /// countdown showing the same boat (two alerts can end up on one boat
    /// after a next-boat switch). A trip ends only by its own `Stop`.
    /// Flow: docs/flows/live-countdown.md#end-it
    public static func stops(key: String, follow: LiveFollow, stoppedKey: String, sailingId: String?) -> Bool {
        key == stoppedKey || (follow.trip == nil && follow.sailingId == sailingId)
    }

    /// Whether a running activity can stay when the rider shows its boat again
    /// getting there by `way`: the same way, one an older build didn't record,
    /// or a trip, which keeps the way chosen at its start.
    public static func keepsWay(_ running: GettingThere?, _ way: GettingThere, onTrip: Bool) -> Bool {
        onTrip || running == nil || running == way
    }

    /// The way of getting there drawn beside the leave time: while the first
    /// line is the leave time, never on a trip or over a boat that has gone.
    public static func shownWay(_ way: GettingThere?, phase: LivePhase) -> GettingThere? {
        phase == .leave || phase == .leaveNow ? way : nil
    }

    /// The panel names one sailing. Ask the engine which boat a tap would
    /// follow: starting a trip can undo a last-call switch, never a cancellation.
    /// Flow: docs/flows/live-countdown.md#start-a-trip
    public static func offersTrip(
        _ result: LiveResult, panelSailing: String?, board: DepartureBoard, now: Date, settings: LiveSettings, alert: LiveAlert?
    ) -> Bool {
        guard result.status == .show, result.content?.face.onMyWay == true else { return false }
        guard let panelSailing else { return true }
        var follow = result.follow
        if follow.rolls.isEmpty { return follow.sailingId == panelSailing }
        follow.trip = LiveTrip(startedAt: now, located: false)
        let trip = LiveContent.make(board: board, follow: follow, now: now, settings: settings, alert: alert)
        return trip.status == .show && trip.follow.sailingId == panelSailing
    }

    /// What On my way does with the boat's activity. `running` is the
    /// activity already shown for that boat (whether a trip runs on it, and
    /// whether it plans with the tapped minutes); `offered` is the engine's
    /// `offers.onMyWay` with the minutes the trip will plan with (the running
    /// countdown's own follow when the minutes are the same, else a fresh
    /// one). A refusal changes nothing: the plain countdown stays, with its
    /// minutes and its follow. Only then is a countdown with other minutes
    /// replaced (ActivityKit's attributes can't change; Android's countdown
    /// takes the sheet's minutes instead).
    public enum OnMyWayStart: Equatable, Sendable {
        case refuse
        /// The running countdown already plans with these minutes: the trip goes on it.
        case reuse
        /// A new activity with these minutes (replacing a countdown with other ones), then the trip.
        case start
    }

    /// Flow: docs/flows/live-countdown.md#start-a-trip
    public static func onMyWayStart(running: (onTrip: Bool, sameMinutes: Bool)?, offered: Bool) -> OnMyWayStart {
        if running?.onTrip == true || !offered { return .refuse }
        return running?.sameMinutes == true ? .reuse : .start
    }

    /// The rider removed the leave alert `removedKey` (for `sailingId`):
    /// whether the activity under `key` ends with it. That boat's countdown
    /// goes, whichever started it, and after a next-boat switch "that boat"
    /// is also the one the countdown follows now (as Android's
    /// `reminderRemoved`). A trip the rider started goes on.
    public static func endsWithAlert(key: String, follow: LiveFollow, removedKey: String, sailingId: String?) -> Bool {
        guard follow.trip == nil else { return false }
        return key == removedKey || (sailingId != nil && (follow.picked == sailingId || follow.sailingId == sailingId))
    }

    /// The action for a result evaluated at `now`. `previous` keeps the compact
    /// ring's start while it counts to the same instant, so the minimal ring
    /// doesn't restart on every update, and the trip's mode while the trip
    /// lasts. `tripMode` is On my way's first post (the mode at the tap).
    public static func action(
        _ r: LiveResult, now: Date, offset: TimeInterval, previous: LiveActivityState?, tripMode: TravelMode? = nil
    ) -> LiveActivityAction {
        let mode = r.follow.trip == nil ? nil : (tripMode ?? previous?.tripMode)
        switch r.status {
        case .keep:
            return .keep
        case .end:
            guard let c = r.content else { return .endNow }
            let s = LiveActivityState(
                face: c.face, fallback: nil, stopLocation: true, follow: r.follow, offset: offset, postedAt: now, tripMode: mode)
            return .end(s, dismissAt: c.face.dismissAt.map(s.wall))
        case .show:
            guard let c = r.content else { return .keep }
            var s = LiveActivityState(
                face: c.face, fallback: c.fallback, stopLocation: c.stopLocation, follow: r.follow, offset: offset, postedAt: now,
                tripMode: mode)
            if let p = previous {
                s.face.compact = keepStart(s.face.compact, p.face.compact)
                if var f = s.fallback {
                    f.compact = keepStart(f.compact, p.fallback?.compact)
                    s.fallback = f
                }
            }
            return .update(s, staleDate: c.face.staleAt.map(s.wall), alert: c.alert)
        }
    }

    private static func keepStart(_ c: LiveCompact?, _ p: LiveCompact?) -> LiveCompact? {
        guard var c, let t = c.timer, let pt = p?.timer, pt.target == t.target, pt.start < t.start else { return c }
        c.timer = LiveTimer(start: pt.start, target: t.target)
        return c
    }

    /// The same state apart from the instant it was evaluated at: an update
    /// that differs only there isn't posted (`LiveActivities.apply`).
    public static func same(_ a: LiveActivityState, _ b: LiveActivityState) -> Bool {
        var a = a, b = b
        a.postedAt = nil
        b.postedAt = nil
        return a == b
    }

    /// Whether an update changes what any presentation draws or when it goes
    /// stale. A trip posts only when this is true, the claim needs renewing,
    /// or there is an alert (docs/domain/live-activity.md "While it runs").
    public static func changes(_ next: LiveActivityState, from previous: LiveActivityState?) -> Bool {
        guard let previous else { return true }
        return visible(next) != visible(previous)
    }

    /// Ignores what moves on every evaluation without changing a word: the
    /// compact ring's start, the post instant, `nextChangeAt`, a claim's
    /// `staleAt` (renewal decides that one) and Woodstock's next-shuttle mark.
    static func visible(_ s: LiveActivityState) -> LiveActivityState {
        func strip(_ f: LiveFace?) -> LiveFace? {
            guard var f else { return nil }
            if let t = f.compact?.timer { f.compact?.timer = LiveTimer(start: Date(timeIntervalSince1970: 0), target: t.target) }
            f.progress?.marks.removeAll { $0.kind == .next }
            f.nextChangeAt = nil
            if f.claim != .none { f.staleAt = nil }
            return f
        }
        var v = s
        v.postedAt = nil
        v.face = strip(s.face)!
        v.fallback = strip(s.fallback)
        return v
    }

    /// A claim on screen goes stale within `renewSeconds` while a newer usable band exists: post it again.
    public static func needsRenewal(_ shown: LiveActivityState?, next: LiveActivityState, now: Date) -> Bool {
        guard let shown, shown.face.claim != .none, let stale = shown.face.staleAt, next.face.claim != .none,
            let nextStale = next.face.staleAt, nextStale > stale
        else { return false }
        return stale.timeIntervalSince(now) < renewSeconds
    }

    /// When the app should look again (engine instants): the earliest
    /// `nextChangeAt` or `endAt` of the running activities, or a final
    /// content's `dismissAt`.
    /// Flow: docs/flows/live-countdown.md#schedule-the-next-look
    public static func nextLook(_ states: [LiveActivityState]) -> Date? {
        states.flatMap { s in [s.face.nextChangeAt, s.face.dismissAt ?? s.face.endAt].compactMap { $0 } }.min()
    }
}
