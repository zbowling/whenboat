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

/// Where the countdown and the words under it are, in the column named `column`: the same however far it is scrolled.
public struct AnswerFrame: PreferenceKey {
    public static let column = "answer-column"
    public static let defaultValue = CGRect.zero
    public static func reduce(value: inout CGRect, nextValue: () -> CGRect) {
        let next = nextValue()
        if next != .zero { value = next }
    }
}

/// The answer in three levels of attention, inside the sky panel: the lead,
/// the number with its unit (or a one-line headline), the detail and the next
/// line, notes, the zone note, then the caller's remind action.
public struct AnswerPanel<Action: View>: View {
    let answer: Answer
    let style: ClockStyle
    let lang: String
    let narrow: Bool
    let showsBoat: Bool
    let footSpacing: CGFloat?
    let track: TrackFootInput?
    /// What a time to be there by adds (docs/design/arrive-by.md "The panel").
    let arrive: Arrive?
    let action: Action

    /// `footSpacing`: the gap between the words and the wave, when the caller
    /// sets it (Woodstock's 30 on a day with no boats); nil is WhenBoat's.
    /// `track`: the app's boat progress; the panel then speaks the track's
    /// `panelSpoken` (the answer plus `The 5:20 PM ferry is likely boarding`).
    /// `lang`: the language the engine worded the answer in (`ClockState.lang`),
    /// which the headline's layout split reads (`HeadlineParts`).
    public init(
        answer: Answer, style: ClockStyle, lang: String = EngineLanguage.current, narrow: Bool = false, showsBoat: Bool = true,
        footSpacing: CGFloat? = nil, track: TrackFootInput? = nil, arrive: Arrive? = nil, @ViewBuilder action: () -> Action
    ) {
        self.answer = answer
        self.style = style
        self.lang = lang
        self.narrow = narrow
        self.showsBoat = showsBoat
        self.footSpacing = footSpacing
        self.track = track
        self.arrive = arrive
        self.action = action()
    }

    public var body: some View {
        // Without an action the text needs the room the action's tap target gave it.
        SkyPanel(showsBoat: showsBoat, footSpacing: footSpacing ?? (Action.self == EmptyView.self ? 32 : 16), track: track) {
            VStack(alignment: .leading, spacing: 0) {
                AnswerText(answer: answer, style: style, lang: lang, narrow: narrow, spoken: track?.panelSpoken, arrive: arrive)
                    .background {
                        GeometryReader { Color.clear.preference(key: AnswerFrame.self, value: $0.frame(in: .named(AnswerFrame.column))) }
                    }
                // Stops growing where the detail does, so at the largest sizes
                // the panel still reads number, detail, then the action.
                action.dynamicTypeSize(...AnswerText.supportingTextLimit)
            }
        }
    }
}

public extension AnswerPanel where Action == EmptyView {
    init(
        answer: Answer, style: ClockStyle, lang: String = EngineLanguage.current, narrow: Bool = false, showsBoat: Bool = true,
        footSpacing: CGFloat? = nil, track: TrackFootInput? = nil, arrive: Arrive? = nil
    ) {
        self.init(
            answer: answer, style: style, lang: lang, narrow: narrow, showsBoat: showsBoat, footSpacing: footSpacing, track: track,
            arrive: arrive
        ) {
            EmptyView()
        }
    }
}

/// The panel's text: one accessibility element whose label is the engine's
/// spoken summary. When the answer's sailing changes its words rise into place
/// (a 200 ms cross-fade where the small moves are off); a new minute rolls the number.
public struct AnswerText: View {
    /// The largest size for the text under the headline (and the panel's action).
    public static let supportingTextLimit = DynamicTypeSize.accessibility3
    let answer: Answer
    let style: ClockStyle
    let lang: String
    let narrow: Bool
    let compact: Bool
    let heard: String
    let arrive: Arrive?
    let numberBaseSize: CGFloat
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .largeTitle) private var numberScale: CGFloat = 1
    @ScaledMetric(relativeTo: .largeTitle) private var headlineBase: CGFloat = WBType.headline
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.wbMoves) private var moves

    /// `numberSize` overrides the number's base size; `compact` uses the
    /// watch's smaller lead, detail and next lines. `spoken` is the label when
    /// the panel draws the track (`track.panelSpoken`), else `answer.spoken`.
    /// `lang`: the language the engine worded the answer in (`ClockState.lang`),
    /// which the headline's layout split reads (`HeadlineParts`).
    public init(
        answer: Answer, style: ClockStyle, lang: String = EngineLanguage.current, narrow: Bool = false, numberSize: CGFloat? = nil,
        compact: Bool = false, spoken: String? = nil, arrive: Arrive? = nil
    ) {
        self.answer = answer
        self.style = style
        self.lang = lang
        self.narrow = narrow
        self.compact = compact
        heard = spoken ?? answer.spoken
        self.arrive = arrive
        self.numberBaseSize = numberSize ?? (narrow ? WBType.numberNarrow : WBType.number)
    }

    private var leadFont: Font { compact ? .helvetica(15, .medium, relativeTo: .headline) : .wbLead }
    private var detailFont: Font { compact ? .helvetica(15, .medium, relativeTo: .body).monospacedDigit() : .wbDetail }
    private var nextFont: Font { compact ? .helvetica(14, relativeTo: .footnote).monospacedDigit() : .wbNext }

    private var numberSize: CGFloat { min(numberBaseSize * numberScale, WBType.numberCap) }
    private var unitSize: CGFloat { numberSize * WBType.unit / WBType.number }
    private var headlineSize: CGFloat { min(headlineBase * numberBaseSize / WBType.number, WBType.headlineCap) }
    /// The panel comes before the route at accessibility text sizes (`ClockBody`).
    private var spoken: String { arrive?.spoken(around: heard, lang: lang, soonest: typeSize.isAccessibilitySize) ?? heard }
    private var key: String { "\(answer.primary?.sailing.id ?? "-")|\(answer.state.rawValue)" }

    public var body: some View {
        ZStack(alignment: .topLeading) {
            content
                .id(key)
                .transition(reduceMotion ? .identity : moves ? WBMoves.words : .opacity)
        }
        .animation(reduceMotion ? nil : moves ? WBMoves.settle : .easeInOut(duration: 0.2), value: key)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(.updatesFrequently)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let problem = arrive?.problem { ArriveProblem(problem: problem).padding(.bottom, 14) }
            if answer.state == .leave || answer.state == .untimed, let parts = answer.headlineParts(lang: lang) {
                Text(parts.lead, innerTracking: -0.22).font(leadFont).foregroundStyle(WB.lead)
                figures(parts).padding(.top, -0.06 * numberSize)
            } else {
                // `Shuttle service` over `Suspended`.
                if let lead = answer.text.lead { Text(lead).font(leadFont).foregroundStyle(WB.lead).padding(.bottom, 2) }
                Self.headline(answer.text.headline, size: headlineSize)
                    .lineSpacing(-0.1 * headlineSize)
                    // `Leave now` is the answer itself; other headlines are plain ink.
                    .foregroundStyle(answer.state == .leaveNow ? WB.number : WB.ink)
                    // `Suspended` shrinks at the largest text sizes: a line per word, so no word breaks.
                    .lineLimit(answer.state == .suspended ? answer.text.headline.split(separator: " ").count : nil)
                    .minimumScaleFactor(answer.state == .suspended ? 0.5 : 1)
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
            // The lines at the top already say the soonest arrival.
            if let arrive, arrive.problem == nil, let there = arrive.there {
                DotSeparatedText(there.text, dot: WB.dot)
                    .font(detailFont).foregroundStyle(WB.ink).lineSpacing(1)
                    .dynamicTypeSize(...Self.supportingTextLimit)
                    .padding(.top, 2)
            }
            // With a time set, what missing this boat means stands in for `Next option`.
            if let next = arrive?.there == nil ? answer.text.next : arrive?.next?.text {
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
            Self.number(f.number, size: numberSize).foregroundStyle(WB.number).wbRolls(f.number)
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

/// The static foot: one wave line, edge to edge, with the WhenBoat mark riding
/// the crest 52 pt from the trailing edge. The boat is dropped below 120 pt of
/// width. Nothing here moves: widgets, the Live Activity, the watch and Siri's
/// snippet keep it (the app's answer panel draws `TrackFoot`). `accentable` marks the boat for a
/// widget's accented rendering mode.
public struct WaveFoot: View {
    let showsBoat: Bool
    let height: CGFloat
    let accentable: Bool
    @Environment(\.colorSchemeContrast) private var contrast

    public init(showsBoat: Bool = true, height: CGFloat = 34, accentable: Bool = false) {
        self.showsBoat = showsBoat
        self.height = height
        self.accentable = accentable
    }

    public var body: some View {
        // Under Increase Contrast at 100 % (`sea`), as the track draws it (TrackDrawing).
        WaveShape()
            .stroke(contrast == .increased ? WB.sea : WB.wave, style: StrokeStyle(lineWidth: 2, lineCap: .round))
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
    private let looksOff: Bool

    /// `looksOff` draws it off and leaves it working: `.disabled` drops a press that has already begun.
    public init(looksOff: Bool = false) { self.looksOff = looksOff }

    public func makeBody(configuration: Configuration) -> some View {
        let isEnabled = isEnabled && !looksOff
        configuration.label
            .font(.wbButton)
            // Off, its words still read: they can say what to do first.
            .foregroundStyle(isEnabled ? WB.bg : WB.ink2)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: WB.Metric.buttonHeight)
            .background(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous).fill(isEnabled ? WB.accent : WB.panel))
            .opacity(configuration.isPressed ? 0.8 : 1)
            .wbPress(configuration.isPressed)
            .contentShape(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous))
    }
}

/// The answer panel's filled button (`On my way`, `Stop`): as tall as its
/// words and 8 pt above and below, about 36, in a tap area at least 44 tall.
public struct WBPanelButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    public init() {}

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.wbButton)
            .foregroundStyle(WB.bg)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous).fill(WB.accent))
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
            .wbPress(configuration.isPressed)
            .frame(minHeight: WB.Metric.tapTarget)
            .contentShape(Rectangle())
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
            .wbPress(configuration.isPressed)
            .frame(minHeight: WB.Metric.tapTarget)
            .contentShape(Rectangle())
    }
}

// MARK: Forms

public extension View {
    /// A settings-style form (Settings and its pages, the reminder sheet, the
    /// trip picker): grouped, in `wbBody`.
    func wbForm() -> some View {
        formStyle(.grouped).font(.wbBody)
    }

    /// A form's secondary text (section headers and footers, a row's value
    /// such as Settings' version) in `ink2`, not the system's secondary
    /// label, which is #85858B on the grouped #F2F2F7 in light mode, 3.29:1
    /// (accessibility audit A11Y-IOS-03; `ink2` is 4.85:1 there). Each one
    /// is set where it is written: a style set on the whole form also
    /// recolors the steppers and the links.
    func wbFormNote() -> some View {
        foregroundStyle(WB.ink2)
    }
}

/// A form row with a value (`Version 1.0.0`): the value in `ink2` (see `wbFormNote`).
public struct WBValueRow: View {
    let title: String
    let value: String
    public init(_ title: String, value: String) {
        self.title = title
        self.value = value
    }

    public var body: some View {
        LabeledContent {
            Text(value).wbFormNote()
        } label: {
            Text(title)
        }
        // One element, `Version, 1.0.0`, as `LabeledContent(_:value:)` reads: with its own
        // content view the value would be an element of its own.
        .accessibilityElement(children: .combine)
    }
}
