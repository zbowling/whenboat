import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Which product this process draws: WhenBoat (calm v3 "Sky panel") or
/// Woodstock by WhenBoat (study D "Harbor night", docs/design/woodstock.md).
/// Read once from the bundle's Info.plist key `WBVariant`, which only the
/// Woodstock app and its widget extension set (`woodstock`).
public enum WBVariant: String, Sendable {
    case whenBoat, woodstock

    public static let current: Self =
        (Bundle.main.object(forInfoDictionaryKey: "WBVariant") as? String).flatMap(Self.init(rawValue:)) ?? .whenBoat
}

/// Design tokens for calm v3 "Sky panel" (docs/design/tokens.md) and, in the
/// Woodstock app, study D "Harbor night" (docs/design/woodstock.md). The names
/// match Android and the web exactly. Light, dark and both increased-contrast
/// sets resolve at runtime; the watch is always dark.
public enum WB {
    static let harbor = WBVariant.current == .woodstock

    /// The page.
    public static let bg = harbor ? Harbor.bg : Sky.bg
    /// The answer panel, the flip button (the direction switch's chosen half) and the reminder sheet's alert block.
    public static let panel = harbor ? Harbor.panel : Sky.panel
    /// Primary text, the number (WhenBoat), the boat (WhenBoat).
    public static let ink = harbor ? Harbor.ink : Sky.ink
    /// Secondary text, labels, the footnote.
    public static let ink2 = harbor ? Harbor.ink2 : Sky.ink2
    /// WhenBoat's single accent: lead, links, the route line, the bell, the wave, the mark's speed dash.
    /// Shared components use the roles below; only WhenBoat's own surfaces (the flip, the Live Activity) use it directly.
    public static let blue = Sky.blue
    /// Row hairlines.
    public static let rule = harbor ? Harbor.rule : Sky.rule

    // MARK: Roles (docs/design/woodstock.md, "Role mapping")

    // In WhenBoat each role is exactly the token it always was, so WhenBoat
    // renders unchanged; Woodstock passes its own.

    /// Actions and links, bells, note glyphs, the primary button's fill, form tints: `blue` | `ink`.
    public static let accent = harbor ? Harbor.ink : blue
    /// `Leave in`: `blue` | `ink2`.
    public static let lead = harbor ? Harbor.ink2 : blue
    /// The detail's middle dot: `blue` | `ink2`.
    public static let dot = harbor ? Harbor.ink2 : blue
    /// The answer number and its unit, and `Leave now`: `ink` | `num` (yellow in dark).
    public static let number = harbor ? Harbor.num : Sky.ink
    /// Graphics only, never text: route dots, speed dashes: `blue` | `sea`.
    public static let sea = harbor ? Harbor.sea : blue
    /// The wave's stroke: `blue` at 70 % | `sea`.
    public static let wave = harbor ? Harbor.sea : blue.opacity(0.7)
    /// The route's dashed line: `blue` at 55 % | `sea`.
    public static let routeLine = harbor ? Harbor.sea : blue.opacity(0.55)
    /// The boat on the wave (hull and funnel): `ink` | `boat` (yellow).
    public static let boat = harbor ? Harbor.boat : Sky.ink
    /// The boat's outline: none | `edge` (ink, in the light sets only).
    public static let boatEdge: Color? = harbor ? Harbor.edge : nil

    /// Calm v3 "Sky panel".
    enum Sky {
        static let bg = dynamic(light: 0xFFFFFF, dark: 0x08172A, lightHC: 0xFFFFFF, darkHC: 0x000000)
        static let panel = dynamic(light: 0xF3F8FE, dark: 0x0D2038, lightHC: 0xEEF5FE, darkHC: 0x0A1A30)
        static let ink = dynamic(light: 0x0B2545, dark: 0xEAF2FF, lightHC: 0x04152B, darkHC: 0xFFFFFF)
        static let ink2 = dynamic(light: 0x5B6B82, dark: 0x93A6C0, lightHC: 0x33445C, darkHC: 0xC9D6E8)
        static let blue = dynamic(light: 0x1B6CD8, dark: 0x6EAEFF, lightHC: 0x0B4FA8, darkHC: 0x9CC8FF)
        static let rule = dynamic(light: 0xE4ECF6, dark: 0x17304D, lightHC: 0x9DB3CC, darkHC: 0x4C6A90)
    }

    /// Study D "Harbor night" (web/brand/studies/woodstock/d-harbor-night.html,
    /// whose token blocks and increased-contrast comment are authoritative).
    /// Yellow means one thing: the boat, and when to leave for it.
    enum Harbor {
        /// One token's four values; nil is "none" (transparent).
        struct Shades: Sendable {
            var light: Int?
            var dark: Int?
            var lightHC: Int?
            var darkHC: Int?
            var color: Color { WB.dynamicOrClear(light: light, dark: dark, lightHC: lightHC, darkHC: darkHC) }
        }

        enum Hex {
            static let bg = Shades(light: 0xFFFFFF, dark: 0x0B1626, lightHC: 0xFFFFFF, darkHC: 0x000000)
            static let panel = Shades(light: 0xEEF3F9, dark: 0x13243B, lightHC: 0xE8EEF6, darkHC: 0x0B1626)
            static let ink = Shades(light: 0x0B1626, dark: 0xF3EEE3, lightHC: 0x050B14, darkHC: 0xFFFFFF)
            static let ink2 = Shades(light: 0x525C6C, dark: 0x9DAABD, lightHC: 0x3A4352, darkHC: 0xC3CDDB)
            /// The number: never yellow on a light ground.
            static let num = Shades(light: 0x0B1626, dark: 0xFFC93C, lightHC: 0x050B14, darkHC: 0xFFD34F)
            static let boat = Shades(light: 0xFFC93C, dark: 0xFFC93C, lightHC: 0xFFC93C, darkHC: 0xFFD34F)
            /// The boat's outline, light sets only: the yellow alone is 1.4:1 on the light panel.
            static let edge = Shades(light: 0x0B1626, dark: nil, lightHC: 0x050B14, darkHC: nil)
            static let sea = Shades(light: 0x4A78B8, dark: 0x5E8DCC, lightHC: 0x2C5A99, darkHC: 0x8DB4E8)
            static let rule = Shades(light: 0xE2E8F0, dark: 0x22365A, lightHC: 0x9FB0C6, darkHC: 0x4C6A90)
        }

        static let bg = Hex.bg.color
        static let panel = Hex.panel.color
        static let ink = Hex.ink.color
        static let ink2 = Hex.ink2.color
        static let num = Hex.num.color
        static let boat = Hex.boat.color
        static let edge = Hex.edge.color
        static let sea = Hex.sea.color
        static let rule = Hex.rule.color
    }

    static func rgb(_ hex: Int) -> (CGFloat, CGFloat, CGFloat) {
        (CGFloat((hex >> 16) & 0xFF) / 255, CGFloat((hex >> 8) & 0xFF) / 255, CGFloat(hex & 0xFF) / 255)
    }

    /// A token that is transparent where its set has no value (`nil`).
    static func dynamicOrClear(light: Int?, dark: Int?, lightHC: Int?, darkHC: Int?) -> Color {
        #if os(watchOS)
        guard let dark else { return .clear }
        let (r, g, b) = rgb(dark)  // the watch is always dark
        return Color(red: r, green: g, blue: b)
        #elseif canImport(UIKit)
        return Color(
            uiColor: UIColor { traits in
                let isDark = traits.userInterfaceStyle == .dark
                let high = traits.accessibilityContrast == .high
                guard let hex = isDark ? (high ? darkHC : dark) : (high ? lightHC : light) else { return .clear }
                let (r, g, b) = rgb(hex)
                return UIColor(red: r, green: g, blue: b, alpha: 1)
            })
        #else
        return Color(
            nsColor: NSColor(name: nil) { appearance in
                let match = appearance.bestMatch(from: [
                    .aqua, .darkAqua, .accessibilityHighContrastAqua, .accessibilityHighContrastDarkAqua,
                ])
                let hex: Int?
                switch match {
                case .darkAqua?: hex = dark
                case .accessibilityHighContrastAqua?: hex = lightHC
                case .accessibilityHighContrastDarkAqua?: hex = darkHC
                default: hex = light
                }
                guard let hex else { return .clear }
                let (r, g, b) = rgb(hex)
                return NSColor(srgbRed: r, green: g, blue: b, alpha: 1)
            })
        #endif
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

// MARK: Terminal labels

public extension EnvironmentValues {
    /// Visible labels that stand in for terminal names, keyed by terminal id:
    /// Woodstock's dock labels (`Alameda Landing`, `Jack London Square`,
    /// docs/design/woodstock.md). Empty in WhenBoat, which shows the data's names.
    /// Never used in engine strings, which keep the data's names verbatim.
    @Entry var terminalLabels: [String: String] = [:]
}

public extension TerminalRef {
    /// The label a companion app gives this terminal, else the data's `name`
    /// (`short`: `shortName`).
    func label(_ labels: [String: String], short: Bool = false) -> String {
        labels[id] ?? (short ? shortName : name)
    }
}
