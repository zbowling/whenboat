import SwiftUI
import WhenBoatKit
import WhenBoatUI

// Siri and Shortcuts snippets in the calm v3 style: the sky panel with the
// boat on the wave for the answer, plain rows for the list. Strings come from
// the engine verbatim (docs/domain/siri.md).

/// What an intent shows beside its dialog (`IntentAnswers.Shown`).
struct IntentSnippet: View {
    let shown: IntentAnswers.Shown
    let rows: [SailingRowData]

    /// Rows in the list snippet; the spoken answer reads the first three (`Voice.spokenRows`).
    static let rowLimit = 4

    @MainActor
    init(_ shown: IntentAnswers.Shown, ctx: IntentContext) {
        self.shown = shown
        if case .rows(let s) = shown {
            let armed = Set(ArmedReminder.load(from: ctx.defaults).map(\.key))
            rows = s.rows(limit: Self.rowLimit, armed: armed, now: ctx.now)
        } else {
            rows = []
        }
    }

    var body: some View {
        switch shown {
        case .answer(let s): AnswerSnippet(state: s)
        case .rows(let s): FerriesSnippet(state: s, rows: rows)
        // The dialog already shows and says the one sentence: no card repeating it.
        case .message: EmptyView()
        }
    }
}

/// The route as the engine writes it: `San Francisco → Alameda Seaplane`
/// shown, `San Francisco to Alameda Seaplane` to VoiceOver (never "right arrow").
private struct RouteText: View {
    let state: ClockState

    var body: some View {
        let line = Labels.routeLine(from: state.from, to: state.to, lang: state.lang)
        Text(line.text).accessibilityLabel(line.spoken)
    }
}

/// The answer, as on the main screen but sized for a snippet.
struct AnswerSnippet: View {
    let state: ClockState

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    RouteText(state: state)
                        .font(.helvetica(14, .medium, relativeTo: .footnote)).foregroundStyle(WB.ink2)
                    Spacer(minLength: 8)
                    if state.synthetic {
                        Text(verbatim: L10n.tr(state.lang, "operator.demo"))
                            .font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                    }
                }
                AnswerText(answer: state.answer, style: state.style, lang: state.lang, numberSize: 64, compact: true).padding(.top, 8)
            }
            .padding(.horizontal, WB.Metric.panelPaddingSide)
            .padding(.top, 20)
            WaveFoot(height: 28).padding(.top, 14)
        }
        .background(WB.panel)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }
}

/// The next sailings as plain rows, with the bell on an armed one.
struct FerriesSnippet: View {
    let state: ClockState
    let rows: [SailingRowData]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            RouteText(state: state)
                .font(.helvetica(14, .medium, relativeTo: .footnote)).foregroundStyle(WB.ink2)
                .padding(.bottom, 4)
            if rows.isEmpty {
                Text(state.answer.text.headline).font(.helvetica(22, .bold, relativeTo: .title2)).foregroundStyle(WB.ink)
                Text(state.answer.text.detail).font(.wbNext).foregroundStyle(WB.ink2).padding(.top, 4)
            } else {
                // No arrivals here: a glanceable surface (commute-model.md section 4).
                ForEach(rows) { SailingRow($0.model(arrivals: false)) }
            }
            if state.synthetic {
                Text(verbatim: L10n.tr(state.lang, "operator.demo")).font(.wbFootnote).foregroundStyle(WB.ink2).padding(.top, 8)
            }
        }
        .padding(.horizontal, WB.Metric.panelPaddingSide)
        .padding(.vertical, 16)
        .background(WB.bg)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }
}
