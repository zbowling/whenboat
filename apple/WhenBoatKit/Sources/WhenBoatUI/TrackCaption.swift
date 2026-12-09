import CoreText
import Foundation
import SwiftUI
import WhenBoatKit

// The caption lane's views (docs/design/track-continuum.md §5): a tap's
// caption, `Likely boarding` at the berth, the still frame the render tests
// draw, the Core Text measurement that reserves the lane, and the pointer and
// keys that show a caption without a tap (§5, §6).

/// A caption in the lane: the title in bold `ink`, then ` · ` and the status
/// in `ink2`, the engine's words verbatim, broken only at a dot (no line
/// starts or ends with one, `DotSeparatedText`). Centred under its glyph,
/// clamped to the 16 pt inset; it wraps rather than truncate. Not heard: the
/// glyph's element already says it.
struct TrackCaption: View {
    let mark: RailMark
    let size: CGFloat
    let line: CGFloat
    let width: CGFloat
    /// The glyph's x as drawn.
    let centre: Double
    var layoutDirection = LayoutDirection.leftToRight

    var body: some View {
        let room = max(1, width - 2 * TrackLane.captionInset)
        let w = min(room, TrackText.captionWidth(mark.title, mark.status, size: size))
        DotSeparatedText(mark.title + DotSeparatedText.separator + mark.status) { i, text in
            i == 0 ? text.font(.helvetica(fixed: size, .bold)).foregroundStyle(WB.ink) : text
        }
        .font(.helvetica(fixed: size, .regular))
        .foregroundStyle(WB.ink2)
        .lineSpacing(max(0, line - size * 1.2))
        .frame(width: w, alignment: .leading)
        .environment(\.layoutDirection, layoutDirection)
        .offset(x: TrackLane.captionX(centre: centre, captionWidth: w, width: width), y: TrackLane.labelTop)
        .accessibilityHidden(true)
        .accessibilityIdentifier("track-caption")
    }
}

/// The warning glyph and `Likely boarding` at the berth, under the wave,
/// trailing-aligned to the docked boat's bow: the engine's glyph (an SF
/// Symbol in the words' own font, size and `ink2`, never a color emoji) and
/// its label, with no time. It wraps rather than truncate. Nothing here is
/// heard: the panel speaks `The 5:20 PM ferry is likely boarding`, and the
/// berth boat's element says it too.
struct TrackLabel: View {
    let boarding: TrackBoarding?
    let key: String?
    /// The foot's width, and the label's font size and line height (Caption 1's, scaled).
    let width: CGFloat
    let size: CGFloat
    let line: CGFloat
    var transition: AnyTransition = .identity

    var body: some View {
        let bow = width - ContinuumConstants.berthInset
        ZStack(alignment: .topTrailing) {
            if let boarding {
                Text("\(Image(systemName: boarding.glyph.symbolName)) \(boarding.label)")
                    .font(.helvetica(fixed: size, .medium))
                    .foregroundStyle(WB.ink2)
                    .multilineTextAlignment(.trailing)
                    .lineSpacing(max(0, line - size * 1.2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityHidden(true)
                    .id(key)
                    .transition(transition)
            }
        }
        .frame(width: max(0, bow - TrackLane.inset), alignment: .topTrailing)
        .padding(.trailing, max(0, width - bow))
        .padding(.top, TrackLane.labelTop)
    }
}

/// One still frame of the foot as `TrackFootBody` lays it out: the drawing,
/// the reserved lane, the label or a caption. For render tests (a 288 pt
/// panel at AX2 has no simulator to run on).
struct TrackFootStill: View {
    let frame: TrackFrame
    let boarding: TrackBoarding?
    /// The captions the lane is reserved for (the input's `laneCaptions`).
    var lane: [RailCaption] = []
    /// A caption on screen, and its glyph's x.
    var caption: (mark: RailMark, x: Double)?
    /// Caption 1 at the text size to show: 12 / 15 by default, 22 / 27.5 at AX2 (the cap); the caption's 13 / 17 scales with it.
    var size: CGFloat = 12
    var line: CGFloat = 15

    private var captionSize: CGFloat { size * 13 / 12 }
    private var captionLine: CGFloat { line * 17 / 15 }

    var lines: Int {
        let label = TrackLane.labelLines(width: frame.width, size: size, label: boarding?.label ?? TrackLane.widestLabel) {
            TrackText.width($0, size: size)
        }
        return TrackLane.lines(
            width: frame.width, captions: lane + (caption.map { [RailCaption(title: $0.mark.title, status: $0.mark.status)] } ?? []),
            labelLines: Int((Double(label) * line / captionLine).rounded(.up))
        ) { TrackText.lines($0, size: captionSize, width: $1) }
    }
    var height: CGFloat { TrackLane.height(lines: lines, lineHeight: captionLine) }

    var body: some View {
        Color.clear
            .frame(width: frame.width, height: height)
            .overlay(alignment: .top) {
                TrackDrawing(frame: frame, above: TrackFootBody.above)
                    .frame(height: height + TrackFootBody.above)
                    .offset(y: -TrackFootBody.above)
            }
            .overlay(alignment: .topTrailing) {
                if caption == nil {
                    TrackLabel(boarding: boarding, key: boarding?.sailingId, width: frame.width, size: size, line: line)
                }
            }
            .overlay(alignment: .topLeading) {
                if let caption {
                    TrackCaption(mark: caption.mark, size: captionSize, line: captionLine, width: frame.width, centre: caption.x)
                }
            }
    }
}

public extension TrackBoardingGlyph {
    /// The SF Symbol drawn for the glyph, inline in the label's text so it takes the words' font, size and color.
    var symbolName: String {
        switch self {
        case .warning: "exclamationmark.triangle"
        }
    }
}

/// Text measurement for the lane (Helvetica Neue: the label's Medium, the
/// caption's Bold title and Regular status).
enum TrackText {
    private static func font(_ name: String, _ size: CGFloat) -> CTFont { CTFontCreateWithName(name as CFString, size, nil) }

    static func width(_ s: String, size: CGFloat) -> Double {
        let text = NSAttributedString(
            string: s, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font("HelveticaNeue-Medium", size)])
        return CTLineGetTypographicBounds(CTLineCreateWithAttributedString(text), nil, nil, nil)
    }

    /// The caption as Core Text measures it: the title in Bold, then ` · ` and the status in Regular.
    static func measured(_ title: String, _ status: String, size: CGFloat) -> NSAttributedString {
        let key = NSAttributedString.Key(kCTFontAttributeName as String)
        let s = NSMutableAttributedString(string: title, attributes: [key: font("HelveticaNeue-Bold", size)])
        s.append(NSAttributedString(string: DotSeparatedText.separator + status, attributes: [key: font("HelveticaNeue", size)]))
        return s
    }

    /// The caption on one line, with a little to spare (SwiftUI and Core Text round differently).
    static func captionWidth(_ title: String, _ status: String, size: CGFloat) -> Double {
        ceil(CTLineGetTypographicBounds(CTLineCreateWithAttributedString(measured(title, status, size: size)), nil, nil, nil)) + 2
    }

    /// The lines a caption takes at `width`, as `DotSeparatedText` lays it
    /// out: the fewest lines of whole parts that fit, broken only at a dot;
    /// when even one part is too wide, one part per line, each wrapping.
    static func lines(_ c: RailCaption, size: CGFloat, width: Double) -> Int {
        let parts = (c.title + DotSeparatedText.separator + c.status).components(separatedBy: DotSeparatedText.separator)
            .map(DotSeparatedText.keepingTogether)
        let key = NSAttributedString.Key(kCTFontAttributeName as String)
        func measured(_ i: Int, _ s: String) -> NSAttributedString {
            NSAttributedString(string: s, attributes: [key: font(i == 0 ? "HelveticaNeue-Bold" : "HelveticaNeue", size)])
        }
        func wide(_ a: NSAttributedString) -> Double { CTLineGetTypographicBounds(CTLineCreateWithAttributedString(a), nil, nil, nil) }
        let widths = parts.enumerated().map { wide(measured($0.offset, $0.element)) }
        let dot = wide(measured(1, DotSeparatedText.separator))
        let fits = width - 2
        for layout in DotSeparatedText.layouts(parts.count).dropLast()
        where layout.allSatisfy({ r in r.map { widths[$0] }.reduce(0, +) + Double(r.count - 1) * dot <= fits }) {
            return layout.count
        }
        return parts.enumerated().reduce(0) { n, p in
            let setter = CTFramesetterCreateWithAttributedString(measured(p.offset, p.element))
            let frame = CTFramesetterCreateFrame(
                setter, CFRange(location: 0, length: 0), CGPath(rect: CGRect(x: 0, y: 0, width: fits, height: 10_000), transform: nil), nil)
            return n + max(1, CFArrayGetCount(CTFrameGetLines(frame)))
        }
    }

    /// The caption as SwiftUI draws it.
    static func attributed(_ title: String, _ status: String, size: CGFloat) -> AttributedString {
        var head = AttributedString(title)
        head.font = .helvetica(fixed: size, .bold)
        head.foregroundColor = WB.ink
        var tail = AttributedString(DotSeparatedText.separator + status)
        tail.font = .helvetica(fixed: size, .regular)
        tail.foregroundColor = WB.ink2
        return head + tail
    }
}

// MARK: The pointer and the keys

/// The pointer: where it is over the foot, nil once it leaves. Not on the watch, which has none.
struct TrackHover: ViewModifier {
    let onHover: (CGPoint?) -> Void

    func body(content: Content) -> some View {
        #if os(watchOS)
        content
        #else
        content.onContinuousHover(coordinateSpace: .local) { phase in
            switch phase {
            case .active(let p): onHover(p)
            case .ended: onHover(nil)
            }
        }
        #endif
    }
}

/// The keyboard on the Mac (spec §6): the rail takes focus and its arrows
/// walk the glyphs by place. Elsewhere the elements are reached with the
/// screen reader, Switch Control or Full Keyboard Access.
struct TrackKeys: ViewModifier {
    enum Press { case left, right, first, last, show, escape }
    let enabled: Bool
    var focused: FocusState<Bool>.Binding
    let onKey: (Press) -> Bool

    func body(content: Content) -> some View {
        #if os(macOS)
        content
            .focusable(enabled)
            .focused(focused)
            .onKeyPress(keys: [.leftArrow, .rightArrow, .home, .end, .return, .space, .escape]) { press in
                let p: Press =
                    switch press.key {
                    case .leftArrow: .left
                    case .rightArrow: .right
                    case .home: .first
                    case .end: .last
                    case .escape: .escape
                    default: .show
                    }
                return onKey(p) ? .handled : .ignored
            }
        #else
        content
        #endif
    }
}
