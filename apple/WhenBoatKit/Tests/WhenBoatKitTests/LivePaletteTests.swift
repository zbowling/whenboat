import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// The Live Activity's colors (`LivePalette`, docs/domain/live-activity.md
/// "Colors"): every word and glyph measured against the ground it is drawn on,
/// in every place, appearance and contrast setting, for both apps; and every
/// color a plain value, so no part of the activity can resolve in another
/// appearance than the rest (a mixed appearance is unreadable).
@Suite("Live Activity palette")
struct LivePaletteTests {
    struct Case: CustomStringConvertible {
        let variant: WBVariant
        let place: LivePalette.Place
        let dark: Bool
        let increased: Bool
        var palette: LivePalette { LivePalette(variant: variant, place: place, dark: dark, increased: increased) }
        var description: String { "\(variant) \(place) \(dark ? "dark" : "light")\(increased ? " increased" : "")" }
    }

    static let cases: [Case] = [WBVariant.whenBoat, .woodstock].flatMap { v in
        [LivePalette.Place.lockScreen, .dark].flatMap { p in
            [false, true].flatMap { d in [false, true].map { Case(variant: v, place: p, dark: d, increased: $0) } }
        }
    }

    /// Text (the route, the lead, the timer, the headline, the lines, the tags, `DEMO`, `Arrives`, the outlined
    /// `On my way` and `Stop`) 4.5:1 on the ground, and on the panel the OS tints with; the filled `On my way`
    /// 4.5:1 on its accent; glyphs (the boat, the mark's dash, the buoy, the pier, the bar's fill, the ring) 3:1.
    @Test(arguments: cases)
    func everyWordAndGlyphMeetsContrast(_ c: Case) {
        let h = c.palette.hex
        var grounds = [h.ground, h.panel]
        if c.place == .dark { grounds = [0x000000] }  // the island, Always-On and the watch: the system's black
        for g in grounds {
            for (name, fg) in [("ink", h.ink), ("ink2", h.ink2), ("lead", h.lead), ("number", h.number), ("accent", h.accent)] {
                let r = Self.contrast(fg, g)
                #expect(r >= 4.5, "\(c): \(name) \(Self.hex(fg)) on \(Self.hex(g)) is \(r)")
            }
            for (name, fg) in [("boat", h.boat), ("sea", h.sea), ("accent", h.accent), ("ink2", h.ink2)] {
                let r = Self.contrast(fg, g)
                #expect(r >= 3, "\(c): glyph \(name) \(Self.hex(fg)) on \(Self.hex(g)) is \(r)")
            }
        }
        let filled = Self.contrast(h.onAccent, h.accent)
        #expect(filled >= 4.5, "\(c): On my way \(Self.hex(h.onAccent)) on \(Self.hex(h.accent)) is \(filled)")
    }

    /// One appearance for the whole activity: Woodstock and every dark place always draw the dark set; WhenBoat's
    /// Lock Screen follows the appearance it read, and its ground is its tint.
    @Test func oneSetPerPresentation() {
        for c in Self.cases {
            let p = c.palette
            #expect(p.isDark == (c.dark || c.place == .dark || c.variant == .woodstock), "\(c)")
            if c.place == .lockScreen { #expect(p.hex.ground == p.hex.panel, "\(c)") } else { #expect(p.hex.ground == 0, "\(c)") }
        }
        let light = LivePalette(variant: .whenBoat, place: .lockScreen, dark: false, increased: false).hex
        #expect(light.panel == 0xF3F8FE && light.ink == 0x0B2545, "the light Sky panel")
        let dark = LivePalette(variant: .whenBoat, place: .lockScreen, dark: true, increased: false).hex
        #expect(dark.panel == 0x0D2038 && dark.ink == 0xEAF2FF, "the dark Sky panel")
        #expect(
            LivePalette(variant: .whenBoat, place: .dark, dark: false, increased: true).hex.ink == 0xFFFFFF,
            "the island's increased-contrast ink")
    }

    /// The failure this guards against: the app's dynamic tokens resolved in two appearances. Ink from one set on
    /// the panel from the other is unreadable in both directions.
    @Test func mixedAppearancesWereUnreadable() {
        typealias Tokens = WB.Sky.Hex
        #expect(Self.contrast(Tokens.ink.light!, Tokens.panel.dark!) < 1.5)
        #expect(Self.contrast(Tokens.ink.dark!, Tokens.panel.light!) < 1.5)
        #expect(Self.contrast(Tokens.ink2.dark!, Tokens.panel.light!) < 2.5)
    }

    /// Every palette color is a plain sRGB value: it resolves to its hex in light and dark, at either contrast.
    @Test(arguments: cases)
    func colorsAreTheSameInEveryAppearance(_ c: Case) {
        let p = c.palette
        let pairs: [(Color, Int)] = [
            (p.ground, p.hex.ground), (p.panel, p.hex.panel), (p.ink, p.hex.ink), (p.ink2, p.hex.ink2), (p.lead, p.hex.lead),
            (p.number, p.hex.number), (p.accent, p.hex.accent), (p.onAccent, p.hex.onAccent), (p.boat, p.hex.boat), (p.sea, p.hex.sea),
        ]
        for scheme in [ColorScheme.light, .dark] {
            var env = EnvironmentValues()
            env.colorScheme = scheme
            for (color, hex) in pairs {
                let r = color.resolve(in: env)
                let got = (Int((r.red * 255).rounded()) << 16) | (Int((r.green * 255).rounded()) << 8) | Int((r.blue * 255).rounded())
                #expect(got == hex && r.opacity == 1, "\(c) in \(scheme): \(Self.hex(got)) is not \(Self.hex(hex))")
            }
        }
    }

    /// The activity's views never use the app's dynamic tokens (`WB.*`): every color comes from the palette.
    @Test func liveActivityViewsDrawOnlyThePalette() throws {
        let views = try HereSourceChecks.read("Shared/Widgets/CatchLiveActivity.swift")
        let button = try HereSourceChecks.read("Shared/Widgets/LiveButton.swift")
        let glyphs = try HereSourceChecks.read("WhenBoatKit/Sources/WhenBoatUI/LiveGlyphs.swift")
        // WidgetParts.swift: its iOS-only tail holds the activity's smaller views (the widgets above it use `WB`).
        let parts = try HereSourceChecks.read("Shared/Widgets/WidgetParts.swift")
        let liveParts = parts.components(separatedBy: "#if os(iOS)").last ?? ""
        #expect(liveParts.contains("struct LiveCompactTrailing"), "the activity's views moved: check them here")
        for (file, text) in [
            ("CatchLiveActivity.swift", views), ("LiveButton.swift", button), ("LiveGlyphs.swift", glyphs),
            ("WidgetParts.swift", liveParts),
        ] {
            let uses = text.components(separatedBy: .newlines).filter {
                !$0.trimmingCharacters(in: .whitespaces).hasPrefix("//")
                    && $0.range(of: #"\bWB\.[a-z]"#, options: .regularExpression) != nil
            }
            #expect(uses.isEmpty, "\(file) uses a dynamic token: \(uses)")
        }
        #expect(!(views + button).contains(".buttonStyle(.bordered)"), "a system-tinted button fill nobody measured")
    }

    static func hex(_ v: Int) -> String { String(format: "#%06X", v) }

    static func contrast(_ a: Int, _ b: Int) -> Double { WoodstockTests.contrast(a, b) }
}
