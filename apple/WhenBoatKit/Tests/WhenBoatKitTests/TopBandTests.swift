import SwiftUI
import Testing

@testable import WhenBoatUI

/// The strip beside the clock, with the insets and covered areas iOS reports.
@Suite struct TopBandTests {
    private func band(_ width: CGFloat, top: CGFloat, trailing: CGFloat = 0, _ covered: [CGRect]) -> TopBand {
        TopBand(width: width, insets: EdgeInsets(top: top, leading: 0, bottom: 34, trailing: trailing), occlusions: covered)
    }

    @Test func anOpenDuoHeldUprightHasTheStrip() {
        let duo = band(669, top: 82, [CGRect(x: 525, y: 0, width: 144, height: 82)])
        #expect(duo == TopBand(height: 82, trailing: 144))
        // Level with a system bar, which starts 24 to 26 pt down.
        #expect((24...27).contains(duo.lineTop))
    }

    /// At launch the insets come first. The guess is what the covered areas then confirm.
    @Test func theStripIsExpectedBeforeTheCoveredAreasAreReported() {
        func early(_ width: CGFloat, top: CGFloat, phone: Bool) -> TopBand {
            TopBand(width: width, insets: EdgeInsets(top: top, leading: 0, bottom: 34, trailing: 0), occlusions: [], phone: phone)
        }
        #expect(early(669, top: 82, phone: true) == TopBand(height: 82, trailing: 144))
        #expect(early(402, top: 62, phone: true) == .none)
        #expect(early(951, top: 0, phone: true) == .none)
        #expect(early(1032, top: 82, phone: false) == .none, "an iPad's tab bar makes its inset as tall")
    }

    @Test func aStatusBarAcrossTheTopLeavesNone() {
        #expect(band(402, top: 62, [CGRect(x: 0, y: 0, width: 402, height: 54)]) == .none)
        #expect(band(1032, top: 32, [CGRect(x: 900, y: 0, width: 132, height: 32)]) == .none)
        #expect(band(1032, top: 32, []) == .none)
    }

    /// Folded, or open on its side: the status area is down the trailing edge.
    @Test func aStatusAreaDownTheSideLeavesNone() {
        #expect(
            band(466, top: 0, trailing: 84, [CGRect(x: 400, y: 29, width: 37, height: 37), CGRect(x: 382, y: 0, width: 84, height: 174)])
                == .none)
        #expect(band(951, top: 0, trailing: 84, [CGRect(x: 867, y: 0, width: 84, height: 124)]) == .none)
    }

    /// Something else at the top leading corner needs the whole inset.
    @Test func aCoveredLeadingCornerLeavesNone() {
        let covered = [CGRect(x: 0, y: 0, width: 80, height: 60), CGRect(x: 525, y: 0, width: 144, height: 82)]
        #expect(band(669, top: 82, covered) == .none)
    }
}
