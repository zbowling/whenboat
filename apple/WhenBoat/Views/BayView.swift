#if os(iOS)
import MetalKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The 3D Live boats map's state, kept while the tab is: the models once they
/// have loaded, and the rider's place on the table while they look at the 2D map.
@Observable @MainActor final class BayStage {
    private(set) var scene: BayScene
    private(set) var renderer: BayRenderer?
    /// The models or Metal are missing: the 2D map takes over.
    private(set) var failed = false

    /// The map has shown a live report, so it stays when the feed drops. One that drops while the models load leaves the 2D map.
    private(set) var opened = false
    private var live = false

    /// A steady clock in seconds, for the motion.
    private let elapsed: () -> Double

    init(home: BayHome, elapsed: @escaping () -> Double = CACurrentMediaTime) {
        scene = BayScene(home: home)
        self.elapsed = elapsed
    }

    /// Moves everything on to the present.
    func tick() { scene.tick(elapsed()) }

    /// Changes the scene; the view draws it again.
    func change(_ edit: (inout BayScene) -> Void) { edit(&scene) }

    /// A poll's boats, gliding from their last reports if `animated`.
    func show(_ doc: VesselsDoc?, picked: String?, animated: Bool) {
        let boats = doc.map { $0.isLive ? $0.vessels : [] } ?? []
        live = doc?.isLive == true
        if live, renderer != nil { opened = true }
        scene.update(terminals: doc?.terminals ?? [], boats: boats, at: animated ? elapsed() : nil)
        if scene.picked != picked { scene.pick(picked) }
    }

    /// Picks a boat and centres it.
    func focus(_ id: String, animated: Bool) {
        scene.pick(id)
        scene.focus(at: animated ? elapsed() : nil)
    }

    /// Whether a boat is on the table: the list also has boats past its edge.
    func shows(_ id: String) -> Bool { scene.boats.contains { $0.id == id } }

    /// Shows where the rider is, and centres it if asked.
    func show(me: BayPoint?, centred: Bool = false, animated: Bool = false) {
        scene.me = me
        if centred, let me { scene.focus(on: me, at: animated ? elapsed() : nil) }
    }

    func reset(animated: Bool) { scene.reset(at: animated ? elapsed() : nil) }

    func load() async {
        guard renderer == nil, !failed else { return }
        do { renderer = try await BayRenderer.load() } catch { failed = true }
        if live, renderer != nil { opened = true }
    }
}

/// The miniature Bay (docs/design/studies/bay/README.md): the operator's boats
/// as models where they last reported. One finger pans, a pinch zooms, a twist
/// turns the table and two fingers up or down tilt it. A tap picks a boat.
struct BayView: View {
    let stage: BayStage
    /// What the list and the system's bars cover on each side. The map is drawn under them and framed in the rest.
    let covered: EdgeInsets
    /// How far up the list reaches now; the map stays framed for `covered` as the list moves.
    let cover: CGFloat
    /// The buttons over the map, in its own coordinates: names stay clear of them.
    let controls: CGRect
    /// Centres the map on the rider; nil while location is off, and then there is no button.
    let locate: (() -> Void)?
    let onPick: (String) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let credit = URL(string: "https://www.openstreetmap.org/copyright")

    var body: some View {
        ZStack {
            if let renderer = stage.renderer {
                BayCanvas(stage: stage, scene: stage.scene, renderer: renderer, onPick: onPick)
                    .accessibilityElement()
                    .accessibilityLabel(Text("Map of the bay with each boat’s position"))
                    .accessibilityAddTraits(.isImage)
                    .accessibilityIdentifier("bay-3d")
                names
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // An overlay, so a tall list never makes the map taller than the screen.
        .overlay(alignment: .bottomTrailing) { if stage.renderer != nil { corner } }
        .background(Color(red: 9 / 255, green: 35 / 255, blue: 56 / 255))
        .onGeometryChange(for: CGSize.self, of: \.size) { fit($0) }
        .onChange(of: covered) { fit(nil) }
        .onChange(of: cover) { fit(nil) }
        .task { await stage.load() }
        .onDisappear { stage.change { $0.pause() } }
    }

    private func fit(_ size: CGSize?) {
        stage.change {
            $0.resize {
                if let size {
                    $0.width = size.width
                    $0.height = size.height
                }
                $0.sidebar = covered.leading
                $0.header = covered.top
                $0.trailing = covered.trailing
                $0.footer = covered.bottom
                $0.cover = cover
            }
        }
    }

    /// Zoom and the map data's credit, above the list.
    private var corner: some View {
        VStack(alignment: .trailing, spacing: 2) {
            if let locate { locateButton(locate) }
            zoomButtons
            if let url = Self.credit {
                Link(destination: url) { Text(verbatim: "© OpenStreetMap") }
                    .font(.wbFootnote).foregroundStyle(WB.ink2)
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .background(WB.bg, in: RoundedRectangle(cornerRadius: 8))
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
        }
        .padding(.trailing, covered.trailing + 12)
        .padding(.bottom, cover)
    }

    private func locateButton(_ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            Image(systemName: "location").font(.system(size: 18, weight: .medium)).foregroundStyle(WB.accent)
                .frame(width: 46, height: 46)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .background(WB.bg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
        .padding(.bottom, 8)
        .accessibilityLabel(Text("My location"))
        .accessibilityIdentifier("bay-locate")
    }

    private var zoomButtons: some View {
        VStack(spacing: 0) {
            zoomButton("plus", by: 1.6, off: stage.scene.camera.zoom >= BayCamera.maxZoom)
                .accessibilityLabel(Text("Zoom in"))
            Rectangle().fill(WB.rule).frame(width: 46, height: 1)
            zoomButton("minus", by: 1 / 1.6, off: stage.scene.camera.zoom <= BayCamera.minZoom)
                .accessibilityLabel(Text("Zoom out"))
        }
        .background(WB.bg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
    }

    private func zoomButton(_ symbol: String, by factor: Double, off: Bool) -> some View {
        Button {
            stage.change {
                $0.grab()
                $0.camera.zoom(by: factor)
            }
        } label: {
            Image(systemName: symbol).font(.system(size: 18, weight: .medium)).foregroundStyle(WB.ink)
                .frame(width: 46, height: 46)
                .contentShape(Rectangle())
                .opacity(off ? 0.4 : 1)
        }
        .buttonStyle(.plain)
        .disabled(off)
    }

    /// The names over the map. Their colors belong to the illustration, so they are the same in light and dark.
    private var names: some View {
        let scene = stage.scene
        let events = [
            "oracle-park": String(localized: "Oracle Park · Special events"), "pier-48": String(localized: "Pier 48 · Special events"),
        ]
        let extra = locate == nil ? 0.0 : 56
        let zoom = BayRect(
            x: scene.camera.width - covered.trailing - 68, y: scene.camera.height - cover - 151 - extra, width: 68, height: 105 + extra)
        let buttons = BayRect(x: controls.minX - 4, y: controls.minY - 4, width: controls.width + 8, height: controls.height + 8)
        return Canvas { context, _ in
            let fonts = context
            let text = { (s: String, color: Color) in
                fonts.resolve(Text(verbatim: s).font(.helvetica(fixed: 12, .bold)).foregroundStyle(color))
            }
            let room = CGSize(width: 400, height: 40)
            let labels = scene.labels(events: events, controls: [zoom, buttons]) { text($0, .black).measure(in: room).width }
            let lines = Path { path in
                for line in labels.compactMap(\.line) {
                    path.move(to: CGPoint(x: line[0], y: line[1]))
                    path.addLine(to: CGPoint(x: line[2], y: line[3]))
                }
            }
            context.stroke(lines, with: .color(Self.navy), lineWidth: 1)
            if let me = scene.me, me.onTable {
                let p = scene.camera.project(me)
                let dot = { (r: Double) in Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)) }
                context.fill(dot(18), with: .color(Self.you.opacity(0.2)))
                context.fill(dot(9), with: .color(.white))
                context.fill(dot(6.5), with: .color(Self.you))
            }
            for l in labels {
                let look = Self.look(l.kind)
                let rect = CGRect(x: l.rect.x, y: l.rect.y, width: l.rect.width, height: l.rect.height)
                context.fill(Path(roundedRect: rect, cornerRadius: l.kind == .boat ? 9 : 7), with: .color(look.fill))
                context.draw(text(l.text, look.ink), at: CGPoint(x: rect.midX, y: rect.midY))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private static let you = Color(red: 10 / 255, green: 110 / 255, blue: 240 / 255)
    private static let navy = Color(red: 16 / 255, green: 44 / 255, blue: 72 / 255)

    private static func look(_ kind: BayLabel.Kind) -> (fill: Color, ink: Color) {
        switch kind {
        case .place: (Color(red: 245 / 255, green: 251 / 255, blue: 252 / 255), navy)
        case .stop: (navy, .white)
        case .event: (Color(red: 1, green: 239 / 255, blue: 213 / 255), navy)
        case .boat: (Color(red: 1, green: 204 / 255, blue: 66 / 255), navy)
        }
    }
}

/// How tall every button over the map is.
enum MapButton { static let height: CGFloat = 50 }

/// The choice of map: `2D` for exact geography, `3D` for the miniature Bay.
struct BayChoice: View {
    @Binding var flat: Bool

    var body: some View {
        HStack(spacing: 0) {
            button("2D", on: flat) { flat = true }
            button("3D", on: !flat) { flat = false }
        }
        .padding(3)
        .background(WB.bg, in: Capsule())
        .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
    }

    private func button(_ name: String, on: Bool, _ choose: @escaping () -> Void) -> some View {
        Button(action: choose) {
            Text(verbatim: name)
                .font(.wbNext).fontWeight(on ? .semibold : .regular)
                .foregroundStyle(on ? WB.ink : WB.ink2)
                .frame(minWidth: 44, minHeight: MapButton.height - 6)
                .background(on ? WB.panel : .clear, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// The Metal view and its gestures. It draws when the scene changes, and
/// every frame only while a boat glides or the camera moves.
private struct BayCanvas: UIViewRepresentable {
    let stage: BayStage
    /// Passed so that a change to it updates the view.
    let scene: BayScene
    let renderer: BayRenderer
    let onPick: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(stage, renderer, onPick) }

    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: renderer.device)
        view.colorPixelFormat = BayRenderer.color
        view.depthStencilPixelFormat = BayRenderer.depth
        view.sampleCount = BayRenderer.samples
        view.isPaused = true
        view.enableSetNeedsDisplay = true
        view.delegate = context.coordinator
        context.coordinator.listen(to: view)
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) {
        context.coordinator.onPick = onPick
        view.enableSetNeedsDisplay = !scene.moving
        view.isPaused = !scene.moving
        if !scene.moving { view.setNeedsDisplay() }
    }

    @MainActor final class Coordinator: NSObject, MTKViewDelegate, UIGestureRecognizerDelegate {
        private let stage: BayStage
        private let renderer: BayRenderer
        var onPick: (String) -> Void
        private var pinch: UIPinchGestureRecognizer?
        private var twist: UIRotationGestureRecognizer?
        /// When a finger last moved the map.
        private var touched = 0.0
        private var pinching = (at: CGPoint.zero, touches: 0)

        init(_ stage: BayStage, _ renderer: BayRenderer, _ onPick: @escaping (String) -> Void) {
            self.stage = stage
            self.renderer = renderer
            self.onPick = onPick
        }

        func listen(to view: MTKView) {
            let pan = UIPanGestureRecognizer(target: self, action: #selector(pan(_:)))
            pan.maximumNumberOfTouches = 1
            pan.allowedScrollTypesMask = .all
            let tilt = UIPanGestureRecognizer(target: self, action: #selector(tilt(_:)))
            tilt.minimumNumberOfTouches = 2
            tilt.maximumNumberOfTouches = 2
            let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinch(_:)))
            let twist = UIRotationGestureRecognizer(target: self, action: #selector(twist(_:)))
            pinch.delegate = self
            twist.delegate = self
            self.pinch = pinch
            self.twist = twist
            let tap = UITapGestureRecognizer(target: self, action: #selector(tap(_:)))
            for g in [pan, tilt, pinch, twist, tap] { view.addGestureRecognizer(g) }
        }

        /// Pinching and twisting go together; tilting and panning are gestures of their own.
        func gestureRecognizer(_ a: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith b: UIGestureRecognizer) -> Bool {
            (a === pinch && b === twist) || (a === twist && b === pinch)
        }

        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        func draw(in view: MTKView) {
            if stage.scene.moving { stage.tick() }
            // A glide between reports is slow: 30 frames a second are enough, unless a hand or a move needs more.
            let smooth = stage.scene.steering || CACurrentMediaTime() - touched < 0.5
            let rate = smooth ? 60 : 30
            if view.preferredFramesPerSecond != rate { view.preferredFramesPerSecond = rate }
            renderer.draw(stage.scene, in: view)
        }

        private func camera(_ edit: (inout BayCamera) -> Void) {
            touched = CACurrentMediaTime()
            stage.change {
                $0.grab()
                edit(&$0.camera)
            }
        }

        @objc private func pan(_ g: UIPanGestureRecognizer) {
            let d = g.translation(in: g.view)
            g.setTranslation(.zero, in: g.view)
            camera { $0.pan(dx: d.x, dy: d.y) }
        }

        @objc private func tilt(_ g: UIPanGestureRecognizer) {
            let d = g.translation(in: g.view)
            g.setTranslation(.zero, in: g.view)
            camera { $0.tilt(by: -d.y * 0.006) }
        }

        /// Zooms at the fingers and moves the table with them.
        @objc private func pinch(_ g: UIPinchGestureRecognizer) {
            let p = g.location(in: g.view)
            let by = g.scale
            g.scale = 1
            // With a finger down or up, the middle jumps: start again from there.
            let from = g.state == .changed && g.numberOfTouches == pinching.touches ? pinching.at : p
            pinching = (p, g.numberOfTouches)
            camera {
                $0.pan(dx: p.x - from.x, dy: p.y - from.y)
                $0.zoom(by: by, x: p.x, y: p.y)
            }
        }

        @objc private func twist(_ g: UIRotationGestureRecognizer) {
            let p = g.location(in: g.view)
            let by = g.rotation
            g.rotation = 0
            camera { $0.turn(by: by, x: p.x, y: p.y) }
        }

        @objc private func tap(_ g: UITapGestureRecognizer) {
            let p = g.location(in: g.view)
            if let id = stage.scene.boat(x: p.x, y: p.y) { onPick(id) }
        }
    }
}
#endif
