import SwiftUI

/// An engine string whose parts are joined by ` · ` (`Leave work by 5:00 ·
/// 5:20 ferry`, `EVENING · OUTSIDE COMMUTE HOURS · FROM`), laid out so no line
/// starts or ends with the dot: on one line when it fits, otherwise broken at
/// dots (a dot at a break isn't drawn) with as much as fits on each line, and
/// when even one part is too wide, one part per line, wrapping. The text
/// stays the engine's; `5:00 PM` and `15 min` never split across lines. A
/// part listed in `links` is a link (the footnote's `© OpenStreetMap
/// contributors`).
public struct DotSeparatedText: View {
    nonisolated public static let separator = " · "
    let text: String
    let parts: [String]
    let dot: Color?
    let links: [String: URL]
    let styling: ((Int, Text) -> Text)?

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

    /// No-break spaces inside `5:00 PM` and `15 min`, so they wrap as one
    /// word, and after `arrives` in a row's `arrives 5:45`, so a part that has
    /// to wrap never leaves the word on one line and its time on the next (as
    /// on Android, `RowParts`).
    nonisolated public static func keepingTogether(_ text: String) -> String {
        text.replacingOccurrences(of: #"(\d) (AM|PM|min|hr)\b"#, with: "$1\u{00A0}$2", options: .regularExpression)
            .replacingOccurrences(of: #"\barrives (\d)"#, with: "arrives\u{00A0}$1", options: .regularExpression)
    }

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
            piece(0).fixedSize(horizontal: false, vertical: true)
        } else {
            // Engine strings have two or three parts, the footnote up to six (a band
            // label, the attribution and demo markers); past six, one line or stacked.
            let options = parts.count <= 6 ? Self.layouts(parts.count) : [[0..<parts.count], parts.indices.map { $0..<($0 + 1) }]
            ViewThatFits(in: .horizontal) {
                ForEach(Array(options.dropLast().enumerated()), id: \.offset) { _, lines in
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(lines, id: \.lowerBound) { line in
                            text(line).lineLimit(1).fixedSize()
                        }
                    }
                }
                // One part per line, each free to wrap.
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(parts.indices, id: \.self) { i in
                        piece(i).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private func text(_ line: Range<Int>) -> Text {
        var out = piece(line.lowerBound)
        for i in line.dropFirst() {
            let mark = dot.map { Text("·").foregroundStyle($0) } ?? Text("·")
            out = Text("\(out) \(mark) \(piece(i))")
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
