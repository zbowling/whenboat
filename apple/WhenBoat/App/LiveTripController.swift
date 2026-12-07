#if os(iOS) && !WOODSTOCK
import Foundation
import UIKit
import WhenBoatKit

/// On my way (docs/domain/live-activity.md, "Layer 2: on the way"),
/// WhenBoat on iPhone and iPad. A rider's tap in the reminder sheet or on the
/// leave alert's `On my way` action starts a trip on the boat's Live
/// Activity; no URL, widget, intent or background task ever starts one
/// (`HereChecksTests`). With location (owner decision 2026-12-06: an active
/// trip only, iPhone only, When In Use only), each fix passes `LiveTripGate`
/// first, is evaluated at most every 20 s, and posts only when a word
/// changes, a claim needs renewing, or the trip's one alert goes. The bands
/// and the pending "can't" live here, in memory only: never logged, stored or
/// put in the activity. Without location the trip is the countdown's `You
/// have`, with no claims.
@MainActor
final class LiveTripController {
    private unowned let model: AppModel
    /// The trip being located: its activity's key, its bands, the pending
    /// "can't" and the newest engine input. Nil when no location runs.
    private var key: String?
    private var bands: LiveTripBands?
    private var memory = LiveMemory()
    private var lastInput: LiveHere?
    private var source: (any TripLocationSource)?
    private var wake: Task<Void, Never>?

    init(model: AppModel) { self.model = model }

    /// The keys whose activity this controller evaluates (a trip with location in this process).
    var locatedKeys: Set<String> { key.map { [$0] } ?? [] }

    // MARK: Starting and stopping

    /// Whether On my way can be offered for a sailing: no trip yet, and the
    /// engine's offer (today, within 90 minutes, before its departure).
    func canStart(key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int) -> Bool {
        let m = model.liveMoment
        if let a = LiveActivities.activity(key) {
            let s = a.content.state
            return s.follow.trip == nil && s.face.onMyWay
        }
        let settings = LiveActivityRun.settings(
            accessMinutes: access, marginMinutes: margin, mode: model.liveMode, pace: model.settings.pace, variant: .whenboat,
            deviceZone: TimeZone.current.identifier, style: m.style)
        let r = LiveContent.make(board: board, follow: LiveFollow(picked: sailingId), now: m.now, settings: settings)
        return r.status == .show && r.content?.face.onMyWay == true && LiveActivities.available
    }

    /// On my way: starts or reuses the boat's activity, then the trip, with
    /// location when every precondition holds. Only a rider's tap calls this.
    @discardableResult
    func onMyWay(key: String, board: DepartureBoard, sailingId: String, access: Int, margin: Int) async -> Bool {
        if LiveActivities.activity(key) == nil {
            guard await model.showLiveActivity(key: key, board: board, sailingId: sailingId, access: access, margin: margin) else {
                return false
            }
        }
        let m = model.liveMoment
        let s = model.settings
        let mode = LiveTripMode.mode(
            gettingThere: s.gettingThere, ownTime: s.terminals[board.from.id]?.ownTime == true, chosen: model.state?.plan.trip?.mode)
        let demo = Self.demoTrip(model.config)
        let located =
            demo != nil
            || LiveTripGate.canLocate(
                switchOn: model.location.enabled, precise: model.location.permission == .granted(precise: true), mode: mode,
                phone: UIDevice.current.userInterfaceIdiom == .phone)
        guard let follow = LiveActivities.tripFollow(key: key, located: located, now: m.now),
            let attributes = LiveActivities.activity(key)?.attributes
        else { return false }
        stopLocation()
        memory = LiveMemory()
        if located, let mode {
            self.key = key
            bands = LiveTripBands(from: attributes.fromId, to: attributes.toId, mode: mode)
            lastInput = bands?.pending
        }
        // The first post: the trip, before any fix (`You have`, no claim).
        await evaluate(key: key, follow: follow, input: lastInput, force: true)
        if let demo {
            // Debug: a scripted trip in place of OS location (`Demo location`).
            if let face = LiveActivities.activity(key)?.content.state.face {
                let (input, seen) = demo.scripted(face: face, now: m.now)
                memory = seen
                lastInput = input
                await evaluate(key: key, follow: nil, input: input, force: false)
            }
        } else if located, let mode, let source = model.location.tripSource {
            self.source = source
            source.startTrip(mode: mode) { [weak self] fix in self?.fix(fix) }
        }
        model.liveActivitiesChanged()
        return true
    }

    /// `Stop` in the app: ends the trip's activity, and location with it.
    func stop(key: String) async {
        ended(key: key)
        await LiveActivities.end(key: key)
        model.liveActivitiesChanged()
    }

    /// The activity under `key` is ending (Stop, removal, Reset).
    func ended(key: String) {
        if self.key == key { stopLocation() }
    }

    func stopAll() { stopLocation() }

    private func stopLocation() {
        source?.stopTrip()
        source = nil
        wake?.cancel()
        wake = nil
        key = nil
        bands = nil
        lastInput = nil
        memory = LiveMemory()
    }

    // MARK: The gate

    /// The gate for the trip being located: stops location the moment any condition fails.
    func check() {
        guard let key else { return }
        if gate(key) != nil { stopLocation() }
    }

    /// At every launch (including a relaunch by Core Location): a running
    /// trip with location resumes its session only if the gate passes;
    /// otherwise none is created and the trip goes on without location.
    func resume() {
        guard key == nil, Self.demoTrip(model.config) == nil, let source = model.location.tripSource else { return }
        for a in LiveActivities.running {
            let s = a.content.state
            guard let trip = s.follow.trip, trip.located, trip.stopped == nil, gate(a.attributes.key) == nil,
                let mode = LiveTripMode.mode(
                    gettingThere: model.settings.gettingThere, ownTime: model.settings.terminals[a.attributes.fromId]?.ownTime == true,
                    chosen: a.attributes.travelMode)
            else { continue }
            key = a.attributes.key
            bands = LiveTripBands(from: a.attributes.fromId, to: a.attributes.toId, mode: mode)
            lastInput = bands?.pending
            self.source = source
            source.startTrip(mode: mode) { [weak self] fix in self?.fix(fix) }
            return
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

    // MARK: Fixes and evaluation

    /// A fix from the trip's session: the gate first, then at most one evaluation every 20 s.
    func fix(_ fix: HereFix) {
        guard let key else { return }
        if gate(key) != nil {
            // The trip goes on without location: the claims go with the next post.
            stopLocation()
            Task { await self.model.reconcileLiveActivities() }
            return
        }
        guard var b = bands, b.due(fix.observedAt) else { return }
        let input = b.here(table: model.location.tripTable, fix: fix, now: model.config.clock.now())
        bands = b
        lastInput = input
        Task { await evaluate(key: key, follow: nil, input: input, force: false) }
    }

    /// After a data refresh, and at the content's next change while the trip runs.
    func reevaluate() async {
        guard let key else { return }
        await evaluate(key: key, follow: nil, input: lastInput, force: false)
    }

    /// One evaluation of the trip's activity with the newest input. `follow`
    /// replaces the activity's own (On my way's first post).
    private func evaluate(key: String, follow: LiveFollow?, input: LiveHere?, force: Bool) async {
        guard let a = LiveActivities.activity(key) else {
            if self.key == key { stopLocation() }
            return
        }
        let previous = a.content.state
        let m = model.liveMoment
        var settings = LiveActivities.settings(a.attributes, style: m.style)
        if let mode = bands?.mode { settings.mode = mode }
        let f = follow ?? previous.follow
        let r = LiveContent.make(
            board: LiveActivities.board(a.attributes, follow: f, store: model.store, now: m.now), follow: f, now: m.now,
            settings: settings, alert: LiveActivityRun.alert(model.scheduler.armed, key: key), here: input, memory: memory)
        memory = r.memory
        let action = LiveActivityRun.action(r, offset: m.offset, previous: previous)
        var post = true
        if !force, case .update(let s, _, let alert) = action, alert == nil {
            post = LiveActivityRun.changes(s, from: previous) || LiveActivityRun.needsRenewal(previous, next: s, now: m.now)
        }
        if post { await LiveActivities.apply(action, key: key) }
        if r.content?.stopLocation ?? true, self.key == key { stopLocation() }
        model.liveActivitiesChanged()
        scheduleWake(r.content?.face.nextChangeAt)
    }

    /// While a trip runs the app keeps running (its updates), so it looks
    /// again at the content's next change. A pinned clock never ticks.
    private func scheduleWake(_ at: Date?) {
        wake?.cancel()
        wake = nil
        guard key != nil, model.config.fixedNow == nil, let at else { return }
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
