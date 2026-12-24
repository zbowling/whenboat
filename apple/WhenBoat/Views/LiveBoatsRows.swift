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
