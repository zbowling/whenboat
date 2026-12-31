import SwiftUI
import WhenBoatKit

// How full a lot is, drawn (docs/design/components.md "Parking"): the bar and
// the hour chart. The gradient's color is the boats' too (`BusyPeople.swift`). Always beside the engine's words, so both are hidden from
// VoiceOver or heard as those words.

/// Empty to full (docs/design/tokens.md "Fill"): the one place with colors beside blue.
private let fillStops: [(at: Double, hex: Int)] = [
    (0, 0x6EAEFF), (0.42, 0x3484E2), (0.58, 0x68BAAA), (0.74, 0xF0B040), (1, 0xD64E26),
]

private func color(_ r: Double, _ g: Double, _ b: Double) -> Color { Color(.sRGB, red: r, green: g, blue: b) }

private func components(_ hex: Int) -> [Double] {
    let (r, g, b) = WB.rgb(hex)
    return [r, g, b].map(Double.init)
}

/// The gradient's color at `percent`.
func fillColor(_ percent: Int) -> Color {
    let at = min(1, max(0, Double(percent) / 100))
    let i = min(fillStops.lastIndex { $0.at <= at } ?? 0, fillStops.count - 2)
    let (from, to) = (fillStops[i], fillStops[i + 1])
    let share = (at - from.at) / (to.at - from.at)
    let c = zip(components(from.hex), components(to.hex)).map { $0 + ($1 - $0) * share }
    return color(c[0], c[1], c[2])
}

/// The whole gradient is laid down and cut at the level, so a color always means the same level.
public struct FillBar: View {
    let percent: Int
    let height: CGFloat

    public init(_ percent: Int, height: CGFloat = 12) {
        self.percent = percent
        self.height = height
    }

    public var body: some View {
        Capsule().fill(WB.rule)
            .overlay {
                LinearGradient(
                    stops: fillStops.map { .init(color: fillColor(Int($0.at * 100)), location: $0.at) }, startPoint: .leading,
                    endPoint: .trailing
                )
                .mask(alignment: .leading) {
                    GeometryReader { g in Capsule().frame(width: g.size.width * CGFloat(min(100, max(0, percent))) / 100) }
                }
            }
            .frame(height: height)
            .accessibilityHidden(true)
    }
}

/// The usual day, one column an hour, the rider's hour outlined. The dashed line is a full lot.
public struct HourChart: View {
    let hours: [ParkingHour]
    let lang: String
    @Environment(\.dynamicTypeSize) private var typeSize
    private static let height: CGFloat = 120

    public init(_ hours: [ParkingHour], lang: String) { self.hours = hours; self.lang = lang }

    /// At accessibility text sizes every label would touch the next: every other one is left out.
    private var named: Set<Int> {
        let all = hours.indices.filter { hours[$0].label != nil }
        return Set(all.enumerated().filter { !typeSize.isAccessibilitySize || $0.offset % 2 == 0 }.map(\.element))
    }

    public var body: some View {
        let named = named
        VStack(spacing: 4) {
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(hours.indices, id: \.self) { i in
                    let shape = UnevenRoundedRectangle(
                        topLeadingRadius: 4, bottomLeadingRadius: 1, bottomTrailingRadius: 1, topTrailingRadius: 4)
                    shape.fill(fillColor(hours[i].percent))
                        .overlay { if hours[i].here { shape.strokeBorder(WB.ink, lineWidth: 2) } }
                        .frame(height: Self.height * CGFloat(max(2, hours[i].percent)) / 100)
                }
            }
            .frame(height: Self.height, alignment: .bottom)
            .overlay(alignment: .top) { FullLine().stroke(WB.ink2, style: .init(lineWidth: 1, dash: [3, 3])).frame(height: 1) }
            HStack(spacing: 4) {
                ForEach(hours.indices, id: \.self) { i in
                    // Sized by its column; the words may run past it.
                    Text(named.contains(i) ? hours[i].label ?? "" : " ")
                        .font(.wbFootnote).foregroundStyle(WB.ink2)
                        .lineLimit(1).fixedSize()
                        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(hours.map(\.spoken).joined(separator: L10n.tr(lang, "punct.sentenceJoin")))
    }
}

private struct FullLine: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.minX, y: rect.midY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        }
    }
}

/// How full the lot usually is for one boat: a small bar and its words, which
/// go under it when they don't fit beside it.
struct LotCell: View {
    let row: ParkingRows.Row

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                bar; words.lineLimit(1)
            }
            VStack(alignment: .leading, spacing: 4) {
                bar; words.fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.top, 2)
        .padding(.trailing, WB.Metric.rowTrailingColumn)
    }

    private var bar: some View { FillBar(row.percent, height: 8).frame(width: 96) }
    private var words: some View { Text(row.label).font(.wbFootnote).foregroundStyle(WB.ink2) }
}

/// `Lot usually full from 8:10 AM`: the boats under it find the lot full, usually.
public struct LotFullDivider: View {
    let label: String

    public init(_ label: String) { self.label = label }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Rectangle().fill(fillColor(100)).frame(height: 2)
            Text(DotSeparatedText.keepingTogether(label))
                .font(.wbZone.bold()).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.vertical, 9)
                .accessibilityLabel(label)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
