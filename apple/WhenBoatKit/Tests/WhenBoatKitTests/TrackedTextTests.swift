import CoreGraphics
import CoreText
import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// Negative tracking never shaves the last glyph (`Text(_:innerTracking:)`).
///
/// On screen SwiftUI clips a text's drawing to its frame, so ink past the
/// frame's right edge is cut off: the `8` of `Leave in 18 min` lost its right
/// edge. `ImageRenderer` draws that ink instead. So each check renders the
/// text in black on white twice, as it is and cut at its frame's right edge,
/// and expects the same pixels: then its ink ends inside the frame. Every
/// digit is checked as the last character, at each size a surface draws it,
/// up to the accessibility cap.
@Suite("Tracked text keeps its ink inside its frame")
@MainActor
struct TrackedTextTests {
    /// The number's sizes: the watch (44), Siri's snippet (64), narrow (84),
    /// default (96), xxxLarge (113) and the cap from AX1 up (132).
    nonisolated static let numberSizes: [CGFloat] = [44, 64, WBType.numberNarrow, WBType.number, 113, WBType.numberCap]
    /// One digit, the widest pairs (`48`, `88`), three digits, and `Leave at 6:5x` in both clocks.
    static func numbers(endingIn d: Int) -> [String] { ["\(d)", "1\(d)", "4\(d)", "8\(d)", "10\(d)", "6:5\(d)", "18:5\(d)"] }

    @Test(arguments: numberSizes)
    func everyLastDigitOfTheNumberIsWhole(size: CGFloat) {
        for d in 0...9 {
            for number in Self.numbers(endingIn: d) {
                Self.expectInkInside(AnswerText.number(number, size: size), "\(number) at \(size) pt")
            }
        }
    }

    @Test(arguments: numberSizes)
    func theUnitIsWhole(numberSize: CGFloat) {
        let size = numberSize * WBType.unit / WBType.number
        for unit in ["min", "hr"] {
            Self.expectInkInside(AnswerText.unit(unit, size: size), "\(unit) at \(size) pt")
        }
    }

    /// Every headline the shared fixtures show without a number (`Leave now`,
    /// `No more boats today`, …), at the narrow, default, xxxLarge and capped
    /// sizes, on one line and wrapped.
    @Test func everyHeadlineIsWhole() {
        let headlines = Set(
            Fixtures.scenarioIds.flatMap { id in
                let text = (Fixtures.json("scenarios/\(id).json")["expect"] as! [String: Any])["text"] as! [String: [String: Any]]
                return text.values.compactMap { $0["headline"] as? String }
            }
        )
        .filter { HeadlineParts(headline: $0) == nil }
        #expect(headlines.contains("Leave now") && headlines.contains("No more boats today"))
        for headline in headlines.sorted() {
            for size: CGFloat in [35, WBType.headline, 47, WBType.headlineCap] {
                let own = Self.ownOverhang(headline, "HelveticaNeue-Bold", size)
                for width: CGFloat? in [nil, 260, 180] {
                    Self.expectInkInside(
                        AnswerText.headline(headline, size: size), width: width, ownOverhang: own,
                        "\(headline) at \(size) pt in \(width.map { "\($0)" } ?? "any")")
                }
            }
        }
    }

    /// The rest of the tracked text, in each surface's font and tracking, the
    /// times with every last digit. (Text sized with Dynamic Type is checked
    /// at its default size: the tracking is fixed, so larger is looser.)
    @Test func theOtherTrackedTextIsWhole() {
        let bold = { (size: CGFloat) in Font.helvetica(fixed: size, .bold) }
        for d in 0...9 {
            for time in ["5:0\(d)", "12:5\(d)", "17:4\(d)"] {
                // Widgets: LeaveBlock's leave-by time.
                Self.expectInkInside(Text(time, innerTracking: -1.8).font(bold(52).monospacedDigit()), "widget \(time)")
                // The reminder sheet's alert time (`wbAlertTime`, 40 pt at the default size).
                Self.expectInkInside(Text("\(time) PM", innerTracking: -0.8).font(bold(40).monospacedDigit()), "alert \(time) PM")
                Self.expectInkInside(Text(time, innerTracking: -0.8).font(bold(40).monospacedDigit()), "alert \(time)")
                // The Live Activity's cancellation (`CatchGlance`).
                Self.expectInkInside(Text("\(time) ferry · no boarding here", innerTracking: -0.5).font(bold(26)), "cancelled \(time)")
            }
        }
        Self.expectInkInside(Text("Time to leave", innerTracking: -0.7).font(bold(34)), "Time to leave")
        Self.expectInkInside(Text("5:20 ferry skips this stop", innerTracking: -0.5).font(bold(26)), "skips this stop")
        Self.expectInkInside(Text("5:20 ferry · no drop-off at Oakland", innerTracking: -0.5).font(bold(26)), "no drop-off")
        for size: CGFloat in [WBType.headline, WBType.headlineCap] {
            Self.expectInkInside(Text("Getting the timetable…", innerTracking: -0.8).font(.wbHeadline(size)), "empty clock at \(size) pt")
        }
        // The masthead (17 pt).
        Self.expectInkInside(Text("WhenBoat", innerTracking: -0.17).font(.wbWordmark), "WhenBoat wordmark")
        Self.expectInkInside(
            Text("Woodstock", innerTracking: -0.2).font(.wbWordmark), ownOverhang: Self.ownOverhang("Woodstock", "HelveticaNeue-Bold", 17),
            "Woodstock wordmark")
        // The panel's lead (`wbLead`, 22 pt at the default size).
        for lead in ["Leave in", "Leave at"] {
            Self.expectInkInside(Text(lead, innerTracking: -0.22).font(.helvetica(fixed: 22, .medium)), lead)
        }
    }

    /// The check catches the bug: build 1's `.tracking(_:)` shaves the `8`.
    @Test func plainTrackingFailsTheCheck() {
        // swiftlint:disable:next negative_tracking
        let build1 = Text("18").font(.wbNumber(WBType.number)).tracking(-0.035 * WBType.number)
        let open = Self.picture(build1, cutAt: nil, width: nil)
        let cut = Self.picture(build1, cutAt: 0, width: nil)
        #expect(open != cut)
        #expect(open.inkRight >= open.frameRight, "the 8's ink runs past the frame")
        // The fix draws the same digits, as tight, with the 8 whole: its ink
        // ends where build 1's would have, inside the frame now.
        let fixed = Self.picture(AnswerText.number("18", size: WBType.number), cutAt: nil, width: nil)
        #expect(abs(fixed.inkRight - open.inkRight) <= 1)
        #expect(fixed.inkRight < fixed.frameRight)
    }

    // MARK: Rendering

    nonisolated static let scale: CGFloat = 3
    nonisolated static let pad: CGFloat = 12

    /// `text` in black on white at 3x, with `pad` around its frame.
    struct Picture: Equatable {
        let width: Int
        let height: Int
        let rgba: [UInt8]

        /// The rightmost pixel column with any ink, or -1.
        var inkRight: Int {
            for x in stride(from: width - 1, through: 0, by: -1) {
                for y in 0..<height where rgba[(y * width + x) * 4] < 250 { return x }
            }
            return -1
        }

        /// The first pixel column right of the text's frame (when it isn't
        /// in a fixed width).
        var frameRight: Int { width - Int(TrackedTextTests.pad * TrackedTextTests.scale) }

        func differing(_ other: Self) -> Int {
            guard rgba.count == other.rgba.count else { return -1 }
            return rgba.withUnsafeBufferPointer { a in
                other.rgba.withUnsafeBufferPointer { b in (0..<a.count).reduce(0) { $0 + (a[$1] == b[$1] ? 0 : 1) } }
            }
        }
    }

    /// `text`, cut `cutAt` points right of its frame's right edge (where
    /// SwiftUI clips it on screen) when given; nothing else is cut.
    static func picture(_ text: Text, cutAt edge: CGFloat?, width: CGFloat?) -> Picture {
        let laid = text.foregroundStyle(.black).fixedSize(horizontal: width == nil, vertical: true)
        let view = Group {
            if let edge {
                laid.mask { Rectangle().padding(EdgeInsets(top: -pad, leading: -pad, bottom: -pad, trailing: -edge)) }
            } else {
                laid
            }
        }
        .frame(width: width, alignment: .leading)
        .padding(pad)
        .background(Color.white)
        .environment(\.colorScheme, .light)
        let renderer = ImageRenderer(content: view)
        renderer.scale = scale
        guard let cg = renderer.cgImage else { return Picture(width: 0, height: 0, rgba: []) }
        var rgba = [UInt8](repeating: 0, count: cg.width * cg.height * 4)
        let context = CGContext(
            data: &rgba, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        context?.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
        return Picture(width: cg.width, height: cg.height, rgba: rgba)
    }

    /// How far the last glyph of `text` reaches past its own advance, untracked
    /// (Helvetica Neue's `y` and `k` do, a little): the font's doing, not the
    /// tracking's, so the check allows it, and a pixel for where it lands.
    static func ownOverhang(_ text: String, _ font: String, _ size: CGFloat) -> CGFloat {
        let ct = CTFontCreateWithName(font as CFString, size, nil)
        var units = Array(String(text.last!).utf16)
        var glyphs = [CGGlyph](repeating: 0, count: units.count)
        CTFontGetGlyphsForCharacters(ct, &units, &glyphs, units.count)
        var advance = CGSize.zero
        CTFontGetAdvancesForGlyphs(ct, .horizontal, &glyphs, &advance, 1)
        let ink = CTFontGetBoundingRectsForGlyphs(ct, .horizontal, &glyphs, nil, 1)
        return ink.maxX > advance.width ? ink.maxX - advance.width + 1 / scale : 0
    }

    /// The same pixels as it is and cut at its frame's right edge (or the
    /// last glyph's own overhang past it): no ink is clipped there.
    static func expectInkInside(
        _ text: Text, width: CGFloat? = nil, ownOverhang: CGFloat = 0, _ label: String,
        sourceLocation: SourceLocation = #_sourceLocation
    ) {
        let open = picture(text, cutAt: nil, width: width)
        let cut = picture(text, cutAt: ownOverhang, width: width)
        #expect(open.inkRight > 0, "\(label): nothing drawn", sourceLocation: sourceLocation)
        #expect(
            open == cut,
            "\(label): cutting at its frame's right edge changes \(open.differing(cut)) pixels (ink to column \(open.inkRight) of \(open.width) at 3x)",
            sourceLocation: sourceLocation)
    }
}
