import Foundation

/// The cars parked at the ferry terminals on the 3D Bay (docs/flows/parked-cars.md): scenery that fills
/// through the morning and empties as the evening's boats land. It is never a count of cars or of free spaces.
/// The same as web/src/lib/client/bay-lots.ts and `BayLots` on Android.
public struct BayLots: Sendable {
    /// Where the ground slopes: centimetres over the lot's lowest spot on a grid, row by row from the north-west.
    struct Rise: Decodable, Sendable {
        var box: [Double]
        var wide: Int
        var deep: Int
        var cm: [Int]
    }

    public struct Lot: Decodable, Sendable, LotRule {
        public var at: String
        var away: [String]
        var back: Int
        /// The most of its spaces that are ever taken.
        var most: Double
        /// Metres over the water, of all of it or of its lowest spot.
        var up: Double
        var rise: Rise?
        var gate: [Double]
        var edge: [[Double]]
        var walks: [[Double]]
        /// Lines of spaces: from, to, how many and on which side.
        var rows: [[Double]]

        var spaces: Int { rows.reduce(0) { $0 + Int($1[4]) } }

        /// Its middle, on the ground.
        var middle: BayPoint {
            let points = edge.map { BayPoint(lat: $0[1], lon: $0[0]) }
            let x = points.reduce(0) { $0 + $1.x } / Double(points.count)
            let z = points.reduce(0) { $0 + $1.z } / Double(points.count)
            return BayPoint(x, height(x, z) * metre, z)
        }

        /// How high it is at a place on the table, in metres.
        func height(_ x: Double, _ z: Double) -> Double {
            guard let rise else { return up }
            let from = BayPoint(lat: rise.box[3], lon: rise.box[0])
            let to = BayPoint(lat: rise.box[1], lon: rise.box[2])
            let u = min(Double(rise.wide) - 1.001, max(0, (x - from.x) / (to.x - from.x) * Double(rise.wide - 1)))
            let v = min(Double(rise.deep) - 1.001, max(0, (z - from.z) / (to.z - from.z) * Double(rise.deep - 1)))
            let (i, j) = (Int(u), Int(v))
            func on(_ row: Int) -> Double {
                let (a, b) = (Double(rise.cm[row * rise.wide + i]), Double(rise.cm[row * rise.wide + i + 1]))
                return a + (b - a) * (u - Double(i))
            }
            return up + (on(j) + (on(j + 1) - on(j)) * (v - Double(j))) / 100
        }

        fileprivate var isValid: Bool {
            guard edge.count >= 3, (edge + [gate]).allSatisfy({ $0.count == 2 }), walks.allSatisfy({ $0.count == 5 }),
                rows.allSatisfy({ $0.count == 6 && $0[4] >= 1 })
            else { return false }
            guard let rise else { return true }
            return rise.box.count == 4 && rise.wide > 1 && rise.deep > 1 && rise.cm.count == rise.wide * rise.deep
        }
    }

    struct Coat: Decodable, Sendable {
        var paint: String
        var share: Double
    }

    /// Points in centimetres, and faces of four corners and a paint.
    struct Car: Decodable, Sendable {
        var share: Double
        var points: [Int]
        var faces: [Int]
    }

    struct Cars: Decodable, Sendable {
        /// The first is each car's own.
        var paints: [String]
        var coats: [Coat]
        var cars: [Car]
    }

    private struct File: Decodable {
        var lots: [Lot]
    }

    /// Where a car stands, and the way out.
    struct Space {
        var x: Double
        var z: Double
        var way: Double
    }

    private static let zone = "America/Los_Angeles"
    /// Cars this long on the screen, in points, are worth drawing.
    private static let long = 3.0
    private static let car = 4.6

    public let lots: [Lot]
    private let cars: Cars
    private let paints: [SIMD3<Double>?]

    /// Nil when either file isn't one of ours: web/brand/bay/lots.json and cars.json.
    public init?(lots: Data, cars: Data) {
        guard let file = try? JSONDecoder().decode(File.self, from: lots), let cars = try? JSONDecoder().decode(Cars.self, from: cars),
            file.lots.allSatisfy(\.isValid), !cars.cars.isEmpty, !cars.coats.isEmpty
        else { return nil }
        self.lots = file.lots
        self.cars = cars
        paints = cars.paints.map(BayLight.color)
    }

    /// Whether a lot's cars are long enough on the screen to be worth drawing.
    public func near(_ lot: Lot, _ camera: BayCamera) -> Bool { camera.scale(at: lot.middle) * Self.car * metre > Self.long }

    /// How many cars a lot has, from past counts of its riders where there are any.
    public func taken(_ lot: Lot, _ riders: BusyDoc?, at date: Date) -> Int {
        Lots.places(lot.spaces, most: lot.most, share: Lots.share(lot, riders, zone: Self.zone, at: date))
    }

    /// The day whose cars are parked: a new one starts before dawn.
    public static func day(_ date: Date) -> Int { Int(((date.timeIntervalSince1970 / 3600 - 11) / 24).rounded(.down)) }

    /// A lot with its first `taken` cars on `day`, in the land's own metres.
    public func mesh(_ lot: Lot, taken: Int, day: Int) -> BayMesh {
        var sheet = LotSheet()
        sheet.ground(lot)
        for (i, space) in Self.spaces(lot).prefix(taken).enumerated() { park(lot, space, seed: day * 7919 + i * 4, &sheet) }
        return BayMesh(name: "lot \(lot.at)", vertices: sheet.vertices, indices: sheet.indices)
    }

    private func park(_ lot: Lot, _ space: Space, seed: Int, _ sheet: inout LotSheet) {
        let kind = Self.pick(cars.cars, by: \.share, at: Self.chance(seed))
        let own = BayLight.color(Self.pick(cars.coats, by: \.share, at: Self.chance(seed + 1)).paint)
        // People back in now and then, and nobody stops quite in the middle.
        let turn = space.way + (Self.chance(seed + 2) < 0.82 ? Double.pi : 0) + (Self.chance(seed + 3) - 0.5) * 0.05
        let slip = (Self.chance(seed + 5) - 0.5) * 0.5
        let (c, s) = (cos(turn), sin(turn))
        // It stands on all four wheels: how much the ground climbs for each metre forward and to its side.
        let flat = lot.height(space.x, space.z)
        func climb(_ dx: Double, _ dz: Double) -> Double {
            (lot.height(space.x + dx * metre, space.z + dz * metre) - lot.height(space.x - dx * metre, space.z - dz * metre)) / 2
        }
        let (ahead, aside) = (climb(c, -s), climb(s, c))
        for f in stride(from: 0, to: kind.faces.count - 4, by: 5) {
            guard let paint = paints[kind.faces[f + 4]] ?? own else { continue }
            let corners = kind.faces[f..<f + 4].map { corner in
                let forward = Double(kind.points[corner * 3]) / 100 + slip
                let up = Double(kind.points[corner * 3 + 1]) / 100
                let side = Double(kind.points[corner * 3 + 2]) / 100
                return BayPoint(
                    space.x + (forward * c + side * s) * metre, (flat + up + forward * ahead + side * aside) * metre,
                    space.z + (side * c - forward * s) * metre)
            }
            sheet.face(corners, paint)
        }
    }

    /// The same number from 0 to 1 for the same seed, every time and on every platform.
    static func chance(_ seed: Int) -> Double {
        var n = (UInt32(truncatingIfNeeded: seed) ^ 0x9e37_79b9) &* 0x85eb_ca6b
        n = (n ^ (n >> 13)) &* 0xc2b2_ae35
        return Double(n ^ (n >> 16)) / 4_294_967_296
    }

    /// One of the things in a list, by how many of all of them it is.
    private static func pick<T>(_ from: [T], by share: (T) -> Double, at: Double) -> T {
        var left = at * from.reduce(0) { $0 + share($1) }
        return from.first {
            left -= share($0)
            return left < 0
        } ?? from[0]
    }

    /// Every space of a lot, the ones people take first in front: close to the boat, with some who like the shade.
    static func spaces(_ lot: Lot) -> [Space] {
        let gate = BayPoint(lat: lot.gate[1], lon: lot.gate[0])
        let all = lot.rows.flatMap { r in
            let row = LotRow(r)
            return (0..<row.count).map { i in
                let head = row.head(Double(i) + 0.5)
                let (x, z) = (head.x + row.out.x * 2.6, head.z + row.out.z * 2.6)
                return (space: Space(x: x, z: z, way: atan2(-row.out.z, row.out.x)), far: hypot(x - gate.x, z - gate.z) / metre)
            }
        }
        // Places in the list settle a tie, as `sorted` may not.
        return all.enumerated()
            .map { i, s in (i, s.space, s.far + 90 * pow(chance(i + 7), 2) + (chance(i + 991) < 0.05 ? -400 : 0)) }
            .sorted { ($0.2, $0.0) < ($1.2, $1.0) }
            .map(\.1)
    }
}

/// A metre on the table.
private let metre = 1 / 36000.0

/// A line of spaces.
private struct LotRow {
    let from: BayPoint
    let count: Int
    /// The way out of the spaces, a metre long.
    let out: BayPoint
    private let step: BayPoint

    init(_ r: [Double]) {
        from = BayPoint(lat: r[1], lon: r[0])
        count = Int(r[4])
        let to = BayPoint(lat: r[3], lon: r[2])
        step = BayPoint((to.x - from.x) / Double(count), 0, (to.z - from.z) / Double(count))
        let by = r[5] * metre / hypot(step.x, step.z)
        out = BayPoint(-step.z * by, 0, step.x * by)
    }

    func head(_ i: Double) -> BayPoint { BayPoint(from.x + step.x * i, 0, from.z + step.z * i) }
}

/// Vertices of nine numbers, as `BayMesh` has them, and the paint on a lot's ground.
private struct LotSheet {
    /// A space is this deep, in metres.
    private static let deep = 5.2
    /// The longest side of a piece of asphalt on a slope, in metres.
    private static let patch = 8.0
    /// How wide a painted line is, and how high paint lies over the asphalt, in metres.
    private static let (line, over) = (0.12, 0.08)
    private static let asphalt = BayLight.color("87929a") ?? .zero
    private static let white = BayLight.color("f1f0e6") ?? .one

    var vertices: [Float] = []
    var indices: [UInt32] = []

    /// A flat face of four corners, or of three with the last one twice.
    mutating func face(_ c: [BayPoint], _ paint: SIMD3<Double>) {
        // Across both diagonals, which holds for a face of three corners too.
        let (a, b) = (c[2] - c[0], c[3] - c[1])
        let n = BayPoint(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
        let long = n.dot(n).squareRoot()
        if long > 0 { add(c, BayPoint(n.x / long, n.y / long, n.z / long), paint, [0, 1, 2, 0, 2, 3]) }
    }

    /// Paint that faces up, whichever way round its corners are.
    private mutating func flat(_ lot: BayLots.Lot, _ c: [BayPoint], _ paint: SIMD3<Double>, up: Double) {
        let faces = (c[1].z - c[0].z) * (c[2].x - c[0].x) - (c[1].x - c[0].x) * (c[2].z - c[0].z) > 0
        let corners = c.map { BayPoint($0.x, (lot.height($0.x, $0.z) + up) * metre, $0.z) }
        add(corners, BayPoint(0, 1, 0), paint, faces ? [0, 1, 2] : [0, 2, 1])
    }

    private mutating func add(_ corners: [BayPoint], _ n: BayPoint, _ paint: SIMD3<Double>, _ order: [UInt32]) {
        let first = UInt32(vertices.count / BayMesh.floatsPerVertex)
        for p in corners { for v in [p.x, p.y, p.z, n.x, n.y, n.z, paint.x, paint.y, paint.z] { vertices.append(Float(v)) } }
        for i in order { indices.append(first + i) }
    }

    private mutating func strip(_ lot: BayLots.Lot, _ a: BayPoint, _ b: BayPoint, wide: Double, up: Double) {
        let by = wide / 2 * metre / hypot(b.x - a.x, b.z - a.z)
        let n = BayPoint((a.z - b.z) * by, 0, (b.x - a.x) * by)
        flat(lot, [a + n, b + n, b - n], Self.white, up: up)
        flat(lot, [a + n, b - n, a - n], Self.white, up: up)
    }

    /// Small enough to follow the slope, and cut at the same spots on both sides of an edge, so that no gaps open.
    private mutating func pave(_ lot: BayLots.Lot, _ a: BayPoint, _ b: BayPoint, _ c: BayPoint) {
        let (ab, bc, ca) = (hypot(a.x - b.x, a.z - b.z), hypot(b.x - c.x, b.z - c.z), hypot(c.x - a.x, c.z - a.z))
        let long = max(ab, bc, ca)
        if lot.rise == nil || long < Self.patch * metre { return flat(lot, [a, b, c], Self.asphalt, up: 0) }
        let (p, q, r) = long == ab ? (a, b, c) : long == bc ? (b, c, a) : (c, a, b)
        let half = BayPoint((p.x + q.x) / 2, 0, (p.z + q.z) / 2)
        pave(lot, p, half, r)
        pave(lot, half, q, r)
    }

    /// Flat paint on the ground: the asphalt, the lines between spaces and the crosswalks.
    mutating func ground(_ lot: BayLots.Lot) {
        let edge = lot.edge.map { BayPoint(lat: $0[1], lon: $0[0]) }
        for t in Self.triangles(edge) { pave(lot, edge[t.0], edge[t.1], edge[t.2]) }
        for r in lot.rows {
            let row = LotRow(r)
            for i in 0...row.count {
                let p = row.head(Double(i))
                strip(lot, p, p + BayPoint(row.out.x * Self.deep, 0, row.out.z * Self.deep), wide: Self.line, up: Self.over)
                if i > 0 { strip(lot, row.head(Double(i - 1)), p, wide: Self.line, up: Self.over) }
            }
        }
        for w in lot.walks {
            let (from, to) = (BayPoint(lat: w[1], lon: w[0]), BayPoint(lat: w[3], lon: w[2]))
            let along = to - from
            let long = hypot(along.x, along.z)
            let bars = Int((long / metre / 1.2).rounded())
            let by = w[4] / 2 * metre / long
            let across = BayPoint(-along.z * by, 0, along.x * by)
            for i in 0..<bars {
                let t = (Double(i) + 0.5) / Double(bars)
                let p = BayPoint(from.x + along.x * t, 0, from.z + along.z * t)
                strip(lot, p - across, p + across, wide: 0.6, up: Self.over * 1.5)
            }
        }
    }

    /// A simple outline as triangles, each cut off as an ear.
    private static func triangles(_ edge: [BayPoint]) -> [(Int, Int, Int)] {
        func turn(_ a: Int, _ b: Int, _ c: Int) -> Double {
            (edge[b].x - edge[a].x) * (edge[c].z - edge[a].z) - (edge[b].z - edge[a].z) * (edge[c].x - edge[a].x)
        }
        var left = Array(edge.indices)
        let way = edge.indices.reduce(0) { $0 + turn(0, $1, ($1 + 1) % edge.count) }
        var found: [(Int, Int, Int)] = []
        while left.count > 2 {
            func corners(_ i: Int) -> (Int, Int, Int) { (left[(i + left.count - 1) % left.count], left[i], left[(i + 1) % left.count]) }
            let ear = left.indices.first { i in
                let (a, b, c) = corners(i)
                guard turn(a, b, c) * way > 0 else { return false }
                return !left.contains { p in
                    p != a && p != b && p != c && turn(a, b, p) * way >= 0 && turn(b, c, p) * way >= 0 && turn(c, a, p) * way >= 0
                }
            }
            found.append(corners(ear ?? 0))
            left.remove(at: ear ?? 0)
        }
        return found
    }
}
