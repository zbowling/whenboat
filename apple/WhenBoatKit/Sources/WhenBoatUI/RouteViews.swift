import SwiftUI
import WhenBoatKit
import WidgetKit

// MARK: Route

/// Two stops joined by a dashed ferry line (hollow FROM dot, filled TO dot),
/// with the direction caption on the FROM label and the round flip button
/// (docs/design/components.md "Route").
public struct RouteView: View {
    let caption: String?
    let from: String
    let to: String
    private var shortFrom: String?
    private var shortTo: String?
    let onFlip: (() -> Void)?
    let onChooseRoute: (() -> Void)?
    /// The commute model's route: each stop is its own button (a picker
    /// sheet opens on it), and the caption is heard as the engine says it.
    var spokenCaption: String?
    var onChooseFrom: (() -> Void)?
    var onChooseTo: (() -> Void)?
    /// The journey line (commute-model.md "The journey line"): the engine's
    /// `You · 0.6 mi away · 15 min walk` above FROM, nil for today's route.
    var you: YouLine?
    /// What a screen reader hears on FROM: the engine's `spokenFrom` (`From
    /// San Francisco Ferry Building, 0.6 miles away in a straight line, 15
    /// minutes' walk`); nil is `From {name}`.
    var spokenFrom: String?
    /// The dots fading out after TO: the trip goes on past the ferry.
    var continues = false
    /// The directions button (docs/design/directions.md): at the right end of
    /// the You line's row when it shows, else after FROM's name. Nil: none (the
    /// menu-bar popover, a terminal the travel table lacks).
    var directions: DirectionsControl?
    /// Route alerts for this route: the bell after TO's name. Nil: none (the
    /// menu-bar popover, a build or a rider without route alerts).
    var bell: RouteBellControl?
    /// The mode row (docs/design/mode-picker.md), between the You line and
    /// FROM, right of the dots: the leg it chooses. Nil: none.
    var modes: AnyView?
    /// On my way runs, so nothing here changes the trip: the stops are plain
    /// text and there is no flip button (commute-model.md "While a trip runs").
    var held = false
    @ScaledMetric(relativeTo: .caption2) private var labelLine: CGFloat = 13
    @ScaledMetric(relativeTo: .body) private var stopLine: CGFloat = 21

    public init(caption: String?, from: String, to: String, onFlip: (() -> Void)?, onChooseRoute: (() -> Void)? = nil) {
        self.caption = caption
        self.from = from
        self.to = to
        self.onFlip = onFlip
        self.onChooseRoute = onChooseRoute
    }

    /// Two stops, each a button named `From …` and `To …`: FROM is led by
    /// the engine's spoken caption (`Near you. From …`).
    /// `journey`: the main screen's, the engine's `youLine` (the line above
    /// FROM, when there is one, and what FROM is heard as), with the dots
    /// after TO; nil draws neither (the menu-bar popover, and WhenBoat's main
    /// screen, whose `RouteEndRow`s are above and below: FROM is then heard as `spokenFrom`).
    public init(
        caption: String?, spokenCaption: String?, from: TerminalRef, to: TerminalRef, held: Bool = false,
        onFlip: (() -> Void)?, onChooseFrom: @escaping () -> Void,
        onChooseTo: @escaping () -> Void, journey: YouLineResult? = nil, directions: DirectionsControl? = nil, modes: AnyView? = nil,
        spokenFrom: String? = nil, bell: RouteBellControl? = nil
    ) {
        self.init(caption: caption, from: from.name, to: to.name, onFlip: onFlip, onChooseRoute: nil)
        self.shortFrom = from.shortName.isEmpty ? nil : from.shortName
        self.shortTo = to.shortName.isEmpty ? nil : to.shortName
        self.spokenCaption = spokenCaption
        self.onChooseFrom = onChooseFrom
        self.onChooseTo = onChooseTo
        self.you = journey?.line
        self.spokenFrom = journey?.spokenFrom ?? spokenFrom
        self.continues = journey != nil
        self.directions = directions
        self.modes = modes
        self.bell = bell
        self.held = held
    }

    public var body: some View {
        // The You line spans the width above the stops (the flip button stays centred on them), and
        // its leg runs down into the FROM dot.
        VStack(alignment: .leading, spacing: 0) {
            if onChooseFrom != nil, let you {
                // Above FROM, so its 44 pt target wins the few points it reaches into FROM's row.
                YouRow(line: you, toFromDot: fromDotTop, directions: directions != nil, modesToFrom: modes == nil ? nil : Self.modesToFrom)
                    .directionsButton(directions, font: .wbZone, wholeLine: true)
                    .zIndex(1)
            }
            if let modes { modes.modeRowPlace(toFrom: Self.modesToFrom) }
            stopsAndFlip
        }
    }

    /// The mode row to the FROM button, whose words sit a few points inside its 44 pt.
    static let modesToFrom: CGFloat = 4

    private var stopsAndFlip: some View {
        HStack(alignment: .center, spacing: 12) {
            Group {
                if let onChooseFrom, let onChooseTo {
                    stopButtons(onChooseFrom, onChooseTo)
                } else if let onChooseRoute {
                    Button(action: onChooseRoute) { stops }.buttonStyle(.plain)
                } else {
                    stops
                }
            }
            .accessibilityElement(children: onChooseFrom == nil ? .ignore : .contain)
            .accessibilityLabel(onChooseFrom == nil ? spoken : "")
            .accessibilityHint(onChooseRoute == nil ? "" : String(localized: "Choose terminals", bundle: .module))
            if held {
                // The flip button's room, so the names keep their lines.
                Color.clear.frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
            } else if let onFlip {
                FlipButton(from: from, to: to, action: onFlip)
            }
        }
    }

    /// The button follows FROM's name when there's no You line to end.
    private var directionsAtFrom: DirectionsControl? { you == nil ? directions : nil }

    /// A stop's name, with the chevron while it is a control.
    private func stopName(_ name: String) -> some View {
        (held ? Text(verbatim: name) : StopChevron.name(name)).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1)
            .fixedSize(horizontal: false, vertical: true)
    }

    /// FROM's name, followed on its first line by the directions glyph's hidden copy (8 pt after it) when the button is there.
    @ViewBuilder private var fromName: some View {
        let name = stopName(shortFrom ?? from)
        if directionsAtFrom != nil {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                name
                DirectionsGlyph.placeholder.font(.wbStop).fixedSize()
            }
        } else {
            name
        }
    }

    /// TO's name, followed on its first line by the bell's hidden copy when there is one.
    @ViewBuilder private var toName: some View {
        let name = stopName(shortTo ?? to)
        if bell != nil {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                name
                RouteBellGlyph.placeholder.font(.wbStop).fixedSize()
            }
        } else {
            name
        }
    }

    /// Centre the dots on each stop's name, or on the caption above FROM.
    private var fromDotTop: CGFloat {
        Self.fromDotTop(captioned: caption != nil, stopLine: stopLine)
    }

    static func fromDotTop(captioned: Bool, stopLine: CGFloat) -> CGFloat {
        captioned ? max(0, (WB.Metric.tapTarget - stopLine) / 2 - 6) : dotInset
    }

    static let dotInset: CGFloat = (WB.Metric.tapTarget - 12) / 2

    /// One stop, heard as one element: a button that opens its picker, or plain text while a trip holds it.
    @ViewBuilder private func stop(_ action: @escaping () -> Void, hint: Text, @ViewBuilder name: () -> some View) -> some View {
        let words = name().frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
        if held {
            words.accessibilityElement(children: .ignore).accessibilityAddTraits(.isStaticText)
        } else {
            Button(action: action) { words.contentShape(Rectangle()) }
                .buttonStyle(StopButtonStyle())
                .accessibilityElement(children: .ignore)
                .accessibilityHint(hint)
                .accessibilityAddTraits(.isButton)
        }
    }

    /// The dots show which stop is which: `From` and `To` are heard, not shown.
    private func stopButtons(_ onFrom: @escaping () -> Void, _ onTo: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            stop(onFrom, hint: Text("Changes where you're leaving from.", bundle: .module)) {
                VStack(alignment: .leading, spacing: 2) {
                    if let caption { DotSeparatedText(caption).wbLabelStyle().wbSwaps() }
                    fromName.wbTradesPlaces([from, to], from: WB.Metric.tapTarget)
                }
            }
            .accessibilityLabel(
                [spokenCaption, spokenFrom ?? String(localized: "From \(from)", bundle: .module)].compactMap { $0 }
                    .joined(separator: Self.sentenceJoin)
            )
            .accessibilityIdentifier("route-from")
            .directionsButton(directionsAtFrom, font: .wbStop)
            stop(onTo, hint: Text("Changes where you're going.", bundle: .module)) {
                toName.wbTradesPlaces([from, to], from: -WB.Metric.tapTarget)
            }
            .accessibilityLabel(String(localized: "To \(to)", bundle: .module))
            .accessibilityIdentifier("route-to")
            .routeBell(bell, font: .wbStop)
        }
        .padding(.leading, 30)
        .overlay(alignment: .leading) {
            RouteLine(top: fromDotTop, bottom: Self.dotInset, continues: continues)
                .frame(width: 18)
        }
    }

    /// `EVENING · AUTOMATIC · FROM`: the engine's caption, then the label.
    /// When it wraps, it breaks at a dot and the dot isn't drawn, so `FROM`
    /// never starts a line with an orphaned `·`.
    private var fromLabel: String {
        [caption, String(localized: "From", bundle: .module)].compactMap { $0 }.joined(separator: DotSeparatedText.separator)
    }

    /// "Evening · Automatic. From … to …": the route is one element.
    private var spoken: String {
        [caption?.capitalized, String(localized: "From \(from) to \(to)", bundle: .module)].compactMap { $0 }
            .joined(separator: Self.sentenceJoin)
    }

    private static let sentenceJoin = L10n.tr(EngineLanguage.current, "punct.sentenceJoin")

    private var stops: some View {
        VStack(alignment: .leading, spacing: 2) {
            DotSeparatedText(fromLabel).wbLabelStyle()
            Text(from).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
            Text("To", bundle: .module).wbLabelStyle().padding(.top, 4)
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

/// The chevron that says a stop is a control (components.md "Route"): in
/// `blue`, like the flip button, glued to the name's last word by a
/// no-break space so it never starts a line alone. A pop-up button's
/// double chevron on the Mac, a pull-down's chevron elsewhere.
enum StopChevron {
    #if os(macOS)
    static let symbol = "chevron.up.chevron.down"
    static let font = Font.system(.footnote, weight: .semibold)
    #else
    static let symbol = "chevron.down"
    static let font = Font.system(.footnote, weight: .bold)
    #endif

    static func name(_ name: String) -> Text {
        Text("\(Text(verbatim: name))\u{00A0}\(Text(Image(systemName: symbol)).font(font).foregroundStyle(WB.blue))")
    }
}

/// A stop's button: a `panel` wash behind it while pressed or under the
/// pointer, a little wider than its text, never a resting surface (the
/// answer panel is the one surface).
struct StopButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { StopButtonBody(configuration: configuration) }
}

private struct StopButtonBody: View {
    let configuration: ButtonStyleConfiguration
    @State private var hovering = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        #if os(watchOS)
        washed
        #else
        washed.onHover { hovering = $0 }
        #endif
    }

    private var washed: some View {
        configuration.label
            .background {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(WB.panel)
                    .overlay {
                        RoundedRectangle(cornerRadius: 10, style: .continuous).fill(WB.blue.opacity(configuration.isPressed ? 0.12 : 0))
                    }
                    .padding(.horizontal, -8)
                    .opacity(configuration.isPressed || hovering ? 1 : 0)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: configuration.isPressed || hovering)
            }
    }
}

/// The transit-map line: hollow FROM dot, dashed line, filled TO dot, and
/// with `continues` the dots fading out after TO (components.md "The journey
/// line"): drawn below the TO dot, outside the line's frame, so they take no
/// room.
public struct RouteLine: View {
    var top: CGFloat
    var bottom: CGFloat
    var dot: CGFloat = 12
    var continues = false

    /// `top` and `bottom` inset the dots, to center them on the first and last lines.
    public init(top: CGFloat, bottom: CGFloat, dot: CGFloat = 12, continues: Bool = false) {
        self.top = top
        self.bottom = bottom
        self.dot = dot
        self.continues = continues
    }

    public var body: some View {
        VStack(spacing: dot / 4) {
            Circle().strokeBorder(WB.sea, lineWidth: dot * 2.5 / 12).frame(width: dot, height: dot)
            VerticalLine()
                .stroke(WB.routeLine, style: StrokeStyle(lineWidth: dot / 6, dash: [dot / 3, dot * 3.5 / 12]))
                .frame(width: 2)
                .frame(maxHeight: .infinity)
            Circle().fill(WB.sea).frame(width: dot, height: dot)
                .overlay(alignment: .top) {
                    if continues { FadingDots().offset(y: dot + FadingDots.gap) }
                }
        }
        .padding(.top, top)
        .padding(.bottom, bottom)
        .accessibilityHidden(true)
    }
}

/// After TO: three 3 pt `sea` dots, 6 pt apart, at 45 %, 25 % and 10 %. The
/// trip goes on past the ferry; nothing names where. Static (Reduce Motion
/// changes nothing), decorative and hidden from assistive tech.
public struct FadingDots: View {
    static let size: CGFloat = 3
    static let pitch: CGFloat = 6
    /// From the TO dot's edge to the first dot.
    static let gap: CGFloat = 4.5
    static let opacities: [Double] = [0.45, 0.25, 0.10]
    /// From the TO dot's bottom edge to the last dot's: 19.5 pt. Drawn outside
    /// the route's frame, so whatever follows the route leaves room for it.
    static var reach: CGFloat { gap + CGFloat(opacities.count) * size + CGFloat(opacities.count - 1) * (pitch - size) }

    public init() {}

    public var body: some View {
        VStack(spacing: Self.pitch - Self.size) {
            ForEach(Self.opacities, id: \.self) { Circle().fill(WB.sea.opacity($0)).frame(width: Self.size, height: Self.size) }
        }
        .fixedSize()
        .accessibilityHidden(true)
    }
}

/// The journey line's first row (components.md "The journey line"): the
/// engine's `You · 0.6 mi away · 15 min walk` in 13 pt `ink2` (`You` at
/// weight 500), broken only between its parts (no dot at a break), with
/// the dimmed You dot level with its first line and, when the line has a
/// leg, a short dotted leg down into the FROM dot (none far away: nothing
/// ties the rider to the terminal). Hidden from assistive tech: FROM speaks
/// it (`spokenFrom`). `toFromDot` is how far the FROM dot's top sits below
/// this row's bottom edge, less `gap`.
public struct YouRow: View {
    let line: YouLine
    let toFromDot: CGFloat
    /// The row ends, on its first line, in the directions glyph's hidden copy (`directionsButton` draws the button).
    var directions = false
    /// With the mode row between this row and FROM: the gap under that row. The leg runs on past it.
    var modesToFrom: CGFloat?
    @ScaledMetric(relativeTo: .footnote) private var firstLine: CGFloat = 16
    /// Between this row and the FROM row.
    @ScaledMetric(relativeTo: .footnote) private var fromGap: CGFloat = 10
    /// Between this row and the mode row's 44 pt target.
    static let toModes: CGFloat = 2
    private var gap: CGFloat { modesToFrom == nil ? fromGap : Self.toModes }
    /// From this row's gap to the FROM row: the mode row and the gap under it.
    private var modesSpan: CGFloat { modesToFrom.map { WB.Metric.tapTarget + $0 } ?? 0 }
    static let dot: CGFloat = 8
    static let column: CGFloat = 18

    public init(line: YouLine, toFromDot: CGFloat, directions: Bool = false, modesToFrom: CGFloat? = nil) {
        self.line = line
        self.toFromDot = toFromDot
        self.directions = directions
        self.modesToFrom = modesToFrom
    }

    public var body: some View {
        // `You` (the engine's first part) at weight 500, as the study sets it.
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            DotSeparatedText(line.text, styling: { i, t in i == 0 ? t.fontWeight(.medium) : t })
                .foregroundStyle(WB.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if directions {
                // The flip button's column, so the glyph never moves when the words change.
                DirectionsGlyph.placeholder.fixedSize().frame(width: WB.Metric.tapTarget)
            }
        }
        .font(.wbZone)
        .padding(.leading, 30)
        .overlay(alignment: .topLeading) {
            GeometryReader { g in
                let centre = firstLine / 2
                let mid = Self.column / 2
                Group {
                    if line.finding {
                        // The system's spinner in the dot's place while the first fix is on its way.
                        ProgressView().controlSize(.mini).tint(WB.ink2).frame(width: Self.dot, height: Self.dot)
                    } else {
                        Circle().fill(WB.ink2.opacity(0.6)).frame(width: Self.dot, height: Self.dot)
                    }
                }
                .position(x: mid, y: centre)
                if line.leg != nil {
                    LegPath(from: centre + Self.dot / 2 + 3, to: g.size.height + gap + modesSpan + toFromDot - 3, x: mid)
                        .stroke(WB.ink2.opacity(0.6), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.5, 4]))
                }
            }
            .frame(width: Self.column)
        }
        .padding(.bottom, gap)
        .accessibilityHidden(true)
    }
}

extension View {
    /// The mode row's place in a route block: its capsules start on the names'
    /// edge, right of the dots, `toFrom` above the FROM row.
    public func modeRowPlace(toFrom: CGFloat) -> some View {
        #if os(watchOS)
        let inset: CGFloat = 0
        #else
        let inset = TravelModeRow.capsuleInset
        #endif
        return frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 30 - inset)
            .padding(.bottom, toFrom)
    }
}

/// The dotted leg's path, from `from` to `to` down the column at `x`.
struct LegPath: Shape {
    var from: CGFloat
    var to: CGFloat
    var x: CGFloat

    func path(in r: CGRect) -> Path {
        var p = Path()
        guard to > from else { return p }
        p.move(to: CGPoint(x: x, y: from))
        p.addLine(to: CGPoint(x: x, y: to))
        return p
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
                    Text("From", bundle: .module).wbLabelStyle()
                    name(from)
                    Text("To", bundle: .module).wbLabelStyle().padding(.top, 3)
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
        .accessibilityLabel(String(localized: "From \(from) to \(to)", bundle: .module))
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
                .wbTurnsOver([from, to])
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .background(Circle().fill(WB.panel))
                .contentShape(Circle())
        }
        .buttonStyle(WBRoundButtonStyle())
        .accessibilityLabel(Text("Switch direction", bundle: .module))
        .accessibilityHint(String(localized: "Shows \(to) to \(from)", bundle: .module))
        #if !os(watchOS)
        .keyboardShortcut(.space, modifiers: [])
        #endif
    }
}
