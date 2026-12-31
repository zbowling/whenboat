#if os(macOS)
import AppKit
import SwiftUI

/// Reports whether the window holding this view shows it to the rider: on
/// screen and not fully covered, minimized or hidden with the app. False once
/// the window closes or the view leaves it.
///
/// The Mac polls realtime only while one of these says true. The app-wide
/// scene phase can't tell: it stays active after the main window is closed
/// in menu-bar mode, and a menu-bar window keeps its SwiftUI view (and so
/// gets no `onAppear`/`onDisappear`) while it opens and closes. The window's
/// own occlusion state follows every one of those.
/// Rules: docs/platforms/apple.md "Data flow".
struct WindowVisibility: NSViewRepresentable {
    let changed: @MainActor (Bool) -> Void

    func makeNSView(context: Context) -> Probe { Probe(changed: changed) }

    func updateNSView(_ probe: Probe, context: Context) { probe.changed = changed }

    static func dismantleNSView(_ probe: Probe, coordinator: ()) { probe.stop() }

    final class Probe: NSView {
        var changed: @MainActor (Bool) -> Void
        private var observers: [any NSObjectProtocol] = []
        private var last: Bool?

        init(changed: @escaping @MainActor (Bool) -> Void) {
            self.changed = changed
            super.init(frame: .zero)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("not used") }

        // Never takes a click meant for the content around it.
        override func hitTest(_ point: NSPoint) -> NSView? { nil }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            removeObservers()
            guard let window else {
                report(false)
                return
            }
            let center = NotificationCenter.default
            for name in [NSWindow.didChangeOcclusionStateNotification, NSWindow.didMiniaturizeNotification] {
                observers.append(
                    center.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in
                        MainActor.assumeIsolated { self?.update() }
                    })
            }
            observers.append(
                center.addObserver(forName: NSWindow.willCloseNotification, object: window, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.report(false) }
                })
            update()
        }

        func stop() {
            removeObservers()
            report(false)
        }

        private func removeObservers() {
            observers.forEach(NotificationCenter.default.removeObserver)
            observers = []
        }

        private func update() {
            guard let window else { return report(false) }
            report(window.isVisible && !window.isMiniaturized && window.occlusionState.contains(.visible))
        }

        private func report(_ visible: Bool) {
            guard visible != last else { return }
            last = visible
            changed(visible)
        }
    }
}
#endif
