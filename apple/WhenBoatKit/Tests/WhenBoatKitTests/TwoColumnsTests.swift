import CoreGraphics
import Testing

@testable import WhenBoatUI

@Suite struct TwoColumnsTests {
    private func timetable(_ width: CGFloat) -> CGFloat { width - 1 - TwoColumns.answer(in: width) }

    @Test func theAnswerTakesHalfWithinItsLimits() {
        #expect(TwoColumns.answer(in: 681) == 360)
        #expect(TwoColumns.answer(in: 801) == 400)
        #expect(TwoColumns.answer(in: 1376) == 480)
    }

    /// An iPhone Duo held upright, and the size its Display Zoom would give.
    @Test func bothColumnsFitANarrowScreen() {
        #expect(TwoColumns.answer(in: 669) == 360)
        #expect(timetable(669) == 308)
        #expect(TwoColumns.answer(in: 604) == 312)
        #expect(timetable(604) == 291)
    }
}
