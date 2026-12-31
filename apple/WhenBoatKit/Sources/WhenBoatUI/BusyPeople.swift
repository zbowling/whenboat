import SwiftUI
import WhenBoatKit

// How full a boat usually is, drawn (docs/design/components.md "How full the
// boat usually is"): people, the bike warning and the past trips. Always
// beside the engine's words, so the drawings are hidden from VoiceOver or
// heard as those words.

/// `filled` of `of` people, in the parking bar's color at the level.
public struct Crowd: View {
    let percent: Int
    let filled: Int
    let of: Int
    let size: CGSize
    let gap: CGFloat

    public init(percent: Int, filled: Int, of: Int, size: CGSize, gap: CGFloat) {
        self.percent = percent
        self.filled = filled
        self.of = of
        self.size = size
        self.gap = gap
    }

    public var body: some View {
        HStack(spacing: gap) {
            ForEach(0..<of, id: \.self) { i in
                PersonShape().fill(i < filled ? fillColor(percent) : WB.rule).frame(width: size.width, height: size.height)
            }
        }
        .accessibilityHidden(true)
    }
}

/// A head over shoulders, 10 by 14.
private struct PersonShape: Shape {
    func path(in rect: CGRect) -> Path {
        let k = min(rect.width / 10, rect.height / 14)
        let person = Path { p in
            p.addEllipse(in: CGRect(x: 2.4, y: 0, width: 5.2, height: 5.2))
            p.move(to: CGPoint(x: 0, y: 14))
            p.addLine(to: CGPoint(x: 0, y: 9.6))
            p.addCurve(to: CGPoint(x: 5, y: 6.2), control1: CGPoint(x: 0, y: 7.4), control2: CGPoint(x: 1.7, y: 6.2))
            p.addCurve(to: CGPoint(x: 10, y: 9.6), control1: CGPoint(x: 8.3, y: 6.2), control2: CGPoint(x: 10, y: 7.4))
            p.addLine(to: CGPoint(x: 10, y: 14))
            p.closeSubpath()
        }
        return person.applying(
            CGAffineTransform(translationX: rect.midX - 5 * k, y: rect.midY - 7 * k).scaledBy(x: k, y: k))
    }
}

/// The warning triangle, beside words that say the same.
public struct WarningSign: View {
    public init() {}

    public var body: some View {
        Image(systemName: "exclamationmark.triangle.fill")
            .symbolRenderingMode(.palette)
            .foregroundStyle(warningMark, warningFill)
            .accessibilityHidden(true)
    }
}

private let warningFill = fillColor(74)
/// The mark is dark in light and dark: the triangle is.
private let warningMark = Color(.sRGB, red: 11 / 255, green: 37 / 255, blue: 69 / 255)

/// A row's five people, then its words, only where the boat is busier or its
/// bike spots often fill. On one line where they fit.
struct BusyCell: View {
    let row: BusyRow
    @ScaledMetric(relativeTo: .footnote) private var scale: CGFloat = 1

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 9) {
                level
                bikes.fixedSize()
            }
            VStack(alignment: .leading, spacing: 2) {
                // Chosen without the bikes' words, which may wrap.
                ViewThatFits(in: .horizontal) {
                    level
                    VStack(alignment: .leading, spacing: 2) {
                        people
                        label
                    }
                }
                bikes
            }
        }
    }

    private var level: some View {
        HStack(spacing: 5) {
            people
            label.fixedSize()
        }
    }

    private var people: some View {
        Crowd(percent: row.percent, filled: row.icons, of: 5, size: CGSize(width: 8 * scale, height: 11 * scale), gap: 2)
            .padding(.vertical, 2)
    }

    @ViewBuilder private var label: some View {
        if let label = row.label { Text(label).font(.wbZone.bold()).foregroundStyle(WB.ink) }
    }

    @ViewBuilder private var bikes: some View {
        if let bikes = row.bikes {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                WarningSign()
                Text(bikes).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
            }
            .font(.wbFootnote)
        }
    }
}

/// The past trips: a column a trip for people, then for bikes, with the
/// boat's size as a dashed line across them. At accessibility text sizes the
/// columns can't hold their numbers, so each trip is a line of words.
public struct BusyTrips: View {
    let past: BusyPast
    let lang: String
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(_ past: BusyPast, lang: String) { self.past = past; self.lang = lang }

    public var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 8) {
                    line(past.people.limit)
                    line(past.bikes.limit)
                    ForEach(past.trips, id: \.self) { line($0.spoken) }
                }
            } else {
                // Each trip's words have its people and its bikes, so they are heard once, with the first chart.
                chart(past.people, \.people, heard: past.trips.map(\.spoken))
                chart(past.bikes, \.bikes, marksFull: true, heard: [])
            }
            VStack(alignment: .leading, spacing: 8) {
                line(past.how)
                line(past.source)
            }
        }
    }

    private func line(_ text: String) -> some View {
        Text(text).font(.wbSummary).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
    }

    private func chart(
        _ limit: BusyPast.Limit, _ count: KeyPath<BusyPast.Trip, Int>, marksFull: Bool = false, heard: [String]
    ) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) {
                    heading(limit.title)
                    Spacer(minLength: 12)
                    line(limit.limit).fixedSize()
                }
                VStack(alignment: .leading, spacing: 2) {
                    heading(limit.title)
                    line(limit.limit)
                }
            }
            TripColumns(
                counts: past.trips.map { $0[keyPath: count] }, days: past.trips.map(\.day), limit: limit.of, marksFull: marksFull)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(([limit.title, limit.limit] + heard).joined(separator: L10n.tr(lang, "punct.sentenceJoin")))
    }

    private func heading(_ text: String) -> some View { Text(text).font(.wbSummary.bold()).foregroundStyle(WB.ink) }
}

private struct TripColumns: View {
    let counts: [Int]
    let days: [String]
    let limit: Int
    /// A trip at or over the limit is orange.
    let marksFull: Bool
    private static let height: CGFloat = 84
    @ScaledMetric(relativeTo: .caption) private var number: CGFloat = 18

    private var top: CGFloat { CGFloat(max(limit, 1, counts.max() ?? 1)) }
    private func tall(_ n: Int) -> CGFloat { Self.height * CGFloat(n) / top }

    var body: some View {
        VStack(spacing: 5) {
            HStack(alignment: .bottom, spacing: 6) {
                ForEach(counts.indices, id: \.self) { i in
                    UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 1, bottomTrailingRadius: 1, topTrailingRadius: 4)
                        .fill(marksFull && limit > 0 && counts[i] >= limit ? fillColor(80) : fillColor(42))
                        .frame(height: max(2, tall(counts[i])))
                        .frame(maxWidth: .infinity)
                }
            }
            .frame(height: Self.height + number, alignment: .bottom)
            .overlay(alignment: .bottom) {
                DashedLine().stroke(WB.ink2.opacity(0.6), style: .init(lineWidth: 1, dash: [3, 3])).frame(height: 1)
                    .padding(.bottom, tall(limit))
            }
            // Over the dashed line, where the two meet.
            .overlay(alignment: .bottom) {
                HStack(alignment: .bottom, spacing: 6) {
                    ForEach(counts.indices, id: \.self) { i in
                        Text(String(counts[i])).font(.wbFootnote).foregroundStyle(WB.ink2).lineLimit(1).minimumScaleFactor(0.7)
                            .padding(.horizontal, 1)
                            .background(WB.bg)
                            .padding(.bottom, max(2, tall(counts[i])) + 1)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
            HStack(alignment: .top, spacing: 6) {
                ForEach(days.indices, id: \.self) { i in
                    // `Oct` over `14` where the two don't fit side by side.
                    Text(days[i]).font(.wbFootnote).foregroundStyle(WB.ink2).multilineTextAlignment(.center)
                        .minimumScaleFactor(0.8).lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity)
                }
            }
        }
    }
}

private struct DashedLine: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.minX, y: rect.midY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        }
    }
}
