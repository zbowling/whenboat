import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// How full the panel's ferry usually is, under the answer
/// (docs/flows/how-full.md): the day first, so it reads as history, then the
/// level, ten people and the numbers, with the past trips on a tap. The words
/// are the engine's (`Busy.text`). It never changes the answer, a row's words or a reminder.
struct BusySection: View {
    let text: BusyText
    let lang: String
    /// Only a tap opens the past trips; another ferry closes them (`PanelDetails`).
    @Binding var open: Bool

    @Environment(\.wbMoves) private var moves

    private var eyebrow: String {
        [text.eyebrow, text.demo ? String(localized: "Demo") : nil].compactMap { $0 }.joined(separator: DotSeparatedText.separator)
    }

    /// `On past Wednesdays, Usually busier. About 175 people. …`: its lines after the level are whole sentences.
    private var spoken: String {
        let level = [text.eyebrow, text.demo ? String(localized: "Demo") : nil, text.title].compactMap { $0 }
            .joined(separator: L10n.tr(lang, "punct.spokenSeparator"))
        let join = L10n.tr(lang, "punct.sentenceJoin")
        return [level + join + text.detail, text.bikes.map { $0.title + join + $0.detail }].compactMap { $0 }.joined(separator: " ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(moves ? (open ? WBMoves.settleAfter : WBMoves.settle) : nil) { open.toggle() }
            } label: {
                HStack(spacing: 12) {
                    summary.frame(maxWidth: .infinity, alignment: .leading)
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
            .accessibilityLabel(spoken)
            .accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
            .accessibilityIdentifier("how-full")
            if open { BusyTrips(text.past, lang: lang).padding(.top, 8).padding(.bottom, 14).wbUnfolds() }
            Rectangle().fill(WB.rule).frame(height: 1)
        }
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(eyebrow).font(.wbFootnote.bold()).foregroundStyle(WB.ink2)
            Text(text.title).font(.wbAction).foregroundStyle(WB.ink)
            Crowd(percent: text.percent, filled: text.icons, of: 10, size: CGSize(width: 16, height: 22), gap: 9)
                .padding(.top, 5).padding(.bottom, 3)
            Text(text.detail).font(.wbSummary).foregroundStyle(WB.ink2)
            if let bikes = text.bikes {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    WarningSign()
                    VStack(alignment: .leading, spacing: 2) {
                        Text(bikes.title).fontWeight(.bold).foregroundStyle(WB.ink)
                        Text(bikes.detail).foregroundStyle(WB.ink2)
                    }
                }
                .font(.wbSummary)
                .padding(.top, 8)
            }
        }
        .multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true)
    }
}
