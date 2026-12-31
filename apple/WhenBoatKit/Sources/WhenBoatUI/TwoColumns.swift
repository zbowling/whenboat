import SwiftUI

/// The answer column, a 1 pt rule and the full timetable, side by side. An
/// `HStack` with these minimums runs past both edges of an open iPhone Duo
/// held upright, so below `comfortable` the columns give way instead.
/// Rules: docs/platforms/apple.md "The strip beside the clock".
public struct TwoColumns: Layout {
    /// The least width that fits both columns at their usual minimum.
    static let comfortable: CGFloat = usualAnswer.lowerBound + rule + usualTimetable
    static let usualAnswer: ClosedRange<CGFloat> = 360...480
    static let usualTimetable: CGFloat = 320
    /// The least that shows `Timetable` in full beside the clock at the largest standard text size.
    static let tightTimetable: CGFloat = 308
    static let tightAnswer: CGFloat = 312
    static let rule: CGFloat = 1

    public init() {}

    /// The answer column's width on a screen `width` wide.
    static func answer(in width: CGFloat) -> CGFloat {
        let half = (width - rule) / 2
        if width >= comfortable { return min(max(half, usualAnswer.lowerBound), usualAnswer.upperBound) }
        return min(max(width - rule - tightTimetable, tightAnswer), usualAnswer.lowerBound)
    }

    /// A Mac window stops shrinking where the columns are at their usual minimum.
    private var least: CGFloat {
        #if os(macOS)
        Self.comfortable
        #else
        0
        #endif
    }

    public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let size = proposal.replacingUnspecifiedDimensions(by: CGSize(width: Self.comfortable, height: 0))
        return CGSize(width: max(size.width, least), height: size.height)
    }

    public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let answer = Self.answer(in: bounds.width)
        var x = bounds.minX
        for (view, width) in zip(subviews, [answer, Self.rule, max(0, bounds.width - answer - Self.rule)]) {
            view.place(at: CGPoint(x: x, y: bounds.minY), proposal: ProposedViewSize(width: width, height: bounds.height))
            x += width
        }
    }
}
