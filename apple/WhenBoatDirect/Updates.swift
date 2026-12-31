#if DIRECT_DISTRIBUTION
import AppKit
import Sparkle

/// Updates for the Developer ID build (the DMG), through Sparkle: a daily
/// check of the appcast, and `Check for Updates…` in the menus. The App Store
/// build has none of this; the store updates it.
///
/// WhenBoat is usually a menu-bar app, so it opts into Sparkle's gentle
/// reminders: an update found right after launch comes forward, as the rider
/// just opened the app; one found later by the daily check opens its window
/// without making WhenBoat the active app. Demo mode never checks.
/// Rules: docs/release/mac-direct.md "In the app".
@MainActor
final class Updates: NSObject, SPUStandardUserDriverDelegate {
    static let shared = Updates()

    private var controller: SPUStandardUpdaterController?

    func start() {
        guard controller == nil, !AppConfig.current.demo else { return }
        controller = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: self)
    }

    func checkForUpdates() {
        start()
        NSApp.activate()
        controller?.checkForUpdates(nil)
    }

    nonisolated var supportsGentleScheduledUpdateReminders: Bool { true }
}
#endif
