#if os(macOS)
import AppKit

/// Right-click (or Control-click) on the menu-bar icon shows a short menu,
/// as Mac menu-bar apps do, instead of the popover: Open WhenBoat,
/// Settings…, Quit WhenBoat (and Check for Updates… in the Developer ID
/// build). A plain click still opens the popover.
///
/// SwiftUI's `MenuBarExtra` has no secondary-click hook, so an app-local
/// event monitor catches the click on WhenBoat's own status-bar window and
/// pops the menu under the icon. Only WhenBoat's own status item is in that
/// window, so no other app's click is ever seen.
/// Listed in docs/surfaces.md "Mac: window, menu-bar popover, menu-bar label".
@MainActor
final class MenuBarContextMenu: NSObject {
    static let shared = MenuBarContextMenu()

    /// Set by the menu-bar label, which has SwiftUI's window and settings actions,
    /// or by the main window when the menu-bar icon is off.
    /// A `showMain()` asked before then (Spotlight cold-launching the app on a
    /// terminal) waits here and opens the window as soon as it is set.
    var openMain: (() -> Void)? {
        didSet {
            guard mainWanted, let openMain else { return }
            mainWanted = false
            openMain()
        }
    }
    private var mainWanted = false

    /// Opens (or brings forward) the main window, now or once the label can.
    func showMain() {
        if let openMain { openMain() } else { mainWanted = true }
    }
    var openSettings: () -> Void = {}

    private var monitor: Any?

    func install() {
        guard monitor == nil else { return }
        // AppKit calls local monitors on the main thread.
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.rightMouseDown, .leftMouseDown]) { event in
            nonisolated(unsafe) let clicked = event
            let used = MainActor.assumeIsolated { Self.shared.handle(clicked) }
            return used ? nil : event
        }
    }

    /// True (the click is used) when it opened the menu.
    private func handle(_ event: NSEvent) -> Bool {
        guard Self.isSecondaryClick(type: event.type, modifiers: event.modifierFlags),
            let window = event.window, Self.isStatusBarWindow(window),
            let button = window.contentView
        else { return false }
        let menu = makeMenu()
        // Under the icon, left-aligned with it, like a status item's own menu.
        let y = button.isFlipped ? button.bounds.maxY + 5 : -5
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: y), in: button)
        return true
    }

    nonisolated static func isSecondaryClick(type: NSEvent.EventType, modifiers: NSEvent.ModifierFlags) -> Bool {
        type == .rightMouseDown || (type == .leftMouseDown && modifiers.contains(.control))
    }

    static func isStatusBarWindow(_ window: NSWindow) -> Bool {
        String(describing: type(of: window)).contains("StatusBarWindow")
    }

    func makeMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false
        menu.addItem(item(String(localized: "Open WhenBoat"), #selector(openMainAction), key: ""))
        menu.addItem(item(String(localized: "Settings…"), #selector(openSettingsAction), key: ","))
        #if DIRECT_DISTRIBUTION
        let updates = item(String(localized: "Check for Updates…"), #selector(checkForUpdatesAction), key: "")
        updates.isEnabled = Updates.shared.canCheck
        menu.addItem(updates)
        #endif
        menu.addItem(.separator())
        menu.addItem(item(String(localized: "Quit WhenBoat"), #selector(quitAction), key: "q"))
        return menu
    }

    private func item(_ title: String, _ action: Selector, key: String) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        return item
    }

    @objc private func openMainAction() { showMain() }
    @objc private func openSettingsAction() { openSettings() }
    @objc private func quitAction() { NSApp.terminate(nil) }
    #if DIRECT_DISTRIBUTION
    @objc private func checkForUpdatesAction() { Updates.shared.checkForUpdates() }
    #endif
}
#endif
