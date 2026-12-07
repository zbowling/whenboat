import CoreText
import Foundation
import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#endif

// The answer panel's foot as a track (DRAFT spec,
// docs/design/studies/motion/spec-draft.md): the wave, the leave-by buoy, the
// boats the engine lists, the plank pier to shore drawn over them, and the
// always-reserved boarding label lane. One `TimelineView` around a `Canvas`,
// paused whenever nothing moves, at most 15 fps for the ambient and 60 fps
// while a step, sail-off or fade runs. The whole foot is hidden from
// assistive tech: the panel speaks `track.panelSpoken`, and the track never
// carries progress semantics. Widgets, the Live Activity, the watch, Siri and
// the menu-bar label keep the static `WaveFoot`.

/// What the panel's track draws: the engine's `Track`, the injected instant it
/// was computed at, and until when the shown answer is valid.
public struct TrackFootInput: Hashable, Sendable {
    public var track: Track
    /// The injected clock's instant the track (and the answer) was computed at.
    public var now: Date
    /// The earlier of the answer's `nextTextChange` and `track.nextChange`:
    /// past `validUntil + 2 s` without a new track, the ambient settles.
    public var validUntil: Date?
    /// The pair on screen: a change cross-fades the boats instead of moving them.
    public var routeKey: String
    public var variant: TrackVariant

    public init(track: Track, now: Date, validUntil: Date?, routeKey: String, variant: TrackVariant) {
        self.track = track
        self.now = now
        self.validUntil = validUntil
        self.routeKey = routeKey
        self.variant = variant
    }
}

/// What the screen around the foot knows about motion.
public struct TrackMotionContext: Hashable, Sendable {
    /// The rider's Wave motion switch (Settings → Display), on by default.
    public var waveMotion: Bool
    /// The surface shows the foot: the scene active, or the Mac window or menu-bar popover on screen, and no sheet over it.
    public var visible: Bool
    /// Debug screenshots (`-WBTrackStill YES`): the ambient at phase 0 and no entrances.
    public var still: Bool

    public init(waveMotion: Bool = true, visible: Bool = true, still: Bool = false) {
        self.waveMotion = waveMotion
        self.visible = visible
        self.still = still
    }
}

public extension EnvironmentValues {
    /// The foot's motion context, set by the screen that shows the answer panel.
    @Entry var trackMotion = TrackMotionContext()
    /// The injected clock: the foot checks with it whether the shown answer is still valid.
    @Entry var wbClock: WBClock = .system
}

public extension WBVariant {
    /// How the track draws for this product (the later-sailing mark is Woodstock's).
    var track: TrackVariant { self == .woodstock ? .woodstock : .whenboat }
}

/// Low Power Mode and the thermal state, observed (spec §7: either stops the ambient).
@MainActor
@Observable
final class MotionSignals {
    static let shared = MotionSignals()

    private(set) var lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
    private(set) var hot = MotionSignals.isHot
    @ObservationIgnored private var observers: [any NSObjectProtocol] = []

    private static var isHot: Bool {
        ProcessInfo.processInfo.thermalState == .serious || ProcessInfo.processInfo.thermalState == .critical
    }

    private init() {
        let center = NotificationCenter.default
        for name in [Notification.Name.NSProcessInfoPowerStateDidChange, ProcessInfo.thermalStateDidChangeNotification] {
            observers.append(
                center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.read() }
                })
        }
    }

    private func read() {
        let low = ProcessInfo.processInfo.isLowPowerModeEnabled
        if low != lowPower { lowPower = low }
        if Self.isHot != hot { hot = Self.isHot }
    }
}

/// The answer panel's foot: the track, with the label lane under the wave.
public struct TrackFoot: View {
    let input: TrackFootInput

    public init(_ input: TrackFootInput) { self.input = input }

    public var body: some View {
        TrackFootBody(input: input)
            // The label scales with Caption 1, capped at AX2 (as the route is).
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
            // Decorative: the panel's label says it all, and the track is never a progress bar.
            .accessibilityHidden(true)
    }

    /// The first track in the process that counts down draws the wave on
    /// (spec §8): later ones (a new layout, the Mac's other surface) don't
    /// replay it. A first frame in `rest` (loading, expired) doesn't spend it.
    @MainActor static var launched = false
}

struct TrackFootBody: View {
    let input: TrackFootInput
    @Environment(\.trackMotion) private var motion
    @Environment(\.wbClock) private var clock
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityPlayAnimatedImages) private var playAnimatedImages
    @Environment(\.displayScale) private var displayScale
    @ScaledMetric(relativeTo: .caption) private var labelSize: CGFloat = 12
    @ScaledMetric(relativeTo: .caption) private var labelLine: CGFloat = 15
    @State private var scene = TrackScene()
    @State private var ambient = AmbientWave()
    @State private var width: CGFloat = 0
    /// The foot itself on screen (it can scroll away while the panel's top stays).
    @State private var onScreen = true
    /// A transition runs until then (60 fps).
    @State private var busyUntil: Date?
    /// The ambient settles until then (15 fps).
    @State private var settleUntil: Date?
    /// Frames are never drawn before this: the end of the last transition.
    @State private var settledAt = Date.distantPast
    /// Bumped when `validUntil + 2 s` passes, so the body asks the clock again.
    @State private var validityChecks = 0
    /// 0 until the first track is applied; a cold launch fades it in with the boats.
    @State private var labelOpacity = 0.0
    @State private var signals = MotionSignals.shared

    /// Drawing room above the wave box: a boat on a crest, bobbing, reaches about 19 pt above it.
    static let above: CGFloat = 26

    /// The foot draws the track: the answer counts down, the panel is wide
    /// enough, and the shown answer is still current. Once it isn't (a
    /// stalled timer), the foot rests: no boat stays at the pier under
    /// `likely boarding` beside a stale number.
    private var isTrack: Bool { input.track.mode == .countdown && width >= TrackConstants.minWidth && current }

    /// The shown answer is still valid on the injected clock (a fixed clock never lapses).
    private var current: Bool {
        _ = validityChecks
        guard let valid = input.validUntil else { return true }
        return clock.now() < valid.addingTimeInterval(2)
    }

    private var conditions: AmbientConditions {
        AmbientConditions(
            countdown: isTrack, current: current, visible: motion.visible && onScreen, lowPower: signals.lowPower, hot: signals.hot,
            reduceMotion: reduceMotion, playAnimatedImages: playAnimatedImages, waveMotion: motion.waveMotion, frozen: motion.still)
    }

    private var style: TrackMotionStyle {
        if motion.still { return .snap }
        return reduceMotion ? .reduced(crossFade: Self.prefersCrossFade) : .full
    }

    @MainActor private static var prefersCrossFade: Bool {
        #if canImport(UIKit) && !os(watchOS)
        UIAccessibility.prefersCrossFadeTransitions
        #else
        false
        #endif
    }

    private struct ApplyKey: Equatable {
        var input: TrackFootInput
        var width: CGFloat
        var current: Bool
        /// Reduce Motion (or Prefer Cross-Fade Transitions) changing re-applies the
        /// track, which ends a step, sail-off or fade in flight (`TrackScene.finish`).
        var style: TrackMotionStyle
    }

    var body: some View {
        // One line until the width is known, so the first layout doesn't jump.
        let lines = width > 0 ? TrackLane.lines(width: width) { TrackText.width($0, size: labelSize) } : 1
        let height = TrackLane.height(lines: lines, lineHeight: labelLine)
        let fast = busyUntil != nil
        let moving = ambient.isRunning || settleUntil != nil
        Color.clear
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .overlay(alignment: .top) {
                TimelineView(.animation(minimumInterval: fast ? 1.0 / 60 : 1.0 / 15, paused: !(fast || moving))) { context in
                    TrackDrawing(
                        frame: scene.frame(at: max(context.date, settledAt), ambient: ambient, pixel: 1 / max(1, displayScale)),
                        above: Self.above)
                }
                .frame(height: height + Self.above)
                .offset(y: -Self.above)
            }
            .overlay(alignment: .topTrailing) { label }
            .onGeometryChange(for: CGFloat.self) {
                $0.size.width
            } action: {
                width = $0
            }
            .onChange(of: ApplyKey(input: input, width: width, current: current, style: style), initial: true) { apply() }
            .onChange(of: conditions.mode, initial: true) { _, mode in sync(mode) }
            .onScrollVisibilityChange(threshold: 0.01) { onScreen = $0 }
            .task(id: busyUntil) {
                guard let end = busyUntil else { return }
                await sleep(until: end)
                guard !Task.isCancelled else { return }
                settledAt = end
                busyUntil = nil
            }
            .task(id: settleUntil) {
                guard let end = settleUntil else { return }
                await sleep(until: end)
                guard !Task.isCancelled else { return }
                settledAt = max(settledAt, end)
                settleUntil = nil
            }
            .task(id: input.validUntil) {
                // No polling: one check, just after the answer should have been replaced.
                guard let valid = input.validUntil else { return }
                let wait = valid.addingTimeInterval(2).timeIntervalSince(clock.now())
                if wait > 0 { try? await Task.sleep(for: .seconds(wait + 0.05)) }
                guard !Task.isCancelled else { return }
                validityChecks += 1
            }
    }

    private func sleep(until end: Date) async {
        let wait = end.timeIntervalSince(FrameClock.now())
        if wait > 0 { try? await Task.sleep(for: .seconds(wait + 0.02)) }
    }

    private func apply() {
        guard width > 0 else { return }
        let t = FrameClock.now()
        let launch = !TrackFoot.launched && !motion.still
        scene.apply(input, width: width, style: style, launch: launch, stale: !current, at: t)
        // The entrance is spent by the first track that counts down, never by a foot at rest
        // (`Getting the timetable…`, `Timetable expired`): the draw-on waits for the data.
        if scene.isTrack { TrackFoot.launched = true }
        busyUntil = scene.busyUntil(after: t)
        if labelOpacity < 1, scene.isTrack {
            // On a cold launch the label is part of the staged entrance: it fades in with the
            // boats and the markers (400 ms from 300 ms), never ahead of the boat it names.
            // (At rest there is no label, so its opacity waits at 0 for the first track.)
            let staged = launch && style == .full
            withAnimation(staged ? .easeOut(duration: 0.4).delay(0.3) : nil) { labelOpacity = 1 }
        }
    }

    private func sync(_ mode: AmbientMode) {
        let t = FrameClock.now()
        switch mode {
        case .off:
            ambient.reset()
            settleUntil = nil
        case .run:
            ambient.run(true, at: t)
            settleUntil = nil
        case .still:
            ambient.run(false, at: t)
            settleUntil = ambient.settleEnd(at: t)
        }
    }

    // MARK: The boarding label

    private var labelKey: String? {
        guard isTrack, let b = input.track.boarding else { return nil }
        return "\(input.routeKey)|\(b.sailingId)"
    }

    private var labelTransition: AnyTransition {
        switch style {
        case .full:
            .asymmetric(
                insertion: .opacity.combined(with: .offset(y: 3)).animation(.easeOut(duration: 0.3)),
                removal: .opacity.animation(.easeIn(duration: 0.2)))
        case .reduced(crossFade: true): .opacity.animation(.easeInOut(duration: 0.2))
        default: .identity
        }
    }

    private var label: some View {
        TrackLabel(
            text: labelKey == nil ? nil : input.track.boarding?.label, key: labelKey, width: width, size: labelSize, line: labelLine,
            transition: labelTransition
        )
        .animation(style == .full ? .easeOut(duration: 0.3) : nil, value: labelKey)
        .opacity(labelOpacity)
    }
}

/// `5:20 likely boarding` at the berth, under the wave, trailing-aligned to
/// the docked boat's bow; it wraps rather than truncate. The lane is reserved
/// whether or not it shows.
struct TrackLabel: View {
    let text: String?
    let key: String?
    /// The foot's width, and the label's font size and line height (Caption 1's, scaled).
    let width: CGFloat
    let size: CGFloat
    let line: CGFloat
    var transition: AnyTransition = .identity

    var body: some View {
        let bow = width - TrackConstants.dockInset + 19
        ZStack(alignment: .topTrailing) {
            if let text {
                Text(text)
                    .font(.helvetica(fixed: size, .medium).monospacedDigit())
                    .foregroundStyle(WB.ink2)
                    .multilineTextAlignment(.trailing)
                    .lineSpacing(max(0, line - size * 1.2))
                    .fixedSize(horizontal: false, vertical: true)
                    .id(key)
                    .transition(transition)
            }
        }
        .frame(width: max(0, bow - TrackLane.inset), alignment: .topTrailing)
        .padding(.trailing, max(0, width - bow))
        .padding(.top, TrackLane.labelTop)
    }
}

/// One still frame of the foot as `TrackFootBody` lays it out: the drawing,
/// the reserved lane and the label, at a given width and label metrics. For
/// render tests (a 288 pt panel at AX2 has no simulator to run on).
struct TrackFootStill: View {
    let frame: TrackFrame
    let label: String?
    /// Caption 1 at the text size to show: 12 / 15 by default, 22 / 27.5 at AX2 (the cap).
    var size: CGFloat = 12
    var line: CGFloat = 15

    var lines: Int { TrackLane.lines(width: frame.width) { TrackText.width($0, size: size) } }
    var height: CGFloat { TrackLane.height(lines: lines, lineHeight: line) }

    var body: some View {
        Color.clear
            .frame(width: frame.width, height: height)
            .overlay(alignment: .top) {
                TrackDrawing(frame: frame, above: TrackFootBody.above)
                    .frame(height: height + TrackFootBody.above)
                    .offset(y: -TrackFootBody.above)
            }
            .overlay(alignment: .topTrailing) { TrackLabel(text: label, key: label, width: frame.width, size: size, line: line) }
    }
}

/// Text measurement for the lane (Helvetica Neue Medium, the label's face).
enum TrackText {
    static func width(_ s: String, size: CGFloat) -> Double {
        let font = CTFontCreateWithName("HelveticaNeue-Medium" as CFString, size, nil)
        let text = NSAttributedString(string: s, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font])
        return CTLineGetTypographicBounds(CTLineCreateWithAttributedString(text), nil, nil, nil)
    }
}

/// One frame of the track, drawn back to front in `TrackScene.drawOrder`: the
/// wave up to the berth, the lamp buoy, the boats, the plank pier, then the
/// wave again from the berth on, so it runs over the pilings' feet.
struct TrackDrawing: View {
    let frame: TrackFrame
    /// Room above the wave box (its top is this far down the canvas).
    let above: CGFloat
    @Environment(\.colorSchemeContrast) private var contrast

    /// The mark's parts in its 40 × 20 box, parsed once.
    static let box = CGRect(x: 0, y: 0, width: 40, height: 20)
    static let hull = MarkShape(part: .boat).path(in: box)
    static let funnel = MarkShape(part: .funnel).path(in: box)
    static let dash = MarkShape(part: .dash).path(in: box)
    static let edge = MarkOutline().path(in: box)
    /// Woodstock's later-sailing mark (spec §2.4, owner feedback 2026-12-06:
    /// a hull alone read as a half-drawn boat): the whole mark again at 70 %
    /// (28 × 14 pt) about its waterline, an `ink2` outline with no fill, so
    /// it reads as "the next one coming". Its windows are left out: at this
    /// size they would close up under the stroke.
    static let laterScale = TrackScene.laterScale
    /// Its outline: a little lighter than a full-size outline (1.5), so the small shape stays open.
    static let laterStroke = 1.25
    /// The mark's whole silhouette, windows not cut out: the hull's outer
    /// contour (its first subpath; the windows are the ones after it) and the funnel.
    static let silhouette: Path = {
        let contour = MarkPaths.boat.components(separatedBy: " M").first ?? MarkPaths.boat
        return MarkShape.path(of: [contour, MarkPaths.funnel], in: box)
    }()
    static let laterMark: Path = {
        var p = silhouette
        // (20, 19) is the mark's pivot on its waterline: the small mark sits on the same water.
        let t = CGAffineTransform(translationX: 20, y: 19).scaledBy(x: laterScale, y: laterScale).translatedBy(x: -20, y: -19)
        p = p.applying(t)
        return p
    }()

    var body: some View {
        let frame = frame
        let above = above
        // Under Increase Contrast the wave is drawn at 100 % (`sea` is `blue` in WhenBoat).
        let wave = contrast == .increased ? WB.sea : WB.wave
        Canvas { gc, _ in
            gc.translateBy(x: 0, y: above)
            // The wave is drawn in two parts that meet at the bow (on a whole point, so no seam shows).
            let split = frame.pierOpacity > 0.001 ? frame.bow.rounded() : nil
            // The glyph board's order (spec §3.2), the same on Android: the buoy is behind
            // the boats, so a boat past your leave time passes in front of it. (The boat
            // the number is for stops with its bow at the buoy and never overlaps it.)
            for layer in TrackScene.drawOrder {
                switch layer {
                case .wave: Self.drawWave(&gc, frame: frame, color: wave, above: above, to: split)
                case .buoy: for b in frame.buoys where b.opacity > 0.001 { Self.drawBuoy(&gc, b) }
                case .boats: for b in frame.boats where b.opacity > 0.001 { Self.drawBoat(&gc, b) }
                case .pier: Self.drawPier(&gc, frame: frame)
                case .waveOverPilings:
                    if let split { Self.drawWave(&gc, frame: frame, color: wave, above: above, from: split) }
                }
            }
        }
        .flipsForRightToLeftLayoutDirection(true)
    }

    static func wavePath(width: Double, phase: Double) -> Path {
        let sx = width / TrackWave.boxWidth
        func pt(_ u: Double, _ y: Double) -> CGPoint { CGPoint(x: (u + phase) * sx, y: y) }
        var p = Path()
        p.move(to: pt(-200, 22))
        var u = -200.0
        while u < 600 {
            p.addCurve(to: pt(u + 100, 14), control1: pt(u + 40, 22), control2: pt(u + 60, 14))
            p.addCurve(to: pt(u + 200, 22), control1: pt(u + 140, 14), control2: pt(u + 160, 22))
            u += 200
        }
        return p
    }

    /// The wave, whole, or only its part before `to` or from `from` on (the
    /// dock sits between the two parts, so the water runs over the pilings).
    static func drawWave(
        _ gc: inout GraphicsContext, frame: TrackFrame, color: Color, above: CGFloat, from: Double? = nil, to: Double? = nil
    ) {
        guard frame.reveal > 0.001 else { return }
        var g = gc
        // The cold launch's draw-on, left to right.
        let shown = frame.reveal < 1 ? frame.width * frame.reveal : frame.width + 4
        let lo = from ?? -4
        let hi = min(to ?? shown, shown)
        guard hi > lo else { return }
        if from != nil || to != nil || frame.reveal < 1 {
            g.clip(to: Path(CGRect(x: lo, y: -above, width: hi - lo, height: above + 40)))
        }
        g.stroke(
            wavePath(width: frame.width, phase: frame.phase), with: .color(color),
            style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
    }

    // MARK: The leave-by buoy (owner decision 2026-12-06: Buoy 1, "Lamp buoy")

    /// The lamp buoy's three shapes. (0, 0) is the wave line at the buoy's x and
    /// y grows down: 11 wide, 15.8 above the wave, 2.4 below. The band is a
    /// real 1.8 pt gap between the lower and the upper tower.
    static let buoy: Path = {
        var p = Path()
        // The float and the lower tower: M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z
        p.move(to: CGPoint(x: -5.5, y: -3.6))
        p.addLine(to: CGPoint(x: -3.6, y: -3.6))
        p.addLine(to: CGPoint(x: -2.6, y: -7.4))
        p.addLine(to: CGPoint(x: 2.6, y: -7.4))
        p.addLine(to: CGPoint(x: 3.6, y: -3.6))
        p.addLine(to: CGPoint(x: 5.5, y: -3.6))
        p.addLine(to: CGPoint(x: 5.5, y: -1.6))
        p.addQuadCurve(to: CGPoint(x: 1.5, y: 2.4), control: CGPoint(x: 5.5, y: 2.4))
        p.addLine(to: CGPoint(x: -1.5, y: 2.4))
        p.addQuadCurve(to: CGPoint(x: -5.5, y: -1.6), control: CGPoint(x: -5.5, y: 2.4))
        p.closeSubpath()
        // The upper tower: M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z
        p.move(to: CGPoint(x: -2.13, y: -9.2))
        p.addLine(to: CGPoint(x: -1.4, y: -12))
        p.addLine(to: CGPoint(x: 1.4, y: -12))
        p.addLine(to: CGPoint(x: 2.13, y: -9.2))
        p.closeSubpath()
        // The lamp ball: a circle, center (0, −13.8), radius 2.
        p.addEllipse(in: CGRect(x: -2, y: -15.8, width: 4, height: 4))
        return p
    }()
    /// The buoy leans this many degrees clockwise about its waterline.
    static let buoyTilt = 6.0

    /// Solid `ink` over a 1 pt `panel` halo (a 2 pt round-joined stroke).
    static func drawBuoy(_ gc: inout GraphicsContext, _ b: TrackFrame.Buoy) {
        var g = gc
        g.opacity = b.opacity
        g.drawLayer { l in
            l.translateBy(x: b.x, y: b.y)
            l.rotate(by: .degrees(buoyTilt))
            l.stroke(buoy, with: .color(WB.panel), style: StrokeStyle(lineWidth: 2, lineJoin: .round))
            l.fill(buoy, with: .color(WB.ink))
        }
    }

    static func drawBoat(_ gc: inout GraphicsContext, _ b: TrackFrame.Boat) {
        var g = gc
        g.opacity = b.opacity
        g.drawLayer { l in
            l.translateBy(x: b.x - 20, y: b.top)
            l.translateBy(x: 20, y: 19)
            l.rotate(by: .degrees(b.tilt))
            l.translateBy(x: -20, y: -19)
            let mark = 1 - b.later
            let solid = mark * (1 - b.outline)
            let outline = mark * b.outline
            if solid > 0.001 {
                var s = l
                s.opacity = solid
                s.drawLayer { s in
                    s.fill(hull, with: .color(WB.boat), style: FillStyle(eoFill: true))
                    s.fill(funnel, with: .color(WB.boat))
                    if let edge = WB.boatEdge { s.fill(Self.edge, with: .color(edge)) }
                    s.fill(dash, with: .color(WB.sea))
                }
            }
            if outline > 0.001 {
                var o = l
                o.opacity = outline
                o.drawLayer { o in
                    // `panel` fill, a 1.5 pt `ink2` stroke, no speed dash (spec §2.4, the same on
                    // Android); the stroke is dashed only for a confident `cannot`. The fill is the
                    // whole silhouette, so the buoy behind never shows through a window.
                    let stroke = StrokeStyle(lineWidth: 1.5, lineJoin: .round, dash: b.dashed ? [2.5, 2] : [])
                    o.fill(silhouette, with: .color(WB.panel))
                    o.stroke(hull, with: .color(WB.ink2), style: stroke)
                    o.stroke(funnel, with: .color(WB.ink2), style: stroke)
                    if TrackScene.outlineSpeedDash { o.fill(dash, with: .color(WB.ink2)) }
                }
            }
            if b.later > 0.001 {
                var m = l
                m.opacity = b.later
                m.stroke(laterMark, with: .color(WB.ink2), style: StrokeStyle(lineWidth: laterStroke, lineJoin: .round))
            }
        }
    }

    // MARK: The dock (owner decision 2026-12-06: Dock 1, "Plank pier to shore")

    /// The deck's top: y 5 in the wave box. x is from the docked boat's bow.
    static let deckY = 5.0
    static let pilings = [11.0, 26, 41]

    /// A 3.25 pt deck from `bow + 3` running off the trailing edge to land
    /// (to `bow + 62`, clipped by the panel), one low, fat bollard at the
    /// berth end, and three 2.5 pt pilings from the deck down to 1 pt under
    /// the wave at their x. `ink2`, each stroke over a `panel` halo 1.5 pt
    /// wider. A departing boat fades out before it would pass behind.
    static func drawPier(_ gc: inout GraphicsContext, frame: TrackFrame) {
        guard frame.pierOpacity > 0.001 else { return }
        let bow = frame.bow
        var deck = Path()
        deck.move(to: CGPoint(x: bow + 3, y: deckY))
        deck.addLine(to: CGPoint(x: bow + 62, y: deckY))
        var bollard = Path()
        bollard.move(to: CGPoint(x: bow + 8, y: 2.2))
        bollard.addLine(to: CGPoint(x: bow + 8, y: 3))
        var piles = Path()
        for dx in pilings {
            piles.move(to: CGPoint(x: bow + dx, y: deckY))
            piles.addLine(to: CGPoint(x: bow + dx, y: frame.waveY(bow + dx) + 1))
        }
        // (path, width, round caps): the pilings have butt caps.
        let strokes: [(Path, Double, Bool)] = [(deck, 3.25, true), (bollard, 3.5, true), (piles, 2.5, false)]
        var g = gc
        g.opacity = frame.pierOpacity
        g.drawLayer { l in
            for (color, halo) in [(WB.panel, 1.5), (WB.ink2, 0)] {
                for (path, width, round) in strokes {
                    l.stroke(
                        path, with: .color(color),
                        style: StrokeStyle(lineWidth: width + halo, lineCap: round ? .round : .butt, lineJoin: .round))
                }
            }
        }
    }
}
