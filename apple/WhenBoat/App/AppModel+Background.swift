// What the app does when it leaves the screen, and in the few background refreshes
// iOS grants a day (docs/platforms/apple.md "Data flow"). A refresh gets new data
// and follows it with the reminders and the widgets.

import Foundation
import WhenBoatKit

#if canImport(WidgetKit)
import WidgetKit
#endif
#if os(iOS)
import BackgroundTasks
#endif

// MARK: Background refresh

extension AppModel {
    /// What a new alerts list changes: the banner, and the suspended boats in
    /// the reminders' words and the widgets.
    func followAdvisories() {
        advisoryModel.onChange = { [weak self] in self?.recompute() }
        advisoryModel.onSuspensions = { [weak self] in
            Task {
                await self?.reconcileReminders()
                self?.reloadWidgets()
            }
        }
    }

    /// The app left the screen: transient views end, the commute comes back.
    func movedToBackground() {
        welcomeLeft()
        guard transientRoute != nil else { return }
        transientRoute = nil
        recompute()
    }

    /// The system-scheduled refresh ("a few times a day"): new timetable data,
    /// reminder reconcile (a cancellation removes its alert even while the app
    /// is closed), the decision the widgets and the watch follow (from the
    /// memory and the clock: it never takes a fix), widget timelines, and
    /// after a sync that worked the newer region and app packs.
    func backgroundRefresh() async {
        var worked = false
        if !config.demo {
            if case .failed = await sync.refresh(now: config.clock.now()) {} else { worked = true }
            // The operator's alerts: a suspended boat's reminder says it may not run.
            await sync.refreshAdvisories(now: config.clock.now())
        }
        store.invalidate()
        await reconcileReminders()
        writeDecision()
        reloadWidgets()
        await routeAlerts?.sync()
        scheduleBackgroundRefresh()
        // Last: iOS may end the task before it is done.
        if worked { await Self.updateContent(from: config.apiBase) }
    }

    func reloadWidgets() {
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }

    static var backgroundRefreshIdentifier: String { (Bundle.main.bundleIdentifier ?? "com.whenboat.app") + ".refresh" }

    func scheduleBackgroundRefresh() {
        #if os(iOS)
        guard !config.demo else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.backgroundRefreshIdentifier)
        // A few times a day, and at a Live Activity's next change or end
        // (`nextChangeAt`, `endAt`, a final content's `dismissAt`), so its last
        // call, its next boat and its end happen without push. iOS may defer or skip it.
        var earliest = config.clock.now().addingTimeInterval(4 * 3600)
        if let look = LiveActivities.nextLook?.addingTimeInterval(-timerOffset), look < earliest {
            earliest = max(look, config.clock.now().addingTimeInterval(60))
        }
        request.earliestBeginDate = earliest
        try? BGTaskScheduler.shared.submit(request)
        #endif
    }
}
