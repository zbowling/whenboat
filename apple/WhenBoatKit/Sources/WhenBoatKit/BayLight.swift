import Foundation

/// `Light on the 3D map` (Settings → Display): the light of the hour, or one that stays.
/// Builds before 1.4 stored `auto` for a rider who never chose, so it isn't a value here: it reads as the default.
public enum MapLight: String, Codable, Sendable, CaseIterable {
    case hour, dawn, day, dusk, night

    public func label(_ lang: String) -> String { L10n.tr(lang, "mapLight.\(self == .hour ? "auto" : rawValue)") }

    // Flow: docs/flows/live-boats.md#light-the-map
    /// The sun that lights the map, in degrees: where it stands at `date`, or where the picked light has it.
    func sun(at date: Date) -> (height: Double, way: Double) {
        switch self {
        case .hour: BayLight.sun(at: date)
        case .dawn: (3, 95)
        case .day: (40, 160)
        case .dusk: (-4, 265)
        case .night: (-14, 0)
        }
    }
}

/// What lights the 3D Bay at an instant: the sun over the Bay, never the
/// device's own time zone, and the colors between the pack's steps. The same as
/// the web board's (web/src/lib/client/bay-light.ts). Colors are linear.
public struct BayLight: Sendable, Equatable {
    /// Toward the light: x east, y up, z south.
    public var toward: SIMD3<Double>
    public var key: SIMD3<Double>
    public var sky: SIMD3<Double>
    public var ground: SIMD3<Double>
    /// The two shades of the mist around the map.
    public var mist: SIMD3<Double>
    public var thin: SIMD3<Double>
    /// The sky well above the horizon.
    public var high: SIMD3<Double>
    /// From 0 by day to 1 after dark.
    public var lamps: Double

    /// The light with the sun `sun` degrees up. Colors are such as `ffcc42`.
    public struct Step: Decodable, Sendable, Equatable {
        var sun: Double
        var key: String
        var keyPower: Double
        var sky: String
        var skyPower: Double
        var ground: String
        var groundPower: Double
        var mist: String
        var thin: String
        var high: String
        var lamps: Double

        var valid: Bool { [key, sky, ground, mist, thin, high].allSatisfy { BayLight.color($0) != nil } }

        /// Broad daylight, for a pack with no steps.
        static let day = Self(
            sun: 20, key: "fff8e2", keyPower: 2.5, sky: "f1faff", skyPower: 1.85, ground: "bbd4f4", groundPower: 1.85, mist: "a3c8dc",
            thin: "e3eff5", high: "7ab4ea", lamps: 0)
    }

    /// The middle of the table.
    private static let lat = 37.85
    private static let lon = -122.35
    /// After sunset the light comes over the viewer's left shoulder.
    private static let moon = SIMD3(-0.408, 0.816, 0.408)

    /// The sun's height and its direction from north, in degrees. Good to about a tenth of a degree.
    static func sun(at date: Date) -> (height: Double, way: Double) {
        let rad = Double.pi / 180
        let days = date.timeIntervalSince1970 / 86_400 - 10957.5
        let mean = (357.529 + 0.98560028 * days) * rad
        let along = (280.459 + 0.98564736 * days + 1.915 * sin(mean) + 0.02 * sin(2 * mean)) * rad
        let tilt = 23.439 * rad
        let right = atan2(cos(tilt) * sin(along), cos(along))
        let north = asin(sin(tilt) * sin(along))
        let hour = (280.46062 + 360.98564737 * days + lon) * rad - right
        let lat = lat * rad
        let up = sin(lat) * sin(north) + cos(lat) * cos(north) * cos(hour)
        let way = atan2(-sin(hour), tan(north) * cos(lat) - sin(lat) * cos(hour))
        return (asin(up) / rad, (way / rad + 360).truncatingRemainder(dividingBy: 360))
    }

    public init(at date: Date, picked: MapLight = .hour, steps: [Step]) {
        let rad = Double.pi / 180
        let (height, way) = picked.sun(at: date)
        let lower = steps.prefix { $0.sun <= height }
        let a = lower.last ?? steps.first ?? .day
        let b = lower.count < steps.count ? steps[lower.count] : a
        let t = b.sun > a.sun ? (height - a.sun) / (b.sun - a.sun) : 0
        let mix = { (color: (Step) -> String, power: (Step) -> Double) in
            let x = (Self.color(color(a)) ?? .zero) * power(a)
            let y = (Self.color(color(b)) ?? .zero) * power(b)
            return x + (y - x) * t
        }
        key = mix(\.key, \.keyPower)
        sky = mix(\.sky, \.skyPower)
        ground = mix(\.ground, \.groundPower)
        mist = mix(\.mist) { _ in 1 }
        thin = mix(\.thin) { _ in 1 }
        high = mix(\.high) { _ in 1 }
        lamps = a.lamps + (b.lamps - a.lamps) * t
        // The drawn sun stays higher than the real one, so low sun still reaches the ground.
        let drawn = min(60, 24 + max(0, height) * 0.7) * rad
        let sun = SIMD3(sin(way * rad) * cos(drawn), sin(drawn), -cos(way * rad) * cos(drawn))
        let night = min(1, max(0, -height / 8))
        let mixed = sun + (Self.moon - sun) * night
        toward = mixed / (mixed * mixed).sum().squareRoot()
    }

    /// A color such as `ffcc42` as it is shown, from 0 to 1, or nil when it isn't one.
    static func shown(_ hex: String) -> SIMD3<Double>? {
        guard hex.utf8.count == 6, hex.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }), let n = Int(hex, radix: 16)
        else { return nil }
        return SIMD3(Double(n >> 16), Double(n >> 8 & 255), Double(n & 255)) / 255
    }

    /// The same, linear.
    static func color(_ hex: String) -> SIMD3<Double>? {
        let linear = { (c: Double) in c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return shown(hex).map { SIMD3(linear($0.x), linear($0.y), linear($0.z)) }
    }
}
