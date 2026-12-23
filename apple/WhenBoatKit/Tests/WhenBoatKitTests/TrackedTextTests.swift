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
/// frame's right edge is cut off: the `8` of `Leave here in 18 min` lost its right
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
    /// sizes, on one line and wrapped. A width too narrow for one of its words
    /// is left out: SwiftUI breaks inside that word (`everyWordThatEndsALineIsWhole`).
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
                let widest = headline.split(separator: " ").map {
                    Self.picture(AnswerText.headline(String($0), size: size), cutAt: nil, width: nil).frameWidth
                }.max()!
                for width: CGFloat? in [nil, 260, 180] where width.map({ $0 >= widest }) ?? true {
                    Self.expectInkInside(
                        AnswerText.headline(headline, size: size), width: width, ownOverhang: own,
                        "\(headline) at \(size) pt in \(width.map { "\($0)" } ?? "any")")
                }
            }
        }
    }

    /// A headline that wraps. Taking the tracking off the string's last
    /// character alone isn't enough: the last glyph of every other line would
    /// still give up its amount. A wrapped text's frame is the width it was
    /// offered, and a line fits by its tracked width: offered just that, the
    /// frame would end up to the tracking's amount inside the line's last
    /// glyph (`w`, `y`, `r`, `t` have no room to spare), and SwiftUI clips there.
    /// Every word of every headline is checked as the end of a line, at the
    /// widths where it only just fits, wrapped at its space and at a newline.
    /// (A single word wider than its container still breaks inside the word,
    /// where no character can know it ends the line.)
    @Test func everyWordThatEndsALineIsWhole() {
        let headlines = Set(
            Fixtures.scenarioIds.flatMap { id in
                let text = (Fixtures.json("scenarios/\(id).json")["expect"] as! [String: Any])["text"] as! [String: [String: Any]]
                return text.values.compactMap { $0["headline"] as? String }
            }
        )
        .filter { HeadlineParts(headline: $0) == nil }
        let words = Set(headlines.flatMap { $0.split(separator: " ").map(String.init) }).filter { $0.count > 1 }.sorted()
        #expect(words.contains("now") && words.contains("boats") && words.contains("today"))
        for word in words {
            for size: CGFloat in [35, WBType.headline, 47, WBType.headlineCap] {
                let own = Self.ownOverhang(word, "HelveticaNeue-Bold", size)
                // `in word` on one line: its width with the last glyph's whole advance.
                let line = Self.picture(AnswerText.headline("in \(word)", size: size), cutAt: nil, width: nil).frameWidth
                for text in ["in \(word) in", "in \(word)\nin"] {
                    for narrower: CGFloat in [1.5, 1, 0.5, 0] {
                        Self.expectInkInside(
                            AnswerText.headline(text, size: size), width: line - narrower, ownOverhang: own,
                            "\(word) ending a line \(line - narrower) pt wide at \(size) pt (\(text.contains("\n") ? "newline" : "space"))")
                    }
                }
            }
        }
    }

    /// The same tightness on one line: a wrapped-safe headline is exactly as
    /// wide as plain `.tracking` makes it, plus the last glyph's amount
    /// (the space takes the tracking the glyph before it gives up).
    @Test func aHeadlineIsAsTightAsBefore() {
        for headline in ["Leave now", "No more boats today", "No verified timetable for Thu yet"] {
            let size = WBType.headline
            // swiftlint:disable:next negative_tracking
            let build1 = Text(headline).font(.wbHeadline(size)).tracking(-0.02 * size)
            let before = Self.picture(build1, cutAt: nil, width: nil).frameWidth
            let now = Self.picture(AnswerText.headline(headline, size: size), cutAt: nil, width: nil).frameWidth
            #expect(abs(now - (before + 0.02 * size)) <= 1, "\(headline): \(before) → \(now)")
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
        for lead in ["Leave here in", "Leave at"] {
            Self.expectInkInside(Text(lead, innerTracking: -0.22).font(.helvetica(fixed: 22, .medium)), lead)
        }
    }

    /// The Live Activity's system timer (`CatchTimer`) is the one text that
    /// keeps `.tracking(-…)`. At both sizes it is drawn (the expanded island's 36, the Lock
    /// Screen's 44), with minutes and with hours, every last digit, hugging
    /// its text and in the width it is offered: its ink ends inside its
    /// frame, to within one pixel at 3x. (Its frame is its tracked width; a
    /// tabular digit's blank right side takes the 0.02 em, and with hours at
    /// 44 pt the `3`, `4` and `8` end exactly on the frame's edge. Plain
    /// `.tracking`, at -0.035 em with proportional digits, loses 3 pt.)
    @Test func theLiveActivityTimerIsWhole() {
        // An interval that hasn't begun shows its whole length, so each render is that length's digits.
        let start = Date(timeIntervalSinceReferenceDate: 4_000_000_000)
        func timer(_ seconds: Int, _ size: CGFloat) -> Text {
            Text.leaveTimer(start...start.addingTimeInterval(TimeInterval(seconds)), size: size)
        }
        #expect(
            Self.picture(timer(750, 44), cutAt: nil, width: nil) != Self.picture(timer(758, 44), cutAt: nil, width: nil),
            "the digits are drawn")
        #expect(
            Self.picture(timer(4350, 44), cutAt: nil, width: nil).frameWidth
                > Self.picture(timer(750, 44), cutAt: nil, width: nil).frameWidth,
            "and the hours")
        for size: CGFloat in [36, 40, 44] {
            let lengths: [Int] = [750, 4350, 2920]  // 12:30, 1:12:30, 48:40
            let ends: [Int] = lengths.flatMap { base in (0...9).map { base + $0 } }
            for seconds in ends {
                for width: CGFloat? in [nil, 330, 200] {
                    Self.expectInkInside(
                        timer(seconds, size), width: width, ownOverhang: 1 / Self.scale,
                        "timer \(seconds) s at \(size) pt in \(width.map { "\($0)" } ?? "its own width")")
                }
            }
        }
        // The Live Activity draws exactly this text.
        let activity = HereSourceChecks.code(try! HereSourceChecks.read("Shared/Widgets/CatchLiveActivity.swift"))
        let parts = HereSourceChecks.code(try! HereSourceChecks.read("Shared/Widgets/WidgetParts.swift"))
        let timerView = parts.components(separatedBy: "struct LiveTimerText: View").last!.components(separatedBy: "\nstruct ")[0]
        #expect(activity.contains("LiveTimerText(target: state.wall(target), size: digits)"))
        #expect(timerView.contains("Text.leaveTimer(start...max(start, target), size: size)"))
        #expect(!activity.contains(".tracking(") && !timerView.contains(".tracking("))
        // The check has teeth: at the number's -0.035 em the timer's last digit is cut.
        let digits = Text(timerInterval: start...start.addingTimeInterval(4358), countsDown: true)
        // swiftlint:disable:next negative_tracking
        let tighter = digits.font(.helvetica(fixed: 44, .bold).monospacedDigit()).tracking(-0.035 * 44)
        #expect(Self.picture(tighter, cutAt: nil, width: nil) != Self.picture(tighter, cutAt: 1 / Self.scale, width: nil))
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
    struct Picture: Equatable, CustomStringConvertible, CustomTestStringConvertible {
        let width: Int
        let height: Int
        let rgba: [UInt8]

        /// A failed check names the picture, never its pixels.
        var description: String { "Picture(\(width)x\(height))" }
        var testDescription: String { description }

        /// The rightmost pixel column with any ink, or -1.
        var inkRight: Int {
            for x in stride(from: width - 1, through: 0, by: -1) {
                for y in 0..<height where rgba[(y * width + x) * 4] < 250 { return x }
            }
            return -1
        }

        /// The text's own width in points (when it isn't in a fixed width).
        var frameWidth: CGFloat { CGFloat(width) / TrackedTextTests.scale - 2 * TrackedTextTests.pad }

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
