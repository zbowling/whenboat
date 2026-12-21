import SwiftUI
import WhenBoatKit

// The directions button (docs/design/directions.md, "Where the button
// sits"): one quiet `ink2` glyph the size of the text beside it, at the end
// of the journey line or after the FROM name's first line. The text it sits
// in draws a hidden copy of the glyph (`DirectionsGlyph.placeholder`), so
// the line wraps and aligns exactly as it would with the glyph in it; the
// button is drawn over that copy (`directionsButton`), outside the text's
// accessibility element, with a 44 pt target that doesn't grow the line. On
// the journey line the whole line is the target.

/// What the route block needs for the button: the words, the tap, and the
/// `Open directions in` sheet while it is asked for. Built by the app from
/// `DirectionsFlow`; nil draws no button.
public struct DirectionsControl {
    public struct Choice: Identifiable, Hashable {
        public var id: DirectionsApp
        public var name: String

        public init(id: DirectionsApp, name: String) {
            self.id = id
            self.name = name
        }
    }

    /// `Directions to San Francisco Ferry Building`.
    public var label: String
    /// `Opens Google Maps`, or `Choose a map app`.
    public var hint: String
    /// `Open directions in`.
    public var sheetTitle: String
    /// The sheet's apps, named; empty while it isn't asked for.
    public var choices: [Choice]
    public var tap: () -> Void
    public var pick: (DirectionsApp) -> Void
    /// Cancel, or the sheet went away.
    public var dismiss: () -> Void

    public init(
        label: String, hint: String, sheetTitle: String, choices: [Choice], tap: @escaping () -> Void,
        pick: @escaping (DirectionsApp) -> Void, dismiss: @escaping () -> Void
    ) {
        self.label = label
        self.hint = hint
        self.sheetTitle = sheetTitle
        self.choices = choices
        self.tap = tap
        self.pick = pick
        self.dismiss = dismiss
    }
}

/// Where the hidden copy of the glyph was laid out.
struct DirectionsAnchorKey: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) { value = value ?? nextValue() }
}

/// The glyph: SF Symbol `arrow.triangle.turn.up.right.diamond` as text, so it
/// takes the font, scales with it and sits on the text's baseline.
public enum DirectionsGlyph {
    static let symbol = "arrow.triangle.turn.up.right.diamond"
    /// How far the whole line's target reaches below it.
    static let lineReach: CGFloat = 4

    static var text: Text { Text(Image(systemName: symbol)) }

    /// The hidden copy the line lays out; the button is drawn over it.
    public static var placeholder: some View {
        text.hidden().anchorPreference(key: DirectionsAnchorKey.self, value: .bounds) { $0 }
    }
}

/// The button over the glyph's hidden copy: the glyph in `font` and `ink2`,
/// a 44 × 44 pt target centred on it, or `line`'s.
struct DirectionsButton: View {
    /// The target over a whole journey line, and the glyph's centre in it.
    struct Line {
        var size: CGSize
        var glyph: CGPoint
    }

    let control: DirectionsControl
    let font: Font
    var line: Line?

    var body: some View {
        Button(action: control.tap) {
            let glyph = DirectionsGlyph.text.font(font).foregroundStyle(WB.ink2)
            if let line {
                Color.clear
                    .frame(width: line.size.width, height: line.size.height)
                    .overlay { glyph.fixedSize().position(line.glyph) }
                    .contentShape(Rectangle())
            } else {
                glyph
                    .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                    .contentShape(Rectangle())
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(control.label)
        .accessibilityHint(control.hint)
        .accessibilityIdentifier("directions")
        #if os(macOS)
        .help(control.label)
        #endif
        // On iPad the system shows it as a popover from the button.
        .confirmationDialog(
            control.sheetTitle,
            isPresented: Binding(get: { !control.choices.isEmpty }, set: { if !$0 { control.dismiss() } }),
            titleVisibility: .visible
        ) {
            ForEach(control.choices) { choice in
                Button(choice.name) { control.pick(choice.id) }
            }
        }
    }
}

extension View {
    /// Draws `control`'s button over the glyph's hidden copy in this view
    /// (nothing without a control or a copy). After this view's own
    /// accessibility element, so the button is its own focus stop.
    /// `wholeLine`: this view is the journey line, and all of it is the
    /// target, at least 44 pt tall: up over the space above it, and `lineReach`
    /// below it (to the mode row's capsules).
    @ViewBuilder public func directionsButton(_ control: DirectionsControl?, font: Font, wholeLine: Bool = false) -> some View {
        if let control {
            overlayPreferenceValue(DirectionsAnchorKey.self) { anchor in
                if let anchor {
                    GeometryReader { g in
                        let r = g[anchor]
                        if wholeLine {
                            let bottom = g.size.height + DirectionsGlyph.lineReach
                            let height = max(WB.Metric.tapTarget, bottom)
                            DirectionsButton(
                                control: control, font: font,
                                line: .init(
                                    size: CGSize(width: g.size.width, height: height),
                                    glyph: CGPoint(x: r.midX, y: r.midY - (bottom - height)))
                            )
                            .position(x: g.size.width / 2, y: bottom - height / 2)
                        } else {
                            DirectionsButton(control: control, font: font).position(x: r.midX, y: r.midY)
                        }
                    }
                }
            }
        } else {
            self
        }
    }
}
