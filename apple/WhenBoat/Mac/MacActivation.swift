#if os(macOS)
import AppKit
import WhenBoatKit

/// WhenBoat on the Mac is a menu-bar app (LSUIElement) unless the rider turns
/// on "Show in Dock", which makes it a regular app with a Dock icon and window.
/// Rules: docs/design/surfaces.md "Mac menu bar".
enum MacActivation {
    @MainActor
    static func apply(showInDock: Bool) {
        NSApp.setActivationPolicy(showInDock ? .regular : .accessory)
        if showInDock { NSApp.activate() }
    }
}

final class MacAppDelegate: NSObject, NSApplicationDelegate {
    @MainActor
    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = AppConfig.current
        let defaults = config.settingsSuite.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        MacActivation.apply(showInDock: SettingsStore(defaults: defaults).load().showInDock)
        MenuBarContextMenu.shared.install()
        #if DIRECT_DISTRIBUTION
        Updates.shared.start()
        #endif
    }

    /// Closing the last window keeps the menu-bar app running.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
}
#endif
