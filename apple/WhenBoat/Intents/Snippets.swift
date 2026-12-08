import SwiftUI
import WhenBoatKit
import WhenBoatUI

// Siri and Shortcuts snippets in the calm v3 style: the sky panel with the
// boat on the wave for the answer, plain rows for the list. Strings come from
// the engine verbatim.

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
        case .message(let text): MessageSnippet(text: text)
        }
    }
}

/// The route as the engine writes it: `San Francisco → Alameda Seaplane`.
private func routeText(_ s: ClockState) -> String { Labels.routeLine(from: s.from, to: s.to).text }

/// The answer, as on the main screen but sized for a snippet.
struct AnswerSnippet: View {
    let state: ClockState

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(routeText(state))
                        .font(.helvetica(14, .medium, relativeTo: .footnote)).foregroundStyle(WB.ink2)
                    Spacer(minLength: 8)
                    if state.synthetic {
                        Text("Demo timetable").font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                    }
                }
                AnswerText(answer: state.answer, style: state.style, numberSize: 64, compact: true).padding(.top, 8)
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
            Text(routeText(state))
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
                Text("Demo timetable").font(.wbFootnote).foregroundStyle(WB.ink2).padding(.top, 8)
            }
        }
        .padding(.horizontal, WB.Metric.panelPaddingSide)
        .padding(.vertical, 16)
        .background(WB.bg)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }
}

/// One engine sentence: no timetable on this device yet, the same terminal
/// twice, a pair no boat joins.
struct MessageSnippet: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.wbNext).foregroundStyle(WB.ink)
            .padding(WB.Metric.panelPaddingSide)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(WB.panel)
    }
}
