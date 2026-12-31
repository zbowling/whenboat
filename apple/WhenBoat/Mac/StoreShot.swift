#if os(macOS) && DEBUG
import AppKit
import SwiftUI
import WhenBoatKit

/// Draws the Mac's store screenshots, in debug builds only.
/// `store-screenshots-mac.sh` (`.agents/skills/whenboat-release/scripts/`)
/// launches the app with `-WBStoreShot <folder>`. A few
/// seconds after launch it opens the main window and the menu-bar window,
/// draws each in-process at 2x (no Screen Recording permission, nothing else
/// from the desktop) into `window.png`, `popover.png` and `label.png` in the
/// folder, and quits. The script composes the App Store images from them
/// (docs/release/ship-a-build.md "Platform notes").
///
/// The menu-bar window: the status item's button is clicked first, as a
/// rider's click (and an accessibility press) does. In the headless launch
/// on macOS 27 that opens no window (with the app activated
/// first too), so the shot then draws the very view `MenuBarExtra` shows
/// (`MenuBarPopover`, 340 pt wide, on the same model) in a borderless window
/// of its own, and says so in `popover-source.txt` (`menu-bar-window` or
/// `stand-in`). `-WBStoreShotTravel <minutes>`: the rider's own minutes to
/// the trip's FROM, set before the shots, so the Mac (which has no location)
/// shows the story's answer (`Leave here in 5 min` at 4:20 PM with 30, as the
/// iPhone walks it), not the default 10 minutes'; when
/// there's no trip to set them on, it says so in `travel-not-applied` and the
/// script fails the shots.
@MainActor
enum StoreShot {
    static var folder: URL? {
        UserDefaults.standard.string(forKey: "WBStoreShot").map { URL(fileURLWithPath: $0, isDirectory: true) }
    }
    private static var started = false

    /// Called from the menu-bar label's first appearance.
    static func start(openWindow: OpenWindowAction, model: AppModel) {
        guard let folder, !started else { return }
        started = true
        let delay = Double(UserDefaults.standard.string(forKey: "WBStoreShotDelay") ?? "") ?? 6
        // `-WBStoreShotLook light|dark`: the app's look, whatever the Mac's (a Mac in dark
        // mode drew the light shots dark).
        switch UserDefaults.standard.string(forKey: "WBStoreShotLook") {
        case "light": NSApp.appearance = NSAppearance(named: .aqua)
        case "dark": NSApp.appearance = NSAppearance(named: .darkAqua)
        default: break
        }
        let travel = Int(UserDefaults.standard.string(forKey: "WBStoreShotTravel") ?? "")
        Task { @MainActor in
            if let travel {
                // The board link opens the trip at launch: wait for its answer, then the minutes.
                for _ in 0..<20 where model.state == nil { try? await Task.sleep(for: .milliseconds(250)) }
                if let from = model.state?.from.id {
                    model.setTypedMinutes(travel, terminal: from)
                } else {
                    // The script fails the shots on it: the answer wouldn't be the story's.
                    print("StoreShot: no trip yet: -WBStoreShotTravel not applied")
                    note("not applied", to: folder, as: "travel-not-applied")
                }
            }
            MenuBarPopover.showMainWindow(openWindow)
            try? await Task.sleep(for: .seconds(delay))
            if let window = mainWindow() {
                window.setContentSize(NSSize(width: 1040, height: 652))
                window.center()
                try? await Task.sleep(for: .seconds(2))
                if await makeActive(window) {
                    capture(window, to: folder.appendingPathComponent("window.png"))
                } else {
                    print("StoreShot: the window didn't become active: no window shot")
                }
            }
            if let bar = statusWindow(), let button = bar.contentView.flatMap(firstButton) {
                write(bar.contentView, to: folder.appendingPathComponent("label.png"))
                button.performClick(nil)
                try? await Task.sleep(for: .seconds(3))
                if let pop = popoverWindow() {
                    write(pop.contentView?.superview ?? pop.contentView, to: folder.appendingPathComponent("popover.png"))
                    note("menu-bar-window", to: folder, as: "popover-source.txt")
                } else {
                    // In a headless launch on macOS 27 the click opens no window, also with
                    // the app activated first. The list says what there was; the stand-in follows.
                    let seen = NSApp.windows.map { "\(type(of: $0)) \($0.identifier?.rawValue ?? "-") visible=\($0.isVisible) \($0.frame)" }
                    print("StoreShot: no menu-bar window among \(seen): drawing the stand-in")
                    let standIn = await standInPopover(model)
                    write(standIn.contentView, to: folder.appendingPathComponent("popover.png"))
                    note("stand-in", to: folder, as: "popover-source.txt")
                    standIn.close()
                }
            }
            FileManager.default.createFile(atPath: folder.appendingPathComponent("done").path, contents: Data())
            NSApp.terminate(nil)
        }
    }

    /// The menu-bar window's view, as `MenuBarExtra` builds it (WhenBoatApp), in a
    /// borderless window of its own: the same view, model, width and look.
    private static func standInPopover(_ model: AppModel) async -> NSWindow {
        let host = NSHostingView(rootView: MenuBarPopover().environment(model).frame(width: 340))
        let size = host.fittingSize
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 340, height: max(size.height, 1)), styleMask: [.borderless], backing: .buffered,
            defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = host
        window.orderFrontRegardless()
        try? await Task.sleep(for: .seconds(3))
        return window
    }

    private static func note(_ text: String, to folder: URL, as name: String) {
        try? Data((text + "\n").utf8).write(to: folder.appendingPathComponent(name))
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

    /// Whether the window is in front and active, with no control in focus: an inactive
    /// one has grey buttons and dimmed tabs, and a key one gives the water track a focus
    /// ring. macOS can turn down an activation while another app is in use, so it asks again.
    private static func makeActive(_ window: NSWindow) async -> Bool {
        for _ in 0..<20 {
            NSApp.activate()
            window.makeKeyAndOrderFront(nil)
            try? await Task.sleep(for: .milliseconds(500))
            window.makeFirstResponder(nil)
            try? await Task.sleep(for: .milliseconds(500))
            if NSApp.isActive, window.isKeyWindow { return true }
        }
        return false
    }

    /// The window as the window server shows it, at 2x: `cacheDisplay` leaves the
    /// toolbar's selected tab without its label. A process may read its own windows
    /// without Screen Recording permission. The SDK marks the call unavailable
    /// (ScreenCaptureKit asks for that permission), so it's looked up by name. On a
    /// locked Mac the window server gives a blank window: no file, and the script
    /// fails the shot.
    private static func capture(_ window: NSWindow, to url: URL) {
        let session = CGSessionCopyCurrentDictionary() as? [String: Any]
        guard session?["CGSSessionScreenIsLocked"] as? Bool != true else {
            print("StoreShot: the Mac is locked: no window shot")
            return
        }
        typealias Create = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
        let options = CGWindowListOption.optionIncludingWindow.rawValue
        let image = CGWindowImageOption([.boundsIgnoreFraming, .bestResolution]).rawValue
        guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage"),
            let shot = unsafeBitCast(symbol, to: Create.self)(.null, options, UInt32(window.windowNumber), image)?.takeRetainedValue(),
            CGFloat(shot.width) > window.frame.width * 1.9
        else {
            print("StoreShot: no 2x window image")
            return
        }
        try? NSBitmapImageRep(cgImage: shot).representation(using: .png, properties: [:])?.write(to: url)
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
