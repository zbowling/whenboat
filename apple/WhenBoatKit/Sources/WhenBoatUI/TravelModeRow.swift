import SwiftUI
import WhenBoatKit

#if !os(watchOS)  // The watch has no segmented picker and no location.
/// The mode row (docs/design/mode-picker.md): Settings' `Getting there`
/// choices as four glyphs in the engine's order, each segment at most 64 pt
/// wide, between the journey line and FROM (`RouteView`'s `modes`). No track, border or surface of its own; the chosen one sits in a
/// `panel` capsule with a 1.5 pt `accent` ring and an `accent` glyph (the
/// chosen half of Woodstock's direction switch, at icon size), the others are
/// `ink2`. No labels on screen: the words are Settings', and VoiceOver hears
/// a segmented `Getting there` picker named with the engine's labels
/// (`accessibilityRepresentation`, sized to the drawn row, as the direction
/// switch is). The caller passes the words in the rider's language: the
/// engine's choices (`Pace.gettingThereChoices(lang)`) and the group's name
/// from its own catalog, the one Settings' `Getting there` reads. Every tap
/// reaches `onChoose`, the chosen one's too: the caller decides what that
/// means (`Custom time` asks its time again).
///
/// With location off (`needsLocation`, the engine's `Needs your location`) every
/// way but `Custom time` is greyed. It still takes taps, and VoiceOver hears why.
///
/// `labelled` puts each glyph over its label, and the row fills the width.
public struct TravelModeRow: View {
    let options: [GettingThereOption]
    let selected: GettingThere?
    let label: String
    let needsLocation: String?
    let labelled: Bool
    let onChoose: (GettingThere) -> Void
    /// The glyph scales with text up to xxxLarge, while each segment stays a
    /// 44 pt target, so all four fit at 320 with room for a fifth. (A `.dynamicTypeSize` cap on
    /// the row wouldn't reach this metric: it reads the caller's size.)
    @ScaledMetric(relativeTo: .body) private var glyph: CGFloat = 18
    /// 18 pt at xxxLarge: body's 17 → 23 (Apple's Dynamic Type table).
    static let glyphCap: CGFloat = 18 * 23 / 17
    /// A segment with its label under the glyph.
    @ScaledMetric(relativeTo: .caption) private var labelledHeight: CGFloat = 62
    /// A segment's widest.
    static let segmentWidth: CGFloat = 64
    /// The capsule's inset from its segment's sides, and from the target's top and bottom.
    public static let capsuleInset: CGFloat = 2
    static let capsuleSlack: CGFloat = 4
    /// A control that needs location while it's off, here and in the answer panel.
    public static let greyed = 0.45

    public init(
        options: [GettingThereOption], selected: GettingThere?, label: String, needsLocation: String? = nil,
        labelled: Bool = false, onChoose: @escaping (GettingThere) -> Void
    ) {
        self.options = options
        self.selected = selected
        self.label = label
        self.needsLocation = needsLocation
        self.labelled = labelled
        self.onChoose = onChoose
    }

    public var body: some View {
        if needsLocation == nil {
            picker
        } else {
            // The segments speak for themselves: a segmented picker has no words for a greyed one.
            row
                .accessibilityElement(children: .contain)
                .accessibilityLabel(label)
                .accessibilityIdentifier("getting-there")
        }
    }

    private var row: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.id) { segment($0) }
        }
        .background {
            WBSlidingCapsule(
                chosen: options.firstIndex { $0.id == selected }, count: options.count, ring: WB.accent,
                inset: CGSize(width: Self.capsuleInset, height: labelled ? 0 : Self.capsuleSlack), corner: labelled ? 18 : nil)
        }
        .frame(maxWidth: width)
        .frame(height: height)
    }

    private var picker: some View {
        row.accessibilityRepresentation {
            // An explicit closure, not `set: onChoose` (the direction switch's IRGen note).
            Picker(label, selection: Binding(get: { selected }, set: { if let way = $0 { onChoose(way) } })) {
                ForEach(options, id: \.id) { Text($0.label).tag(Optional($0.id)) }
            }
            .pickerStyle(.segmented)
            // As wide as the drawn row, so VoiceOver's segments sit on the drawn ones.
            .frame(maxWidth: width)
            .frame(height: height)
            .accessibilityIdentifier(labelled ? "ends-way" : "getting-there")
        }
    }

    /// The row's widest.
    private var width: CGFloat { labelled ? .infinity : Self.segmentWidth * CGFloat(options.count) }

    /// The labels stop growing at xxxLarge, as the glyphs do.
    private var height: CGFloat { labelled ? min(labelledHeight, 92) : WB.Metric.tapTarget }

    private func segment(_ option: GettingThereOption) -> some View {
        let on = option.id == selected
        let needs = option.id == .other ? nil : needsLocation
        return Button {
            onChoose(option.id)
        } label: {
            VStack(spacing: 3) {
                Image(systemName: Self.symbol(option.id)).font(.system(size: min(glyph, Self.glyphCap), weight: .regular))
                if labelled {
                    Text(option.label).font(.wbZone).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
                        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                        .padding(.horizontal, 7)
                }
            }
            .foregroundStyle(on ? WB.accent : WB.ink2)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .opacity(needs == nil ? 1 : Self.greyed)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(option.label)
        .accessibilityValue(needs ?? "")
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// Each `Getting there` choice's glyph, here and in Settings, so the two
    /// never differ (a UI choice; the words are the engine's): `bicycle` for
    /// Bike (travel-time.md "Bike" B4), and a quiet glyph for each of the
    /// others so the list reads as one.
    public static func symbol(_ way: GettingThere) -> String {
        switch way {
        case .walk: "figure.walk"
        case .bike: "bicycle"
        case .drive: "car"
        case .other: "slider.horizontal.3"
        }
    }
}
#endif
