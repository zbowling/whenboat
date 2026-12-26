import Foundation

/// The camera behind a shared card's picture: a perspective view of one boat
/// from close by (docs/design/boat-card.md). The web board's share-shot.ts and
/// Android's `BayShot` have the same rules.
public struct BayShot: Sendable, Equatable {
    /// The one boat in the picture.
    public var boat: BayScene.Instance
    /// Where the camera stands, and the axes it sees along: `back` is towards the viewer.
    public var eye: BayPoint
    public var right: BayPoint
    public var up: BayPoint
    public var back: BayPoint
    /// The distance from the eye to the boat.
    public var distance: Double

    /// Half the picture's height at a distance of 1.
    public static let lens = tan(22 * Double.pi / 180)
    /// The boat sits above the middle by this much of half the picture's height: the words are on the water below it.
    public static let rise = 0.08

    /// Where a point is in the picture, from -1 to 1 across and up, and how far from the eye. `aspect`: width over height.
    public func project(_ p: BayPoint, aspect: Double) -> (x: Double, y: Double, depth: Double) {
        let d = p - eye
        let depth = -d.dot(back)
        return (d.dot(right) / (depth * Self.lens * aspect), d.dot(up) / (depth * Self.lens) + Self.rise, depth)
    }
}

extension BayShot {
    /// One place the camera could stand: the way it looks, in degrees from
    /// north, how steeply it looks down, and what the place costs before
    /// anything is in the way.
    struct Stand: Equatable {
        var look: Double
        var tilt: Double
        var cost: Double
    }

    /// Downtown San Francisco: the skyline goes behind the boat where it can.
    private static let skyline = (lat: 37.7935, lon: -122.4)
    /// How long a boat off the docks is drawn, in the 3D table's metres: it grows as it leaves them.
    static let underWay = 0.0045
    private static let largest = 3 * underWay
    /// Closer than this, a dock's pilings fill the picture.
    private static let nearest = 0.0025
    /// Around the boat: off its bow or its stern first, then nearer its side, never straight on.
    private static let around: [Double] = [48, -48, 132, -132, 75, -75, 105, -105]
    /// Low over the water first, for the horizon.
    private static let tilts: [Double] = [19, 27, 36, 48, 60]
    /// A card is 1080 × 1350.
    private static let aspect = 0.8
    /// Lower than this is the water.
    private static let water = 0.0002

    static func stands(lat: Double, lon: Double, bearing: Double) -> [Stand] {
        let way = atan2((skyline.lon - lon) * 87_840, (skyline.lat - lat) * 111_240) * 180 / .pi
        return around.enumerated().flatMap { i, turn in
            let look = (bearing + turn + 720).truncatingRemainder(dividingBy: 360)
            let away = abs((look - way).remainder(dividingBy: 360)) / 180 + (i < 4 ? 0 : 0.6)
            return tilts.enumerated().map { Stand(look: look, tilt: $1, cost: away + Double($0) * 0.4) }
        }
    }

    /// How long a boat off the docks is drawn. `shore`: how far the nearest dock is.
    static func length(shore: Double) -> Double { max(underWay, min(largest, shore * 0.6)) }

    /// The best stand. `hidden` is the part of the boat something stands in
    /// front of there, and `covered` the part of the words that would be on
    /// land or a dock, both from 0 to 1.
    static func best(_ stands: [Stand], _ look: (Stand) -> (hidden: Double, covered: Double)) -> Stand? {
        var best: (stand: Stand, cost: Double)?
        for stand in stands.sorted(by: { $0.cost < $1.cost }) {
            // Every later one costs more before it is looked at.
            if let best, stand.cost >= best.cost { break }
            let (hidden, covered) = look(stand)
            let cost = stand.cost + hidden * 8 + covered * 4
            if cost < best?.cost ?? .infinity { best = (stand, cost) }
        }
        return best?.stand
    }

    private init(_ boat: BayScene.Instance, from stand: Stand) {
        let (az, el) = (stand.look * .pi / 180, stand.tilt * .pi / 180)
        self.boat = boat
        right = BayPoint(cos(az), 0, sin(az))
        up = BayPoint(sin(az) * sin(el), cos(el), -cos(az) * sin(el))
        back = BayPoint(-sin(az) * cos(el), sin(el), cos(az) * cos(el))
        distance = max(Self.nearest, boat.scale * 3.4)
        let middle = BayPoint(boat.position.x, boat.scale * 0.12, boat.position.z)
        eye = middle + back * distance
    }

    /// The best view of a boat among the land and docks. `bearing` in degrees from north.
    ///
    /// Flow: docs/flows/share-a-boat.md#draw-the-boat-where-it-is
    static func of(_ boat: BayScene.Instance, lat: Double, lon: Double, bearing: Double, land: [BayMesh]) -> BayShot? {
        let near = Triangles(land, around: boat.position, reach: max(nearest, boat.scale * 3.4) * 1.5, above: water)
        let turn = bearing * .pi / 180
        // Points on the boat, in lengths from its middle at the waterline.
        let parts = [-0.42, -0.2, 0, 0.2, 0.42].flatMap { [(0.1, $0), (0.2, $0 * 0.6)] }.map { up, along in
            BayPoint(-sin(turn) * along, up, cos(turn) * along) * boat.scale + boat.position
        }
        // Where a card's words go.
        let words = [-0.45, -0.6, -0.75, -0.92].flatMap { y in [-0.85, -0.5, -0.1, 0.35, 0.8].map { (x: $0, y: y) } }
        let stand = best(stands(lat: lat, lon: lon, bearing: bearing)) { stand in
            let shot = BayShot(boat, from: stand)
            let hidden = parts.filter { near.hit(from: shot.eye, to: $0 - shot.eye, within: 1) }
            let covered = words.filter { at in
                let way = shot.right * (at.x * lens * aspect) + shot.up * ((at.y - rise) * lens) + shot.back * -1
                return near.hit(from: shot.eye, to: way, within: .infinity)
            }
            return (Double(hidden.count) / Double(parts.count), Double(covered.count) / Double(words.count))
        }
        return stand.map { BayShot(boat, from: $0) }
    }
}

/// The land and docks around a place, without the water: few enough triangles to look through many times.
private struct Triangles {
    private var corners: [(BayPoint, BayPoint, BayPoint)] = []

    init(_ meshes: [BayMesh], around spot: BayPoint, reach: Double, above: Double) {
        for mesh in meshes {
            let v = mesh.vertices
            let point = { (i: Int) in
                let at = Int(mesh.indices[i]) * BayMesh.floatsPerVertex
                return BayPoint(Double(v[at]), Double(v[at + 1]), Double(v[at + 2]))
            }
            for i in stride(from: 0, to: mesh.indices.count, by: 3) {
                let (a, b, c) = (point(i), point(i + 1), point(i + 2))
                guard max(a.y, b.y, c.y) >= above, max(a.x, b.x, c.x) >= spot.x - reach, min(a.x, b.x, c.x) <= spot.x + reach,
                    max(a.z, b.z, c.z) >= spot.z - reach, min(a.z, b.z, c.z) <= spot.z + reach
                else { continue }
                corners.append((a, b, c))
            }
        }
    }

    /// Whether a triangle is on the way, less than `within` ways along (Möller and Trumbore's test).
    func hit(from eye: BayPoint, to way: BayPoint, within: Double) -> Bool {
        corners.contains { a, b, c in
            let (ab, ac) = (b - a, c - a)
            let p = way.cross(ac)
            let det = ab.dot(p)
            guard det != 0 else { return false }
            let t = eye - a
            let u = t.dot(p) / det
            guard u >= 0, u <= 1 else { return false }
            let q = t.cross(ab)
            let v = way.dot(q) / det
            guard v >= 0, u + v <= 1 else { return false }
            let far = ac.dot(q) / det
            return far > 0 && far < within
        }
    }
}

extension BayPoint {
    static func + (a: Self, b: Self) -> Self { Self(a.x + b.x, a.y + b.y, a.z + b.z) }
    static func - (a: Self, b: Self) -> Self { Self(a.x - b.x, a.y - b.y, a.z - b.z) }
    static func * (a: Self, by: Double) -> Self { Self(a.x * by, a.y * by, a.z * by) }
    func cross(_ o: Self) -> Self { Self(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x) }
}

extension BayScene {
    /// The shared card's view of a boat where it last reported, or at its
    /// berth; nil for one off the table or before the models have loaded.
    public func shot(of id: String, land: [BayMesh]) -> BayShot? {
        guard let boat = boats.first(where: { $0.id == id }), let pack else { return nil }
        let berth = berths[id]
        let size = pack.hull(of: boat.name)
        let at = berth.map { BayBerths.place($0, hull: size, in: pack.docks) } ?? (lat: boat.lat, lon: boat.lon)
        let spot = BayPoint(lat: at.lat, lon: at.lon)
        let shore = terminals.map { BayPoint(lat: $0.lat, lon: $0.lon) - spot }.map { hypot($0.x, $0.z) }.min() ?? .infinity
        // At a dock it is the size it has on the map, so that it fits its berth.
        let length = berth == nil ? BayShot.length(shore: shore) : size.length / 1000
        let bearing = headings[id] ?? 90
        let hull = Instance(
            model: pack.model(for: boat.name), position: BayPoint(spot.x, length * 0.036, spot.z), scale: length,
            turn: -bearing * .pi / 180)
        return BayShot.of(hull, lat: at.lat, lon: at.lon, bearing: bearing, land: land)
    }
}
