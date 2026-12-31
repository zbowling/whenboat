// The 3D Live boats map, with its state, the names over it and the switch to the 2D map
// (docs/design/studies/bay/README.md).

import CoreText
import QuartzCore
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Where the rider is, in degrees.
struct RiderPlace: Equatable {
    var lat: Double
    var lon: Double

    init(_ fix: HereFix) {
        lat = Double(fix.latE6) / 1e6
        lon = Double(fix.lonE6) / 1e6
    }
}

/// The 3D Live boats map's state, kept while the tab is: the models once they
/// have loaded, and the rider's place on the table while they look at the 2D map.
@Observable @MainActor final class BayStage {
    private(set) var scene: BayScene
    private(set) var renderer: BayRenderer?
    /// The models or a way to draw them are missing: the 2D map takes over.
    private(set) var failed = false

    /// The map has shown a live report, so it stays when the feed drops. One that drops while the models load leaves the 2D map.
    private(set) var opened = false
    /// Where the rider is, on either map: in memory only.
    private(set) var me: RiderPlace?
    /// The light the rider picked in Settings.
    var light = MapLight.day
    /// Past counts of riders, which the cars in the parking lots follow.
    var riders: BusyDoc? { didSet { renderer?.riders = riders } }
    /// The tab is the one on screen.
    var onTab = false
    private var live = false
    private var models: BayModels?

    /// A steady clock in seconds, for the motion.
    private let elapsed: () -> Double

    /// Where newer models are looked for; nil in demo mode.
    private let api: URL?

    init(home: BayHome, api: URL?, elapsed: @escaping () -> Double = CACurrentMediaTime) {
        scene = BayScene(home: home)
        self.api = api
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

    /// Picks a boat, goes to it and stays on it.
    func focus(_ id: String, animated: Bool) {
        let time = animated ? elapsed() : nil
        scene.pick(id, at: time)
        scene.focus(at: time)
    }

    /// Unselects the boat and goes back to the view from before the pick.
    func unpick(animated: Bool) { scene.pick(nil, at: animated ? elapsed() : nil) }

    /// Keeps the view on the picked boat, or lets a drag pan again.
    func keep(_ on: Bool, animated: Bool) { scene.keep(on, at: animated ? elapsed() : nil) }

    /// Whether a boat is on the table: the list also has boats past its edge.
    func shows(_ id: String) -> Bool { scene.boats.contains { $0.id == id } }

    /// The boat where it is, in the light of `date`, for a shared card; nil without 3D or for a boat off the table.
    func still(of id: String, size: CGSize, at date: Date) async -> CGImage? {
        guard let renderer, let models else { return nil }
        let scene = scene
        let shot = await Task.detached(priority: .userInitiated) { scene.shot(of: id, land: models.land) }.value
        guard let shot else { return nil }
        let (width, height) = (Int(size.width), Int(size.height))
        await renderer.prepare(shot, width: width, height: height)
        return renderer.picture(shot, width: width, height: height, at: date, picked: light)
    }

    /// Shows where the rider is, and centres it if asked.
    func show(me: RiderPlace?, centred: Bool = false, animated: Bool = false) {
        // A fix that lands after the tab has gone is dropped.
        guard me == nil || onTab else { return }
        self.me = me
        scene.me = me.map { BayPoint(lat: $0.lat, lon: $0.lon) }
        if centred, let place = scene.me { scene.focus(on: place, at: animated ? elapsed() : nil) }
    }

    /// Opens on the rider and their dock, or as usual with nil, unless the rider has moved the map.
    func open(_ opening: LiveOpening?, animated: Bool) {
        guard let place = scene.me else { return }
        scene.open(opening, me: place, at: animated ? elapsed() : nil)
    }

    /// The tab `closed`, or location went off: the rider's place is dropped.
    func leave(closed: Bool) {
        me = nil
        scene.leave(closed: closed)
    }

    func focus(on boats: [String], animated: Bool) { scene.focus(on: boats, at: animated ? elapsed() : nil) }
    func reset(animated: Bool) { scene.reset(at: animated ? elapsed() : nil) }

    /// The models in the app, and the newer ones it has downloaded.
    private static let store: BayStore? = {
        guard let bundle = Bundle.main.resourceURL?.appendingPathComponent("Bay") else { return nil }
        return BayStore(bundle: bundle, saved: .cachesDirectory.appendingPathComponent("bay"))
    }()

    func load() async {
        guard renderer == nil, !failed else { return }
        guard let store = Self.store else {
            failed = true
            return
        }
        // Demo mode draws the app's own copy, and so does a device that can't draw the download.
        let detail = api.map(store.detail)
        var loaded: (models: BayModels, renderer: BayRenderer)?
        if api != nil { loaded = await Self.draw(detail) { store.load() } }
        if loaded == nil { loaded = await Self.draw(detail) { store.loadBundled() } }
        guard let (models, drawn) = loaded else {
            failed = true
            return
        }
        scene.use(models.pack, ground: models.ground)
        self.models = models
        drawn.riders = riders
        renderer = drawn
        if live { opened = true }
        // A newer pack is drawn the next time the app opens the map from the start.
        if let api {
            let pack = models.pack
            Task.detached(priority: .background) { await store.update(from: api, current: pack) }
        }
    }

    private static func draw(
        _ detail: BayDetail?, _ read: @escaping @Sendable () -> BayModels?
    ) async -> (models: BayModels, renderer: BayRenderer)? {
        guard let models = await Task.detached(priority: .userInitiated, operation: read).value,
            let renderer = await BayRenderer.load(models, detail: detail)
        else { return nil }
        return (models, renderer)
    }
}

/// The miniature Bay: the operator's boats as models where they last
/// reported. One finger pans, a pinch zooms, a twist
/// turns the table and two fingers up or down tilt it. A tap picks a boat,
/// and a tap on none unselects it.
struct BayView: View {
    let stage: BayStage
    /// Past counts of riders, which the cars in the parking lots follow.
    let riders: BusyDoc?
    /// The time, which sets the light.
    let now: () -> Date
    /// What the list and the system's bars cover on each side. The map is drawn under them and framed in the rest.
    let covered: EdgeInsets
    /// How far up the list reaches now; the map stays framed for `covered` as the list moves.
    let cover: CGFloat
    /// The buttons over the map, in its own coordinates: names stay clear of them.
    let controls: CGRect
    /// What a screen reader calls the map.
    let label: Text
    let onPick: (String?) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let credit = URL(string: "https://www.openstreetmap.org/copyright")

    var body: some View {
        ZStack {
            if let renderer = stage.renderer {
                BayCanvas(stage: stage, scene: stage.scene, light: stage.light, renderer: renderer, now: now, onTap: tap)
                    .accessibilityElement()
                    .accessibilityLabel(label)
                    .accessibilityAddTraits(.isImage)
                    .accessibilityIdentifier("bay-3d")
                names(dark: renderer.light(at: now(), picked: stage.light).lamps > 0.5)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // An overlay, so a tall list never makes the map taller than the screen.
        .overlay(alignment: .bottomTrailing) { if stage.renderer != nil { corner } }
        .background(Color(red: 9 / 255, green: 35 / 255, blue: 56 / 255))
        .onGeometryChange(for: CGSize.self, of: \.size) { fit($0) }
        .onChange(of: covered) { fit(nil) }
        .onChange(of: cover) { fit(nil) }
        .onChange(of: riders, initial: true) { stage.riders = riders }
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
            zoomButtons
            if let url = Self.credit {
                Link(destination: url) { Text(verbatim: "© OpenStreetMap") }
                    .buttonStyle(.plain)
                    .font(.wbFootnote).foregroundStyle(.primary)
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .bayControl(in: Capsule())
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
        }
        .padding(.trailing, covered.trailing + 12)
        .padding(.bottom, cover)
    }

    private var zoomButtons: some View {
        VStack(spacing: 0) {
            zoomButton("plus", by: 1.6, off: stage.scene.camera.zoom >= BayCamera.maxZoom)
                .accessibilityLabel(Text("Zoom in"))
            Divider().frame(width: 30)
            zoomButton("minus", by: 1 / 1.6, off: stage.scene.camera.zoom <= BayCamera.minZoom)
                .accessibilityLabel(Text("Zoom out"))
        }
        .bayControl(in: Capsule())
    }

    private func zoomButton(_ symbol: String, by factor: Double, off: Bool) -> some View {
        Button {
            stage.change { $0.zoom(by: factor) }
        } label: {
            Image(systemName: symbol).font(.system(size: 18, weight: .medium)).foregroundStyle(.primary)
                .frame(width: 46, height: 46)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(off)
    }

    /// A tap on a boat or its callout picks it, one on a count of boats goes in on them, and one on none unselects.
    private func tap(_ p: CGPoint) {
        let callouts = names(stage.scene).callouts
        // On a callout, or else within a few points of one.
        func on(_ by: Double) -> BayCallout? {
            callouts.first { c in
                c.rect.map { CGRect(x: $0.x, y: $0.y, width: $0.width, height: $0.height).insetBy(dx: -by, dy: -by * 1.5).contains(p) }
                    ?? false
            }
        }
        guard let hit = on(0) ?? on(4) else { return onPick(stage.scene.boat(x: p.x, y: p.y)) }
        guard hit.boats.count > 1 else { return onPick(hit.boats[0]) }
        stage.focus(on: hit.boats, animated: !reduceMotion)
    }

    /// A name's width in points.
    private static func width(_ text: String, _ size: CGFloat) -> Double {
        let font = CTFontCreateWithName(WBType.Weight.bold.postScriptName as CFString, size, nil)
        let line = NSAttributedString(string: text, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font])
        return CTLineGetTypographicBounds(CTLineCreateWithAttributedString(line), nil, nil, nil)
    }

    /// The names and callouts over the map, clear of its buttons and of the rider's dot.
    private func names(_ scene: BayScene) -> (labels: [BayLabel], callouts: [BayCallout]) {
        let events = [
            "oracle-park": String(localized: "Oracle Park · Special events"), "pier-48": String(localized: "Pier 48 · Special events"),
        ]
        let zoom = BayRect(
            x: scene.camera.width - covered.trailing - 68, y: scene.camera.height - cover - 151, width: 68, height: 105)
        let buttons = BayRect(x: controls.minX - 4, y: controls.minY - 4, width: controls.width + 8, height: controls.height + 8)
        let rider = scene.rider.map { [BayRect(x: $0.x - 11, y: $0.y - 11, width: 22, height: 22)] } ?? []
        let labels = scene.labels(events: events, controls: [zoom, buttons] + rider) { Self.width($0, 12) }
        return (labels, scene.callouts(around: labels, controls: [zoom, buttons] + rider) { Self.width($0, 11) })
    }

    /// The names over the map. Their colors belong to the illustration, so they are the same in light and dark.
    private func names(dark: Bool) -> some View {
        let scene = stage.scene
        let (labels, callouts) = names(scene)
        return Canvas { context, _ in
            let fonts = context
            let text = { (s: String, size: CGFloat, color: Color) in
                fonts.resolve(Text(verbatim: s).font(.helvetica(fixed: size, .bold)).foregroundStyle(color))
            }
            let lines = Path { path in
                for line in labels.compactMap(\.line) {
                    path.move(to: CGPoint(x: line[0], y: line[1]))
                    path.addLine(to: CGPoint(x: line[2], y: line[3]))
                }
            }
            context.stroke(lines, with: .color(dark ? Self.pale : Self.navy), lineWidth: 1)
            if let p = scene.rider {
                let dot = { (r: Double) in Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)) }
                context.fill(dot(18), with: .color(BayMap.you.opacity(0.2)))
                context.fill(dot(9), with: .color(.white))
                context.fill(dot(6.5), with: .color(BayMap.you))
            }
            for l in labels {
                let look = Self.look(l.kind)
                let rect = CGRect(x: l.rect.x, y: l.rect.y, width: l.rect.width, height: l.rect.height)
                context.fill(Path(roundedRect: rect, cornerRadius: l.kind == .boat ? 9 : 7), with: .color(look.fill))
                context.draw(text(l.text, 12, look.ink), at: CGPoint(x: rect.midX, y: rect.midY))
            }
            for c in callouts {
                let boat = CGPoint(x: c.x, y: c.y)
                if c.rect != nil {
                    let line = Path { path in
                        path.move(to: boat)
                        path.addLine(to: CGPoint(x: c.from[0], y: c.from[1]))
                    }
                    context.stroke(line, with: .color(Self.blue), lineWidth: 1.5)
                }
                if c.dot {
                    let dot = Path(ellipseIn: CGRect(x: c.x - 3.5, y: c.y - 3.5, width: 7, height: 7))
                    context.fill(dot, with: .color(.white))
                    context.stroke(dot, with: .color(Self.blue), lineWidth: 2)
                }
                guard let r = c.rect else { continue }
                context.fill(
                    Path(roundedRect: CGRect(x: r.x, y: r.y, width: r.width, height: r.height), cornerRadius: 9), with: .color(Self.blue))
                context.fill(Self.ferry.offsetBy(dx: r.x + 6, dy: r.y), with: .color(.white))
                context.draw(text(c.text, 11, .white), at: CGPoint(x: r.x + 21, y: r.y + r.height / 2), anchor: .leading)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// A small ferry from the side: a hull and its cabin.
    private static let ferry = Path { path in
        path.addLines([(0, 9.5), (12, 9.5), (10, 13.5), (1.5, 13.5)].map { CGPoint(x: $0.0, y: $0.1) })
        path.closeSubpath()
        path.addLines([(2.5, 5.5), (8, 5.5), (9.5, 8.5), (2.5, 8.5)].map { CGPoint(x: $0.0, y: $0.1) })
        path.closeSubpath()
    }
    private static let blue = Color(red: 23 / 255, green: 98 / 255, blue: 170 / 255)
    private static let navy = Color(red: 16 / 255, green: 44 / 255, blue: 72 / 255)
    /// The lines after dark.
    private static let pale = Color(red: 219 / 255, green: 233 / 255, blue: 245 / 255)

    private static func look(_ kind: BayLabel.Kind) -> (fill: Color, ink: Color) {
        switch kind {
        case .place: (Color(red: 245 / 255, green: 251 / 255, blue: 252 / 255), navy)
        case .stop: (navy, .white)
        case .event: (Color(red: 1, green: 239 / 255, blue: 213 / 255), navy)
        case .boat: (Color(red: 1, green: 204 / 255, blue: 66 / 255), navy)
        }
    }
}

/// The choice of map: `2D` for exact geography, `3D` for the miniature Bay.
struct BayChoice: View {
    @Binding var flat: Bool

    var body: some View {
        HStack(spacing: 0) {
            button("2D", on: flat) { flat = true }
            button("3D", on: !flat) { flat = false }
        }
        .padding(3)
        .bayControl(in: Capsule())
    }

    private func button(_ name: String, on: Bool, _ choose: @escaping () -> Void) -> some View {
        Button(action: choose) {
            Text(verbatim: name)
                .font(.wbNext).fontWeight(on ? .semibold : .regular)
                .foregroundStyle(on ? WB.bg : Color.primary)
                .frame(minWidth: 44, minHeight: MapIconButton.size - 6)
                .background(on ? WB.accent : .clear, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
