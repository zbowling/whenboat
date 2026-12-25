import Foundation

/// Which way a boat on the tabletop Bay points. The feed has no bearing for a
/// boat that is stopped, so one at a dock lies along its berth (the web
/// board's live-motion.ts and Android's `BayCourse` have the same rules).
enum BayCourse {
    /// How a boat lies at each terminal, in degrees from north: the long side of the terminal's float in OpenStreetMap.
    static let berths: [String: Double] = [
        "alameda-bohol-circle": 99,
        "alameda-seaplane": 93,
        "angel-island": 157,
        "harbor-bay": 49,
        "jack-london-water-shuttle": 26,
        "larkspur": 132,
        "main-street-alameda": 80,
        "mare-island": 144,
        "oakland": 26,
        "richmond": 90,
        "sausalito": 100,
        "sf-ferry-building": 54,
        "south-san-francisco": 179,
        "tiburon": 126,
        "vallejo": 56,
        "weta-alameda": 94,
    ]

    /// The float it lies beside (`way`); else the reported bearing; else the berth it is at; else the way it moved between its last two
    /// reports, or last pointed; else the nearest berth's; else east.
    static func of(_ boat: Vessel, last: Vessel?, held: Double?, terminals: [LiveTerminal], way: Double? = nil) -> Double {
        if let way { return along(way, held) }
        if let b = boat.bearing, b.isFinite { return b }
        if boat.state != "underway", let berth = boat.at.flatMap({ berths[$0] }) { return along(berth, held) }
        if let last, let way = moved(from: last, to: boat) { return way }
        if let held { return held }
        let near =
            terminals.filter { berths[$0.id] != nil }
            .map { (id: $0.id, metres: metres(boat.lat - $0.lat, boat.lon - $0.lon)) }
            .min { $0.metres < $1.metres }
        if let near, near.metres < 400, let berth = berths[near.id] { return berth }
        return 90
    }

    /// Along a berth, turned as little as possible from the way the boat came in.
    private static func along(_ berth: Double, _ held: Double?) -> Double {
        guard let held, abs((berth - held).remainder(dividingBy: 360)) > 90 else { return berth }
        return (berth + 180).truncatingRemainder(dividingBy: 360)
    }

    /// The way between two reports at least 10 m apart.
    private static func moved(from: Vessel, to: Vessel) -> Double? {
        guard metres(to.lat - from.lat, to.lon - from.lon) >= 10 else { return nil }
        let way = atan2((to.lon - from.lon) * 87_840, (to.lat - from.lat) * 111_240) * 180 / .pi
        return (way + 360).truncatingRemainder(dividingBy: 360)
    }

    static func metres(_ lat: Double, _ lon: Double) -> Double { hypot(lon * 87_840, lat * 111_240) }
}
