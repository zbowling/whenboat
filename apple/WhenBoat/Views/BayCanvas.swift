import QuartzCore
import SwiftUI
import WhenBoatKit

/// The map's Metal layer and its gestures. It draws when the scene changes, and
/// every frame only while a boat glides or the camera moves.
/// Rules: docs/design/studies/bay/README.md.
@MainActor struct BayCanvas {
    let stage: BayStage
    /// Passed, like the light, so that a change to it updates the view.
    let scene: BayScene
    let light: MapLight
    let renderer: BayRenderer
    /// The time, which sets the light.
    let now: () -> Date
    let onTap: (CGPoint) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(stage, renderer, now, onTap) }

    fileprivate func make(_ coordinator: Coordinator) -> BayLayerView {
        let view = BayLayerView(frame: .zero)
        view.onDraw = { @MainActor [weak coordinator] in coordinator?.draw(in: $0) ?? true }
        #if os(iOS)
        view.onLeave = { @MainActor [renderer] in renderer.finish() }
        #else
        view.onScroll = { @MainActor [weak coordinator] in coordinator?.scroll($0, in: $1) }
        #endif
        renderer.layer = view.metal
        renderer.onArrival = { [weak view] in view?.redraw() }
        coordinator.listen(to: view)
        return view
    }

    fileprivate func update(_ view: BayLayerView, _ coordinator: Coordinator) {
        coordinator.onTap = onTap
        view.redraw()
    }

    @MainActor final class Coordinator: NSObject {
        private let stage: BayStage
        private let renderer: BayRenderer
        private let now: () -> Date
        /// Seconds the water has been moving, and when it was last drawn. It moves only while the map does anyway.
        private var ripple = (seconds: 0.0, at: 0.0)
        var onTap: (CGPoint) -> Void
        #if os(iOS)
        fileprivate var pinch: UIPinchGestureRecognizer?
        fileprivate var twist: UIRotationGestureRecognizer?
        fileprivate var pinching = (at: CGPoint.zero, touches: 0)
        #endif
        /// When a finger last moved the map.
        private var touched = 0.0

        init(_ stage: BayStage, _ renderer: BayRenderer, _ now: @escaping () -> Date, _ onTap: @escaping (CGPoint) -> Void) {
            self.stage = stage
            self.renderer = renderer
            self.now = now
            self.onTap = onTap
        }

        /// Draws a frame, and returns whether the map is at rest: no more are needed until it changes.
        fileprivate func draw(in view: BayLayerView) -> Bool {
            let at = CACurrentMediaTime()
            if stage.scene.moving {
                stage.tick()
                ripple.seconds += min(0.1, at - ripple.at)
            }
            ripple.at = at
            // A glide between reports is slow: 30 frames a second are enough, unless a hand or a move needs more.
            view.rate = stage.scene.steering || at - touched < 0.5 ? 60 : 30
            let drawn = renderer.draw(stage.scene, at: now(), picked: stage.light, ripple: ripple.seconds, density: view.density)
            return drawn && !stage.scene.moving
        }

        /// The view has gone; another may have taken the renderer since.
        fileprivate func leave(_ view: BayLayerView) {
            view.stop()
            if renderer.layer === view.metal { renderer.layer = nil }
        }

        /// A hand on the map.
        fileprivate func hand(_ edit: (inout BayScene) -> Void) {
            touched = CACurrentMediaTime()
            stage.change(edit)
        }

        fileprivate func pick(_ p: CGPoint) {
            onTap(p)
        }
    }
}

#if os(iOS)
/// A view that is a Metal layer, drawn in step with the display.
final class BayLayerView: UIView {
    override static var layerClass: AnyClass { CAMetalLayer.self }
    /// Draws a frame and returns whether that was the last one needed.
    fileprivate var onDraw: ((BayLayerView) -> Bool)?
    /// Finishes the frames under way: iOS can refuse GPU work from an app that is off screen.
    fileprivate var onLeave: (() -> Void)?
    private var link: CADisplayLink?
    /// The app is off screen, and nothing is drawn until it is back.
    private var away = false

    var metal: CAMetalLayer? { layer as? CAMetalLayer }
    /// Pixels a point.
    var density: Double { contentScaleFactor }

    var rate: Float = 60 {
        didSet {
            guard rate != oldValue else { return }
            link?.preferredFrameRateRange = CAFrameRateRange(minimum: min(rate, 30), maximum: rate, preferred: rate)
        }
    }

    fileprivate func redraw() { link?.isPaused = away }

    @objc private func left() {
        away = true
        link?.isPaused = true
        onLeave?()
    }

    @objc private func back() {
        away = false
        redraw()
    }

    fileprivate func stop() {
        link?.invalidate()
        link = nil
        for name in [UIScene.didEnterBackgroundNotification, UIScene.willEnterForegroundNotification] {
            NotificationCenter.default.removeObserver(self, name: name, object: nil)
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        metal?.isOpaque = true
        metal?.drawableSize = CGSize(width: bounds.width * density, height: bounds.height * density)
        redraw()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        stop()
        guard let window else { return }
        contentScaleFactor = window.screen.scale
        let scene = window.windowScene
        away = scene?.activationState == .background
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(left), name: UIScene.didEnterBackgroundNotification, object: scene)
        center.addObserver(self, selector: #selector(back), name: UIScene.willEnterForegroundNotification, object: scene)
        setNeedsLayout()
        let link = CADisplayLink(target: self, selector: #selector(step))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: min(rate, 30), maximum: rate, preferred: rate)
        link.add(to: .main, forMode: .common)
        link.isPaused = away
        self.link = link
    }

    @objc private func step() {
        if onDraw?(self) ?? true { link?.isPaused = true }
    }
}

extension BayCanvas: UIViewRepresentable {
    func makeUIView(context: Context) -> BayLayerView { make(context.coordinator) }
    func updateUIView(_ view: BayLayerView, context: Context) { update(view, context.coordinator) }
    static func dismantleUIView(_ view: BayLayerView, coordinator: Coordinator) { coordinator.leave(view) }
}

/// Fingers: one pans, a pinch zooms, a twist turns the table and two up or down tilt it. With the view kept on
/// a boat, one finger turns and tilts the table around it.
extension BayCanvas.Coordinator: UIGestureRecognizerDelegate {
    func listen(to view: BayLayerView) {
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
        let p = g.location(in: g.view)
        g.setTranslation(.zero, in: g.view)
        hand { $0.drag(dx: d.x, dy: d.y, x: p.x, y: p.y) }
    }

    @objc private func tilt(_ g: UIPanGestureRecognizer) {
        let d = g.translation(in: g.view)
        g.setTranslation(.zero, in: g.view)
        hand { $0.tilt(by: -d.y * BayScene.orbitStep) }
    }

    /// Zooms at the fingers and moves the table with them.
    @objc private func pinch(_ g: UIPinchGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = g.scale
        g.scale = 1
        // With a finger down or up, the middle jumps: start again from there.
        let from = g.state == .changed && g.numberOfTouches == pinching.touches ? pinching.at : p
        pinching = (p, g.numberOfTouches)
        hand { $0.zoom(by: by, x: p.x, y: p.y, moved: (dx: p.x - from.x, dy: p.y - from.y)) }
    }

    @objc private func twist(_ g: UIRotationGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = g.rotation
        g.rotation = 0
        hand { $0.turn(by: by, x: p.x, y: p.y) }
    }

    @objc private func tap(_ g: UITapGestureRecognizer) {
        pick(g.location(in: g.view))
    }
}
#else
/// A view with a Metal layer, drawn in step with the display. It is measured from the top left, as the
/// scene is, and hands on the wheel and the trackpad's scroll.
final class BayLayerView: NSView {
    /// Draws a frame and returns whether that was the last one needed.
    fileprivate var onDraw: ((BayLayerView) -> Bool)?
    fileprivate var onScroll: (@MainActor (NSEvent, CGPoint) -> Void)?
    private var link: CADisplayLink?

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
    }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    override var isFlipped: Bool { true }
    override func scrollWheel(with event: NSEvent) { onScroll?(event, convert(event.locationInWindow, from: nil)) }

    override func makeBackingLayer() -> CALayer {
        let layer = CAMetalLayer()
        layer.isOpaque = true
        layer.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        return layer
    }

    var metal: CAMetalLayer? { layer as? CAMetalLayer }
    /// Pixels a point.
    var density: Double { Double(window?.backingScaleFactor ?? 2) }

    var rate: Float = 60 {
        didSet {
            guard rate != oldValue else { return }
            link?.preferredFrameRateRange = CAFrameRateRange(minimum: min(rate, 30), maximum: rate, preferred: rate)
        }
    }

    fileprivate func redraw() { link?.isPaused = false }

    fileprivate func stop() {
        link?.invalidate()
        link = nil
    }

    private func fit() {
        metal?.contentsScale = CGFloat(density)
        metal?.drawableSize = CGSize(width: bounds.width * density, height: bounds.height * density)
        redraw()
    }

    override func setFrameSize(_ size: NSSize) {
        super.setFrameSize(size)
        fit()
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        fit()
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        stop()
        guard window != nil else { return }
        let link = displayLink(target: self, selector: #selector(step))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: min(rate, 30), maximum: rate, preferred: rate)
        link.add(to: .main, forMode: .common)
        self.link = link
        fit()
    }

    @objc private func step() {
        if onDraw?(self) ?? true { link?.isPaused = true }
    }
}

extension BayCanvas: NSViewRepresentable {
    func makeNSView(context: Context) -> BayLayerView { make(context.coordinator) }
    func updateNSView(_ view: BayLayerView, context: Context) { update(view, context.coordinator) }
    static func dismantleNSView(_ view: BayLayerView, coordinator: Coordinator) { coordinator.leave(view) }
}

/// The mouse and the trackpad: a drag or a two-finger scroll pans, a pinch or the wheel zooms, a
/// twist turns the table, and a drag with the right button or Shift turns and tilts it. With the view
/// kept on a boat, a plain drag or scroll turns and tilts it too.
extension BayCanvas.Coordinator {
    fileprivate func listen(to view: BayLayerView) {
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
            hand { $0.drag(dx: event.scrollingDeltaX, dy: event.scrollingDeltaY, x: p.x, y: p.y) }
        } else {
            hand { $0.zoom(by: pow(1.15, event.scrollingDeltaY), x: p.x, y: p.y) }
        }
    }

    @objc private func pan(_ g: NSPanGestureRecognizer) {
        if NSEvent.modifierFlags.contains(.shift) { return orbit(g) }
        let d = moved(g)
        let p = g.location(in: g.view)
        hand { $0.drag(dx: d.x, dy: d.y, x: p.x, y: p.y) }
    }

    @objc private func orbit(_ g: NSPanGestureRecognizer) {
        let d = moved(g)
        hand { $0.orbit(dx: d.x, dy: d.y) }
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
        hand { $0.zoom(by: by, x: p.x, y: p.y) }
    }

    /// AppKit counts a turn to the left as positive.
    @objc private func twist(_ g: NSRotationGestureRecognizer) {
        let p = g.location(in: g.view)
        let by = -g.rotation
        g.rotation = 0
        hand { $0.turn(by: by, x: p.x, y: p.y) }
    }

    @objc private func click(_ g: NSClickGestureRecognizer) { pick(g.location(in: g.view)) }
}
#endif
