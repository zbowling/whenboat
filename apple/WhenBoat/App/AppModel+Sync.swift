import Foundation
import WhenBoatKit

// Timetable syncs and the realtime overlay while the app is open
// (docs/flows/timetable-data.md). `backgroundRefresh` is in AppModel+Background.

extension AppModel {
    /// Asks for the timetable now: the app came forward with an old one, or the rider asked.
    func refresh() async {
        guard !config.demo, !syncing else { return }
        syncing = true
        defer { syncing = false }
        let outcome = await sync.refresh(now: config.clock.now())
        if case .failed = outcome, store.isEmpty {
            notice = String(
                localized: "Couldn't download the timetable. Check your connection — \(config.appName) works offline once it has one.")
        }
        retryFailedSync()
        await synced(outcome)
    }

    /// Tries a failed sync again while something shows the answer (`SyncEngine.retryFailed` says when).
    /// One that failed again and brought nothing changes nothing: widgets reload a limited number of times a day.
    func retryFailedSync() {
        syncRetry?.cancel()
        syncRetry = nil
        guard !config.demo, !visibleSurfaces.isEmpty else { return }
        let sync = sync
        let clock = config.clock
        syncRetry = Task { [weak self] in
            let model = self
            await sync.retryFailed(
                now: { clock.now() },
                onResult: { [weak model] outcome in
                    if case .failed(_, changed: false) = outcome { return }
                    await model?.synced(outcome)
                })
        }
    }

    private func synced(_ outcome: SyncEngine.Outcome) async {
        if case .failed = outcome {} else { checkContent() }
        // The manifest may have just advertised realtime (or a new interval).
        if case .failed(_, changed: false) = outcome {} else { startRealtimePolling() }
        await afterDataChange()
    }

    /// (Re)starts polling: after a manifest sync, the region may have gained
    /// realtime (the bundled manifest has none) or a new interval. Demo mode
    /// never polls, and offline a failed fetch just waits for the next turn.
    func startRealtimePolling() {
        realtimePoll?.cancel()
        realtimePoll = nil
        guard !config.demo, !visibleSurfaces.isEmpty else { return }
        let sync = sync
        realtimePoll = Task { [weak self] in
            let model = self
            await sync.pollRealtime { [weak model] in await model?.realtimeChanged() }
        }
    }

    /// New estimates, cancellations or alerts: the answer, reminders, Live
    /// Activities and widgets follow, exactly as after a timetable change.
    private func realtimeChanged() async {
        store.invalidate()
        recompute()
        await reconcileReminders()
        reloadWidgets()
    }

    func afterDataChange() async {
        recompute()
        await reconcileReminders()
        reloadWidgets()
        await routeAlerts?.sync()
        // Route counts: never in v1 (`Telemetry.available` is false), opt-in when a build has them (`routeUsed`
        // checks both), never in demo mode; the unordered pair, never whether location or a pick chose it.
        if Telemetry.available, settings.shareRouteCounts, age.group.allowsSharing, !config.demo, let s = state {
            await telemetry.routeUsed(
                region: s.board.region, between: s.from.id, and: s.to.id, today: WBTime.localDate(now, s.board.timeZone),
                enabled: settings.shareRouteCounts)
        }
    }
}
