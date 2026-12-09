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
    /// Told when the rider taps a boat or the buoy (spec §17.1): the app
    /// answers with its light haptic and, where it may, the quiet splash.
    @Entry var trackTaps: TrackTaps?
    /// The injected clock: the foot checks with it whether the shown answer is still valid.
    @Entry var wbClock: WBClock = .system
}

/// The app's answer to a tap on a boat or the buoy. A reference, so the
/// environment compares it by identity and a new closure never redraws the foot.
@MainActor
public final class TrackTaps {
    public var action: (@MainActor (TrackTapTarget) -> Void)?

    public init(_ action: (@MainActor (TrackTapTarget) -> Void)? = nil) { self.action = action }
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
    let tapReach: CGFloat

    /// `tapReach`: how far above the foot a tap on a boat or the buoy still
    /// counts (the glyphs rise above the wave box). The panel passes its gap
    /// between the words and the wave, so a target never reaches the text or
    /// a button above it.
    public init(_ input: TrackFootInput, tapReach: CGFloat = 0) {
        self.input = input
        self.tapReach = tapReach
    }

    public var body: some View {
        TrackFootBody(input: input, tapReach: min(tapReach, TrackFootBody.above))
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
    var tapReach: CGFloat = 0
    @Environment(\.trackMotion) private var motion
    @Environment(\.wbClock) private var clock
    @Environment(\.trackTaps) private var taps
    @Environment(\.layoutDirection) private var direction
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
    /// `Likely boarding` in the engine's language on this device: the foot's room is measured for it.
    static let boardingLabel = TrackLane.label(EngineLanguage.current)

    /// The foot draws the track: the answer counts down, the panel is wide
    /// enough, and the shown answer is still current. Once it isn't (a
    /// stalled timer), the foot rests: no boat stays at the pier under
    /// `Likely boarding` beside a stale number.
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
        let lines =
            width > 0
            ? TrackLane.lines(width: width, size: labelSize, label: Self.boardingLabel) { TrackText.width($0, size: labelSize) } : 1
        let height = TrackLane.height(lines: lines, lineHeight: labelLine)
        let fast = busyUntil != nil
        let moving = ambient.isRunning || settleUntil != nil
        // The lingering boat fades over its last minute on the injected clock: a few frames a second
        // are enough when nothing else moves (Wave motion off, Low Power Mode). Its pull-away, the
        // first few seconds after the departure, gets every frame.
        let drifting = motion.visible && onScreen && !motion.still && scene.isLingering(now: clock.now())
        let interval = fast ? 1.0 / 60 : moving ? 1.0 / 15 : 1.0 / 4
        let clock = clock
        Color.clear
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .overlay(alignment: .top) {
                TimelineView(.animation(minimumInterval: interval, paused: !(fast || moving || drifting))) { context in
                    TrackDrawing(
                        frame: scene.frame(
                            at: max(context.date, settledAt), ambient: ambient, pixel: 1 / max(1, displayScale), now: clock.now()),
                        above: Self.above)
                }
                .frame(height: height + Self.above)
                .offset(y: -Self.above)
            }
            .overlay(alignment: .topTrailing) { label }
            // A tap on a boat or the buoy (spec §17.1). The shape is the foot and the gap above
            // it, never the panel's text or buttons; the foot stays hidden from assistive tech,
            // so this is no element, has no action and takes no focus.
            .contentShape(Rectangle().size(width: max(width, 1), height: height + tapReach).offset(y: -tapReach))
            .gesture(SpatialTapGesture(coordinateSpace: .local).onEnded { tap($0.location) })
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

    /// A tap in the foot: the glyph under it wobbles (not under Reduce Motion,
    /// never in a frozen or resting foot), and the app answers with its haptic
    /// and splash. A tap on nothing does nothing.
    private func tap(_ point: CGPoint) {
        guard isTrack, !motion.still else { return }
        let t = FrameClock.now()
        // The drawing is mirrored for right-to-left; so is the point.
        let x = direction == .rightToLeft ? width - point.x : point.x
        guard let target = scene.tap(at: CGPoint(x: x, y: point.y), at: t, ambient: ambient, style: style) else { return }
        busyUntil = scene.busyUntil(after: t)
        taps?.action?(target)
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
            boarding: labelKey == nil ? nil : input.track.boarding, key: labelKey, width: width, size: labelSize, line: labelLine,
            transition: labelTransition
        )
        .animation(style == .full ? .easeOut(duration: 0.3) : nil, value: labelKey)
        .opacity(labelOpacity)
    }
}

/// The warning glyph and `Likely boarding` at the berth, under the wave,
/// trailing-aligned to the docked boat's bow: the engine's glyph (an SF
/// Symbol in the words' own font, size and `ink2`, never a color emoji) and
/// its label, with no time (decision 2026-12-07: the boat at the pier and the
/// spoken sentence name the sailing). It wraps rather than truncate. The
/// lane is reserved whether or not it shows. Nothing here is heard: the foot
/// is hidden and the panel speaks `The 5:20 PM ferry is likely boarding`.
struct TrackLabel: View {
    let boarding: TrackBoarding?
    let key: String?
    /// The foot's width, and the label's font size and line height (Caption 1's, scaled).
    let width: CGFloat
    let size: CGFloat
    let line: CGFloat
    var transition: AnyTransition = .identity

    var body: some View {
        let bow = width - TrackConstants.dockInset + 19
        ZStack(alignment: .topTrailing) {
            if let boarding {
                Text("\(Image(systemName: boarding.glyph.symbolName)) \(boarding.label)")
                    .font(.helvetica(fixed: size, .medium))
                    .foregroundStyle(WB.ink2)
                    .multilineTextAlignment(.trailing)
                    .lineSpacing(max(0, line - size * 1.2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityHidden(true)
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
    let boarding: TrackBoarding?
    /// Caption 1 at the text size to show: 12 / 15 by default, 22 / 27.5 at AX2 (the cap).
    var size: CGFloat = 12
    var line: CGFloat = 15

    var lines: Int {
        TrackLane.lines(width: frame.width, size: size, label: boarding?.label ?? TrackLane.widestLabel) { TrackText.width($0, size: size) }
    }
    var height: CGFloat { TrackLane.height(lines: lines, lineHeight: line) }

    var body: some View {
        Color.clear
            .frame(width: frame.width, height: height)
            .overlay(alignment: .top) {
                TrackDrawing(frame: frame, above: TrackFootBody.above)
                    .frame(height: height + TrackFootBody.above)
                    .offset(y: -TrackFootBody.above)
            }
            .overlay(alignment: .topTrailing) {
                TrackLabel(boarding: boarding, key: boarding?.sailingId, width: frame.width, size: size, line: line)
            }
    }
}

public extension TrackBoardingGlyph {
    /// The SF Symbol drawn for the glyph, inline in the label's text so it takes the words' font, size and color.
    var symbolName: String {
        switch self {
        case .warning: "exclamationmark.triangle"
        }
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
