import Foundation

/// One mesh of a miniature (`web/brand/bay/*.glb`): a position, a normal and a
/// linear color for each vertex, nine floats in a row, and its triangles.
/// Rules: docs/design/studies/bay/README.md.
public struct BayMesh: Sendable, Equatable {
    public static let floatsPerVertex = 9

    public var name: String
    public var vertices: [Float]
    public var indices: [UInt32]
    /// What each vertex's wall or roof is, where that is known.
    public var walls: BayWalls?

    /// The meshes in a binary glTF file, or nil if it isn't one of ours: one
    /// buffer, one primitive a mesh and no transforms, which is what
    /// `docs/design/studies/bay/models.py` exports. Positions, normals and
    /// colors are floats, or fractions in bytes or 16 bits.
    public static func read(_ data: Data) -> [Self]? {
        let bytes = [UInt8](data)
        guard bytes.count > 28, word(bytes, 0) == 0x4654_6C67, word(bytes, 16) == 0x4E4F_534A else { return nil }
        let jsonEnd = 20 + word(bytes, 12)
        guard jsonEnd + 8 <= bytes.count, word(bytes, jsonEnd + 4) == 0x004E_4942,
            let doc = try? JSONDecoder().decode(Document.self, from: Data(bytes[20..<jsonEnd]))
        else { return nil }
        let start = jsonEnd + 8
        let end = start + word(bytes, jsonEnd)
        guard end <= bytes.count else { return nil }
        var meshes: [Self] = []
        for mesh in doc.meshes {
            guard let primitive = mesh.primitives.first, mesh.primitives.count == 1,
                let positions = floats(doc, primitive.attributes["POSITION"], bytes, start..<end),
                let normals = floats(doc, primitive.attributes["NORMAL"], bytes, start..<end),
                let colors = floats(doc, primitive.attributes["COLOR_0"], bytes, start..<end),
                positions.count == normals.count, positions.count == colors.count,
                let indices = integers(doc, primitive.indices, bytes, start..<end),
                indices.allSatisfy({ Int($0) < positions.count / 3 })
            else { return nil }
            var vertices: [Float] = []
            vertices.reserveCapacity(positions.count * 3)
            for i in stride(from: 0, to: positions.count, by: 3) {
                vertices += positions[i..<i + 3]
                vertices += normals[i..<i + 3]
                vertices += colors[i..<i + 3]
            }
            meshes.append(Self(name: mesh.name, vertices: vertices, indices: indices))
        }
        return meshes
    }

    private struct Document: Decodable {
        struct Accessor: Decodable {
            var bufferView: Int
            var componentType: Int
            var count: Int
            var type: String
            var normalized: Bool?
        }
        struct View: Decodable {
            var byteOffset: Int?
            var byteStride: Int?
            var byteLength: Int
        }
        struct Primitive: Decodable {
            var attributes: [String: Int]
            var indices: Int
        }
        struct Mesh: Decodable {
            var name: String
            var primitives: [Primitive]
        }
        var accessors: [Accessor]
        var bufferViews: [View]
        var meshes: [Mesh]
    }

    /// A little-endian 32-bit word.
    private static func word(_ b: [UInt8], _ i: Int) -> Int {
        Int(b[i]) | Int(b[i + 1]) << 8 | Int(b[i + 2]) << 16 | Int(b[i + 3]) << 24
    }

    /// Where an accessor's bytes start, once they are known to lie in the file.
    private static func offset(_ doc: Document, _ a: Document.Accessor, size: Int, in buffer: Range<Int>) -> Int? {
        guard doc.bufferViews.indices.contains(a.bufferView) else { return nil }
        let view = doc.bufferViews[a.bufferView]
        // Compared before they are added or multiplied, so a damaged file can't overflow.
        let start = view.byteOffset ?? 0
        guard start >= 0, start <= buffer.count, a.count > -1, a.count <= min(view.byteLength, buffer.count - start) / size
        else { return nil }
        let at = buffer.lowerBound + start
        return at
    }

    private static func floats(_ doc: Document, _ id: Int?, _ b: [UInt8], _ buffer: Range<Int>) -> [Float]? {
        guard let id, doc.accessors.indices.contains(id) else { return nil }
        let a = doc.accessors[id]
        guard a.type == "VEC3", doc.bufferViews.indices.contains(a.bufferView) else { return nil }
        let stride = doc.bufferViews[a.bufferView].byteStride
        // Each row's values, one after another.
        func rows(_ width: Int, _ value: (Int) -> Float) -> [Float]? {
            let step = stride ?? width * 3
            guard step >= width * 3, step <= 252, let at = offset(doc, a, size: step, in: buffer) else { return nil }
            return (0..<a.count * 3).map { value(at + $0 / 3 * step + $0 % 3 * width) }
        }
        switch (a.componentType, a.normalized ?? false) {
        case (5126, false): return rows(4) { Float(bitPattern: UInt32(truncatingIfNeeded: word(b, $0))) }
        case (5120, true): return rows(1) { max(Float(Int8(bitPattern: b[$0])) / 127, -1) }
        case (5123, true): return rows(2) { Float(Int(b[$0]) | Int(b[$0 + 1]) << 8) / 65535 }
        default: return nil
        }
    }

    private static func integers(_ doc: Document, _ id: Int, _ b: [UInt8], _ buffer: Range<Int>) -> [UInt32]? {
        guard doc.accessors.indices.contains(id) else { return nil }
        let a = doc.accessors[id]
        guard a.type == "SCALAR" else { return nil }
        switch a.componentType {
        case 5123:
            guard let at = offset(doc, a, size: 2, in: buffer) else { return nil }
            return (0..<a.count).map { UInt32(b[at + $0 * 2]) | UInt32(b[at + $0 * 2 + 1]) << 8 }
        case 5125:
            guard let at = offset(doc, a, size: 4, in: buffer) else { return nil }
            return (0..<a.count).map { UInt32(truncatingIfNeeded: word(b, at + $0 * 4)) }
        default: return nil
        }
    }
}
