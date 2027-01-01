#if os(iOS) && !WOODSTOCK
import ActivityKit
import Foundation
import UIKit
import WhenBoatKit

/// On my way (docs/domain/live-activity.md, "Layer 2: on the way"),
/// WhenBoat on iPhone and iPad. A tap on the panel, in the sheet or on the
/// leave alert's `On my way` action starts a trip on the boat's Live
/// Activity; no URL, widget, intent or background task ever starts one
/// (`HereChecksTests`). With location (an active trip only, iPhone only,
/// When In Use only), each fix passes `LiveTripGate`
/// first, is evaluated at most every 20 s, and posts only when a word
/// changes, a claim needs renewing, or the trip's one alert goes. The bands
/// and the pending "can't" live in `LiveTripSession`, in memory only: never
/// logged, stored or put in the activity. Without location the trip is the
/// countdown's `You have`, with no claims.
@MainActor
final class LiveTripController {
    private unowned let model: AppModel
    /// The trip this controller evaluates: while location runs, and after the
    /// engine stopped it while its last band still backs the claim.
    private var session: LiveTripSession?
    private var starting = false
    private var source: (any TripLocationSource)?
    private var wake: Task<Void, Never>?
    /// The notification after the trip.
    let afterTrip = TripCheckAlert()

    init(model: AppModel) { self.model = model }

    /// The keys whose activity this controller evaluates (so `reconcile` never
    /// evaluates them without their band).
    var locatedKeys: Set<String> { session.map { [$0.key] } ?? [] }

    // MARK: Starting and stopping

    /// Whether On my way can be offered for a sailing: no trip yet, and the
    /// engine's offer (today, within 90 minutes, before its departure), with
    /// the minutes the trip will plan with (`onMyWay`).
    func canStart(key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int, panel: Bool = false) -> Bool {
        guard LiveActivities.available, LiveActivities.trips.isEmpty else { return false }
        let board = board.unmarked
        if let a = LiveActivities.activity(key) {
            guard a.attributes.fromId == board.from.id, a.attributes.toId == board.to.id else { return false }
            if Self.sameMinutes(a.attributes, access: access, margin: margin) {
                return offersOnMyWay(key: key, board: board, panelSailing: panel ? sailingId : nil)
            }
        }
        let m = model.liveMoment
        let settings = LiveActivityRun.settings(
            accessMinutes: access, marginMinutes: margin, mode: model.liveMode(from: board.from.id), pace: model.settings.pace,
            variant: .whenboat,
            deviceZone: TimeZone.current.identifier, style: m.style, lang: model.lang)
        let alert = LiveActivityRun.alert(model.scheduler.armed, sailingId: sailingId)
        let r = LiveContent.make(board: board, follow: LiveFollow(picked: sailingId), now: m.now, settings: settings, alert: alert)
        return LiveActivityRun.offersTrip(
            r, panelSailing: panel ? sailingId : nil, board: board, now: m.now, settings: settings, alert: alert)
    }

    /// Whether a running activity already plans with these minutes (`T`, `M`).
    static func sameMinutes(_ a: CatchActivityAttributes, access: Int, margin: Int) -> Bool {
        a.accessMinutes == access && a.marginMinutes == margin
    }

    /// The engine's `offers.onMyWay` for the running activity now: false for a
    /// boat that won't sail (Pinned 22) or beyond the 90-minute horizon.
    private func offersOnMyWay(key: String, board: DepartureBoard, panelSailing: String?) -> Bool {
        guard let a = LiveActivities.activity(key) else { return false }
        let m = model.liveMoment
        let follow = a.content.state.follow
        let settings = LiveActivities.settings(a.attributes, style: m.style)
        let alert = LiveActivityRun.alert(model.scheduler.armed, sailingId: follow.sailingId)
        let r = LiveContent.make(board: board, follow: follow, now: m.now, settings: settings, alert: alert)
        return LiveActivityRun.offersTrip(r, panelSailing: panelSailing, board: board, now: m.now, settings: settings, alert: alert)
    }

    /// The way of getting there a trip on this pair reads location for, from
    /// the settings at the tap: the way of getting to its FROM. A running trip
    /// keeps it: a later change of the row starts with the next trip.
    func tripMode(from: String, to: String) -> TravelMode? {
        let s = model.settings
        return LiveTripMode.mode(gettingThere: s.gettingThere(from: from).rawValue, ownTime: s.terminals[from]?.ownTime == true)
    }

    /// On my way: starts or reuses the boat's activity, then the trip, with
    /// location when every precondition holds. Only a rider's tap calls this.
    /// Refused (the plain countdown stays) when the engine doesn't offer it.
    /// The trip plans with the minutes the rider tapped with (the sheet's
    /// stepper, or the alert's own): the engine's offer is checked with them
    /// first, and only then is a countdown already running for that boat with
    /// other minutes replaced (`LiveActivityRun.onMyWayStart`). A refusal
    /// leaves the running countdown untouched.
    /// From a saved place none starts, whichever button asked: a trip follows
    /// the rider from where they are.
    @discardableResult
    func onMyWay(
        key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int, panel: Bool = false, fromPlace: Bool
    ) async -> Bool {
        guard !starting, !fromPlace else { return false }
        starting = true
        defer { starting = false }
        let board = board.unmarked
        let running = LiveActivities.activity(key).map {
            (onTrip: $0.content.state.follow.trip != nil, sameMinutes: Self.sameMinutes($0.attributes, access: access, margin: margin))
        }
        let before = LiveActivities.activity(key)?.attributes
        var replaced = false
        // A refusal after the countdown was started or replaced puts back what was there.
        func refuse() async -> Bool {
            ended(key: key)
            guard replaced else { return false }
            if let before {
                await model.showLiveActivity(
                    key: key, board: board, sailingId: sailingId, access: before.accessMinutes, margin: before.marginMinutes,
                    byAlert: before.byAlert == true)
            } else {
                await model.endLiveActivity(key: key)
            }
            return false
        }
        let offered = canStart(key: key, board: board, sailingId: sailingId, access: access, margin: margin, panel: panel)
        switch LiveActivityRun.onMyWayStart(running: running, offered: offered) {
        case .refuse:
            return false
        case .reuse:
            break
        case .start:
            guard await model.showLiveActivity(key: key, board: board, sailingId: sailingId, access: access, margin: margin) else {
                return false
            }
            replaced = true
        }
        guard LiveActivities.available, LiveActivities.trips.isEmpty,
            offersOnMyWay(key: key, board: board, panelSailing: panel ? sailingId : nil)
        else { return await refuse() }
        let m = model.liveMoment
        let mode = tripMode(from: board.from.id, to: board.to.id)
        let demo = Self.demoTrip(model.config)
        let located =
            demo != nil
            || LiveTripGate.canLocate(
                switchOn: model.location.enabled, precise: model.location.permission == .granted(precise: true), mode: mode,
                phone: UIDevice.current.userInterfaceIdiom == .phone)
        guard let follow = LiveActivities.tripFollow(key: key, located: located, now: m.now),
            let attributes = LiveActivities.activity(key)?.attributes
        else { return await refuse() }
        stopSource()
        session = nil
        afterTrip.dismiss()
        if located {
            // A scripted demo trip walks when the settings give no mode. A
            // drive's parking is the table's, as the main screen plans it.
            let bands = LiveTripBands(from: attributes.fromId, to: attributes.toId, mode: mode ?? .walk)
            session = LiveTripSession(key: key, bands: bands)
        }
        // The first post: the trip, before any fix (`You have`, no claim), with
        // the mode chosen at this tap, which a relaunch resumes with.
        guard await evaluate(key: key, follow: follow, force: true, tripMode: session?.mode, panelSailing: panel ? sailingId : nil) else {
            return await refuse()
        }
        model.leftFor(board)
        // An alert's countdown for another boat gives way to the trip.
        await model.showDueLiveActivities()
        if let demo {
            // Debug: a scripted trip in place of OS location (`Demo location`).
            if let face = LiveActivities.activity(key)?.content.state.face {
                let (input, seen) = demo.scripted(face: face, now: m.now, mode: session?.mode ?? .walk)
                session?.inject(input, memory: seen)
                await evaluate(key: key, follow: nil, force: false)
            }
        } else if let s = session, let source = model.location.tripSource {
            if let stop = gate(key) {
                // The trip goes on without location, unless its activity is gone.
                await gateStopped(stop, key: key)
                model.liveActivitiesChanged()
                return LiveActivities.trips.contains { $0.key == key }
            }
            self.source = source
            source.startTrip(mode: s.mode) { [weak self] fix in self?.fix(fix) }
        }
        model.liveActivitiesChanged()
        return true
    }

    /// `Stop` in the app: ends the trip's activity, location with it, and any countdown showing its boat. The
    /// trip is known by its activity: the boat it follows can change first.
    func stop(_ trip: LiveActivityRun.ActiveTrip) async {
        defer { model.liveActivitiesChanged() }
        guard LiveActivities.trips.contains(where: { $0.activityId == trip.activityId }) else { return }
        ended(key: trip.key)
        model.reviewTripEnded()
        await LiveActivities.stop(key: trip.key, defaults: model.defaults)
    }

    /// The activity under `key` is ending (Stop, Reset).
    func ended(key: String) {
        if session?.key == key { forget() }
    }

    func stopAll() { forget() }

    /// The OS source stops; the session (and the claim its band backs) stays.
    private func stopSource() {
        source?.stopTrip()
        source = nil
    }

    private func forget() {
        stopSource()
        wake?.cancel()
        wake = nil
        session = nil
    }

    // MARK: The gate

    /// The gate for the trip being located: stops location the moment any condition fails.
    func check() {
        guard let s = session, s.locating, let stop = gate(s.key) else { return }
        Task { await gateStopped(stop, key: s.key) }
    }

    /// At every launch (including a relaunch by Core Location): a running
    /// trip with location resumes its session only if the gate passes, and
    /// only with the mode chosen at the tap (never the settings now);
    /// otherwise none is created and the trip goes on without location. A
    /// trip the gate stopped was posted un-located, so it never resumes; one
    /// whose mode wasn't kept is posted un-located now.
    func resume() {
        guard session == nil, Self.demoTrip(model.config) == nil, let source = model.location.tripSource else { return }
        for a in LiveActivities.running {
            let key = a.attributes.key
            switch LiveTripSession.resume(a.content.state) {
            case .none:
                continue
            case .withoutLocation:
                let follow = LiveTripSession.offLocation(a.content.state.follow)
                Task { await evaluate(key: key, follow: follow, force: true) }
                continue
            case .locate(let mode):
                guard gate(key) == nil else { continue }
                session = LiveTripSession(key: key, bands: LiveTripBands(from: a.attributes.fromId, to: a.attributes.toId, mode: mode))
                self.source = source
                source.startTrip(mode: mode) { [weak self] fix in self?.fix(fix) }
                return
            }
        }
    }

    private func gate(_ key: String) -> LiveTripGate.Stop? {
        let a = LiveActivities.activity(key)
        let s = a?.content.state
        return LiveTripGate.check(
            .init(
                activityRunning: a != nil, follow: s?.follow, departure: s?.face.departure, now: model.config.clock.now(),
                switchOn: model.location.enabled, precise: model.location.permission == .granted(precise: true),
                activitiesEnabled: LiveActivities.available))
    }

    /// A gate stop: location ends. The trip goes on without location, posted
    /// un-located (`LiveTripSession.offLocation`), so its claims go now and a
    /// later launch never resumes it without a tap.
    private func gateStopped(_ stop: LiveTripGate.Stop, key: String) async {
        stopSource()
        switch LiveTripSession.outcome(stop) {
        case .keepClaim:
            session?.engineStopped()
        case .forget:
            forget()
        case .withoutLocation:
            forget()
            guard let a = LiveActivities.activity(key) else { return }
            await evaluate(key: key, follow: LiveTripSession.offLocation(a.content.state.follow), force: true)
        }
    }

    // MARK: Fixes and evaluation

    /// A fix from the trip's session: the gate first, then at most one evaluation every 20 s.
    func fix(_ fix: HereFix) {
        guard let s = session, s.locating else { return }
        if let stop = gate(s.key) {
            Task { await gateStopped(stop, key: s.key) }
            return
        }
        guard session?.fix(table: model.location.tripTable, fix: fix, now: model.config.clock.now()) != nil else { return }
        Task { await evaluate(key: s.key, follow: nil, force: false) }
    }

    /// After a data refresh, and at the content's next change while the trip runs.
    func reevaluate() async {
        guard let key = session?.key else { return }
        await evaluate(key: key, follow: nil, force: false)
    }

    /// One evaluation of the trip's activity with the session's newest input
    /// (none for a trip without location). `follow` replaces the activity's
    /// own (On my way's first post, a gate stop).
    @discardableResult
    private func evaluate(
        key: String, follow: LiveFollow?, force: Bool, tripMode: TravelMode? = nil, panelSailing: String? = nil
    ) async -> Bool {
        guard let a = LiveActivities.activity(key) else {
            if session?.key == key { forget() }
            return false
        }
        let previous = a.content.state
        let m = model.liveMoment
        let tracked = session?.key == key ? session : nil
        var settings = LiveActivities.settings(a.attributes, style: m.style)
        // The rider's pace now (as Android reads it on every evaluation), and the trip's own mode.
        settings.pace = model.settings.pace
        if let mode = tracked?.mode { settings.mode = mode }
        let f = follow ?? previous.follow
        let r = LiveContent.make(
            board: LiveActivities.board(a.attributes, follow: f, store: model.store, now: m.now), follow: f, now: m.now,
            settings: settings, alert: LiveActivityRun.alert(model.scheduler.armed, sailingId: f.sailingId), here: tracked?.input,
            memory: tracked?.memory ?? LiveMemory())
        if let panelSailing, r.follow.sailingId != panelSailing { return false }
        if tracked != nil { session?.memory = r.memory }
        model.reviewTrip(r)
        let action = LiveActivityRun.action(r, now: m.now, offset: m.offset, previous: previous, tripMode: tripMode)
        var post = true
        if !force, case .update(let s, _, let alert) = action, alert == nil {
            post = LiveActivityRun.changes(s, from: previous) || LiveActivityRun.needsRenewal(previous, next: s, now: m.now)
        }
        var started = false
        if post {
            await LiveActivities.apply(action, key: key)
            // The trip's first post: the gate, the panel and the next evaluation read it from the activity.
            if follow != nil, case .update(let state, _, _) = action, let trip = LiveActivities.trip(a, state: state) {
                started = await LiveActivities.settle { LiveActivities.trips.contains { $0.activityId == trip.activityId } }
            }
        }
        switch r.status {
        case .end:
            // Final content or gone: the trip is over.
            if tracked != nil { forget() }
        default:
            if tracked != nil, r.content?.stopLocation == true {
                // Arrived, or a last-boat "can't": the source stops; the band backs the claim until it expires.
                stopSource()
                session?.engineStopped()
            }
        }
        model.liveActivitiesChanged()
        scheduleWake(r.content?.face.nextChangeAt)
        return started
    }

    /// While a trip runs the app keeps running (its updates), so it looks
    /// again at the content's next change. A pinned clock never ticks.
    private func scheduleWake(_ at: Date?) {
        wake?.cancel()
        wake = nil
        guard session != nil, model.config.fixedNow == nil, let at else { return }
        let delay = max(0.05, at.timeIntervalSince(model.config.clock.now()))
        wake = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            await self?.reevaluate()
        }
    }

    /// Debug only: a scripted trip in demo mode (`-WBDemoTrip`, `Diagnostics.demoTrip`). Never OS location.
    static func demoTrip(_ config: AppConfig) -> LiveDemoTrip? {
        #if DEBUG
        Diagnostics.demoTrip(config)
        #else
        nil
        #endif
    }
}
#endif
