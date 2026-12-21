import MetalKit
import SwiftUI
import WhenBoatKit

/// The Metal view and its gestures. It draws when the scene changes, and
/// every frame only while a boat glides or the camera moves.
@MainActor struct BayCanvas {
    let stage: BayStage
    /// Passed so that a change to it updates the view.
    let scene: BayScene
    let renderer: BayRenderer
    /// The boat under a tap, or nil for a tap on none.
    let onPick: (String?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(stage, renderer, onPick) }

    fileprivate func make(_ coordinator: Coordinator) -> MTKView {
        let view = BayMetalView(frame: .zero, device: renderer.device)
        view.colorPixelFormat = BayRenderer.color
        view.depthStencilPixelFormat = BayRenderer.depth
        view.sampleCount = BayRenderer.samples
        view.isPaused = true
        view.enableSetNeedsDisplay = true
        #if os(macOS)
        view.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        view.onScroll = { @MainActor [weak coordinator] in coordinator?.scroll($0, in: $1) }
        #endif
        view.delegate = coordinator
        coordinator.listen(to: view)
        return view
    }

    fileprivate func update(_ view: MTKView, _ coordinator: Coordinator) {
        coordinator.onPick = onPick
        view.enableSetNeedsDisplay = !scene.moving
        view.isPaused = !scene.moving
        guard !scene.moving else { return }
        #if os(iOS)
        view.setNeedsDisplay()
        #else
        view.needsDisplay = true
        #endif
    }

    @MainActor final class Coordinator: NSObject, MTKViewDelegate {
        private let stage: BayStage
        private let renderer: BayRenderer
        var onPick: (String?) -> Void
        #if os(iOS)
        fileprivate var pinch: UIPinchGestureRecognizer?
        fileprivate var twist: UIRotationGestureRecognizer?
        fileprivate var pinching = (at: CGPoint.zero, touches: 0)
        #endif
        /// When a finger last moved the map.
        private var touched = 0.0

        init(_ stage: BayStage, _ renderer: BayRenderer, _ onPick: @escaping (String?) -> Void) {
            self.stage = stage
            self.renderer = renderer
            self.onPick = onPick
        }

        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        func draw(in view: MTKView) {
            if stage.scene.moving { stage.tick() }
            // A glide between reports is slow: 30 frames a second are enough, unless a hand or a move needs more.
            let smooth = stage.scene.steering || CACurrentMediaTime() - touched < 0.5
            let rate = smooth ? 60 : 30
            if view.preferredFramesPerSecond != rate { view.preferredFramesPerSecond = rate }
            renderer.draw(stage.scene, in: view)
        }

        fileprivate func camera(_ edit: (inout BayCamera) -> Void) {
            touched = CACurrentMediaTime()
            stage.change {
                $0.grab()
                edit(&$0.camera)
            }
        }

        fileprivate func pick(_ p: CGPoint) {
            onPick(stage.scene.boat(x: p.x, y: p.y))
        }
    }
}

#if os(iOS)
private typealias BayMetalView = MTKView

extension BayCanvas: UIViewRepresentable {
    func makeUIView(context: Context) -> MTKView { make(context.coordinator) }
    func updateUIView(_ view: MTKView, context: Context) { update(view, context.coordinator) }
}

/// Fingers: one pans, a pinch zooms, a twist turns the table and two up or down tilt it.
extension BayCanvas.Coordinator: UIGestureRecognizerDelegate {
    func listen(to view: MTKView) {
        let pan = UIPanGestureRecognizer(target: self, action: #selector(pan(_:)))
        pan.maximumNumberOfTouches = 1
        pan.allowedScrollTypesMask = .all
        let tilt = UIPanGestureRecognizer(target: self, action: #selector(tilt(_:)))
        tilt.minimumNumberOfTouches = 2
        tilt.maximumNumberOfTouches = 2
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinch(_:)))
        let twist = UIRotationGestureRecognizer(target: self, action: #selector(twist(_:)))
        pinch.delegate = self
        twist.delegate = self
        self.pinch = pinch
        self.twist = twist
        let tap = UITapGestureRecognizer(target: self, action: #selector(tap(_:)))
        for g in [pan, tilt, pinch, twist, tap] { view.addGestureRecognizer(g) }
    }

    /// Pinching and twisting go together; tilting and panning are gestures of their own.
    func gestureRecognizer(_ a: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith b: UIGestureRecognizer) -> Bool {
        (a === pinch && b === twist) || (a === twist && b === pinch)
    }

    @objc private func pan(_ g: UIPanGestureRecognizer) {
        let d = g.translation(in: g.view)
        g.setTranslation(.zero, in: g.view)
        camera { $0.pan(dx: d.x, dy: d.y) }
    }

    @objc private func tilt(_ g: UIPanGestureRecognizer) {
        let d = g.translation(in: g.view)
        g.setTranslation(.zero, in: g.view)
        camera { $0.tilt(by: -d.y * 0.006) }
    }

    /// Zooms at the fingers and moves the table with them.
    @objc private func pinch(_ g: UIPinchGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = g.scale
        g.scale = 1
        // With a finger down or up, the middle jumps: start again from there.
        let from = g.state == .changed && g.numberOfTouches == pinching.touches ? pinching.at : p
        pinching = (p, g.numberOfTouches)
        camera {
            $0.pan(dx: p.x - from.x, dy: p.y - from.y)
            $0.zoom(by: by, x: p.x, y: p.y)
        }
    }

    @objc private func twist(_ g: UIRotationGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = g.rotation
        g.rotation = 0
        camera { $0.turn(by: by, x: p.x, y: p.y) }
    }

    @objc private func tap(_ g: UITapGestureRecognizer) {
        pick(g.location(in: g.view))
    }
}
#else
/// Measured from the top left, as the scene is, and it hands on the wheel and the trackpad's scroll.
private final class BayMetalView: MTKView {
    var onScroll: (@MainActor (NSEvent, CGPoint) -> Void)?
    override var isFlipped: Bool { true }
    override func scrollWheel(with event: NSEvent) { onScroll?(event, convert(event.locationInWindow, from: nil)) }
}

extension BayCanvas: NSViewRepresentable {
    func makeNSView(context: Context) -> MTKView { make(context.coordinator) }
    func updateNSView(_ view: MTKView, context: Context) { update(view, context.coordinator) }
}

/// The mouse and the trackpad: a drag or a two-finger scroll pans, a pinch or the wheel zooms, a
/// twist turns the table, and a drag with the right button or Shift turns and tilts it.
extension BayCanvas.Coordinator {
    fileprivate func listen(to view: MTKView) {
        let pan = NSPanGestureRecognizer(target: self, action: #selector(pan(_:)))
        let orbit = NSPanGestureRecognizer(target: self, action: #selector(orbit(_:)))
        orbit.buttonMask = 0x2
        let pinch = NSMagnificationGestureRecognizer(target: self, action: #selector(pinch(_:)))
        let twist = NSRotationGestureRecognizer(target: self, action: #selector(twist(_:)))
        let click = NSClickGestureRecognizer(target: self, action: #selector(click(_:)))
        for g in [pan, orbit, pinch, twist, click] { view.addGestureRecognizer(g) }
    }

    fileprivate func scroll(_ event: NSEvent, in p: CGPoint) {
        if event.hasPreciseScrollingDeltas {
            camera { $0.pan(dx: event.scrollingDeltaX, dy: event.scrollingDeltaY) }
        } else {
            camera { $0.zoom(by: pow(1.15, event.scrollingDeltaY), x: p.x, y: p.y) }
        }
    }

    @objc private func pan(_ g: NSPanGestureRecognizer) {
        if NSEvent.modifierFlags.contains(.shift) { return orbit(g) }
        let d = moved(g)
        camera { $0.pan(dx: d.x, dy: d.y) }
    }

    @objc private func orbit(_ g: NSPanGestureRecognizer) {
        let d = moved(g)
        camera {
            $0.turn(by: -d.x * 0.006, x: $0.centerX, y: $0.centerY)
            $0.tilt(by: -d.y * 0.006)
        }
    }

    private func moved(_ g: NSPanGestureRecognizer) -> CGPoint {
        let d = g.translation(in: g.view)
        g.setTranslation(.zero, in: g.view)
        return d
    }

    @objc private func pinch(_ g: NSMagnificationGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = 1 + g.magnification
        g.magnification = 0
        camera { $0.zoom(by: by, x: p.x, y: p.y) }
    }

    /// AppKit counts a turn to the left as positive.
    @objc private func twist(_ g: NSRotationGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = -g.rotation
        g.rotation = 0
        camera { $0.turn(by: by, x: p.x, y: p.y) }
    }

    @objc private func click(_ g: NSClickGestureRecognizer) { pick(g.location(in: g.view)) }
}
#endif
