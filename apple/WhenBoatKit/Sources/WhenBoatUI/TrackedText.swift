import SwiftUI

public extension Text {
    /// `string` with `tracking` between its characters, but not after the last one.
    ///
    /// `.tracking(_:)` and `.kerning(_:)` also take their amount off the last
    /// glyph's advance. A negative amount then pulls the text's frame into that
    /// glyph's ink, and SwiftUI clips a text's drawing to its frame: the `8` of
    /// `Leave in 18 min` lost its right edge (iPhone, Woodstock TestFlight build 1).
    /// Here the last glyph keeps its whole advance, so its ink stays inside the
    /// frame, and the tightness between the glyphs is the same. The frame is
    /// `-tracking` wider than `.tracking(_:)` made it; where something sits to
    /// the right, take that back from the gap (`AnswerText`'s number and unit).
    ///
    /// Every negative tracking goes through here: SwiftLint's
    /// `negative_tracking` rule refuses `.tracking(-…)` and `.kerning(-…)`,
    /// and `TrackedTextTests` renders each tracked style as it is and cut at
    /// its frame's right edge, and expects the same pixels.
    init(_ string: String, innerTracking tracking: CGFloat) {
        var text = AttributedString(string)
        if let last = text.characters.indices.last {
            text[text.startIndex..<last].tracking = tracking
        }
        self.init(text)
    }
}
