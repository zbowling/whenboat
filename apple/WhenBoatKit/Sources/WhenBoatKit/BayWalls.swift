import Foundation

/// What the walls and roofs of a model are, for the shader that draws the buildings' fronts
/// (web/brand/bay/materials/front.glsl): four numbers a vertex in each list. `BayWalls` on Android is the same.
/// Rules: docs/domain/content-packs.md "Building fronts".
public struct BayWalls: Sendable, Equatable {
    /// Along the wall, up from the ground, the wall's width and its eaves, in steps of 0.02 real metres; on a roof,
    /// a place on the map.
    public var spots: [Int16]
    /// The style, the floors, the side and a number of the building's own.
    public var facts: [UInt8]

    fileprivate static let step = 0.02
    /// The real metres in one of the table's, across it and up it, where heights are drawn a quarter taller.
    fileprivate static let (across, up) = (36000.0, 28800.0)
    /// What a file's heights are in, in real metres.
    fileprivate static let height = 0.05
    /// Sides from this one on are roofs.
    fileprivate static let roof = 8
    /// Half a tile in real metres: a place on a roof is from about the middle of its tile.
    fileprivate static let half = 360.0
}

extension BayMesh {
    /// The model with what its walls are, from an inflated file of docs/design/studies/bay/tiles/facades.py. A vertex that
    /// two walls share becomes two. Nil when the file isn't this model's.
    func walled(_ b: [UInt8]) -> Self? {
        guard b.count >= 12 else { return nil }
        let word = { (i: Int) in (0..<4).reduce(0) { $0 | Int(b[i + $1]) << (8 * $1) } }
        let (triangles, count) = (word(0), word(4))
        guard triangles * 3 == indices.count, count <= 65535, b.count == 12 + triangles * 2 + count * 8 else { return nil }
        let two = { (from: Int, n: Int, i: Int) in Int(b[from + i]) | Int(b[from + n + i]) << 8 }
        let signed = { (v: Int) in v >> 1 ^ -(v & 1) }
        // Each triangle's wall, counted from 1, and each vertex's.
        var (sources, owners): ([Int], [Int]) = ([], [])
        var order = [UInt32](repeating: 0, count: indices.count)
        var known: [Int: Int] = [:]
        known.reserveCapacity(vertices.count / Self.floatsPerVertex * 5 / 4)
        var wall = 0
        for t in 0..<triangles {
            wall += signed(two(12, triangles, t))
            guard (0...count).contains(wall) else { return nil }
            for i in t * 3..<t * 3 + 3 {
                let source = Int(indices[i])
                let key = source * (count + 1) + wall
                if let old = known[key] {
                    order[i] = UInt32(old)
                } else {
                    known[key] = sources.count
                    order[i] = UInt32(sources.count)
                    sources.append(source)
                    owners.append(wall)
                }
            }
        }
        let facts = 12 + triangles * 2
        var ground = 0
        let feet = (0..<count).map { i in
            ground += signed(two(facts, count, i))
            return Double(ground) * BayWalls.height
        }
        let number = { (source: Int, k: Int) in Double(vertices[source * Self.floatsPerVertex + k]) }
        // Which way each wall runs, and where it starts and ends.
        var ways = [(x: Double, z: Double, from: Double, to: Double)?](repeating: nil, count: count)
        let along = { (source: Int, x: Double, z: Double) in (number(source, 0) * x + number(source, 2) * z) * BayWalls.across }
        for (source, owner) in zip(sources, owners) where owner > 0 {
            let (nx, nz) = (number(source, 3), number(source, 5))
            let long = max((nx * nx + nz * nz).squareRoot(), 1e-9)
            var way = ways[owner - 1] ?? (-nz / long, nx / long, .infinity, -.infinity)
            let u = along(source, way.x, way.z)
            (way.from, way.to) = (min(way.from, u), max(way.to, u))
            ways[owner - 1] = way
        }
        let lowest = lowest
        var out = Self(name: name, vertices: [], indices: order)
        out.vertices.reserveCapacity(sources.count * Self.floatsPerVertex)
        var walls = BayWalls(spots: [], facts: [])
        walls.spots.reserveCapacity(sources.count * 4)
        walls.facts.reserveCapacity(sources.count * 4)
        for (source, owner) in zip(sources, owners) {
            out.vertices += vertices[source * Self.floatsPerVertex..<(source + 1) * Self.floatsPerVertex]
            guard owner > 0, let way = ways[owner - 1] else {
                walls.spots += [0, 0, 0, 0]
                walls.facts += [0, 0, 0, 0]
                continue
            }
            let own = (4..<8).map { b[facts + count * $0 + owner - 1] }
            let spot =
                Int(own[2]) >= BayWalls.roof
                ? [
                    (number(source, 0) - lowest.x) * BayWalls.across - BayWalls.half,
                    (number(source, 2) - lowest.y) * BayWalls.across - BayWalls.half, 0, 0,
                ]
                : [
                    along(source, way.x, way.z) - way.from, number(source, 1) * BayWalls.up - feet[owner - 1], way.to - way.from,
                    Double(two(facts + count * 2, count, owner - 1)) * BayWalls.height,
                ]
            walls.spots += spot.map { Int16(max(-32768, min(32767, ($0 / BayWalls.step).rounded()))) }
            walls.facts += own
        }
        out.walls = walls
        return out
    }

    /// The smallest x and z of its vertices.
    private var lowest: SIMD2<Double> {
        var low = SIMD2(Double.infinity, .infinity)
        for i in stride(from: 0, to: vertices.count, by: Self.floatsPerVertex) {
            low = SIMD2(min(low.x, Double(vertices[i])), min(low.y, Double(vertices[i + 2])))
        }
        return low
    }
}
