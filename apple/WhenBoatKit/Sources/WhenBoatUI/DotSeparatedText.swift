import SwiftUI

/// An engine string whose parts are joined by ` · ` (`Leave work by 5:00 ·
/// 5:20 ferry`, `EVENING · OUTSIDE COMMUTE HOURS · FROM`), laid out so no line
/// starts or ends with the dot: on one line when it fits, otherwise broken at
/// dots (a dot at a break isn't drawn) with as much as fits on each line, and
/// when even one part is too wide, one part per line, wrapping. The text
/// stays the engine's; `5:00 PM` and `15 min` never split across lines. A
/// part listed in `links` is a link (the footnote's `© OpenStreetMap
/// contributors`), whose tap area reaches `linkReach` above and below its
/// words: a finger's 44 pt without moving a line. With `trailingGlyph` the
/// last part ends in the directions glyph's hidden copy, `trailingGap` after
/// its words and glued to it: it moves with the last part, never alone on a
/// line (docs/design/directions.md; `directionsButton` draws the button).
public struct DotSeparatedText: View {
    nonisolated public static let separator = " · "
    /// How far a link's tap area reaches past its words, above and below: a
    /// footnote line (about 16 pt) and twice this make the 44 pt target.
    nonisolated public static let linkReach: CGFloat = 14
    @Environment(\.openURL) private var openURL
    let text: String
    let parts: [String]
    let dot: Color?
    let links: [String: URL]
    let styling: ((Int, Text) -> Text)?
    var trailingGlyph = false
    var trailingGap: CGFloat = 6

    /// `dot` colors the middle dot (the panel's detail uses `blue`); `links`
    /// maps a part's exact text to where it goes; `styling` restyles part `i`
    /// (a row's medium `leave 5:00` before its regular `arrives 5:45`), never
    /// its words.
    public init(_ text: String, dot: Color? = nil, links: [String: URL] = [:], styling: ((Int, Text) -> Text)? = nil) {
        self.text = text
        self.parts = text.components(separatedBy: Self.separator).map(Self.keepingTogether)
        self.dot = dot
        self.links = links
        self.styling = styling
    }

    /// The same text ending in the directions glyph's hidden copy, `gap` after the last part.
    public init(_ text: String, styling: ((Int, Text) -> Text)? = nil, trailingGlyph: Bool, gap: CGFloat = 6) {
        self.init(text, styling: styling)
        self.trailingGlyph = trailingGlyph
        self.trailingGap = gap
    }

    /// No-break spaces inside `5:00 PM` and `15 min`, so they wrap as one
    /// word, and after `arrives` in a row's `arrives 5:45`, so a part that has
    /// to wrap never leaves the word on one line and its time on the next (as
    /// on Android, `RowParts`). A number keeps its unit in every language the
    /// apps speak (`15 min`, `1 h`, `15 phút`, `1 giờ`, `5 minuto`, `1 oras`,
    /// `0.6 mi`, `3 km`), and a time its period (`5:00 p. m.`, `5:00 CH`).
    /// Chinese `31 分鐘` and `1 小時` also get a word joiner inside the unit,
    /// since a line may break between any two ideographs (never `31` / `分鐘`
    /// across lines). A gate's letter ending the text stays with its word
    /// (`Gate G`). Android's `TextLayout.kt` does the same.
    nonisolated public static func keepingTogether(_ text: String) -> String {
        text.replacingOccurrences(of: #"(\d) (AM|PM|SA|CH)(?!\p{L})"#, with: "$1\u{00A0}$2", options: .regularExpression)
            .replacingOccurrences(of: #"(\d) ([ap])\. m\."#, with: "$1\u{00A0}$2.\u{00A0}m.", options: .regularExpression)
            .replacingOccurrences(of: unit, with: "$1\u{00A0}$2", options: .regularExpression)
            .replacingOccurrences(of: #"(\d) ([分小])([鐘钟時时])"#, with: "$1\u{00A0}$2\u{2060}$3", options: .regularExpression)
            .replacingOccurrences(of: #"\barrives (\d)"#, with: "arrives\u{00A0}$1", options: .regularExpression)
            .replacingOccurrences(of: #" ([A-Z])$"#, with: "\u{00A0}$1", options: .regularExpression)
    }

    /// A number's unit in the engine's and the apps' words, every language.
    nonisolated static let unit = #"(\d) (min|minutos?|minutong|hr|h|mi|km|oras|phút|giờ)(?!\p{L})"#

    /// Every way to put the parts on lines in order, fewest lines first, and
    /// for the same count the fuller earlier lines first (greedy).
    nonisolated static func layouts(_ count: Int) -> [[Range<Int>]] {
        guard count > 1 else { return [[0..<count]] }
        var all: [[Range<Int>]] = []
        for mask in 0..<(1 << (count - 1)) {
            var lines: [Range<Int>] = []
            var start = 0
            for i in 1..<count where mask & (1 << (count - 1 - i)) != 0 {
                lines.append(start..<i)
                start = i
            }
            lines.append(start..<count)
            all.append(lines)
        }
        return all.sorted { a, b in
            a.count != b.count ? a.count < b.count : a.map(\.count).lexicographicallyPrecedes(b.map(\.count), by: >)
        }
    }

    /// One element that reads (and matches, for UI tests) the engine's string
    /// exactly, however it is broken into lines.
    public var body: some View {
        lines.accessibilityElement(children: .ignore).accessibilityLabel(text)
    }

    @ViewBuilder private var lines: some View {
        if parts.count < 2 {
            withGlyph(last: true) { linkTarget(0, piece(0).fixedSize(horizontal: false, vertical: true)) }
        } else {
            // Engine strings have two or three parts, the footnote up to six (a band
            // label, the attribution and demo markers); past six, one line or stacked.
            let options = parts.count <= 6 ? Self.layouts(parts.count) : [[0..<parts.count], parts.indices.map { $0..<($0 + 1) }]
            ViewThatFits(in: .horizontal) {
                ForEach(Array(options.dropLast().enumerated()), id: \.offset) { _, lines in
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(lines, id: \.lowerBound) { line in
                            self.line(line).lineLimit(1).fixedSize()
                        }
                    }
                }
                // One part per line, each free to wrap.
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(parts.indices, id: \.self) { i in
                        withGlyph(last: i == parts.count - 1) { linkTarget(i, piece(i).fixedSize(horizontal: false, vertical: true)) }
                    }
                }
            }
        }
    }

    /// One line: a single `Text`, or, when it holds a link, its runs side by
    /// side on one baseline so the link can take a larger tap area.
    @ViewBuilder private func line(_ line: Range<Int>) -> some View {
        withGlyph(last: line.upperBound == parts.count) { plainLine(line) }
    }

    /// `content`, followed on its first baseline by the glyph's hidden copy when it holds the last part.
    @ViewBuilder private func withGlyph(last: Bool, @ViewBuilder _ content: () -> some View) -> some View {
        if trailingGlyph, last {
            HStack(alignment: .firstTextBaseline, spacing: trailingGap) {
                content()
                DirectionsGlyph.placeholder.fixedSize()
            }
        } else {
            content()
        }
    }

    @ViewBuilder private func plainLine(_ line: Range<Int>) -> some View {
        if line.contains(where: isLink) {
            let runs = runs(line)
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                ForEach(Array(runs.enumerated()), id: \.offset) { n, run in
                    if run.count == 1, isLink(run.lowerBound) {
                        linkTarget(run.lowerBound, piece(run.lowerBound))
                    } else {
                        // The dots stay with the plain words beside a link, never a text of their own.
                        let before = n > 0 ? Text(" \(dotMark) ") : Text("")
                        let after = n < runs.count - 1 ? Text(" \(dotMark) ") : Text("")
                        Text("\(before)\(text(run))\(after)")
                    }
                }
            }
        } else {
            text(line)
        }
    }

    private func isLink(_ i: Int) -> Bool { parts.indices.contains(i) && links[parts[i]] != nil }

    /// `line` cut into runs: each link alone, the parts between it together.
    /// (The engine never puts two links side by side: its one link is the
    /// OpenStreetMap attribution.)
    private func runs(_ line: Range<Int>) -> [Range<Int>] {
        var out: [Range<Int>] = []
        var start = line.lowerBound
        for i in line where isLink(i) {
            if start < i { out.append(start..<i) }
            out.append(i..<(i + 1))
            start = i + 1
        }
        if start < line.upperBound { out.append(start..<line.upperBound) }
        return out
    }

    /// Part `i` as drawn by `view`; for a link, a tap `linkReach` above or
    /// below its words opens it too (on the words, the link itself does).
    @ViewBuilder private func linkTarget(_ i: Int, _ view: some View) -> some View {
        if isLink(i), let url = links[parts[i]] {
            view
                .padding(.vertical, Self.linkReach)
                .contentShape(Rectangle())
                .onTapGesture { openURL(url) }
                .padding(.vertical, -Self.linkReach)
        } else {
            view
        }
    }

    private var dotMark: Text { dot.map { Text("·").foregroundStyle($0) } ?? Text("·") }

    private func text(_ line: Range<Int>) -> Text {
        var out = piece(line.lowerBound)
        for i in line.dropFirst() {
            out = Text("\(out) \(dotMark) \(piece(i))")
        }
        return out
    }

    /// One part: plain text, or a link when `links` names it, as `styling` styles it.
    private func piece(_ i: Int) -> Text {
        guard parts.indices.contains(i) else { return Text("") }
        let part = parts[i]
        let plain: Text
        if let url = links[part] {
            var linked = AttributedString(part)
            linked.link = url
            plain = Text(linked)
        } else {
            plain = Text(part)
        }
        return styling?(i, plain) ?? plain
    }
}
