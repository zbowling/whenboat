import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Design tokens from docs/design/README.md. Light, dark ("lit instrument on
/// the evening crossing") and increased-contrast variants resolve at runtime.
public enum WB {
    public static let paper = dynamic(light: 0xF4EFE4, dark: 0x0D1522, lightHC: 0xFFFDF7, darkHC: 0x000000)
    public static let ink = dynamic(light: 0x13223A, dark: 0xEFE8D8, lightHC: 0x0A1424, darkHC: 0xFFFFFF)
    public static let ink2 = dynamic(light: 0x4B5870, dark: 0xA3AEC0, lightHC: 0x2E3A50, darkHC: 0xD0D8E4)
    public static let rule = dynamic(light: 0xD9CFBC, dark: 0x243049, lightHC: 0x9C907A, darkHC: 0x5A6A88)
    public static let accent = dynamic(light: 0xB33A26, dark: 0xF07A5F, lightHC: 0x8E2A1A, darkHC: 0xFF9A80)
    public static let wash = dynamic(light: 0xEAE3D4, dark: 0x131D2E, lightHC: 0xE4DCCB, darkHC: 0x1A2438)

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
}

/// Type roles. Every size scales with Dynamic Type; every number uses tabular figures.
public extension Font {
    static func wbHeadline(_ size: CGFloat) -> Font { .system(size: size, weight: .bold).monospacedDigit() }
    static var wbDetail: Font { .system(.title3, weight: .medium).monospacedDigit() }
    static var wbNext: Font { .system(.body).monospacedDigit() }
    static var wbStop: Font { .system(.title3, weight: .semibold) }
    static var wbLabel: Font { .system(.caption2, weight: .semibold) }
    static var wbRow: Font { .system(.body, weight: .medium).monospacedDigit() }
    static var wbFootnote: Font { .system(.footnote).monospacedDigit() }
}

public extension View {
    /// The small-caps label style used for FROM / TO and the direction caption.
    func wbLabelStyle() -> some View {
        font(.wbLabel).tracking(1.3).textCase(.uppercase).foregroundStyle(WB.ink2)
    }
}
