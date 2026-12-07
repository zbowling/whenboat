import SwiftUI
import WhenBoatKit
import WidgetKit

// MARK: Route

/// Two stops joined by a dashed ferry line (hollow FROM dot, filled TO dot),
/// with the direction caption on the FROM label and the round flip button.
public struct RouteView: View {
    let caption: String?
    let from: String
    let to: String
    let onFlip: (() -> Void)?
    let onChooseRoute: (() -> Void)?
    /// The commute model's route: each stop is its own button (a picker
    /// sheet opens on it), and the caption is heard as the engine says it.
    var spokenCaption: String?
    var onChooseFrom: (() -> Void)?
    var onChooseTo: (() -> Void)?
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
    public init(
        caption: String?, spokenCaption: String?, from: String, to: String, onFlip: (() -> Void)?, onChooseFrom: @escaping () -> Void,
        onChooseTo: @escaping () -> Void
    ) {
        self.init(caption: caption, from: from, to: to, onFlip: onFlip, onChooseRoute: nil)
        self.spokenCaption = spokenCaption
        self.onChooseFrom = onChooseFrom
        self.onChooseTo = onChooseTo
    }

    public var body: some View {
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
            .accessibilityHint(onChooseRoute == nil ? "" : "Choose terminals")
            if let onFlip { FlipButton(from: from, to: to, action: onFlip) }
        }
    }

    private func stopButtons(_ onFrom: @escaping () -> Void, _ onTo: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onFrom) {
                VStack(alignment: .leading, spacing: 2) {
                    DotSeparatedText(fromLabel).wbLabelStyle()
                    Text(from).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(spokenCaption.map { "\($0). " } ?? "")From \(from)")
            .accessibilityHint("Changes where you're leaving from.")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("route-from")
            Button(action: onTo) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("To").wbLabelStyle()
                    Text(to).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("To \(to)")
            .accessibilityHint("Changes where you're going.")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("route-to")
        }
        .padding(.leading, 30)
        .overlay(alignment: .leading) {
            RouteLine(top: max(0, (WB.Metric.tapTarget - stopLine - labelLine) / 2 + labelLine / 2 - 6), bottom: max(0, stopLine / 2 + 2))
                .frame(width: 18)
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
