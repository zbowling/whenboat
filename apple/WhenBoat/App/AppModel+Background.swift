import Foundation
import WhenBoatKit

#if os(iOS)
import BackgroundTasks
#endif

// MARK: Background refresh

extension AppModel {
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
        scheduleBackgroundRefresh()
    }

    static var backgroundRefreshIdentifier: String { (Bundle.main.bundleIdentifier ?? "com.whenboat.app") + ".refresh" }

    func scheduleBackgroundRefresh() {
        #if os(iOS)
        guard !config.demo else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.backgroundRefreshIdentifier)
        // A few times a day, and right after a Live Activity's boat leaves so it can end.
        var earliest = config.clock.now().addingTimeInterval(4 * 3600)
        #if !WOODSTOCK
        if let gone = LiveActivities.nextDeparture?.addingTimeInterval(-timerOffset), gone < earliest {
            earliest = max(gone, config.clock.now().addingTimeInterval(60))
        }
        #endif
        request.earliestBeginDate = earliest
        try? BGTaskScheduler.shared.submit(request)
        #endif
    }
}
