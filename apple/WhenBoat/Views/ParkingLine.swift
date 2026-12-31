import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The parking line under the answer (docs/flows/parking.md): one line for a
/// rider who drives to the terminal, its details on a tap. The words are the
/// engine's (`Parking.text`). It never changes the answer, a row or a leave alert.
struct ParkingLine: View {
    let text: ParkingText
    let lang: String
    /// The screen's, so a change of its layout (the text size, a turn) keeps the details open.
    @Binding var open: Bool

    @Environment(\.wbMoves) private var moves

    private var demo: String? { text.demo ? String(localized: "Demo") : nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(moves ? (open ? WBMoves.settleAfter : WBMoves.settle) : nil) { open.toggle() }
            } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        ViewThatFits(in: .horizontal) {
                            HStack(alignment: .firstTextBaseline, spacing: 8) { heading }
                            VStack(alignment: .leading, spacing: 2) { heading }
                        }
                        if let fill = text.fill { FillBar(fill.percent).padding(.top, 5).padding(.bottom, 4) }
                        if let detail = text.detail {
                            DotSeparatedText(detail).font(.wbSummary).foregroundStyle(WB.ink2)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.down")
                        .rotationEffect(.degrees(open ? -180 : 0))
                        .wbGlides(open)
                        .font(.wbAction)
                        .foregroundStyle(WB.accent)
                }
                .padding(.vertical, 8)
                .frame(minHeight: WB.Metric.tapTarget)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel([text.spoken, demo].compactMap { $0 }.joined(separator: L10n.tr(lang, "punct.spokenSeparator")))
            .accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
            .accessibilityIdentifier("parking-line")
            if open { facts.padding(.top, 4).padding(.bottom, 12).wbUnfolds() }
            Rectangle().fill(WB.rule).frame(height: 1)
        }
    }

    @ViewBuilder private var heading: some View {
        Text(DotSeparatedText.keepingTogether(text.title))
            .font(.wbAction).foregroundStyle(WB.ink)
            .fixedSize(horizontal: false, vertical: true)
        if let demo {
            Text(demo).font(.wbSummary.bold()).foregroundStyle(WB.ink2)
        }
    }

    /// Price, how to pay, spaces, how full, and the source, a link to its page.
    private var facts: some View {
        let headings = Parking.headings(lang: lang)
        return VStack(alignment: .leading, spacing: 10) {
            fact(headings.price, text.facts.price)
            if !text.facts.pay.isEmpty { fact(headings.pay, text.facts.pay) }
            fact(headings.spaces, text.facts.spaces)
            fact(headings.full, text.facts.full) { if !text.hours.isEmpty { HourChart(text.hours, lang: lang) } }
            VStack(alignment: .leading, spacing: 0) {
                label(headings.source)
                if let url = URL(string: text.facts.sourceURL) {
                    ForEach(text.facts.source, id: \.self) { line in
                        Link(destination: url) {
                            Text(line).font(.wbNote).foregroundStyle(WB.accent)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                                .frame(minHeight: WB.Metric.tapTarget, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                        .accessibilityIdentifier("parking-source")
                    }
                }
            }
        }
    }

    private func label(_ heading: String) -> some View {
        Text(heading).font(.wbSummary).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
    }

    private func fact(_ heading: String, _ lines: [String], @ViewBuilder above: () -> some View = { EmptyView() }) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            label(heading)
            above()
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text(DotSeparatedText.keepingTogether(line)).font(.wbNote).foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
