import CoreText
import Foundation
import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#endif

// The answer panel's foot as the track continuum (the stable rail,
// docs/design/track-continuum.md): the wave, every sailing in the window by
// time alone, the leave-by buoy, the plank pier, and the caption lane under
// the wave. One `TimelineView` around a `Canvas`, paused whenever nothing
// moves. A tap (or a resting pointer) on a boat or the buoy shows the
// engine's caption, tied to its glyph; the rail is a group labelled with the
// engine's words, one element per drawn glyph speaking its sentence. Widgets,
// the Live Activity, the watch, Siri and the menu-bar label keep the static
// `WaveFoot`.

/// What the panel's track draws: the engine's `Rail`, the resting `Likely
/// boarding` and the panel's spoken label (both `Track`'s), the buoy
/// captions every way of getting there can show (for the lane), the injected
/// instant it was computed at, and until when the shown answer is valid.
public struct TrackFootInput: Hashable, Sendable {
    public var rail: Rail
    /// `Likely boarding` at the berth (`track.boarding`).
    public var boarding: TrackBoarding?
    /// The answer panel's label (`track.panelSpoken`).
    public var panelSpoken: String
    /// `Engine.buoyCaptionWidest` for this plan: the lane is reserved for them too.
    public var buoyCaptions: [RailCaption]
    /// The injected clock's instant the rail (and the answer) was computed at.
    public var now: Date
    /// The earliest next change of the answer and the rail: past
    /// `validUntil + 2 s` without a new rail, the ambient settles.
    public var validUntil: Date?
    /// The pair on screen: a change cross-fades the boats instead of moving them.
    public var routeKey: String
    public var variant: TrackVariant

    public init(
        rail: Rail, boarding: TrackBoarding? = nil, panelSpoken: String = "", buoyCaptions: [RailCaption] = [], now: Date,
        validUntil: Date?, routeKey: String, variant: TrackVariant
    ) {
        self.rail = rail
        self.boarding = boarding
        self.panelSpoken = panelSpoken
        self.buoyCaptions = buoyCaptions
        self.now = now
        self.validUntil = validUntil
        self.routeKey = routeKey
        self.variant = variant
    }

    /// Every caption the lane is reserved for: the engine's widest boat
    /// captions, the buoy in every way of getting there, and this rail's own.
    public var laneCaptions: [RailCaption] {
        rail.captionWidest + buoyCaptions + rail.marks.map { RailCaption(title: $0.title, status: $0.status) }
    }
}

/// What the screen around the foot knows about motion.
public struct TrackMotionContext: Hashable, Sendable {
    /// The rider's Wave motion switch (Settings → Display), on by default.
    public var waveMotion: Bool
    /// The surface shows the foot: the scene active, or the Mac window or menu-bar popover on screen, and no sheet over it.
    public var visible: Bool
    /// Debug screenshots (`-WBTrackStill YES`): the ambient at phase 0, no
    /// entrances, and a caption stays until it is dismissed.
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
    /// Told when the rider taps a boat or the buoy (the app answers with its
    /// light haptic and, where it may, the quiet splash), and which sailing a
    /// caption shows for (its row's wash).
    @Entry var trackTaps: TrackTaps?
    /// The injected clock: the foot checks with it whether the shown answer is still valid.
    @Entry var wbClock: WBClock = .system
}

/// The app's answer to the track. A reference, so the environment compares
/// it by identity and a new closure never redraws the foot.
@MainActor
public final class TrackTaps {
    /// A tap on a boat or the buoy (never a hover, a dismissal or an assistive activation).
    public var action: (@MainActor (TrackTapTarget) -> Void)?
    /// The sailing a caption shows for, or nil: its row's 8 % `blue` wash.
    public var echo: (@MainActor (String?) -> Void)?

    public init(_ action: (@MainActor (TrackTapTarget) -> Void)? = nil) { self.action = action }
}

public extension WBVariant {
    /// How the track draws for this product (the later-sailing mark is Woodstock's).
    var track: TrackVariant { self == .woodstock ? .woodstock : .whenboat }
    /// The vehicle the track's captions name: Woodstock's shuttle, else the ferry.
    var trackNoun: L10n.Noun { self == .woodstock ? .shuttle : .ferry }
}

/// Low Power Mode and the thermal state, observed (either stops the ambient).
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

/// The answer panel's foot: the track, with the caption lane under the wave.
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
            // The lane scales with the text, capped at AX2 (as the route is).
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// The first track in the process that counts down draws the wave on:
    /// later ones (a new layout, the Mac's other surface) don't replay it. A
    /// first frame in `rest` (loading, expired) doesn't spend it.
    @MainActor static var launched = false
}

/// A caption on screen: what it names, whether a resting pointer shows it
/// (it then stays until the pointer leaves), and its lifetime's token.
struct TrackCaptionState: Equatable {
    var target: TrackTapTarget
    var hover: Bool
    var token: Int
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
    @ScaledMetric(relativeTo: .footnote) private var captionSize: CGFloat = 13
    @ScaledMetric(relativeTo: .footnote) private var captionLine: CGFloat = 17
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
    @State private var caption: TrackCaptionState?
    @State private var tokens = 0
    /// A re-worded caption fades up from 25 %.
    @State private var reword = 1.0
    /// The caption's words as last shown, to see a re-wording.
    @State private var shownWords: String?
    /// The glyph a resting pointer is over.
    @State private var hoverTarget: TrackTapTarget?
    @FocusState private var focused: Bool

    /// Drawing room above the wave box: a boat on a crest, bobbing, reaches about 19 pt above it.
    static let above: CGFloat = 26
    /// `Likely boarding` in the engine's language on this device: the foot's room is measured for it.
    static let boardingLabel = TrackLane.label(EngineLanguage.current)

    /// The foot draws the track: the answer counts down, the panel is wide
    /// enough, and the shown answer is still current. Once it isn't (a
    /// stalled timer), the foot rests: no boat stays at the pier under
    /// `Likely boarding` beside a stale number.
    private var isTrack: Bool { input.rail.mode == .countdown && width >= TrackConstants.minWidth && current }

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
        return reduceMotion ? .reduced : .full
    }

    /// A caption, its tie and the label fade over 200 ms, under Reduce Motion too (a fade isn't motion).
    private var fade: Animation { .easeInOut(duration: TrackTiming.captionFade) }

    private struct ApplyKey: Equatable {
        var input: TrackFootInput
        var width: CGFloat
        var current: Bool
        /// Reduce Motion changing re-applies the rail, which ends what is in flight (`TrackScene.finish`).
        var style: TrackMotionStyle
    }

    private var laneLines: Int {
        guard width > 0 else { return 1 }
        let label = TrackLane.labelLines(width: width, size: labelSize, label: Self.boardingLabel) { TrackText.width($0, size: labelSize) }
        let labelRows = Int((Double(label) * labelLine / captionLine).rounded(.up))
        return TrackLane.lines(width: width, captions: input.laneCaptions, labelLines: labelRows) {
            TrackText.lines($0, size: captionSize, width: $1)
        }
    }

    var body: some View {
        let height = TrackLane.height(lines: laneLines, lineHeight: captionLine)
        let fast = busyUntil != nil
        let moving = ambient.isRunning || settleUntil != nil
        // A departed boat drifts 10 pt over its 2 minutes on the injected clock: a frame a second is plenty.
        let drifting = motion.visible && onScreen && !motion.still && scene.isDrifting(now: clock.now())
        let interval = fast ? 1.0 / 60 : moving ? 1.0 / 15 : 1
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
                .accessibilityHidden(true)
            }
            .overlay(alignment: .topTrailing) { label }
            .overlay(alignment: .topLeading) { captionView.environment(\.layoutDirection, .leftToRight) }
            .overlay(alignment: .topLeading) { elements.environment(\.layoutDirection, .leftToRight) }
            // A tap anywhere in the foot and the gap above it (never the panel's text or buttons)
            // goes to the nearest glyph along the rail; open water dismisses the caption.
            .contentShape(Rectangle().size(width: max(width, 1), height: height + tapReach).offset(y: -tapReach))
            .gesture(SpatialTapGesture(coordinateSpace: .local).onEnded { tap($0.location) })
            .modifier(TrackHover(onHover: hover))
            .modifier(TrackKeys(enabled: isTrack, focused: $focused, onKey: key))
            .accessibilityElement(children: .contain)
            .accessibilityLabel(input.rail.groupLabel)
            .accessibilityIdentifier("track")
            .accessibilityHidden(!isTrack)
            .onGeometryChange(for: CGFloat.self) {
                $0.size.width
            } action: {
                width = $0
            }
            .onChange(of: ApplyKey(input: input, width: width, current: current, style: style), initial: true) { apply() }
            .onChange(of: conditions.mode, initial: true) { _, mode in sync(mode) }
            .onScrollVisibilityChange(threshold: 0.01) { onScreen = $0 }
            .onDisappear { taps?.echo?(nil) }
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
            .task(id: caption?.token) {
                // A tap's caption shows for 4 s; a resting pointer's until it leaves. Frozen screenshots keep it.
                guard let c = caption, !c.hover, !motion.still else { return }
                try? await Task.sleep(for: .seconds(TrackTiming.caption))
                guard !Task.isCancelled, caption?.token == c.token else { return }
                dismiss()
            }
            .task(id: hoverTarget) {
                // A pointer resting 300 ms on a glyph shows its caption (no wobble, no haptic).
                guard let target = hoverTarget else { return }
                try? await Task.sleep(for: .seconds(TrackTiming.hover))
                guard !Task.isCancelled, hoverTarget == target, caption.map({ $0.hover }) ?? true else { return }
                show(target, hover: true)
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
        // The entrance is spent by the first rail that counts down, never by a foot at rest.
        if scene.isTrack { TrackFoot.launched = true }
        followCaption(at: t)
        busyUntil = scene.busyUntil(after: t)
        if labelOpacity < 1, scene.isTrack {
            // On a cold launch the label fades in with the boats (400 ms from 300 ms), never ahead of the boat it names.
            let staged = launch && style == .full
            withAnimation(staged ? .easeOut(duration: 0.4).delay(0.3) : nil) { labelOpacity = 1 }
        }
    }

    /// The caption follows its sailing (spec §5): on a mode switch it re-words
    /// (a 250 ms fade from 25 %) and restarts its 4 s; once its glyph leaves
    /// the rail it goes.
    private func followCaption(at t: Date) {
        guard let c = caption else { return }
        guard let words = words(for: c.target), scene.place(of: c.target) != nil else { return dismiss() }
        let key = words.title + words.status
        guard key != shownWords else { return }
        shownWords = key
        if !c.hover {
            tokens += 1
            caption?.token = tokens
        }
        guard style == .full else { return }
        reword = TrackTiming.captionRewordFrom
        withAnimation(.easeInOut(duration: TrackTiming.captionReword)) { reword = 1 }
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

    // MARK: Taps, hover, keys

    /// x along the rail (the drawing is mirrored for right-to-left, so is the point).
    private func railX(_ x: CGFloat) -> Double { direction == .rightToLeft ? width - x : x }
    /// Where something at rail x is drawn.
    private func drawnX(_ x: Double) -> Double { direction == .rightToLeft ? width - x : x }

    private func nearest(_ point: CGPoint) -> TrackTapTarget? {
        guard isTrack else { return nil }
        let f = scene.frame(at: FrameClock.now(), ambient: ambient, pixel: 0, now: clock.now())
        return scene.nearest(x: railX(point.x), in: f)
    }

    /// A tap in the foot: the nearest glyph within 36 pt shows its caption and
    /// wobbles (not under Reduce Motion), and the app answers with its haptic
    /// and splash. A second tap on the same glyph, or a tap on open water,
    /// dismisses the caption; a tap on a resting pointer's caption pins it.
    private func tap(_ point: CGPoint) {
        guard isTrack else { return }
        guard let target = nearest(point) else { return dismiss() }
        if let c = caption, c.target == target, !c.hover { return dismiss() }
        if style == .full {
            let t = FrameClock.now()
            scene.wobble(target, at: t)
            busyUntil = scene.busyUntil(after: t)
        }
        taps?.action?(target)
        show(target, hover: false)
    }

    /// A pointer over the foot (Mac, iPad with a pointer): resting 300 ms on a
    /// glyph shows its caption (`hoverTarget`'s task), leaving hides it.
    private func hover(_ point: CGPoint?) {
        guard let point else {
            hoverTarget = nil
            if caption?.hover == true { dismiss() }
            return
        }
        let target = nearest(point)
        guard target != hoverTarget else { return }
        hoverTarget = target
        if target == nil, caption?.hover == true { dismiss() }
    }

    /// The keyboard (Mac): arrows move the caption along the rail by place,
    /// Home and End to either end, Return or Space shows it (with none
    /// showing, your boat's, as the web's tab stop starts on it; else the
    /// first glyph), Escape dismisses.
    private func key(_ press: TrackKeys.Press) -> Bool {
        let f = scene.frame(at: FrameClock.now(), ambient: ambient, pixel: 0, now: clock.now())
        let byPlace = scene.targets(in: f).sorted { $0.x < $1.x }.map(\.target)
        guard !byPlace.isEmpty else { return false }
        let i = caption.flatMap { c in byPlace.firstIndex(of: c.target) }
        switch press {
        case .escape:
            guard caption != nil else { return false }
            dismiss()
        case .show:
            let lit = input.rail.boats.first { $0.role == .primary }.map { TrackTapTarget.boat($0.sailingId) }
            show(caption?.target ?? lit.flatMap { byPlace.contains($0) ? $0 : nil } ?? byPlace[0], hover: false)
        case .left: show(byPlace[max(0, (i ?? byPlace.count) - 1)], hover: false)
        case .right: show(byPlace[min(byPlace.count - 1, (i ?? -1) + 1)], hover: false)
        case .first: show(byPlace[0], hover: false)
        case .last: show(byPlace[byPlace.count - 1], hover: false)
        }
        return true
    }

    /// Shows `target`'s caption and ties it to its glyph; its row gets the wash.
    private func show(_ target: TrackTapTarget, hover: Bool) {
        guard let words = words(for: target) else { return }
        tokens += 1
        shownWords = words.title + words.status
        reword = 1
        withAnimation(fade) { caption = TrackCaptionState(target: target, hover: hover, token: tokens) }
        let t = FrameClock.now()
        scene.tie(target, at: t, fade: TrackTiming.captionFade)
        busyUntil = scene.busyUntil(after: t)
        taps?.echo?(target.sailingId)
    }

    private func dismiss() {
        guard caption != nil else { return }
        withAnimation(fade) { caption = nil }
        shownWords = nil
        let t = FrameClock.now()
        scene.tie(nil, at: t, fade: TrackTiming.captionFade)
        busyUntil = scene.busyUntil(after: t)
        taps?.echo?(nil)
    }

    private func words(for target: TrackTapTarget) -> RailMark? { input.rail.marks.first { $0.id == target.markId } }

    // MARK: The lane

    private var labelKey: String? {
        guard isTrack, let b = input.boarding else { return nil }
        return "\(input.routeKey)|\(b.sailingId)"
    }

    private var labelTransition: AnyTransition {
        switch style {
        case .full:
            .asymmetric(
                insertion: .opacity.combined(with: .offset(y: 3)).animation(.easeOut(duration: 0.3)),
                removal: .opacity.animation(.easeIn(duration: 0.2)))
        case .reduced: .opacity.animation(.easeInOut(duration: TrackTiming.reducedFade))
        case .snap: .identity
        }
    }

    /// `Likely boarding` at the berth; it hides while a caption shows (the berth boat's caption carries the same words).
    private var label: some View {
        TrackLabel(
            boarding: labelKey == nil ? nil : input.boarding, key: labelKey, width: width, size: labelSize, line: labelLine,
            transition: labelTransition
        )
        .animation(style == .full ? .easeOut(duration: 0.3) : nil, value: labelKey)
        .opacity(labelOpacity * (caption == nil ? 1 : 0))
        .animation(fade, value: caption == nil)
    }

    @ViewBuilder private var captionView: some View {
        if let c = caption, let mark = words(for: c.target), let x = scene.place(of: c.target) {
            TrackCaption(
                mark: mark, size: captionSize, line: captionLine, width: width, centre: drawnX(x),
                layoutDirection: direction
            )
            .opacity(reword)
            .id(c.target)
            .transition(.opacity)
        }
    }

    /// One element per drawn glyph, in the engine's order (departure order,
    /// the buoy right after its boat), each a 44 × 56 pt button speaking its
    /// sentence; activating one shows its caption. They take no touches: a
    /// tap is the foot's.
    @ViewBuilder private var elements: some View {
        if isTrack {
            let shown = input.rail.marks.compactMap { mark in
                scene.place(of: TrackTapTarget(markId: mark.id)).map { (mark, $0) }
            }
            ZStack(alignment: .topLeading) {
                ForEach(Array(shown.enumerated()), id: \.element.0.id) { i, item in
                    let (mark, x) = item
                    Color.clear
                        .frame(width: TrackPlayful.elementWidth, height: TrackPlayful.elementHeight)
                        .contentShape(Rectangle())
                        .position(x: drawnX(x), y: TrackPlayful.elementHeight / 2 - Self.above / 2)
                        .allowsHitTesting(false)
                        .accessibilityElement()
                        .accessibilityLabel(mark.spoken)
                        .accessibilityAddTraits(.isButton)
                        .accessibilityIdentifier(mark.id == "buoy" ? "track-buoy" : "track-boat")
                        .accessibilitySortPriority(Double(shown.count - i))
                        .accessibilityAction { show(TrackTapTarget(markId: mark.id), hover: false) }
                }
            }
            .frame(width: width, alignment: .topLeading)
        }
    }
}
