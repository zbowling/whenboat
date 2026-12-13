#if DIRECT_DISTRIBUTION
import AppKit
import Sparkle

/// Updates for the Developer ID build (the DMG), through Sparkle: a daily
/// check of the appcast, and `Check for Updates…` in the menus. The App Store
/// build has none of this; the store updates it.
///
/// WhenBoat is usually a menu-bar app, so a scheduled check that finds an
/// update shows Sparkle's window without taking focus (gentle reminders).
/// Demo mode never checks.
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
