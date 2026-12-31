import SwiftUI

// Tightens the space between a text's characters without cutting off the last one
// (docs/design/tokens.md "Type").

public extension Text {
    /// `string` with `tracking` between its characters, but not after the last one.
    ///
    /// `.tracking(_:)` and `.kerning(_:)` also take their amount off the last
    /// glyph's advance. A negative amount then pulls the text's frame into that
    /// glyph's ink, and SwiftUI clips a text's drawing to its frame: the `8` of
    /// `Leave here in 18 min` loses its right edge on iPhone.
    /// Here the last glyph keeps its whole advance, so its ink stays inside the
    /// frame, and the tightness between the glyphs is the same. The frame is
    /// `-tracking` wider than `.tracking(_:)` made it; where something sits to
    /// the right, take that back from the gap (`AnswerText`'s number and unit).
    ///
    /// The same holds for the last glyph of every line of a text that wraps:
    /// a wrapped text's frame is the width it was offered, and a line that
    /// only just fits by its tracked width would end inside its last glyph's
    /// ink. So a character before a space or a line break
    /// keeps its whole advance too, and the space takes that amount as well
    /// as its own: on one line the text is exactly as tight as before.
    ///
    /// Every negative tracking goes through here: SwiftLint's
    /// `negative_tracking` rule refuses `.tracking(-…)` and `.kerning(-…)`,
    /// and `TrackedTextTests` renders each tracked style as it is and cut at
    /// its frame's right edge, and expects the same pixels.
    init(_ string: String, innerTracking tracking: CGFloat) {
        var text = AttributedString()
        let characters = Array(string)
        // What the glyph before a space gave up, for the space to take.
        var carried: CGFloat = 0
        for (i, c) in characters.enumerated() {
            var piece = AttributedString(String(c))
            let next = i + 1 < characters.count ? characters[i + 1] : nil
            if let next {
                if c.isNewline {
                    carried = 0
                } else if next.isWhitespace, !c.isWhitespace {
                    // The last glyph of a line, if the text breaks here.
                    carried = next.isNewline ? 0 : tracking
                } else {
                    piece.tracking = tracking + carried
                    carried = 0
                }
            }
            text.append(piece)
        }
        self.init(text)
    }

    /// The system timer to `interval`'s end (`12:34`, `1:12:34`) in the
    /// number's type, for the Live Activity. A system timer can't be
    /// attributed (`init(_:innerTracking:)`), so this is the one text with
    /// `.tracking(-…)` itself. Its frame is its tracked width, so the last
    /// digit does give up the amount (0.02 em), but a tabular digit keeps
    /// about that much blank on its right: rendered at both sizes with every
    /// last digit, the frame ends at the digit's edge, within a third of a
    /// point (`TrackedTextTests.theLiveActivityTimerIsWhole`). Tighter
    /// tracking here would cut the digit, and that test fails.
    static func leaveTimer(_ interval: ClosedRange<Date>, size: CGFloat) -> Text {
        Text(timerInterval: interval, countsDown: true)
            .font(.helvetica(fixed: size, .bold).monospacedDigit())
            // swiftlint:disable:next negative_tracking
            .tracking(-0.02 * size)
    }
}
