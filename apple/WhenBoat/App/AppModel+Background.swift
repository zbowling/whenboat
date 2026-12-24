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
    /// The app left the screen: transient views end, the commute comes back.
    func movedToBackground() {
        guard transientRoute != nil else { return }
        transientRoute = nil
        recompute()
    }

    /// The system-scheduled refresh ("a few times a day"): new timetable data,
    /// reminder reconcile (a cancellation removes its alert even while the app
    /// is closed), heads-ups, the decision the widgets and the watch follow
    /// (from the memory and the clock: it never takes a fix), and widget
    /// timelines.
    func backgroundRefresh() async {
        if !config.demo { _ = await sync.refresh(now: config.clock.now()) }
        store.invalidate()
        await reconcileReminders()
        writeDecision()
        reloadWidgets()
        await routeAlerts?.sync()
        scheduleBackgroundRefresh()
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
