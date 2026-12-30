import BayEngine
import QuartzCore
import WhenBoatKit

/// Draws a `BayScene` with Filament (apple/BayEngine): the light of the hour,
/// shadows, water, clouds, and the lamps after dark, as the web board's three.js
/// view has them (web/src/lib/client/bay-look.ts).
@MainActor final class BayRenderer {
    /// How much of the sky has clouds.
    private static let cloudy: Float = 0.4
    /// The light is worked out again after this many seconds: the sun moves a tenth of a degree in 24.
    private static let hold = 10.0

    private let engine: BayEngine
    private let pack: BayPack
    /// The land's layers and the boats' models, by their place in the engine's list.
    private var land: [(name: String, id: Int32)] = []
    private var fleet: [String: Int32] = [:]
    private var patience = BayPatience()
    private var lit: (slot: Double, picked: MapLight, light: BayLight)?

    /// Makes the models ready and hands them to the GPU; nil when Filament can't draw here.
    static func load(_ models: BayModels) async -> BayRenderer? {
        let pack = models.pack
        let ready = await Task.detached(priority: .userInitiated) {
            let paints = pack.glow.map { SIMD4(Float($0.color.x), Float($0.color.y), Float($0.color.z), Float($0.kind)) }
            let shape = { (mesh: BayMesh, land: Bool) in
                BayShape(
                    vertices: data(mesh.vertices), indices: data(mesh.indices), paints: data(paints),
                    lamps: data(pack.lights(of: mesh.name)),
                    land: land)
            }
            return (
                land: models.land.map { ($0.name, shape($0, true)) }, fleet: models.fleet.map { ($0.key, shape($0.value, false)) },
                waves: Bundle.main.resourceURL.flatMap { try? Data(contentsOf: $0.appendingPathComponent("Bay/waves.bin")) }
            )
        }.value
        guard let waves = ready.waves, let engine = BayEngine(waves: waves, side: 256) else { return nil }
        return BayRenderer(engine, pack, land: ready.land, fleet: ready.fleet)
    }

    private init(_ engine: BayEngine, _ pack: BayPack, land: [(String, BayShape)], fleet: [(String, BayShape)]) {
        self.engine = engine
        self.pack = pack
        self.land = land.map { ($0.0, engine.add($0.1, ring: false)) }
        self.fleet = Dictionary(uniqueKeysWithValues: fleet.map { ($0.0, engine.add($0.1, ring: $0.0 == BayPack.ring)) })
    }

    /// Where frames go; nil when the view has gone.
    var layer: CAMetalLayer? {
        get { engine.layer }
        set { engine.layer = newValue }
    }

    /// Waits until the GPU has done every frame asked of it, for a second at most.
    func finish() { engine.finish() }

    /// The hour's light, or the one the rider picked.
    func light(at date: Date, picked: MapLight) -> BayLight {
        let slot = (date.timeIntervalSince1970 / Self.hold).rounded(.down)
        if let lit, lit.slot == slot, lit.picked == picked { return lit.light }
        let light = BayLight(at: date, picked: picked, steps: pack.light)
        lit = (slot, picked, light)
        return light
    }

    /// Draws a frame into the layer. `ripple`: seconds the water has been moving. False when the GPU is still busy with the ones before.
    func draw(_ scene: BayScene, at date: Date, picked: MapLight, ripple: Double, density: Double) -> Bool {
        let c = scene.camera
        guard c.width > 1, c.height > 1 else { return true }
        for l in land { engine.show(l.id, visible: scene.shows(land: l.name)) }
        place(scene.instances())
        var frame = frame(at: date, picked: picked)
        frame.right = c.right.simd
        frame.up = c.up.simd
        frame.back = c.back.simd
        frame.eye = c.eye.simd
        let e = c.edges
        frame.edges = SIMD4(Float(e.left), Float(e.right), Float(e.bottom), Float(e.top))
        (frame.away, frame.near, frame.far, frame.shade) = (Float(c.away), Float(c.near), Float(c.far), Float(c.shade))
        // The clouds part as the view comes closer.
        frame.above = Float(0.75 * min(1, max(0, (6 - c.zoom) / 4)))
        frame.ripple = Float(ripple)
        frame.density = Float(density)
        let now = CACurrentMediaTime()
        let anyway = patience.isOver(at: now)
        let taken = engine.draw(frame, anyway: anyway)
        patience.asked(at: now, taken: taken, anyway: anyway)
        return taken
    }

    /// One picture away from the screen, of one boat with all of the land; nil when it can't be drawn.
    func picture(_ shot: BayShot, width: Int, height: Int, at date: Date, picked: MapLight) -> CGImage? {
        for l in land { engine.show(l.id, visible: true) }
        place([shot.boat])
        let (across, up) = (Float(BayShot.lens * Double(width) / Double(height)), BayShot.lens)
        var frame = frame(at: date, picked: picked)
        frame.right = shot.right.simd
        frame.up = shot.up.simd
        frame.back = shot.back.simd
        frame.eye = shot.eye.simd
        let away = Float(shot.distance)
        // The shadows reach five times as far as the boat: the smaller, the sharper.
        (frame.away, frame.near, frame.far, frame.shade, frame.still) = (away, away / 40, 4, away * 5, true)
        frame.edges = SIMD4(-across, across, Float((-1 - BayShot.rise) * up), Float((1 - BayShot.rise) * up))
        // A still: ripples a few seconds in, at a phone's density.
        frame.ripple = 3
        frame.density = 3
        guard let pixels = engine.picture(frame, width: Int32(width), height: Int32(height)),
            let from = CGDataProvider(data: pixels as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB)
        else { return nil }
        return CGImage(
            width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: space,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: from, decode: nil,
            shouldInterpolate: false,
            intent: .defaultIntent)
    }

    private func place(_ boats: [BayScene.Instance]) {
        let copies = boats.compactMap { b in
            fleet[b.model].map { BayCopy(model: $0, position: b.position.simd, scale: Float(b.scale), turn: Float(b.turn)) }
        }
        engine.place(copies, count: Int32(copies.count))
    }

    private func frame(at date: Date, picked: MapLight) -> BayFrame {
        let light = light(at: date, picked: picked)
        var f = BayFrame()
        f.toward = SIMD3<Float>(light.toward)
        f.key = SIMD3<Float>(light.key)
        f.sky = SIMD3<Float>(light.sky)
        f.ground = SIMD3<Float>(light.ground)
        f.mist = SIMD3<Float>(light.mist)
        f.thin = SIMD3<Float>(light.thin)
        f.high = SIMD3<Float>(light.high)
        f.lamps = Float(light.lamps)
        f.cloudy = Self.cloudy
        // The sea breeze, on the table's scale.
        f.drift = Float((date.timeIntervalSince1970 * 0.00035).truncatingRemainder(dividingBy: 512))
        f.scene = Float((date.timeIntervalSince1970 / 600).rounded(.down).truncatingRemainder(dividingBy: 5))
        return f
    }
}

private func data<T>(_ values: [T]) -> Data { values.withUnsafeBytes { Data($0) } }

extension BayPoint {
    fileprivate var simd: SIMD3<Float> { SIMD3(Float(x), Float(y), Float(z)) }
}
