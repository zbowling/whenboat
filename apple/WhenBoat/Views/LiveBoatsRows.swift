import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// A boat's facts under its row in Live boats: each label beside its value.
struct BoatFactsTable: View {
    let rows: [Labels.BoatFact]
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .footnote) private var labelWidth: CGFloat = 84

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(rows) { row in
                // At the largest text sizes the label goes over its value.
                let layout =
                    typeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                    : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
                layout {
                    Text(verbatim: row.label).foregroundStyle(WB.ink2)
                        .frame(width: typeSize.isAccessibilitySize ? nil : labelWidth, alignment: .leading)
                    Text(verbatim: row.value).foregroundStyle(WB.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityElement(children: .combine)
            }
        }
        .font(.wbFootnote)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.bottom, 12)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("live-boat-facts")
    }
}

/// The heading over a route's boats, with the route's color as its boats have on the map.
struct LiveBoatsHead: View {
    let title: Text
    var color: String?

    var body: some View {
        HStack(spacing: 8) {
            if let hex = color, hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) {
                RoundedRectangle(cornerRadius: 3).fill(routeColor(rgb)).frame(width: 12, height: 12)
                    .accessibilityHidden(true)
            }
            title
        }
        .wbLabelStyle()
        .accessibilityAddTraits(.isHeader)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, 22)
        .padding(.bottom, 4)
    }
}
