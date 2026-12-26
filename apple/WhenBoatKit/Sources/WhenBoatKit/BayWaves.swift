import Foundation

/// The water's ripples: a small tile of waves that repeats without a seam, the
/// same as the web board's (web/src/lib/client/bay-waves.ts). Each texel holds
/// the slope of the surface east and south, and the square of its steepness,
/// from 0 to 1. The square averages into the smaller mips, so ripples too small
/// to see still spread the sun's glint.
public enum BayWaves {
    /// Texels along a side.
    public static let size = 256
    /// The steepest slope the tile can hold.
    public static let steepest = 0.6

    /// Four bytes a texel.
    public static func tile() -> [UInt8] {
        // Whole cycles across the tile east and south, the steepness each train adds, and where it starts. They spread
        // around the wind, longer waves first. The golden angle keeps any two from lining up.
        let trains = (0..<28).map { i -> (x: Double, z: Double, steep: Double, start: Double) in
            let i = Double(i)
            let way = 0.5 + 1.25 * sin(i * 2.39996)
            let cycles = 2 + i * 0.85
            return (
                (cycles * cos(way)).rounded(), (cycles * sin(way)).rounded(), 0.075 / (1 + i * 0.045),
                (i * 2.39996 * 7).truncatingRemainder(dividingBy: 2 * .pi)
            )
        }
        // A train only ever has `size` different phases.
        let slopes = trains.map { t in (0..<size).map { t.steep * cos(2 * .pi * Double($0) / Double(size) + t.start) } }
        let byte = { (v: Double) in UInt8((255 * min(1, max(0, v))).rounded()) }
        var out = [UInt8](repeating: 255, count: size * size * 4)
        for j in 0..<size {
            for i in 0..<size {
                var east = 0.0
                var south = 0.0
                for (n, t) in trains.enumerated() {
                    let slope = slopes[n][(Int(t.x) * i + Int(t.z) * j) & (size - 1)]
                    let long = max(1, hypot(t.x, t.z))
                    east += slope * t.x / long
                    south += slope * t.z / long
                }
                let at = (j * size + i) * 4
                out[at] = byte(east / steepest / 2 + 0.5)
                out[at + 1] = byte(south / steepest / 2 + 0.5)
                out[at + 2] = byte((east * east + south * south) / (steepest * steepest))
            }
        }
        return out
    }
}
