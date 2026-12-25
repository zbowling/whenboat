import Foundation

/// Where a boat lies at each dock on the tabletop Bay
/// (service/fixtures/live-map/berths.json; the web board's live-berths.ts and
/// Android's `BayBerths` have the same table and rules). The docks are drawn
/// larger than scale, so a boat at one lies beside its float, not at its
/// reported place.
enum BayBerths {
    /// A float in the water. `half` its width, its `length` and `reach` are in table millimetres (36 m each).
    struct Float: Sendable, Equatable {
        var at: String
        var lat: Double
        var lon: Double
        /// Its long side, in degrees from north; off shore when `end`: the ramp comes in at the other end.
        var way: Double
        var half: Double
        var length: Double
        /// The sides a boat can lie at: 1 is right of `way`, -1 left.
        var sides: [Int]
        var end: Bool
        /// How far a boat's middle lies along `way` from the float's, at least: roofs and pilings hide less of it.
        var reach: Double

        init(
            _ at: String, _ lat: Double, _ lon: Double, way: Double, half: Double, length: Double, sides: [Int], end: Bool, reach: Double
        ) {
            (self.at, self.lat, self.lon, self.way) = (at, lat, lon, way)
            (self.half, self.length, self.sides, self.end, self.reach) = (half, length, sides, end, reach)
        }
    }

    /// A place beside a float. Row 1 lies outside the boat in row 0.
    struct Berth: Sendable, Hashable {
        var float: Int
        var side: Int
        var row: Int
    }

    static let floats: [Float] = [
        Float(
            "alameda-bohol-circle", 37.79231, -122.27866, way: 99, half: 0.18, length: 2.29, sides: [-1], end: false, reach: 0.4),
        Float(
            "alameda-seaplane", 37.77723, -122.29951, way: 273, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0.7),
        Float(
            "angel-island", 37.8687, -122.43551, way: 337, half: 0.16, length: 1.16, sides: [-1], end: false, reach: 0.4),
        Float(
            "angel-island", 37.86821, -122.43521, way: 182, half: 0.19, length: 1.08, sides: [1], end: false, reach: 0.4),
        Float(
            "harbor-bay", 37.73616, -122.25754, way: 229, half: 0.28, length: 1.32, sides: [-1, 1], end: true, reach: 0.4),
        Float(
            "jack-london-water-shuttle", 37.79377, -122.27797, way: 207, half: 0.19, length: 1.32, sides: [-1, 1], end: true, reach: 0.4),
        Float(
            "larkspur", 37.94425, -122.50829, way: 133, half: 0.27, length: 1.22, sides: [-1], end: false, reach: 0.4),
        Float(
            "main-street-alameda", 37.79144, -122.29473, way: 260, half: 0.28, length: 1.38, sides: [1], end: false, reach: 0.7),
        Float(
            "mare-island", 38.10114, -122.26881, way: 142, half: 0.28, length: 1.38, sides: [-1], end: false, reach: 0.4),
        Float(
            "oakland", 37.79422, -122.28026, way: 207, half: 0.35, length: 1.35, sides: [-1, 1], end: true, reach: 0.4),
        Float(
            "richmond", 37.90888, -122.35943, way: 270, half: 0.28, length: 1.43, sides: [-1], end: false, reach: 0),
        Float(
            "sausalito", 37.85617, -122.47752, way: 100, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 0.7),
        Float(
            "sf-ferry-building", 37.79691, -122.39311, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1),
        Float(
            "sf-ferry-building", 37.79524, -122.39137, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1),
        Float(
            "sf-ferry-building", 37.79487, -122.39104, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1),
        Float(
            "sf-ferry-building", 37.79451, -122.3907, way: 54, half: 0.3, length: 1.54, sides: [-1], end: true, reach: 1.1),
        Float(
            "sf-ferry-building", 37.79604, -122.39269, way: 47, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7),
        Float(
            "sf-ferry-building", 37.79631, -122.39194, way: 101, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7),
        Float(
            "south-san-francisco", 37.66379, -122.37729, way: 0, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0),
        Float(
            "tiburon", 37.87244, -122.45567, way: 127, half: 0.24, length: 1.46, sides: [1], end: false, reach: 0),
        Float(
            "tiburon", 37.8726, -122.4553, way: 187, half: 0.2, length: 0.97, sides: [-1], end: false, reach: 0),
        Float(
            "vallejo", 38.09986, -122.26314, way: 236, half: 0.34, length: 1.43, sides: [-1, 1], end: true, reach: 0.7),
        Float(
            "weta-alameda", 37.77034, -122.3002, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
        Float(
            "weta-alameda", 37.7703, -122.29947, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
        Float(
            "weta-alameda", 37.77078, -122.30017, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
        Float(
            "weta-alameda", 37.77074, -122.29944, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
        Float(
            "weta-alameda", 37.77121, -122.30014, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
        Float(
            "weta-alameda", 37.77118, -122.2994, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0),
    ]

    /// Between a float and a hull: its pilings stand there.
    private static let gap = 0.15
    /// The widest hull's share of its length.
    private static let beam = 0.3
    /// From afar boats are drawn far longer than any dock: past this they move no further out.
    private static let longest = 3.2

    /// The middle of a boat drawn that many millimetres long in a berth.
    static func place(_ berth: Berth, length drawn: Double, in floats: [Float] = floats) -> (lat: Double, lon: Double) {
        let float = floats[berth.float]
        let way = float.way * .pi / 180
        let length = min(drawn, longest)
        let wide = beam * length
        let off = Double(berth.side) * (float.half + gap + wide / 2 + Double(berth.row) * (wide + gap))
        let ahead = float.end ? max(float.reach, (length - float.length) / 2) : float.reach
        return (
            float.lat + (ahead * cos(way) - off * sin(way)) / 3090,
            float.lon + (ahead * sin(way) + off * cos(way)) / 2440
        )
    }

    /// Each boat's berth by id, given those held. A boat with none is drawn where it reported.
    static func moor(_ boats: [Vessel], held: [String: Berth], in floats: [Float] = floats) -> [String: Berth] {
        func away(_ boat: Vessel, _ berth: Berth) -> Double {
            let to = place(berth, length: BayScene.trueLength * 1000, in: floats)
            return BayCourse.metres(to.lat - boat.lat, to.lon - boat.lon)
        }
        func near(_ boat: Vessel, _ berth: Berth) -> Bool {
            if boat.state == "docked", let at = boat.at { return floats[berth.float].at == at && away(boat, berth) <= 150 }
            // The shuttle crosses a 250 m channel slowly: under way, only a boat right at a dock is alongside.
            return (boat.speedKnots ?? 0) <= 8 && away(boat, berth) <= (boat.state == "underway" ? 40 : 90)
        }
        var taken: [String: Berth] = [:]
        for boat in boats {
            if let berth = held[boat.id], floats.indices.contains(berth.float), near(boat, berth) { taken[boat.id] = berth }
        }
        var used = Set(taken.values)
        for boat in boats.sorted(by: { $0.name < $1.name }) where taken[boat.id] == nil {
            for row in 0...2 {
                let free = floats.indices
                    .flatMap { float in floats[float].sides.map { Berth(float: float, side: $0, row: row) } }
                    .filter { !used.contains($0) && near(boat, $0) }
                    .min { away(boat, $0) < away(boat, $1) }
                guard let free else { continue }
                taken[boat.id] = free
                used.insert(free)
                break
            }
        }
        return taken
    }
}
