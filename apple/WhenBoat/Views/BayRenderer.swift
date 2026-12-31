// Draws the 3D Live boats map with Filament: its light, shadows, water, clouds and lamps
// (docs/design/studies/bay/README.md).

import BayEngine
import QuartzCore
import WhenBoatKit

#if os(iOS)
import UIKit
#endif

/// Draws a `BayScene` with Filament (apple/BayEngine): the light of the hour,
/// shadows, water, clouds, and the lamps after dark, as the web board's three.js
/// view has them (web/src/lib/client/bay-look.ts).
@MainActor final class BayRenderer {
    /// How much of the sky has clouds.
    private static let cloudy: Float = 0.4
    /// The light is worked out again after this many seconds: the sun moves a tenth of a degree in 24.
    private static let hold = 10.0

    /// The most triangles of the city in one picture, and kept on the GPU. A phone's screen shows fewer.
    private static let most = large ? 3_000_000 : 1_500_000
    private static let room = large ? 4_000_000 : 2_000_000
    #if os(macOS)
    private static let large = true
    #else
    private static let large = UIDevice.current.userInterfaceIdiom == .pad
    #endif

    private let engine: BayEngine
    private let pack: BayPack
    /// The land's layers and the boats' models, by their place in the engine's list.
    private var land: [(name: String, id: Int32)] = []
    private var fleet: [String: Int32] = [:]
    /// The scanned city, whose models are read as the view needs them.
    private var city: [BayCity.Piece: Int32] = [:]
    private var shelf = BayShelf(room: BayRenderer.room)
    /// The ferry lots seen up close, each with its cars: the minute they were last counted in, how many, and their model.
    private let lots: BayLots?
    private var parked: [String: Parked] = [:]
    /// Past counts of riders, which the cars follow.
    var riders: BusyDoc? {
        didSet { if riders != oldValue { for lot in parked.keys { parked[lot]?.minute = nil } } }
    }
    private let read: @Sendable (BayCity.Piece) -> BayMesh?
    /// Downloads the near models that the app doesn't come with; nil in demo mode.
    private let detail: BayDetail?
    /// Something has arrived that the last picture should have had.
    var onArrival: (() -> Void)?
    private var patience = BayPatience()
    private var lit: (slot: Double, picked: MapLight, light: BayLight)?

    /// Makes the models ready and hands them to the GPU; nil when Filament can't draw here.
    static func load(_ models: BayModels, detail: BayDetail?) async -> BayRenderer? {
        let pack = models.pack
        let ready = await Task.detached(priority: .userInitiated) {
            return (
                land: models.land.map { ($0.name, shape($0, pack, land: true)) },
                fleet: models.fleet.map { ($0.key, shape($0.value, pack, land: false)) },
                waves: file("waves.bin"),
                // Without them the lots stay empty ground.
                lots: file("lots.json").flatMap { lots in file("cars.json").flatMap { BayLots(lots: lots, cars: $0) } }
            )
        }.value
        guard let waves = ready.waves, let engine = BayEngine(waves: waves, side: 256) else { return nil }
        return BayRenderer(engine, models, detail, land: ready.land, fleet: ready.fleet, lots: ready.lots)
    }

    private init(
        _ engine: BayEngine, _ models: BayModels, _ detail: BayDetail?, land: [(String, BayShape)], fleet: [(String, BayShape)],
        lots: BayLots?
    ) {
        self.engine = engine
        pack = models.pack
        read = models.piece
        self.detail = detail
        self.lots = lots
        self.land = land.map { ($0.0, engine.add($0.1, ring: false)) }
        self.fleet = Dictionary(uniqueKeysWithValues: fleet.map { ($0.0, engine.add($0.1, ring: $0.0 == BayPack.ring)) })
        detail?.onArrival = { [weak self] in self?.onArrival?() }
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
        let hidden = city(BayCity.Look(c))
        for l in land { engine.show(l.id, visible: scene.shows(land: l.name) && !hidden.contains(l.name)) }
        park(c, at: date)
        place(scene.instances())
        var frame = frame(at: date, picked: picked)
        frame.right = c.right.simd
        frame.up = c.up.simd
        frame.back = c.back.simd
        frame.eye = c.eye.simd
        let e = c.edges
        frame.edges = SIMD4(Float(e.left), Float(e.right), Float(e.bottom), Float(e.top))
        (frame.near, frame.far, frame.shade) = (Float(c.near), Float(c.far), Float(c.shade))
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

    /// Shows the city's models for a picture and asks for the ones that aren't here. Returns the parts of the land they replace.
    private func city(_ look: BayCity.Look) -> Set<String> {
        guard let blocks = pack.city else { return [] }
        let plan = plan(blocks, look)
        detail?.want(plan.fetch)
        let (needed, old) = shelf.take(plan)
        for piece in old { city.removeValue(forKey: piece).map(engine.remove) }
        let shown = Set(plan.show)
        for (piece, id) in city { engine.show(id, visible: shown.contains(piece)) }
        for piece in needed { Task { await fetch(piece) } }
        return plan.hide
    }

    private struct Parked {
        var minute: Int?
        var cars: (day: Int, taken: Int)?
        var model: Int32?
        var counting = false
    }

    /// Shows the lots whose cars are large enough to see, and has their cars counted again each minute.
    ///
    /// Flow: docs/flows/parked-cars.md#draw-the-lots-up-close
    private func park(_ camera: BayCamera, at date: Date) {
        guard let lots else { return }
        let minute = Int((date.timeIntervalSince1970 / 60).rounded(.down))
        for lot in lots.lots {
            let near = lots.near(lot, camera)
            guard near || parked[lot.at] != nil else { continue }
            var here = parked[lot.at] ?? Parked()
            if let model = here.model { engine.show(model, visible: near) }
            if near, !here.counting, here.minute != minute {
                (here.counting, here.minute) = (true, minute)
                Task { await count(lots, lot, at: date) }
            }
            parked[lot.at] = here
        }
    }

    private func count(_ lots: BayLots, _ lot: BayLots.Lot, at date: Date) async {
        let (riders, pack, last) = (riders, pack, parked[lot.at]?.cars)
        let ready = await Task.detached(priority: .userInitiated) { () -> (day: Int, taken: Int, shape: BayShape)? in
            let (day, taken) = (BayLots.day(date), lots.taken(lot, riders, at: date))
            if let last, last == (day, taken) { return nil }
            return (day, taken, shape(lots.mesh(lot, taken: taken, day: day), pack, land: true))
        }.value
        parked[lot.at]?.counting = false
        guard let ready else {
            // New counts of riders came in meanwhile: another frame counts the cars by them.
            if parked[lot.at]?.minute == nil { onArrival?() }
            return
        }
        if let old = parked[lot.at]?.model { engine.remove(old) }
        parked[lot.at]?.cars = (ready.day, ready.taken)
        parked[lot.at]?.model = engine.add(ready.shape, ring: false)
        onArrival?()
    }

    private func plan(_ city: BayCity, _ look: BayCity.Look) -> BayCity.Plan {
        city.plan(look, most: Self.most, ready: shelf.holds) { detail?.has($0) == true }
    }

    private func fetch(_ piece: BayCity.Piece) async {
        let (read, pack) = (read, pack)
        let ready = await Task.detached(priority: .userInitiated) {
            read(piece).map { (shape: shape($0, pack, land: true), triangles: $0.indices.count / 3) }
        }.value
        if let ready {
            let id = engine.add(ready.shape, ring: false)
            // The next picture says whether it is needed still.
            engine.show(id, visible: false)
            city[piece] = id
        }
        if ready == nil, let detail, let file = pack.city?.detail(of: piece) {
            detail.lost(file)
            shelf.skip(piece)
        } else {
            shelf.put(piece, triangles: ready?.triangles)
        }
        onArrival?()
    }

    /// Reads what a boat's picture shows of the city.
    func prepare(_ shot: BayShot, width: Int, height: Int) async {
        guard let city = pack.city else { return }
        let look = Self.look(shot, width, height)
        // Finer models follow the coarse ones, and a damaged one is left out.
        while true {
            let next = plan(city, look)
            let (needed, old) = shelf.take(next)
            for piece in old { self.city.removeValue(forKey: piece).map(engine.remove) }
            if needed.isEmpty, !shelf.busy { return }
            await withTaskGroup(of: Void.self) { group in
                for piece in needed { group.addTask { await self.fetch(piece) } }
            }
            // The map may be reading some of the same.
            if needed.isEmpty { try? await Task.sleep(for: .milliseconds(20)) }
            if Task.isCancelled { return }
        }
    }

    private static func look(_ shot: BayShot, _ width: Int, _ height: Int) -> BayCity.Look {
        BayCity.Look(shot, aspect: Double(width) / Double(height), height: Double(height) / 3)
    }

    /// One picture away from the screen, of one boat with all of the land; nil when it can't be drawn. `prepare` comes first.
    func picture(_ shot: BayShot, width: Int, height: Int, at date: Date, picked: MapLight) -> CGImage? {
        let hidden = city(Self.look(shot, width, height))
        for l in land { engine.show(l.id, visible: !hidden.contains(l.name)) }
        for model in parked.values.compactMap(\.model) { engine.show(model, visible: false) }
        place([shot.boat])
        let (across, up) = (Float(BayShot.lens * Double(width) / Double(height)), BayShot.lens)
        var frame = frame(at: date, picked: picked)
        frame.right = shot.right.simd
        frame.up = shot.up.simd
        frame.back = shot.back.simd
        frame.eye = shot.eye.simd
        let away = Float(shot.distance)
        // The shadows reach five times as far as the boat: the smaller, the sharper.
        (frame.near, frame.far, frame.shade, frame.still) = (away / 40, 4, away * 5, true)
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

/// One of the map's files in the app.
private func file(_ name: String) -> Data? {
    Bundle.main.resourceURL.flatMap { try? Data(contentsOf: $0.appendingPathComponent("Bay/\(name)")) }
}

/// A mesh made ready for the GPU.
private func shape(_ mesh: BayMesh, _ pack: BayPack, land: Bool) -> BayShape {
    let paints = pack.glow.map { SIMD4(Float($0.color.x), Float($0.color.y), Float($0.color.z), Float($0.kind)) }
    return BayShape(
        vertices: data(mesh.vertices), indices: data(mesh.indices), paints: data(paints), lamps: data(pack.lights(of: mesh.name)),
        spots: mesh.walls.map { data($0.spots) }, facts: mesh.walls.map { data($0.facts) }, land: land)
}

private func data<T>(_ values: [T]) -> Data { values.withUnsafeBytes { Data($0) } }

extension BayPoint {
    fileprivate var simd: SIMD3<Float> { SIMD3(Float(x), Float(y), Float(z)) }
}
