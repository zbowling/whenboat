import SwiftUI
import WhenBoatKit

// Calm v3 "Sky panel" components (docs/design/components.md). Every string
// comes from the engine; these views only lay it out.

// MARK: Masthead

/// The mark and the wordmark on the left, one trailing control (the gear).
public struct Masthead<Trailing: View>: View {
    let trailing: Trailing
    public init(@ViewBuilder trailing: () -> Trailing) { self.trailing = trailing() }

    public var body: some View {
        HStack(spacing: 8) {
            WhenBoatMark().frame(width: 34, height: 17)
            Text("WhenBoat").font(.wbWordmark).tracking(-0.17).foregroundStyle(WB.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            trailing
        }
        .frame(minHeight: WB.Metric.tapTarget)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .contain)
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
struct RouteLine: View {
    var top: CGFloat
    var bottom: CGFloat
    var dot: CGFloat = 12

    var body: some View {
        VStack(spacing: dot / 4) {
            Circle().strokeBorder(WB.blue, lineWidth: dot * 2.5 / 12).frame(width: dot, height: dot)
            VerticalLine()
                .stroke(WB.blue.opacity(0.55), style: StrokeStyle(lineWidth: dot / 6, dash: [dot / 3, dot * 3.5 / 12]))
                .frame(width: 2)
                .frame(maxHeight: .infinity)
            Circle().fill(WB.blue).frame(width: dot, height: dot)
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
/// dashed line, no caption and no flip.
public struct MiniRoute: View {
    let from: String
    let to: String

    public init(from: String, to: String) {
        self.from = from
        self.to = to
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("From").wbLabelStyle()
            name(from)
            Text("To").wbLabelStyle().padding(.top, 3)
            name(to)
        }
        .padding(.leading, 20)
        .overlay(alignment: .leading) { RouteLine(top: 1.5, bottom: 4.5, dot: 9).frame(width: 10) }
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
/// wave (and the boat riding it) as its foot.
public struct SkyPanel<Content: View>: View {
    let showsWave: Bool
    let showsBoat: Bool
    let footSpacing: CGFloat
    let content: Content

    /// `footSpacing` is the gap between the content and the wave's box (the
    /// boat rises 9 pt into it).
    public init(showsWave: Bool = true, showsBoat: Bool = true, footSpacing: CGFloat = 16, @ViewBuilder content: () -> Content) {
        self.showsWave = showsWave
        self.showsBoat = showsBoat
        self.footSpacing = footSpacing
        self.content = content()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content
                .padding(.horizontal, WB.Metric.panelPaddingSide)
                .padding(.top, WB.Metric.panelPaddingTop)
                .padding(.bottom, showsWave ? 0 : WB.Metric.panelPaddingTop)
            if showsWave { WaveFoot(showsBoat: showsBoat).padding(.top, footSpacing) }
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
    let action: Action

    public init(
        answer: Answer, style: ClockStyle, narrow: Bool = false, showsBoat: Bool = true, @ViewBuilder action: () -> Action
    ) {
        self.answer = answer
        self.style = style
        self.narrow = narrow
        self.showsBoat = showsBoat
        self.action = action()
    }

    public var body: some View {
        // Without an action the text needs the room the action's tap target gave it.
        SkyPanel(showsBoat: showsBoat, footSpacing: Action.self == EmptyView.self ? 32 : 16) {
            VStack(alignment: .leading, spacing: 0) {
                AnswerText(answer: answer, style: style, narrow: narrow)
                // Stops growing where the detail does, so at the largest sizes
                // the panel still reads number, detail, then the action.
                action.dynamicTypeSize(...AnswerText.supportingTextLimit)
            }
        }
    }
}

public extension AnswerPanel where Action == EmptyView {
    init(answer: Answer, style: ClockStyle, narrow: Bool = false, showsBoat: Bool = true) {
        self.init(answer: answer, style: style, narrow: narrow, showsBoat: showsBoat) { EmptyView() }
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
    let numberBaseSize: CGFloat
    @ScaledMetric(relativeTo: .largeTitle) private var numberScale: CGFloat = 1
    @ScaledMetric(relativeTo: .largeTitle) private var headlineBase: CGFloat = WBType.headline
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// `numberSize` overrides the number's base size; `compact` uses the
    /// watch's smaller lead, detail and next lines.
    public init(answer: Answer, style: ClockStyle, narrow: Bool = false, numberSize: CGFloat? = nil, compact: Bool = false) {
        self.answer = answer
        self.style = style
        self.narrow = narrow
        self.compact = compact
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
        .accessibilityLabel(Engine.spokenSummary(answer, style: style))
        .accessibilityAddTraits(.updatesFrequently)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            if answer.state == .leave, let parts = answer.text.headlineParts {
                Text(parts.lead).font(leadFont).tracking(-0.22).foregroundStyle(WB.blue)
                figures(parts).padding(.top, -0.06 * numberSize)
            } else {
                Text(answer.text.headline)
                    .font(.wbHeadline(headlineSize))
                    .tracking(-0.02 * headlineSize)
                    .lineSpacing(-0.1 * headlineSize)
                    .foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Everything under the headline stops growing at AX3, so at the
            // largest sizes it stays clearly below the 64 pt headline, in order.
            DotSeparatedText(answer.text.detail, dot: WB.blue)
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
            HStack(alignment: .firstTextBaseline, spacing: unitSize * 0.4) {
                ForEach(Array(parts.figures.enumerated()), id: \.offset) { _, f in figure(f) }
            }
            VStack(alignment: .leading, spacing: -0.1 * numberSize) {
                ForEach(Array(parts.figures.enumerated()), id: \.offset) { _, f in figure(f) }
            }
        }
    }

    private func figure(_ f: HeadlineParts.Figure) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: WBType.unitGap * numberSize / WBType.number) {
            Text(f.number).font(.wbNumber(numberSize)).tracking(-0.035 * numberSize).foregroundStyle(WB.ink)
            if let unit = f.unit {
                Text(unit).font(.wbUnit(unitSize)).tracking(-0.01 * unitSize).foregroundStyle(WB.ink)
            }
        }
        .fixedSize()
    }

}

/// A note or notice sentence: a 15 pt `blue` ⓘ, then the sentence in `ink`.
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
            Image(systemName: symbol).font(.wbNote).foregroundStyle(WB.blue).accessibilityHidden(true)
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

/// The panel's foot: one static wave line, edge to edge, with the owner's mark
/// riding the crest 52 pt from the trailing edge. The boat is dropped below
/// 120 pt of width. Nothing here moves.
public struct WaveFoot: View {
    let showsBoat: Bool
    let height: CGFloat

    public init(showsBoat: Bool = true, height: CGFloat = 34) {
        self.showsBoat = showsBoat
        self.height = height
    }

    public var body: some View {
        WaveShape()
            .stroke(WB.blue.opacity(0.7), style: StrokeStyle(lineWidth: 2, lineCap: .round))
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .overlay(alignment: .topTrailing) {
                GeometryReader { g in
                    if showsBoat, g.size.width >= 120 {
                        let scale = height / 34
                        WhenBoatMark()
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

// MARK: Rows

/// One upcoming sailing: departure, leave-by (or the status word), optional bell.
public struct SailingRowModel: Identifiable, Hashable, Sendable {
    public var id: String
    public var departure: String
    /// The engine's `tomorrow`, `Mon` or `Mon Dec 14` under the time when the
    /// boat departs on another day than today (`Labels.rowDay`); nil today.
    public var day: String?
    public var leaveBy: String
    public var status: String?
    /// Cancelled or skipping this stop: the time is struck through.
    public var struck: Bool
    public var selected: Bool
    public var armed: Bool
    public var spokenDeparture: String
    /// ` tomorrow`, ` on Mon`: said after `5:20 PM ferry`; empty today.
    public var spokenDay: String
    public var spokenLeaveBy: String
    public var armedAt: String?

    public init(
        id: String, departure: String, day: String? = nil, leaveBy: String, status: String?, struck: Bool = false, selected: Bool,
        armed: Bool, spokenDeparture: String, spokenDay: String = "", spokenLeaveBy: String, armedAt: String?
    ) {
        self.id = id
        self.departure = departure
        self.day = day
        self.leaveBy = leaveBy
        self.status = status
        self.struck = struck
        self.selected = selected
        self.armed = armed
        self.spokenDeparture = spokenDeparture
        self.spokenDay = spokenDay
        self.spokenLeaveBy = spokenLeaveBy
        self.armedAt = armedAt
    }
}

/// A 48 pt row, columns `64 | flex | 28`, with a `rule` hairline. A boat on
/// another day carries its day under the time (`5:20` over `tomorrow`), so a
/// time never describes another day's boat unlabelled. At accessibility
/// sizes the time sits above the leave-by so nothing truncates.
public struct SailingRow: View {
    let row: SailingRowModel
    @ScaledMetric(relativeTo: .body) private var timeColumn: CGFloat = WB.Metric.rowTimeColumn
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(_ row: SailingRowModel) { self.row = row }

    public var body: some View {
        let layout =
            typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 0))
        HStack(alignment: .center, spacing: 0) {
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.departure)
                        .font(.wbRowTime)
                        .foregroundStyle(row.status == nil ? WB.ink : WB.ink2)
                        .strikethrough(row.struck)
                    if let day = row.day {
                        Text(day).font(.wbFootnote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(minWidth: typeSize.isAccessibilitySize ? nil : timeColumn, alignment: .leading)
                Text(row.status ?? "leave \(row.leaveBy)")
                    .font(.wbRowLeave(selected: row.selected && row.status == nil))
                    .foregroundStyle(row.selected && row.status == nil ? WB.ink : WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            Group {
                if row.armed {
                    Image(systemName: "bell.fill").font(.wbNote).foregroundStyle(WB.blue)
                }
            }
            .frame(width: WB.Metric.rowTrailingColumn, alignment: .trailing)
        }
        .padding(.vertical, 10)
        .frame(minHeight: WB.Metric.rowHeight)
        .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [
                "\(row.spokenDeparture) ferry\(row.spokenDay)",
                row.status ?? "leave by \(row.spokenLeaveBy)",
                row.armedAt.map { "Reminder set for \($0)" },
            ].compactMap { $0 }.joined(separator: ", "))
    }
}

// MARK: Buttons

/// The filled primary button: `blue`, page-colored text (white in light mode),
/// radius 14, 50 tall.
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
            .background(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous).fill(WB.blue))
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
            .contentShape(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous))
    }
}

/// Text actions and links in `blue` (`Full timetable`, `Try again`).
public struct WBLinkButtonStyle: ButtonStyle {
    let font: Font
    public init(font: Font = .wbLink) { self.font = font }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(font)
            .foregroundStyle(WB.blue)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .frame(minHeight: WB.Metric.tapTarget)
            .contentShape(Rectangle())
    }
}
