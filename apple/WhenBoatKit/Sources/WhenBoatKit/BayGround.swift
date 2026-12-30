import Foundation

/// The height of the 3D Bay's ground, under what is built on it: the rules of
/// web/src/lib/client/bay-shade.ts, which `BayGround` on Android also has.
public final class BayGround: Sendable {
    /// The highest ground, and the size of the squares its height is kept in.
    private static let highest = 0.04
    private static let square = 0.01
    private static let steps = 64

    private struct Square: Hashable {
        var i: Int
        var j: Int
    }

    private let low: [Square: Double]

    /// The lowest vertex in each square of the land stands for its ground.
    public init(_ land: BayMesh) {
        var low: [Square: Double] = [:]
        for i in stride(from: 0, to: land.vertices.count, by: 9) {
            let (x, y, z) = (Double(land.vertices[i]), Double(land.vertices[i + 1]), Double(land.vertices[i + 2]))
            // The table's sides go down below the water.
            guard y >= 0 else { continue }
            let at = Square(i: Int((x / Self.square).rounded(.down)), j: Int((z / Self.square).rounded(.down)))
            low[at] = min(y, low[at] ?? .infinity)
        }
        self.low = low
    }

    func height(x: Double, z: Double) -> Double {
        let (u, v) = (x / Self.square - 0.5, z / Self.square - 0.5)
        let (i, j) = (Int(u.rounded(.down)), Int(v.rounded(.down)))
        let row = { (b: Int) -> Double in
            let west = self.low[Square(i: i, j: b)] ?? 0
            return west + ((self.low[Square(i: i + 1, j: b)] ?? 0) - west) * (u - Double(i))
        }
        return row(j) + (row(j + 1) - row(j)) * (v - Double(j))
    }

    /// How far along a ray meets the ground, or nil for one that doesn't go down.
    func hit(from: BayPoint, way: BayPoint) -> Double? {
        guard way.y < -1e-6, from.y > 0 else { return nil }
        let above = { (t: Double) in from.y + way.y * t > self.height(x: from.x + way.x * t, z: from.z + way.z * t) }
        let first = max(0, (Self.highest - from.y) / way.y)
        let last = -from.y / way.y
        let step = (last - first) / Double(Self.steps)
        var end = first
        while end < last, above(end) { end += step }
        end = min(end, last)
        var start = max(first, end - step)
        for _ in 0..<24 {
            let middle = (start + end) / 2
            if above(middle) { start = middle } else { end = middle }
        }
        return end
    }
}
