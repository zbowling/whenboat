import SwiftUI
import WhenBoatKit

#if !os(watchOS)  // The watch has no segmented picker and no location.
/// The mode row (docs/design/mode-picker.md): Settings' `Getting there`
/// choices as five glyphs across the answer panel's width, in the engine's
/// order. No track, border or surface of its own; the chosen one sits in a
/// `panel` capsule with a 1.5 pt `accent` ring and an `accent` glyph (the
/// chosen half of Woodstock's direction switch, at icon size), the others are
/// `ink2`. No labels on screen: the words are Settings', and VoiceOver hears
/// a segmented `Getting there` picker named with the engine's labels
/// (`accessibilityRepresentation`, sized to the drawn row, as the direction
/// switch is). The caller passes the words in the rider's language: the
/// engine's choices (`Pace.gettingThereChoices(lang)`) and the group's name
/// from its own catalog, the one Settings' `Getting there` reads. Every tap
/// reaches `onChoose`, the chosen one's too: the caller decides what that
/// means (`Bus or another way` asks its time again).
public struct TravelModeRow: View {
    let options: [GettingThereOption]
    let selected: GettingThere
    let label: String
    let onChoose: (GettingThere) -> Void
    /// The glyph scales with text up to xxxLarge, while each segment stays a
    /// 44 pt target, so five always fit at 320. (A `.dynamicTypeSize` cap on
    /// the row wouldn't reach this metric: it reads the caller's size.)
    @ScaledMetric(relativeTo: .body) private var glyph: CGFloat = 20
    /// 20 pt at xxxLarge: body's 17 → 23 (Apple's Dynamic Type table).
    static let glyphCap: CGFloat = 20 * 23 / 17

    public init(
        options: [GettingThereOption], selected: GettingThere, label: String, onChoose: @escaping (GettingThere) -> Void
    ) {
        self.options = options
        self.selected = selected
        self.label = label
        self.onChoose = onChoose
    }

    public var body: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.id) { segment($0) }
        }
        .frame(maxWidth: .infinity)
        .frame(height: WB.Metric.tapTarget)
        .accessibilityRepresentation {
            // An explicit closure, not `set: onChoose` (the direction switch's IRGen note).
            Picker(label, selection: Binding(get: { selected }, set: { onChoose($0) })) {
                ForEach(options, id: \.id) { Text($0.label).tag($0.id) }
            }
            .pickerStyle(.segmented)
            .frame(height: WB.Metric.tapTarget)
            .accessibilityIdentifier("getting-there")
        }
    }

    private func segment(_ option: GettingThereOption) -> some View {
        let on = option.id == selected
        return Button {
            onChoose(option.id)
        } label: {
            Image(systemName: Self.symbol(option.id))
                .font(.system(size: min(glyph, Self.glyphCap), weight: .regular))
                .foregroundStyle(on ? WB.accent : WB.ink2)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background {
                    if on {
                        Capsule().fill(WB.panel).padding(.horizontal, 2)
                        Capsule().strokeBorder(WB.accent, lineWidth: 1.5).padding(.horizontal, 2)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(option.label)
    }

    /// Each `Getting there` choice's glyph, here and in Settings, so the two
    /// never differ (a UI choice; the words are the engine's): `bicycle` for
    /// Bike (travel-time.md "Bike" B4), and a quiet glyph for each of the
    /// others so the list reads as one.
    public static func symbol(_ way: GettingThere) -> String {
        switch way {
        case .walk: "figure.walk"
        case .bike: "bicycle"
        case .auto: "arrow.triangle.branch"
        case .drive: "car"
        case .other: "bus"
        }
    }
}
#endif
