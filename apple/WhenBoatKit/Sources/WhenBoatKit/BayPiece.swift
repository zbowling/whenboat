import Foundation

/// A file of packed meshes (web/brand/bay/city.mjs): how many, where each starts and
/// where the last ends, then each mesh deflated. `BayPiece` on Android reads the same.
/// Rules: docs/domain/content-packs.md "Finer models".
public struct BayPieces: Sendable {
    private let data: Data
    private let starts: [Int]

    public var count: Int { starts.count - 1 }

    /// Nil when it isn't one.
    public init?(_ data: Data) {
        // Counted from 0, whatever it was cut from.
        let word = { (i: Int) in (0..<4).reduce(0) { $0 | Int(data[data.startIndex + i + $1]) << (8 * $1) } }
        guard data.count >= 8 else { return nil }
        let count = word(0)
        guard count > 0, count <= (data.count - 8) / 4 else { return nil }
        let starts = (0...count).map { word(4 + $0 * 4) }
        guard starts[0] == 8 + count * 4, starts[count] == data.count, zip(starts, starts.dropFirst()).allSatisfy({ $0 <= $1 })
        else { return nil }
        self.data = data
        self.starts = starts
    }

    /// One of its meshes, or nil when it is damaged.
    public func mesh(_ n: Int, name: String) -> BayMesh? { part(n).flatMap { BayMesh.unpack($0, name: name) } }

    /// One of its parts, inflated.
    func part(_ n: Int) -> [UInt8]? {
        guard (0..<count).contains(n) else { return nil }
        let packed = Data(data[data.startIndex + starts[n]..<data.startIndex + starts[n + 1]])
        return (try? (packed as NSData).decompressed(using: .zlib) as Data).map { [UInt8]($0) }
    }
}

extension BayMesh {
    /// A packed mesh, once inflated: how many corners, indices and colors, the step places are rounded to and the lowest
    /// place in steps, then the colors, and for every corner its place, normal and color, each number's lowest bytes first.
    /// The triangles count back from the first corner not used yet.
    static func unpack(_ b: [UInt8], name: String) -> Self? {
        guard b.count >= 28 else { return nil }
        return b.withUnsafeBytes { bytes -> Self? in
            let word = { (i: Int) in UInt32(littleEndian: bytes.loadUnaligned(fromByteOffset: i * 4, as: UInt32.self)) }
            let (corners, count, colors) = (Int(word(0)), Int(word(1)), Int(word(2)))
            let step = Float(bitPattern: word(3))
            guard step > 0, step < 1, count.isMultiple(of: 3), 28 + colors * 6 + corners * 14 + count * 3 == b.count else { return nil }
            var vertices = [Float](repeating: 0, count: corners * floatsPerVertex)
            var at = 28 + colors * 6
            // Each number is its difference from the last corner's, with the sign in the lowest bit.
            for k in 0..<3 {
                var value = Int32(bitPattern: word(4 + k))
                for i in 0..<corners {
                    let by = UInt32(bytes[at + i]) | UInt32(bytes[at + corners + i]) << 8 | UInt32(bytes[at + 2 * corners + i]) << 16
                    value &+= Int32(bitPattern: by >> 1) ^ -Int32(bitPattern: by & 1)
                    vertices[i * floatsPerVertex + k] = Float(value) * step
                }
                at += 3 * corners
            }
            for k in 3..<6 {
                var value: Int8 = 0
                for i in 0..<corners {
                    let by = bytes[at + i]
                    value &+= Int8(bitPattern: by >> 1) ^ -Int8(bitPattern: by & 1)
                    vertices[i * floatsPerVertex + k] = max(Float(value) / 127, -1)
                }
                at += corners
            }
            for i in 0..<corners {
                let color = Int(bytes[at + i]) | Int(bytes[at + corners + i]) << 8
                guard color < colors else { return nil }
                for k in 0..<3 {
                    let from = 28 + color * 6 + k * 2
                    vertices[i * floatsPerVertex + 6 + k] = Float(Int(bytes[from]) | Int(bytes[from + 1]) << 8) / 65535
                }
            }
            at += 2 * corners
            var indices = [UInt32](repeating: 0, count: count)
            var next = 0
            for i in 0..<count {
                let back = Int(bytes[at + i]) | Int(bytes[at + count + i]) << 8 | Int(bytes[at + 2 * count + i]) << 16
                let corner = next - back
                guard corner >= 0, corner < corners else { return nil }
                indices[i] = UInt32(corner)
                if back == 0 { next += 1 }
            }
            return Self(name: name, vertices: vertices, indices: indices)
        }
    }
}
