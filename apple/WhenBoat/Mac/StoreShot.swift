#if os(macOS) && DEBUG
import AppKit
import SwiftUI

/// Debug builds only: `-WBStoreShot <folder>` (the store screenshots,
/// `.agents/skills/whenboat-release/scripts/store-screenshots-mac.sh`). A few
/// seconds after launch it opens the main window and the menu-bar window,
/// draws each in-process at 2x (no Screen Recording permission, nothing else
/// from the desktop) into `window.png`, `popover.png` and `label.png` in the
/// folder, and quits. The script composes the App Store images from them.
@MainActor
enum StoreShot {
    static var folder: URL? {
        UserDefaults.standard.string(forKey: "WBStoreShot").map { URL(fileURLWithPath: $0, isDirectory: true) }
    }
    private static var started = false

    /// Called from the menu-bar label's first appearance.
    static func start(openWindow: OpenWindowAction) {
        guard let folder, !started else { return }
        started = true
        let delay = Double(UserDefaults.standard.string(forKey: "WBStoreShotDelay") ?? "") ?? 6
        // `-WBStoreShotLook light|dark`: the app's look, whatever the Mac's (a Mac in dark
        // mode drew the light shots dark, 2026-12-09).
        switch UserDefaults.standard.string(forKey: "WBStoreShotLook") {
        case "light": NSApp.appearance = NSAppearance(named: .aqua)
        case "dark": NSApp.appearance = NSAppearance(named: .darkAqua)
        default: break
        }
        Task { @MainActor in
            MenuBarPopover.showMainWindow(openWindow)
            try? await Task.sleep(for: .seconds(delay))
            if let window = mainWindow() {
                window.setContentSize(NSSize(width: 1040, height: 652))
                window.center()
                try? await Task.sleep(for: .seconds(2))
                write(window.contentView?.superview ?? window.contentView, to: folder.appendingPathComponent("window.png"))
            }
            if let bar = statusWindow(), let button = bar.contentView.flatMap(firstButton) {
                write(bar.contentView, to: folder.appendingPathComponent("label.png"))
                button.performClick(nil)
                try? await Task.sleep(for: .seconds(3))
                if let pop = popoverWindow() {
                    write(pop.contentView?.superview ?? pop.contentView, to: folder.appendingPathComponent("popover.png"))
                } else {
                    // UNVERIFIED how to open it here: on 2026-12-09 (macOS 27) the click opened no window,
                    // also with the app activated first. The list says what there was.
                    let seen = NSApp.windows.map { "\(type(of: $0)) \($0.identifier?.rawValue ?? "-") visible=\($0.isVisible) \($0.frame)" }
                    print("StoreShot: no menu-bar window among \(seen)")
                }
            }
            FileManager.default.createFile(atPath: folder.appendingPathComponent("done").path, contents: Data())
            NSApp.terminate(nil)
        }
    }

    private static func mainWindow() -> NSWindow? {
        NSApp.windows.first { $0.identifier?.rawValue.hasPrefix("main") == true && $0.isVisible }
    }

    private static func statusWindow() -> NSWindow? {
        NSApp.windows.first { String(describing: type(of: $0)).contains("StatusBarWindow") }
    }

    /// The menu-bar extra's own window, open after the label's click.
    private static func popoverWindow() -> NSWindow? {
        NSApp.windows.first {
            $0.isVisible && $0.identifier?.rawValue.hasPrefix("main") != true
                && !String(describing: type(of: $0)).contains("StatusBarWindow") && $0.frame.width < 600
        }
    }

    private static func firstButton(in view: NSView) -> NSStatusBarButton? {
        if let b = view as? NSStatusBarButton { return b }
        for sub in view.subviews { if let b = firstButton(in: sub) { return b } }
        return nil
    }

    /// Draws `view` at twice its size in points into a PNG.
    private static func write(_ view: NSView?, to url: URL) {
        guard let view, view.bounds.width > 0, view.bounds.height > 0,
            let rep = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(view.bounds.width * 2), pixelsHigh: Int(view.bounds.height * 2),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                bytesPerRow: 0, bitsPerPixel: 0)
        else { return }
        rep.size = view.bounds.size
        view.cacheDisplay(in: view.bounds, to: rep)
        try? rep.representation(using: .png, properties: [:])?.write(to: url)
    }
}
#endif
