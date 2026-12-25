import Foundation

/// Where a boat lies at each dock on the tabletop Bay
/// (service/fixtures/live-map/berths.json; the web board's live-berths.ts and
/// Android's `BayBerths` have the same rules). The floats come with the models
/// (`BayPack.docks`). The docks are drawn larger than scale, so a boat at one
/// lies beside its float, not at its reported place.
enum BayBerths {
    /// A float in the water. `half` its width, its `length` and `reach` are in table millimetres (36 m each).
    struct Float: Sendable, Equatable, Decodable {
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
    }

    /// A place beside a float. Row 1 lies outside the boat in row 0.
    struct Berth: Sendable, Hashable {
        var float: Int
        var side: Int
        var row: Int
    }

    /// Between a float and a hull: its pilings stand there.
    private static let gap = 0.15
    /// The widest hull's share of its length.
    private static let beam = 0.3
    /// From afar boats are drawn far longer than any dock: past this they move no further out.
    private static let longest = 3.2

    /// The middle of a boat drawn that many millimetres long in a berth.
    static func place(_ berth: Berth, length drawn: Double, in floats: [Float]) -> (lat: Double, lon: Double) {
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
    static func moor(_ boats: [Vessel], held: [String: Berth], in floats: [Float]) -> [String: Berth] {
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
