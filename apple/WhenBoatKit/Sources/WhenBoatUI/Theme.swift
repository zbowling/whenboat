import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Design tokens for calm v3 "Sky panel" (docs/design/tokens.md). The names
/// match Android and the web exactly. Light, dark and both increased-contrast
/// sets resolve at runtime; the watch is always dark.
public enum WB {
    /// The page.
    public static let bg = dynamic(light: 0xFFFFFF, dark: 0x08172A, lightHC: 0xFFFFFF, darkHC: 0x000000)
    /// The answer panel, the flip button and the reminder sheet's alert block.
    public static let panel = dynamic(light: 0xF3F8FE, dark: 0x0D2038, lightHC: 0xEEF5FE, darkHC: 0x0A1A30)
    /// Primary text, the number, the boat.
    public static let ink = dynamic(light: 0x0B2545, dark: 0xEAF2FF, lightHC: 0x04152B, darkHC: 0xFFFFFF)
    /// Secondary text, labels, the footnote.
    public static let ink2 = dynamic(light: 0x5B6B82, dark: 0x93A6C0, lightHC: 0x33445C, darkHC: 0xC9D6E8)
    /// The single accent: lead, links, the route line, the bell, the wave, the mark's speed dash.
    public static let blue = dynamic(light: 0x1B6CD8, dark: 0x6EAEFF, lightHC: 0x0B4FA8, darkHC: 0x9CC8FF)
    /// Row hairlines.
    public static let rule = dynamic(light: 0xE4ECF6, dark: 0x17304D, lightHC: 0x9DB3CC, darkHC: 0x4C6A90)

    static func rgb(_ hex: Int) -> (CGFloat, CGFloat, CGFloat) {
        (CGFloat((hex >> 16) & 0xFF) / 255, CGFloat((hex >> 8) & 0xFF) / 255, CGFloat(hex & 0xFF) / 255)
    }

    static func dynamic(light: Int, dark: Int, lightHC: Int, darkHC: Int) -> Color {
        #if os(watchOS)
        let (r, g, b) = rgb(dark)  // the watch is always dark
        return Color(red: r, green: g, blue: b)
        #elseif canImport(UIKit)
        return Color(
            uiColor: UIColor { traits in
                let isDark = traits.userInterfaceStyle == .dark
                let high = traits.accessibilityContrast == .high
                let (r, g, b) = rgb(isDark ? (high ? darkHC : dark) : (high ? lightHC : light))
                return UIColor(red: r, green: g, blue: b, alpha: 1)
            })
        #else
        return Color(
            nsColor: NSColor(name: nil) { appearance in
                let match = appearance.bestMatch(from: [
                    .aqua, .darkAqua, .accessibilityHighContrastAqua, .accessibilityHighContrastDarkAqua,
                ])
                let hex: Int
                switch match {
                case .darkAqua?: hex = dark
                case .accessibilityHighContrastAqua?: hex = lightHC
                case .accessibilityHighContrastDarkAqua?: hex = darkHC
                default: hex = light
                }
                let (r, g, b) = rgb(hex)
                return NSColor(srgbRed: r, green: g, blue: b, alpha: 1)
            })
        #endif
    }

    /// Geometry from tokens.md ("Space and shape").
    public enum Metric {
        /// Page gutter; 16 at widths ≤ 360.
        public static let gutter: CGFloat = 24
        public static let narrowGutter: CGFloat = 16
        /// Widths at or below this use the narrow gutter and the smaller number.
        public static let narrowWidth: CGFloat = 360
        /// The answer panel's side margin (it is wider than the text column).
        public static let panelMargin: CGFloat = 16
        public static let panelRadius: CGFloat = 26
        public static let panelPaddingTop: CGFloat = 24
        public static let panelPaddingSide: CGFloat = 22
        public static let rowHeight: CGFloat = 48
        public static let rowTimeColumn: CGFloat = 64
        public static let rowTrailingColumn: CGFloat = 28
        public static let tapTarget: CGFloat = 44
        public static let mastheadToRoute: CGFloat = 30
        public static let routeToPanel: CGFloat = 34
        public static let panelToRows: CGFloat = 14
        public static let rowsToLink: CGFloat = 16
        public static let alertBlockRadius: CGFloat = 18
        public static let buttonRadius: CGFloat = 14
        public static let buttonHeight: CGFloat = 50
    }
}

/// Helvetica Neue, the one typeface (the logo is the only exception). Sizes
/// scale with Dynamic Type through `relativeTo:`; caps from tokens.md are
/// applied with `@ScaledMetric` where a role has one.
public enum WBType {
    public enum Weight: Sendable {
        case regular, medium, bold

        /// Helvetica Neue has no semibold face; semibold roles use Bold.
        var postScriptName: String {
            switch self {
            case .regular: "HelveticaNeue"
            case .medium: "HelveticaNeue-Medium"
            case .bold: "HelveticaNeue-Bold"
            }
        }
    }

    /// The type roles' base sizes (points at the default text size).
    public static let number: CGFloat = 96
    public static let numberNarrow: CGFloat = 84
    public static let numberCap: CGFloat = 132
    public static let unit: CGFloat = 44
    public static let unitGap: CGFloat = 14
    public static let headline: CGFloat = 40
    public static let headlineCap: CGFloat = 64
}

public extension Font {
    /// Helvetica Neue that scales with `style`.
    static func helvetica(_ size: CGFloat, _ weight: WBType.Weight = .regular, relativeTo style: Font.TextStyle) -> Font {
        .custom(weight.postScriptName, size: size, relativeTo: style)
    }

    /// Helvetica Neue at a fixed size (already scaled by the caller, or fixed by design).
    static func helvetica(fixed size: CGFloat, _ weight: WBType.Weight = .regular) -> Font {
        .custom(weight.postScriptName, fixedSize: size)
    }

    /// The number (`12`): pass a size already scaled and capped.
    static func wbNumber(_ size: CGFloat) -> Font { .helvetica(fixed: size, .bold) }
    /// The unit (`min`, `hr`): pass a size already scaled with the number.
    static func wbUnit(_ size: CGFloat) -> Font { .helvetica(fixed: size, .bold) }
    /// `Leave now`, `No more boats today`, `Timetable expired`: pass a size already scaled and capped.
    static func wbHeadline(_ size: CGFloat) -> Font { .helvetica(fixed: size, .bold) }
    /// `Leave in`.
    static var wbLead: Font { .helvetica(22, .medium, relativeTo: .title2) }
    /// `Leave work by 5:00 · 5:20 ferry`.
    static var wbDetail: Font { .helvetica(20, .medium, relativeTo: .title3).monospacedDigit() }
    /// `Next option: leave 5:45`.
    static var wbNext: Font { .helvetica(16, relativeTo: .body).monospacedDigit() }
    /// Notes and notices (`5:20 ferry cancelled`).
    static var wbNote: Font { .helvetica(15, relativeTo: .subheadline).monospacedDigit() }
    /// `Times in Pacific Time`.
    static var wbZone: Font { .helvetica(13, relativeTo: .footnote) }
    /// `Remind me to leave`.
    static var wbAction: Font { .helvetica(15, .bold, relativeTo: .subheadline) }
    /// Terminal names in the route.
    static var wbStop: Font { .helvetica(17, .medium, relativeTo: .body) }
    /// `EVENING · AUTOMATIC · FROM`, `TO`, section headers.
    static var wbLabel: Font { .helvetica(11, .bold, relativeTo: .caption2) }
    /// The row's departure time.
    static var wbRowTime: Font { .helvetica(17, .bold, relativeTo: .body).monospacedDigit() }
    /// The row's `leave 5:00` (medium when it is the answer).
    static func wbRowLeave(selected: Bool) -> Font {
        .helvetica(17, selected ? .medium : .regular, relativeTo: .body).monospacedDigit()
    }
    /// `Full timetable`.
    static var wbLink: Font { .helvetica(16, .bold, relativeTo: .body) }
    /// The footnote under the rows.
    static var wbFootnote: Font { .helvetica(12, relativeTo: .caption).monospacedDigit() }
    /// The wordmark `WhenBoat` (fixed size).
    static var wbWordmark: Font { .helvetica(fixed: 17, .bold) }
    /// Sheet titles (`Timetable`).
    static var wbTitle: Font { .helvetica(28, .bold, relativeTo: .title) }
    /// Sheet subtitles (`San Francisco → Alameda Seaplane`).
    static var wbSubtitle: Font { .helvetica(17, relativeTo: .body) }
    /// Body text in forms and sheets.
    static var wbBody: Font { .helvetica(17, relativeTo: .body).monospacedDigit() }
    /// The reminder sheet's alert time (`5:00 PM`).
    static var wbAlertTime: Font { .helvetica(40, .bold, relativeTo: .largeTitle).monospacedDigit() }
    /// The reminder sheet's summary line.
    static var wbSummary: Font { .helvetica(13, relativeTo: .footnote).monospacedDigit() }
    /// The filled primary button (`Set leave alert`).
    static var wbButton: Font { .helvetica(17, .bold, relativeTo: .body) }
}

public extension View {
    /// The uppercase label style used for FROM / TO and section headers.
    func wbLabelStyle() -> some View {
        font(.wbLabel).tracking(0.88).textCase(.uppercase).foregroundStyle(WB.ink2)
    }
}
