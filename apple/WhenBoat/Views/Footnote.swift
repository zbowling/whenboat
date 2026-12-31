import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The engine's footnote (`Walk 15 min + 5 min margin`, …) with this
/// platform's own segments where the engine leaves its `operator`
/// placeholder: the engine's operator words (`San Francisco Bay Ferry
/// timetable`, `Golden Gate Ferry usual schedule`, or `Demo timetable`, the
/// visible synthetic marker), and the realtime word.
/// Broken only at a dot; heard as the engine's spoken segments. A segment
/// with a link (`© OpenStreetMap contributors` with any band label) opens
/// it, and VoiceOver offers it as an action.
struct Footnote: View {
    struct Content: Hashable {
        var text: String
        var spoken: String
        /// Each linked segment's text and where it goes.
        var links: [String: URL] = [:]
    }

    let content: Content
    @Environment(\.openURL) private var openURL

    init(_ content: Content) { self.content = content }

    /// Without a link it is plain text, with no actions for VoiceOver or Voice
    /// Control to offer. With one (A11Y-IOS-01) the element is a tap target
    /// tall, the room below its words, and a finger has the link's own 44 pt
    /// target, which reaches into that room (`DotSeparatedText.linkReach`).
    /// (Drawing the element's frame past its words instead, over its
    /// neighbours, kept the room but made Xcode's accessibility audit time out
    /// on the screen, so it would go unaudited.)
    var body: some View {
        let linked = !content.links.isEmpty
        let text = DotSeparatedText(content.text, links: content.links)
            .font(.wbFootnote).foregroundStyle(WB.ink2)
            .lineSpacing(2.4)
            .frame(maxWidth: linked ? .infinity : nil, minHeight: linked ? WB.Metric.tapTarget : nil, alignment: .topLeading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(content.spoken)
        if linked {
            text.accessibilityActions {
                ForEach(content.links.keys.sorted(), id: \.self) { text in
                    Button(text) { if let url = content.links[text] { openURL(url) } }
                }
            }
        } else {
            // Text, not a control: without the trait the combined element reads as one to the audit.
            text.accessibilityAddTraits(.isStaticText)
        }
    }

    /// The links of `segments` (the footnote's, or the reminder sheet's caption).
    nonisolated static func links(_ segments: [FootnoteSegment]) -> [String: URL] {
        var links: [String: URL] = [:]
        for s in segments {
            if let text = s.text, let url = s.url.flatMap(URL.init(string:)) { links[text] = url }
        }
        return links
    }

    /// WhenBoat's: the operator's timetable (or `Demo timetable`) and the realtime word.
    nonisolated static func content(_ state: ClockState) -> Content {
        content(state, operatorWords: [state.operatorLine, realtime(state)])
    }

    /// The engine's segments, `operatorWords` at its placeholder: shown
    /// joined with ` · `, heard as sentences.
    nonisolated static func content(_ state: ClockState, operatorWords: [String?]) -> Content {
        let words = operatorWords.compactMap { $0 }
        return Content(
            text: state.footnote(operatorWords: words).joined(separator: " · "),
            spoken: state.footnoteSpoken(operatorWords: words),
            links: links(state.answer.footnote))
    }

    /// With minutes between a saved place and the ferry, the credit for the map they come from.
    nonisolated static func content(_ state: ClockState, ends: MainEnds?) -> Content {
        var c = content(state)
        let credit = TravelConstants.attributionText
        guard ends?.usesTable == true, !c.text.contains(credit) else { return c }
        c.text += " · " + credit
        c.spoken += L10n.tr(state.lang, "punct.sentenceJoin") + credit
        c.links[credit] = URL(string: TravelConstants.attributionUrl)
        return c
    }

    /// `Data provided by 511.org` with its link, for a screen that shows delays
    /// and cancellations apart from the answer; nil on a board without them.
    nonisolated static func realtimeCredit(_ state: ClockState) -> Content? {
        guard let s = state.answer.footnote.first(where: { $0.kind == .realtime }), let text = s.text else { return nil }
        return Content(text: text, spoken: s.spoken ?? text, links: links([s]))
    }

    /// `estimates delayed` while the operator's estimates are old. Fresh ones
    /// need no word: the engine's 511.org credit follows.
    nonisolated static func realtime(_ state: ClockState) -> String? {
        switch state.board.realtime.status {
        case .stale: String(localized: "estimates delayed")
        default: nil
        }
    }
}
