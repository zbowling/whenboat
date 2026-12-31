import SwiftUI
import WhenBoatKit

// One end of the trip on the main screen, where the rider leaves from or when they need
// to be there (docs/design/arrive-by.md "The route block").

#if !os(watchOS)
public enum RouteEnd { case from, to }

/// What the row says once something is set.
public struct EndContent {
    public var title: String
    /// Between the title and the detail: the soonest there is, when the time can't be met.
    public var soonest: String?
    /// Under the title; ` · ` between its parts is layout.
    public var detail: String?
    /// The detail asks for the minutes, in blue: until then there is nothing to count.
    public var asks: Bool
    public var spoken: String
    /// The dots: false while the app has no minutes for this part.
    public var counted: Bool
    public var finding: Bool

    public init(
        title: String, soonest: String? = nil, detail: String?, asks: Bool = false, spoken: String, counted: Bool, finding: Bool = false
    ) {
        self.title = title
        self.soonest = soonest
        self.detail = detail
        self.asks = asks
        self.spoken = spoken
        self.counted = counted
        self.finding = finding
    }
}

/// One end of the trip in the route block (docs/design/arrive-by.md): where
/// the rider leaves from, above FROM, or where they go and when, below TO.
/// Its icon sits in the dots' column, and dots join it to its stop: a part of
/// the trip the app is counting. With nothing set it is one line of blue text
/// and no dots.
public struct RouteEndRow<Modes: View>: View {
    let end: RouteEnd
    let content: EndContent?
    /// The blue text with nothing set.
    let invite: String
    let clear: String
    /// The stop above or below shows a caption over its name, which moves its dot.
    let captioned: Bool
    /// Directions to FROM, at the end of the You line (docs/design/directions.md).
    let directions: DirectionsControl?
    let onOpen: () -> Void
    let onClear: () -> Void
    let modes: Modes
    @ScaledMetric(relativeTo: .body) private var stopLine: CGFloat = 21

    /// Between the title's top and the row's.
    private static var inset: CGFloat { 10 }
    private static var icon: CGFloat { 18 }

    public init(
        _ end: RouteEnd, content: EndContent?, invite: String, clear: String, captioned: Bool = false,
        directions: DirectionsControl? = nil, onOpen: @escaping () -> Void, onClear: @escaping () -> Void, @ViewBuilder modes: () -> Modes
    ) {
        self.end = end
        self.content = content
        self.invite = invite
        self.clear = clear
        self.captioned = captioned
        self.directions = directions
        self.onOpen = onOpen
        self.onClear = onClear
        self.modes = modes()
    }

    private var name: String { end == .from ? "leaving-from" : "arrive-by" }

    public var body: some View {
        if let content {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 12) {
                    Button(action: onOpen) { words(content) }
                        .buttonStyle(StopButtonStyle())
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(content.spoken)
                        .accessibilityAddTraits(.isButton)
                        .accessibilityIdentifier(name)
                        .directionsButton(directions, font: .wbZone)
                    clearButton
                }
                .padding(.leading, 30)
                modes
            }
            .overlay(alignment: .topLeading) { mark(content) }
        } else {
            Button(invite, action: onOpen)
                .buttonStyle(WBLinkButtonStyle(font: .wbNote.weight(.medium)))
                .multilineTextAlignment(.leading)
                .padding(.leading, 30)
                .accessibilityIdentifier("set-\(name)")
        }
    }

    private func words(_ c: EndContent) -> some View {
        // After the longer of the two lines, so the glyph's target never covers the title's chevron.
        HStack(alignment: .lastTextBaseline, spacing: 14) {
            lines(c)
            if directions != nil { DirectionsGlyph.placeholder.font(.wbZone).fixedSize() }
        }
        .padding(.vertical, Self.inset)
        .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func lines(_ c: EndContent) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            StopChevron.name(c.title).font(.wbStop).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
            if let soonest = c.soonest {
                Text(soonest).font(.wbZone.weight(.medium)).foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let detail = c.detail {
                DotSeparatedText(detail).font(.wbZone).foregroundStyle(c.asks ? WB.accent : WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var clearButton: some View {
        Button(action: onClear) {
            Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(WB.ink2)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(clear)
        .accessibilityIdentifier("clear-\(name)")
    }

    /// The icon, level with the title, and the dots to the stop, drawn past the row's edge.
    private func mark(_ c: EndContent) -> some View {
        GeometryReader { g in
            let mid = YouRow.column / 2
            let centre = Self.inset + stopLine / 2
            let reach = Self.icon / 2 + 4
            Group {
                if c.finding {
                    ProgressView().controlSize(.mini).tint(WB.ink2)
                } else {
                    Image(systemName: end == .from ? "mappin" : "flag.fill")
                        .font(.system(size: end == .from ? 17 : 14, weight: .semibold)).foregroundStyle(WB.sea)
                }
            }
            .frame(width: Self.icon, height: Self.icon)
            .position(x: mid, y: centre)
            if c.counted {
                let toDot = RouteView.fromDotTop(captioned: captioned, stopLine: stopLine)
                let leg =
                    end == .from
                    ? LegPath(from: centre + reach, to: g.size.height + toDot - 4, x: mid)
                    : LegPath(from: 4 - RouteView.dotInset, to: centre - reach, x: mid)
                leg.stroke(WB.ink2.opacity(0.6), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, dash: [0.5, 6]))
            }
        }
        .frame(width: YouRow.column)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
#endif
