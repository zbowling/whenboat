import Foundation

// Directions to the terminal (docs/design/directions.md): the point, the
// link each map app opens, which app a tap opens on iPhone and iPad, and the
// words. Pure: no clock, no network, no locale (coordinates come from integer
// microdegrees, never a number formatter). Pinned by
// service/fixtures/directions/cases.json; web/src/lib/engine/directions.ts
// is the reference.

/// A terminal's access points from the travel table (`terminals[slug]`), each `[latE6, lonE6]`.
public struct DirectionsLayers: Hashable, Sendable {
    public var walk: [[Int]]
    public var drive: [[Int]]
    public var bike: [[Int]]

    public init(walk: [[Int]] = [], drive: [[Int]] = [], bike: [[Int]] = []) {
        self.walk = walk
        self.drive = drive
        self.bike = bike
    }
}

/// Integer microdegrees, as in the travel table.
public struct DirectionsPoint: Hashable, Sendable {
    public var latE6: Int
    public var lonE6: Int

    public init(latE6: Int, lonE6: Int) {
        self.latE6 = latE6
        self.lonE6 = lonE6
    }

    public var latitude: Double { Double(latE6) / 1_000_000 }
    public var longitude: Double { Double(lonE6) / 1_000_000 }
}

public enum DirectionsApp: String, CaseIterable, Hashable, Sendable {
    case appleMaps, appleMapsWeb, googleMaps, waze, geo
}

public enum DirectionsMode: String, Hashable, Sendable {
    case walking, cycling, driving, transit
}

public struct DirectionsLink: Hashable, Sendable {
    public var app: DirectionsApp
    /// Nil for `geo`: a pin carries no way of getting there.
    public var mode: DirectionsMode?
    /// `37.795090,-122.279760`.
    public var coordinate: String
    /// Nil for `appleMaps` (the app opens an MKMapItem).
    public var url: String?
    /// The Apple Maps item's name; nil for every other app.
    public var name: String?
    /// The point, for MKMapItem.
    public var point: DirectionsPoint
}

/// What a tap on the iPhone and iPad button does.
public enum DirectionsTap: Hashable, Sendable {
    /// Open this app; save nothing.
    case open(DirectionsApp)
    /// Show `Open directions in` with these apps; save the pick.
    case ask([DirectionsApp])
}

public enum Directions {
    /// The neutral mode for a stored `gettingThere` id; a leftover `auto` or anything unknown walks.
    /// Whether the main screen leaves the button out although the table has
    /// FROM (directions/cases.json `hidden`): the fix is fresh, it gave no
    /// band to FROM in the way the answer uses, and that way is walk, bike or
    /// drive (an unknown id is walk). Custom time keeps the button.
    /// Flow: docs/flows/directions.md#hide-it-when-theres-no-way
    public static func hidden(gettingThere: String, location: YouLocation, hereBand: Bool) -> Bool {
        location == .fresh && !hereBand && GettingThere(setting: gettingThere) != .other
    }

    /// Flow: docs/flows/directions.md#turn-the-way-into-a-travel-mode
    public static func mode(_ gettingThere: String) -> DirectionsMode {
        switch gettingThere {
        case "drive": .driving
        case "bike": .cycling
        case "other": .transit
        default: .walking
        }
    }

    /// The destination: the first point of the first non-empty layer in the way's order. Nil: no button.
    /// Flow: docs/flows/directions.md#pick-the-gate
    public static func point(_ layers: DirectionsLayers?, gettingThere: String) -> DirectionsPoint? {
        guard let layers else { return nil }
        let order: [[[Int]]] =
            switch gettingThere {
            case "drive": [layers.drive, layers.walk, layers.bike]
            case "bike": [layers.bike, layers.walk, layers.drive]
            default: [layers.walk, layers.bike, layers.drive]
            }
        for layer in order {
            if let first = layer.first, first.count == 2 { return DirectionsPoint(latE6: first[0], lonE6: first[1]) }
        }
        return nil
    }

    static func degrees(_ e6: Int) -> String {
        let a = e6.magnitude
        var frac = String(a % 1_000_000)
        while frac.count < 6 { frac = "0" + frac }
        return "\(e6 < 0 ? "-" : "")\(a / 1_000_000).\(frac)"
    }

    /// `{lat},{lon}` with exactly six decimals and an ASCII point, from integer arithmetic.
    public static func coordinate(latE6: Int, lonE6: Int) -> String {
        "\(degrees(latE6)),\(degrees(lonE6))"
    }

    /// UTF-8 percent-encoding leaving only A–Z a–z 0–9 - . _ ~ (uppercase hex; a space is %20).
    public static func percentEncode(_ s: String) -> String {
        var out = ""
        for byte in s.utf8 {
            switch byte {
            case UInt8(ascii: "A")...UInt8(ascii: "Z"), UInt8(ascii: "a")...UInt8(ascii: "z"),
                UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: "-"), UInt8(ascii: "."),
                UInt8(ascii: "_"), UInt8(ascii: "~"):
                out.append(Character(UnicodeScalar(byte)))
            default:
                let hex = String(byte, radix: 16, uppercase: true)
                out += "%" + (hex.count == 1 ? "0" + hex : hex)
            }
        }
        return out
    }

    private static func googleMode(_ mode: DirectionsMode) -> String {
        mode == .cycling ? "bicycling" : mode.rawValue
    }

    /// What a tap opens in `app`, or nil when the app can't route that way (Waze off Drive).
    /// Flow: docs/flows/directions.md#build-the-link
    public static func link(
        app: DirectionsApp, gettingThere: String, point: DirectionsPoint, name: String
    ) -> DirectionsLink? {
        let m = Self.mode(gettingThere)
        let text = Self.coordinate(latE6: point.latE6, lonE6: point.lonE6)
        let encoded = "\(degrees(point.latE6))%2C\(degrees(point.lonE6))"
        func made(_ mode: DirectionsMode?, _ url: String?, _ name: String? = nil) -> DirectionsLink {
            DirectionsLink(app: app, mode: mode, coordinate: text, url: url, name: name, point: point)
        }
        switch app {
        case .appleMaps:
            return made(m, nil, name)
        case .appleMapsWeb:
            return made(m, "https://maps.apple.com/directions?destination=\(encoded)&mode=\(m.rawValue)")
        case .googleMaps:
            return made(m, "https://www.google.com/maps/dir/?api=1&destination=\(encoded)&travelmode=\(googleMode(m))")
        case .waze:
            return m == .driving ? made(m, "https://waze.com/ul?ll=\(encoded)&navigate=yes") : nil
        case .geo:
            return made(nil, "geo:0,0?q=\(text)(\(percentEncode(name)))")
        }
    }

    /// The `Open directions in` sheet's apps (iPhone and iPad): Apple Maps; Google Maps when installed; Waze when installed and driving.
    public static func choices(gettingThere: String, googleMaps: Bool, waze: Bool) -> [DirectionsApp] {
        var apps: [DirectionsApp] = [.appleMaps]
        if googleMaps { apps.append(.googleMaps) }
        if waze && mode(gettingThere) == .driving { apps.append(.waze) }
        return apps
    }

    /// What a tap does, from the saved app (nil, or a value of another build reads as nothing saved).
    public static func tap(saved: String?, gettingThere: String, googleMaps: Bool, waze: Bool) -> DirectionsTap {
        let apps = choices(gettingThere: gettingThere, googleMaps: googleMaps, waze: waze)
        if apps.count == 1 { return .open(apps[0]) }
        let saved = saved.flatMap(DirectionsApp.init(rawValue:)).flatMap { [.appleMaps, .googleMaps, .waze].contains($0) ? $0 : nil }
        if let saved, apps.contains(saved) { return .open(saved) }
        if saved == .waze, waze, mode(gettingThere) != .driving { return .open(googleMaps ? .googleMaps : .appleMaps) }
        return .ask(apps)
    }

    /// Settings → `Directions open in`: the apps after `Ask next time`, or nil to hide the row (only Apple Maps).
    public static func settingsChoices(googleMaps: Bool, waze: Bool) -> [DirectionsApp]? {
        guard googleMaps || waze else { return nil }
        var apps: [DirectionsApp] = [.appleMaps]
        if googleMaps { apps.append(.googleMaps) }
        if waze { apps.append(.waze) }
        return apps
    }

    /// The app's name in `lang`; nil for a `geo` pin.
    public static func appName(_ app: DirectionsApp, lang: String = "en") -> String? {
        switch app {
        case .appleMaps, .appleMapsWeb: L10n.tr(lang, "directions.app.appleMaps")
        case .googleMaps: L10n.tr(lang, "directions.app.googleMaps")
        case .waze: L10n.tr(lang, "directions.app.waze")
        case .geo: nil
        }
    }

    /// The button's accessibility label and hint: `Directions to {terminal}`, `Opens {app}` or `Choose a map app`.
    public static func words(terminal: String, app: DirectionsApp?, lang: String = "en") -> (label: String, hint: String) {
        let name = app.flatMap { appName($0, lang: lang) }
        return (
            L10n.tr(lang, "directions.label", ["terminal": terminal]),
            name.map { L10n.tr(lang, "directions.hint.opens", ["app": $0]) } ?? L10n.tr(lang, "directions.hint.choose")
        )
    }
}
