import SwiftUI
import WhenBoatKit
import WidgetKit

// Calm v3 "Sky panel" components (docs/design/components.md). Every string
// comes from the engine; these views only lay it out.

// MARK: Masthead

/// The mark and the wordmark on the left, one trailing control (the gear).
/// A companion app adds its byline (`Woodstock` `by WhenBoat`), and the two
/// read as one heading.
public struct Masthead<Trailing: View>: View {
    let name: String
    let byline: String?
    let trailing: Trailing

    public init(name: String = "WhenBoat", byline: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.name = name
        self.byline = byline
        self.trailing = trailing()
    }

    public var body: some View {
        HStack(spacing: 8) {
            WhenBoatMark().frame(width: 34, height: 17)
            wordmark
            Spacer(minLength: 8)
            trailing
        }
        .frame(minHeight: WB.Metric.tapTarget)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private var wordmark: some View {
        if let byline {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(name, innerTracking: -0.2).font(.wbWordmark).foregroundStyle(WB.ink)
                Text(byline).font(.helvetica(fixed: 13)).foregroundStyle(WB.ink2)
            }
            .fixedSize()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(name) \(byline)")
            .accessibilityAddTraits(.isHeader)
        } else {
            Text(name, innerTracking: -0.17).font(.wbWordmark).foregroundStyle(WB.ink)
                .accessibilityAddTraits(.isHeader)
        }
    }
}

/// The masthead's settings gear: a 21 pt line icon in a 44 pt target.
public struct GearIcon: View {
    public init() {}
    public var body: some View {
        Image(systemName: "gearshape")
            .font(.system(size: 21, weight: .light))
            .foregroundStyle(WB.ink2)
            .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
            .contentShape(Rectangle())
    }
}

// MARK: Route

/// Two stops joined by a dashed ferry line (hollow FROM dot, filled TO dot),
/// with the direction caption on the FROM label and the round flip button.
public struct RouteView: View {
    let caption: String?
    let from: String
    let to: String
    let onFlip: (() -> Void)?
    let onChooseRoute: (() -> Void)?
    @ScaledMetric(relativeTo: .caption2) private var labelLine: CGFloat = 13
    @ScaledMetric(relativeTo: .body) private var stopLine: CGFloat = 21

    public init(caption: String?, from: String, to: String, onFlip: (() -> Void)?, onChooseRoute: (() -> Void)? = nil) {
        self.caption = caption
        self.from = from
        self.to = to
        self.onFlip = onFlip
        self.onChooseRoute = onChooseRoute
    }

    public var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Group {
                if let onChooseRoute {
                    Button(action: onChooseRoute) { stops }.buttonStyle(.plain)
                } else {
                    stops
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spoken)
            .accessibilityHint(onChooseRoute == nil ? "" : "Choose terminals")
            if let onFlip { FlipButton(from: from, to: to, action: onFlip) }
        }
    }

    /// `EVENING · AUTOMATIC · FROM`: the engine's caption, then the label.
    /// When it wraps, it breaks at a dot and the dot isn't drawn, so `FROM`
    /// never starts a line with an orphaned `·`.
    private var fromLabel: String { [caption, "From"].compactMap { $0 }.joined(separator: DotSeparatedText.separator) }

    /// "Evening · Automatic. From … to …": the route is one element.
    private var spoken: String {
        let lead = caption.map { "\($0.capitalized). " } ?? ""
        return "\(lead)From \(from) to \(to)"
    }

    private var stops: some View {
        VStack(alignment: .leading, spacing: 2) {
            DotSeparatedText(fromLabel).wbLabelStyle()
            Text(from).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
            Text("To").wbLabelStyle().padding(.top, 4)
            Text(to).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 30)
        .overlay(alignment: .leading) {
            RouteLine(top: max(0, labelLine / 2 - 6), bottom: max(0, stopLine / 2 - 6)).frame(width: 18)
        }
        .contentShape(Rectangle())
    }
}

/// The transit-map line: hollow FROM dot, dashed line, filled TO dot.
public struct RouteLine: View {
    var top: CGFloat
    var bottom: CGFloat
    var dot: CGFloat = 12

    /// `top` and `bottom` inset the dots, to center them on the first and last lines.
    public init(top: CGFloat, bottom: CGFloat, dot: CGFloat = 12) {
        self.top = top
        self.bottom = bottom
        self.dot = dot
    }

    public var body: some View {
        VStack(spacing: dot / 4) {
            Circle().strokeBorder(WB.sea, lineWidth: dot * 2.5 / 12).frame(width: dot, height: dot)
            VerticalLine()
                .stroke(WB.routeLine, style: StrokeStyle(lineWidth: dot / 6, dash: [dot / 3, dot * 3.5 / 12]))
                .frame(width: 2)
                .frame(maxHeight: .infinity)
            Circle().fill(WB.sea).frame(width: dot, height: dot)
        }
        .padding(.top, top)
        .padding(.bottom, bottom)
        .accessibilityHidden(true)
    }
}

struct VerticalLine: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.midX, y: r.minY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY))
        return p
    }
}

/// The route in miniature for the medium widget: short names on the same
/// dashed line, no caption and no flip. Without `labels` (a companion app,
/// whose route has no FROM / TO labels) the names alone.
public struct MiniRoute: View {
    let from: String
    let to: String
    let labels: Bool

    public init(from: String, to: String, labels: Bool = true) {
        self.from = from
        self.to = to
        self.labels = labels
    }

    public var body: some View {
        Group {
            if labels {
                VStack(alignment: .leading, spacing: 1) {
                    Text("From").wbLabelStyle()
                    name(from)
                    Text("To").wbLabelStyle().padding(.top, 3)
                    name(to)
                }
                .padding(.leading, 20)
                .overlay(alignment: .leading) { RouteLine(top: 1.5, bottom: 4.5, dot: 9).frame(width: 10) }
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    name(from)
                    name(to)
                }
                .padding(.leading, 20)
                .overlay(alignment: .leading) { RouteLine(top: 4.5, bottom: 4.5, dot: 9).frame(width: 10) }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("From \(from) to \(to)")
    }

    private func name(_ text: String) -> some View {
        Text(text)
            .font(.helvetica(15, .medium, relativeTo: .subheadline))
            .foregroundStyle(WB.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
    }
}

/// A 44 pt `panel` circle with the flip arrows in `blue`.
public struct FlipButton: View {
    let from: String
    let to: String
    let action: () -> Void

    public init(from: String, to: String, action: @escaping () -> Void) {
        self.from = from
        self.to = to
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Image(systemName: "arrow.up.arrow.down")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(WB.blue)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .background(Circle().fill(WB.panel))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Switch direction")
        .accessibilityHint("Shows \(to) to \(from)")
        #if !os(watchOS)
        .keyboardShortcut(.space, modifiers: [])
        #endif
    }
}

// MARK: Answer panel

/// The one soft sky-blue surface: content on `panel`, radius 26, with the
/// wave (and the boat riding it) as its foot: the static v3 foot, or the
/// app's track (boat progress) when it is given one.
public struct SkyPanel<Content: View>: View {
    let showsWave: Bool
    let showsBoat: Bool
    let footSpacing: CGFloat
    let track: TrackFootInput?
    let content: Content

    /// `footSpacing` is the gap between the content and the wave's box (the
    /// boat rises 9 pt into it). `track` turns the foot into the track, with
    /// its label lane under the wave.
    public init(
        showsWave: Bool = true, showsBoat: Bool = true, footSpacing: CGFloat = 16, track: TrackFootInput? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.showsWave = showsWave
        self.showsBoat = showsBoat
        self.footSpacing = footSpacing
        self.track = track
        self.content = content()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content
                .padding(.horizontal, WB.Metric.panelPaddingSide)
                .padding(.top, WB.Metric.panelPaddingTop)
                .padding(.bottom, showsWave ? 0 : WB.Metric.panelPaddingTop)
            if showsWave {
                if let track {
                    TrackFoot(track, tapReach: footSpacing).padding(.top, footSpacing)
                } else {
                    WaveFoot(showsBoat: showsBoat).padding(.top, footSpacing)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.panel)
        .clipShape(RoundedRectangle(cornerRadius: WB.Metric.panelRadius, style: .continuous))
    }
}

/// The answer in three levels of attention, inside the sky panel: the lead,
/// the number with its unit (or a one-line headline), the detail and the next
/// line, notes, the zone note, then the caller's remind action.
public struct AnswerPanel<Action: View>: View {
    let answer: Answer
    let style: ClockStyle
    let narrow: Bool
    let showsBoat: Bool
    let footSpacing: CGFloat?
    let track: TrackFootInput?
    let action: Action

    /// `footSpacing`: the gap between the words and the wave, when the caller
    /// sets it (Woodstock's 30 on a day with no boats); nil is WhenBoat's.
    /// `track`: the app's boat progress; the panel then speaks the track's
    /// `panelSpoken` (the answer plus `The 5:20 PM ferry is likely boarding`).
    public init(
        answer: Answer, style: ClockStyle, narrow: Bool = false, showsBoat: Bool = true, footSpacing: CGFloat? = nil,
        track: TrackFootInput? = nil, @ViewBuilder action: () -> Action
    ) {
        self.answer = answer
        self.style = style
        self.narrow = narrow
        self.showsBoat = showsBoat
        self.footSpacing = footSpacing
        self.track = track
        self.action = action()
    }

    public var body: some View {
        // Without an action the text needs the room the action's tap target gave it.
        SkyPanel(showsBoat: showsBoat, footSpacing: footSpacing ?? (Action.self == EmptyView.self ? 32 : 16), track: track) {
            VStack(alignment: .leading, spacing: 0) {
                AnswerText(answer: answer, style: style, narrow: narrow, spoken: track?.track.panelSpoken)
                // Stops growing where the detail does, so at the largest sizes
                // the panel still reads number, detail, then the action.
                action.dynamicTypeSize(...AnswerText.supportingTextLimit)
            }
        }
    }
}

public extension AnswerPanel where Action == EmptyView {
    init(
        answer: Answer, style: ClockStyle, narrow: Bool = false, showsBoat: Bool = true, footSpacing: CGFloat? = nil,
        track: TrackFootInput? = nil
    ) {
        self.init(answer: answer, style: style, narrow: narrow, showsBoat: showsBoat, footSpacing: footSpacing, track: track) {
            EmptyView()
        }
    }
}

/// The panel's text: one accessibility element whose label is the engine's
/// spoken summary. Cross-fades (200 ms) only when the answer's sailing changes.
public struct AnswerText: View {
    /// The largest size for the text under the headline (and the panel's action).
    public static let supportingTextLimit = DynamicTypeSize.accessibility3
    let answer: Answer
    let style: ClockStyle
    let narrow: Bool
    let compact: Bool
    let spoken: String
    let numberBaseSize: CGFloat
    @ScaledMetric(relativeTo: .largeTitle) private var numberScale: CGFloat = 1
    @ScaledMetric(relativeTo: .largeTitle) private var headlineBase: CGFloat = WBType.headline
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// `numberSize` overrides the number's base size; `compact` uses the
    /// watch's smaller lead, detail and next lines. `spoken` is the label when
    /// the panel draws the track (`track.panelSpoken`), else `answer.spoken`.
    public init(
        answer: Answer, style: ClockStyle, narrow: Bool = false, numberSize: CGFloat? = nil, compact: Bool = false, spoken: String? = nil
    ) {
        self.answer = answer
        self.style = style
        self.narrow = narrow
        self.compact = compact
        self.spoken = spoken ?? answer.spoken
        self.numberBaseSize = numberSize ?? (narrow ? WBType.numberNarrow : WBType.number)
    }

    private var leadFont: Font { compact ? .helvetica(15, .medium, relativeTo: .headline) : .wbLead }
    private var detailFont: Font { compact ? .helvetica(15, .medium, relativeTo: .body).monospacedDigit() : .wbDetail }
    private var nextFont: Font { compact ? .helvetica(14, relativeTo: .footnote).monospacedDigit() : .wbNext }

    private var numberSize: CGFloat { min(numberBaseSize * numberScale, WBType.numberCap) }
    private var unitSize: CGFloat { numberSize * WBType.unit / WBType.number }
    private var headlineSize: CGFloat { min(headlineBase * numberBaseSize / WBType.number, WBType.headlineCap) }
    private var key: String { "\(answer.primary?.sailing.id ?? "-")|\(answer.state.rawValue)" }

    public var body: some View {
        ZStack(alignment: .topLeading) {
            content
                .id(key)
                .transition(reduceMotion ? .identity : .opacity)
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: key)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(.updatesFrequently)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            if answer.state == .leave, let parts = answer.text.headlineParts {
                Text(parts.lead, innerTracking: -0.22).font(leadFont).foregroundStyle(WB.lead)
                figures(parts).padding(.top, -0.06 * numberSize)
            } else {
                Self.headline(answer.text.headline, size: headlineSize)
                    .lineSpacing(-0.1 * headlineSize)
                    // `Leave now` is the answer itself; other headlines are plain ink.
                    .foregroundStyle(answer.state == .leaveNow ? WB.number : WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Everything under the headline stops growing at AX3, so at the
            // largest sizes it stays clearly below the 64 pt headline, in order.
            DotSeparatedText(answer.text.detail, dot: WB.dot)
                .font(detailFont)
                .foregroundStyle(WB.ink)
                .lineSpacing(1)
                .dynamicTypeSize(...Self.supportingTextLimit)
                .padding(.top, 2)
            if let next = answer.text.next {
                Text(DotSeparatedText.keepingTogether(next)).font(nextFont).foregroundStyle(WB.ink2).lineSpacing(1.5)
                    .fixedSize(horizontal: false, vertical: true)
                    .dynamicTypeSize(...Self.supportingTextLimit)
                    .padding(.top, 4)
            }
            ForEach(Array(answer.text.notes.prefix(3)), id: \.self) { note in
                NoteLine(text: note).dynamicTypeSize(...Self.supportingTextLimit).padding(.top, compact ? 6 : 10)
            }
            if let zone = answer.text.zoneNote {
                Text(zone).font(.wbZone).foregroundStyle(WB.ink2).dynamicTypeSize(...Self.supportingTextLimit).padding(.top, 8)
            }
        }
    }

    /// `12 min` on one line, or one figure per line when it doesn't fit.
    private func figures(_ parts: HeadlineParts) -> some View {
        ViewThatFits(in: .horizontal) {
            // The unit's last glyph keeps its advance (`Text(_:innerTracking:)`): the gap gives it back.
            HStack(alignment: .firstTextBaseline, spacing: unitSize * 0.4 + Self.unitTracking(unitSize)) {
                ForEach(Array(parts.figures.enumerated()), id: \.offset) { _, f in figure(f) }
            }
            VStack(alignment: .leading, spacing: -0.1 * numberSize) {
                ForEach(Array(parts.figures.enumerated()), id: \.offset) { _, f in figure(f) }
            }
        }
    }

    private func figure(_ f: HeadlineParts.Figure) -> some View {
        // The number's last glyph keeps its advance (`Text(_:innerTracking:)`),
        // so the gap gives it back: the unit sits where it always has.
        HStack(alignment: .firstTextBaseline, spacing: WBType.unitGap * numberSize / WBType.number + Self.numberTracking(numberSize)) {
            Self.number(f.number, size: numberSize).foregroundStyle(WB.number)
            if let unit = f.unit {
                Self.unit(unit, size: unitSize).foregroundStyle(WB.number)
            }
        }
        .fixedSize()
    }

    // The tracked type, tracked between glyphs only, so the last glyph is
    // never clipped (`Text(_:innerTracking:)`, `TrackedTextTests`).

    /// The number (`18`, `6:50`): -0.035 em.
    static func number(_ number: String, size: CGFloat) -> Text {
        Text(number, innerTracking: numberTracking(size)).font(.wbNumber(size))
    }

    static func numberTracking(_ size: CGFloat) -> CGFloat { -0.035 * size }

    /// The unit (`min`, `hr`): -0.01 em.
    static func unit(_ unit: String, size: CGFloat) -> Text {
        Text(unit, innerTracking: unitTracking(size)).font(.wbUnit(size))
    }

    static func unitTracking(_ size: CGFloat) -> CGFloat { -0.01 * size }

    /// A one-line headline (`Leave now`, `No more boats today`): -0.02 em.
    static func headline(_ headline: String, size: CGFloat) -> Text {
        Text(headline, innerTracking: -0.02 * size).font(.wbHeadline(size))
    }

}

/// A note or notice sentence: a 15 pt ⓘ in `accent` (`blue`), then the sentence in `ink`.
/// What goes `below` it (a summary line, one-tap actions) sits in the
/// sentence's column, so it starts exactly under the text whatever the
/// glyph's width at this text size.
public struct NoteLine<Below: View>: View {
    let text: String
    let symbol: String
    let below: Below

    public init(text: String, symbol: String = "info.circle", @ViewBuilder below: () -> Below) {
        self.text = text
        self.symbol = symbol
        self.below = below()
    }

    public var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: symbol).font(.wbNote).foregroundStyle(WB.accent).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(text).font(.wbNote).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                below
            }
        }
    }
}

extension NoteLine where Below == EmptyView {
    public init(text: String, symbol: String = "info.circle") {
        self.init(text: text, symbol: symbol) { EmptyView() }
    }
}

// MARK: Wave and boat

/// The static foot: one wave line, edge to edge, with the owner's mark riding
/// the crest 52 pt from the trailing edge. The boat is dropped below 120 pt of
/// width. Nothing here moves: widgets, the Live Activity, the watch and Siri's
/// snippet keep it (the app's answer panel draws `TrackFoot`). `accentable` marks the boat for a
/// widget's accented rendering mode.
public struct WaveFoot: View {
    let showsBoat: Bool
    let height: CGFloat
    let accentable: Bool

    public init(showsBoat: Bool = true, height: CGFloat = 34, accentable: Bool = false) {
        self.showsBoat = showsBoat
        self.height = height
        self.accentable = accentable
    }

    public var body: some View {
        WaveShape()
            .stroke(WB.wave, style: StrokeStyle(lineWidth: 2, lineCap: .round))
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .overlay(alignment: .topTrailing) {
                GeometryReader { g in
                    if showsBoat, g.size.width >= 120 {
                        let scale = height / 34
                        WhenBoatMark(boat: WB.boat, dash: WB.sea, edge: WB.boatEdge)
                            .widgetAccentable(accentable)
                            .frame(width: 40 * scale, height: 20 * scale)
                            .position(x: g.size.width - (52 + 20) * scale, y: (-9 + 10) * scale)
                    }
                }
            }
            .accessibilityHidden(true)
    }
}

/// `M0 22 C40 22 60 14 100 14 S160 22 200 22 S260 14 300 14 S360 22 390 22`
/// in a 390 × 34 box, stretched to the frame.
public struct WaveShape: Shape {
    public init() {}

    public func path(in r: CGRect) -> Path {
        let sx = r.width / 390
        let sy = r.height / 34
        func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var p = Path()
        p.move(to: pt(0, 22))
        p.addCurve(to: pt(100, 14), control1: pt(40, 22), control2: pt(60, 14))
        p.addCurve(to: pt(200, 22), control1: pt(140, 14), control2: pt(160, 22))
        p.addCurve(to: pt(300, 14), control1: pt(240, 22), control2: pt(260, 14))
        p.addCurve(to: pt(390, 22), control1: pt(340, 14), control2: pt(360, 22))
        return p
    }
}

// MARK: Buttons

/// The filled primary button: `accent` (`blue`), page-colored text (white in
/// light mode), radius 14, 50 tall.
public struct WBPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    public init() {}

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.wbButton)
            .foregroundStyle(WB.bg)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: WB.Metric.buttonHeight)
            .background(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous).fill(WB.accent))
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
            .contentShape(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous))
    }
}

/// Text actions and links in `accent` (`blue`): `Full timetable`, `Try again`.
public struct WBLinkButtonStyle: ButtonStyle {
    let font: Font
    public init(font: Font = .wbLink) { self.font = font }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(font)
            .foregroundStyle(WB.accent)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .frame(minHeight: WB.Metric.tapTarget)
            .contentShape(Rectangle())
    }
}
