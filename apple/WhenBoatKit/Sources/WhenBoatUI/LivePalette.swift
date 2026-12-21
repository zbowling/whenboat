import SwiftUI

/// The Live Activity's colors (docs/domain/live-activity.md "Colors"): one
/// set of plain sRGB values, chosen once per presentation from one reading of
/// the appearance, and handed to every view in it with the ground they sit
/// on. The app's dynamic tokens (`WB.*`) are not used there: on the Lock
/// Screen the OS draws the background tint, the content and the glyphs in
/// separate places, and a token resolved in one appearance against a ground
/// resolved in the other is ink on ink (#EAF2FF on #F3F8FE is 1.1:1). A
/// palette's text and glyphs always meet AA on its own `ground`
/// (`LivePaletteTests`), which the Lock Screen view paints itself, opaque, so
/// neither the system's material nor the wallpaper is ever behind the words.
///
/// - WhenBoat: the Sky panel in the presentation's appearance (light or dark).
/// - Woodstock: Harbor night, always its dark set, like its widgets.
/// - The Dynamic Island (always black), the Always-On (luminance-reduced)
///   Lock Screen and the watch's Smart Stack: the dark set, on black.
/// - Increase Contrast picks each set's increased-contrast values.
public struct LivePalette: Equatable, Sendable {
    /// Where the presentation is drawn.
    public enum Place: Sendable {
        /// The Lock Screen (and the banner): the palette's own panel.
        case lockScreen
        /// The Dynamic Island, the Always-On Lock Screen, the watch: black, or the system's own dark ground.
        case dark
    }

    /// Every color as `0xRRGGBB`, the values the tests measure.
    public struct Hex: Equatable, Sendable {
        /// The ground the words sit on: the panel, or black.
        public var ground: Int
        /// The background tint given to the OS (the panel, the island's black is the system's).
        public var panel: Int
        public var ink: Int
        public var ink2: Int
        /// `Leave here in`, `You have`.
        public var lead: Int
        /// The timer and the headline's number role.
        public var number: Int
        /// Buttons, the bar's fill, the ring.
        public var accent: Int
        /// `On my way` on its filled capsule.
        public var onAccent: Int
        /// The boat (hull and funnel) and the mark.
        public var boat: Int
        /// The boat's outline (Woodstock's light sets only; none here, every palette's boat is light on dark or ink on light).
        public var boatEdge: Int?
        /// The mark's speed dash.
        public var sea: Int
    }

    public let hex: Hex
    public let isDark: Bool

    public init(variant: WBVariant = .current, place: Place, dark: Bool, increased: Bool) {
        // Woodstock and every dark place draw the dark set, whatever the appearance says.
        let isDark = dark || place == .dark || variant == .woodstock
        self.isDark = isDark
        func v(_ s: WB.Shades) -> Int { s.hex(dark: isDark, increased: increased) ?? 0 }
        switch variant {
        case .whenBoat:
            typealias Tokens = WB.Sky.Hex
            let panel = v(Tokens.panel)
            hex = Hex(
                ground: place == .dark ? 0x000000 : panel, panel: panel, ink: v(Tokens.ink), ink2: v(Tokens.ink2), lead: v(Tokens.blue),
                number: v(Tokens.ink), accent: v(Tokens.blue), onAccent: panel, boat: v(Tokens.ink), boatEdge: nil, sea: v(Tokens.blue))
        case .woodstock:
            typealias Tokens = WB.Harbor.Hex
            let panel = v(Tokens.panel)
            hex = Hex(
                ground: place == .dark ? 0x000000 : panel, panel: panel, ink: v(Tokens.ink), ink2: v(Tokens.ink2), lead: v(Tokens.ink2),
                number: v(Tokens.num), accent: v(Tokens.ink), onAccent: panel, boat: v(Tokens.boat),
                boatEdge: Tokens.edge.hex(dark: isDark, increased: increased),
                sea: v(Tokens.sea))
        }
    }

    /// The Dynamic Island's palette at standard contrast (its keyline).
    public static let island = Self(variant: .current, place: .dark, dark: true, increased: false)

    /// The Lock Screen palette before any appearance is read: WhenBoat's dark Sky panel.
    public static let fallback = Self(variant: .current, place: .lockScreen, dark: true, increased: false)

    public var ground: Color { Self.color(hex.ground) }
    public var panel: Color { Self.color(hex.panel) }
    public var ink: Color { Self.color(hex.ink) }
    public var ink2: Color { Self.color(hex.ink2) }
    public var lead: Color { Self.color(hex.lead) }
    public var number: Color { Self.color(hex.number) }
    public var accent: Color { Self.color(hex.accent) }
    public var onAccent: Color { Self.color(hex.onAccent) }
    public var boat: Color { Self.color(hex.boat) }
    public var boatEdge: Color? { hex.boatEdge.map(Self.color) }
    public var sea: Color { Self.color(hex.sea) }

    /// A plain sRGB color: the same value in every process and appearance.
    static func color(_ hex: Int) -> Color {
        let (r, g, b) = WB.rgb(hex)
        return Color(.sRGB, red: r, green: g, blue: b, opacity: 1)
    }
}

public extension EnvironmentValues {
    /// The Live Activity's palette, set at each presentation's root (`livePalette(_:)`).
    @Entry var livePalette = LivePalette.fallback
}

public extension View {
    /// Reads the appearance once and hands every view below one palette for `place`.
    func livePalette(_ place: LivePalette.Place) -> some View {
        modifier(LivePaletteReader(place: place))
    }
}

struct LivePaletteReader: ViewModifier {
    let place: LivePalette.Place
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.isLuminanceReduced) private var dimmed

    func body(content: Content) -> some View {
        // Always-On: the dark set on the system's black, never a lit panel.
        let p = LivePalette(place: dimmed ? .dark : place, dark: scheme == .dark, increased: contrast == .increased)
        content.environment(\.livePalette, p)
    }
}
