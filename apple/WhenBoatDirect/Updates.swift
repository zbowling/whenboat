#if DIRECT_DISTRIBUTION
import AppKit
import Combine
import Sparkle
import SwiftUI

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
@Observable
final class Updates: NSObject, SPUStandardUserDriverDelegate {
    static let shared = Updates()

    /// Whether `Check for Updates…` would show anything. False while the daily
    /// check fetches in the background, and in demo mode.
    private(set) var canCheck = false

    @ObservationIgnored private var controller: SPUStandardUpdaterController?
    @ObservationIgnored private var following: AnyCancellable?

    func start() {
        guard controller == nil, !AppConfig.current.demo else { return }
        let controller = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: self)
        self.controller = controller
        following = controller.updater.publisher(for: \.canCheckForUpdates).sink { [weak self] in self?.canCheck = $0 }
    }

    func checkForUpdates() {
        start()
        NSApp.activate()
        controller?.checkForUpdates(nil)
    }

    nonisolated var supportsGentleScheduledUpdateReminders: Bool { true }
}

/// `Check for Updates…` in the app menu: a view of its own, which SwiftUI redraws when `canCheck` changes.
struct CheckForUpdatesButton: View {
    var body: some View {
        Button("Check for Updates…") { Updates.shared.checkForUpdates() }.disabled(!Updates.shared.canCheck)
    }
}
#endif
