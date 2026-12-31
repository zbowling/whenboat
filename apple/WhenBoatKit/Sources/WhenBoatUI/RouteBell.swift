import SwiftUI
import WhenBoatKit

// The bell after TO's name (docs/domain/route-alerts.md "The bell"): route
// alerts for the route on screen, filled while they are on. TO's words draw a
// hidden copy of the glyph, as FROM's do for the directions button, so the
// name wraps before it; the button is drawn over that copy with a 44 pt target.

/// What the route block needs for the bell. Built by the app; nil draws none.
public struct RouteBellControl {
    /// `Alerts for this route`.
    public var label: String
    public var on: Bool
    public var tap: () -> Void

    public init(label: String, on: Bool, tap: @escaping () -> Void) {
        self.label = label
        self.on = on
        self.tap = tap
    }
}

private struct BellAnchorKey: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) { value = value ?? nextValue() }
}

/// The glyph as text, so it takes the font and scales with it.
public enum RouteBellGlyph {
    static func text(on: Bool) -> Text { Text(Image(systemName: on ? "bell.fill" : "bell")) }

    /// The hidden copy the line lays out.
    public static var placeholder: some View {
        text(on: false).hidden().anchorPreference(key: BellAnchorKey.self, value: .bounds) { $0 }
    }
}

private struct RouteBellButton: View {
    let control: RouteBellControl
    let font: Font

    var body: some View {
        Button(action: control.tap) {
            RouteBellGlyph.text(on: control.on)
                .font(font)
                .foregroundStyle(WB.accent)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(WBRoundButtonStyle())
        .accessibilityLabel(control.label)
        .accessibilityAddTraits(control.on ? .isSelected : [])
        .accessibilityIdentifier("route-bell")
        #if os(macOS)
        .help(control.label)
        #endif
    }
}

extension View {
    /// Draws the bell over its hidden copy in this view. After this view's own
    /// accessibility element, so the bell is its own focus stop.
    @ViewBuilder public func routeBell(_ control: RouteBellControl?, font: Font) -> some View {
        if let control {
            overlayPreferenceValue(BellAnchorKey.self) { anchor in
                if let anchor {
                    GeometryReader { g in
                        let r = g[anchor]
                        RouteBellButton(control: control, font: font).position(x: r.midX, y: r.midY)
                    }
                }
            }
        } else {
            self
        }
    }
}
