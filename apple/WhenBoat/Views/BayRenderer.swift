import MetalKit
import WhenBoatKit

/// Draws a `BayScene` with Metal. The models have one vertex format, no
/// textures and one matte material, lit as the web board's three.js view
/// lights them (web/src/lib/client/live-model.ts), so this is one shader and
/// one draw call a mesh. The shader is compiled on the device: the build then
/// needs no Metal toolchain.
@MainActor final class BayRenderer {
    enum Failure: Error { case noMetal, noModel }

    private struct Mesh {
        var name: String
        var vertices: any MTLBuffer
        var indices: any MTLBuffer
        var count: Int
    }

    /// The camera for the vertex shader. Clip space is a scale of the camera's own axes, 5 m deep.
    private struct View {
        var right: SIMD4<Float>
        var up: SIMD4<Float>
        var back: SIMD4<Float>
        var target: SIMD4<Float>
    }

    /// A model's place and scale, then the cosine and sine of its turn.
    private struct Place {
        var position: SIMD4<Float>
        var turn: SIMD4<Float>
    }

    /// Every hull `Vessel.hull` names, and the picked boat's ring.
    private static let models = [
        "breeze", "delnorte", "dorado", "ferry", "gemini", "hydrus", "intintoli", "karl",
        "mendocino", "napa", "peralta", "pyxis", "spaulding", "woodstock",
        "selection",
    ]
    static let samples = 4
    static let color = MTLPixelFormat.bgra8Unorm
    static let depth = MTLPixelFormat.depth32Float

    let device: any MTLDevice
    private let queue: any MTLCommandQueue
    private let water: any MTLRenderPipelineState
    private let model: any MTLRenderPipelineState
    private let nearest: any MTLDepthStencilState
    private let land: [Mesh]
    private let fleet: [String: Mesh]

    /// The files are read off the main thread; throws when a model is missing or Metal can't draw.
    static func load() async throws -> BayRenderer {
        let meshes = try await Task.detached(priority: .userInitiated) {
            let files = Bundle.main.urls(forResourcesWithExtension: "glb", subdirectory: "Bay") ?? []
            return try files.flatMap { url -> [BayMesh] in
                guard let m = BayMesh.read(try Data(contentsOf: url)) else { throw Failure.noModel }
                return m
            }
        }.value
        guard let device = MTLCreateSystemDefaultDevice() else { throw Failure.noMetal }
        return try BayRenderer(device, meshes, try await device.makeLibrary(source: shader, options: nil))
    }

    private init(_ device: any MTLDevice, _ meshes: [BayMesh], _ library: any MTLLibrary) throws {
        guard let queue = device.makeCommandQueue() else { throw Failure.noMetal }
        self.device = device
        self.queue = queue
        let pipeline = { (vertex: String, fragment: String) in
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = library.makeFunction(name: vertex)
            d.fragmentFunction = library.makeFunction(name: fragment)
            d.colorAttachments[0].pixelFormat = Self.color
            d.depthAttachmentPixelFormat = Self.depth
            d.rasterSampleCount = Self.samples
            return try device.makeRenderPipelineState(descriptor: d)
        }
        water = try pipeline("backdropVertex", "backdropFragment")
        model = try pipeline("modelVertex", "modelFragment")
        let d = MTLDepthStencilDescriptor()
        d.depthCompareFunction = .less
        d.isDepthWriteEnabled = true
        guard let nearest = device.makeDepthStencilState(descriptor: d) else { throw Failure.noMetal }
        self.nearest = nearest
        let loaded = try meshes.map { m in
            guard
                let v = device.makeBuffer(bytes: m.vertices, length: m.vertices.count * MemoryLayout<Float>.stride),
                let i = device.makeBuffer(bytes: m.indices, length: m.indices.count * MemoryLayout<UInt32>.stride)
            else { throw Failure.noMetal }
            return Mesh(name: m.name, vertices: v, indices: i, count: m.indices.count)
        }
        let layers = ["bay", "blocks", "buildings", "trees"]
        land = loaded.filter { layers.contains($0.name) }
        fleet = Dictionary(loaded.filter { !layers.contains($0.name) }.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        guard land.count == layers.count, Self.models.allSatisfy({ fleet[$0] != nil }) else { throw Failure.noModel }
    }

    func draw(_ scene: BayScene, in view: MTKView) {
        guard scene.camera.width > 1, scene.camera.height > 1, let pass = view.currentRenderPassDescriptor,
            let drawable = view.currentDrawable, let commands = queue.makeCommandBuffer(),
            let encoder = commands.makeRenderCommandEncoder(descriptor: pass)
        else { return }
        encoder.setRenderPipelineState(water)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.setRenderPipelineState(model)
        encoder.setDepthStencilState(nearest)
        let c = scene.camera
        let axis = { (p: BayPoint, w: Double) in SIMD4(Float(p.x), Float(p.y), Float(p.z), Float(w)) }
        var camera = View(
            right: axis(c.right, 2 * c.scale / c.width), up: axis(c.up, 2 * c.scale / c.height),
            back: axis(c.back, 2 * c.centerX / c.width - 1), target: axis(c.target, 1 - 2 * c.centerY / c.height))
        encoder.setVertexBytes(&camera, length: MemoryLayout<View>.stride, index: 1)
        encoder.setFragmentBytes(&camera, length: MemoryLayout<View>.stride, index: 1)
        for m in land where scene.shows(land: m.name) {
            draw(m, BayScene.Instance(model: m.name, position: BayPoint(0, 0, 0)), encoder)
        }
        for i in scene.instances() {
            if let m = fleet[i.model] ?? fleet["ferry"] { draw(m, i, encoder) }
        }
        encoder.endEncoding()
        commands.present(drawable)
        commands.commit()
    }

    private func draw(_ mesh: Mesh, _ i: BayScene.Instance, _ encoder: any MTLRenderCommandEncoder) {
        var place = Place(
            position: SIMD4(Float(i.position.x), Float(i.position.y), Float(i.position.z), Float(i.scale)),
            turn: SIMD4(Float(cos(i.turn)), Float(sin(i.turn)), 0, 0))
        encoder.setVertexBuffer(mesh.vertices, offset: 0, index: 0)
        encoder.setVertexBytes(&place, length: MemoryLayout<Place>.stride, index: 2)
        encoder.drawIndexedPrimitives(
            type: .triangle, indexCount: mesh.count, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: 0)
    }

    /// The same light as `BayShaders.kt` on Android: a warm key from the front left, a cool sky,
    /// and a matte (roughness 0.5) surface. Colors are linear until the last line.
    private static let shader = """
        #include <metal_stdlib>
        using namespace metal;

        struct View { float4 right, up, back, target; };
        struct Place { float4 position, turn; };
        struct Vertex { packed_float3 position, normal, color; };
        struct Point { float4 position [[position]]; float3 normal; float3 color; };
        struct Backdrop { float4 position [[position]]; float2 at; };

        static float3 display(float3 c) {
            c = saturate(c);
            return select(1.055 * pow(c, 1.0 / 2.4) - 0.055, c * 12.92, c <= 0.0031308);
        }

        vertex Backdrop backdropVertex(uint id [[vertex_id]]) {
            float2 at = float2(id == 1 ? 3 : -1, id == 2 ? 3 : -1);
            return { float4(at, 1, 1), at };
        }

        fragment float4 backdropFragment(Backdrop in [[stage_in]]) {
            float3 middle = float3(33, 77, 101) / 255, edge = float3(9, 35, 56) / 255;
            return float4(mix(middle, edge, saturate(length(in.at) / sqrt(2.0))), 1);
        }

        vertex Point modelVertex(uint id [[vertex_id]], const device Vertex *vertices [[buffer(0)]],
                                 constant View &view [[buffer(1)]], constant Place &place [[buffer(2)]]) {
            Vertex v = vertices[id];
            float c = place.turn.x, s = place.turn.y;
            float3 p = float3(v.position) * place.position.w, n = float3(v.normal);
            p = float3(p.x * c + p.z * s, p.y, p.z * c - p.x * s) + place.position.xyz - view.target.xyz;
            Point out;
            out.position = float4(dot(p, view.right.xyz) * view.right.w + view.back.w,
                                  dot(p, view.up.xyz) * view.up.w + view.target.w, 0.5 - dot(p, view.back.xyz) / 5, 1);
            out.normal = float3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
            out.color = float3(v.color);
            return out;
        }

        fragment float4 modelFragment(Point in [[stage_in]], constant View &view [[buffer(1)]]) {
            const float3 key = float3(1, 0.93869, 0.76052) * 2.25;
            const float3 sky = float3(0.87962, 0.95597, 1) * 1.85, ground = float3(0.49693, 0.65837, 0.90466) * 1.85;
            float3 v = view.back.xyz, l = normalize(float3(-3, 6, 3)), h = normalize(l + v), n = normalize(in.normal);
            // The models are two-sided.
            if (dot(n, v) < 0) n = -n;
            float nl = saturate(dot(n, l)), nv = saturate(dot(n, v)), nh = saturate(dot(n, h));
            const float a2 = 0.0625;
            float fresnel = 0.04 + 0.96 * pow(1 - saturate(dot(v, h)), 5);
            float d = nh * nh * (a2 - 1) + 1;
            float shade = 0.5 / max(nl * sqrt(a2 + (1 - a2) * nv * nv) + nv * sqrt(a2 + (1 - a2) * nl * nl), 1e-6);
            float3 light = key * nl * (1 - fresnel) + mix(ground, sky, 0.5 * n.y + 0.5);
            float3 shine = key * nl * fresnel * shade * a2 / (d * d);
            return float4(display((in.color * light + shine) / M_PI_F), 1);
        }
        """
}
