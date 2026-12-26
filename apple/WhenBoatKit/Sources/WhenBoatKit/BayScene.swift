import Foundation

/// The boats on the tabletop Bay and the view of them: the rules of the web
/// board's 3D view (web/src/lib/client/live-model.ts, live-motion.ts). A boat
/// is drawn only where it reported, beside the dock it is at (`BayBerths`), or
/// gliding between two of those. Times are
/// seconds on any steady clock.
public struct BayScene: Sendable {
    /// A model to draw: scaled, then turned by `turn` radians around Y, then moved.
    public struct Instance: Sendable, Equatable {
        public var model: String
        public var position: BayPoint
        public var scale: Double
        public var turn: Double

        public init(model: String, position: BayPoint, scale: Double = 1, turn: Double = 0) {
            self.model = model
            self.position = position
            self.scale = scale
            self.turn = turn
        }
    }

    struct Fix: Equatable {
        var lat: Double
        var lon: Double
        var bearing: Double
        /// How far from its own size it is drawn as a symbol: 0 in a berth, 1 in open water.
        var symbol = 1.0
    }

    /// As long as a poll, so a boat under way never stops between reports.
    static let glideTime = 15.0
    /// The shortest a boat in open water is drawn, in points: long enough to see which way it points.
    private static let symbolLength = 18.0
    /// About how long a boat at a dock is once picked, in points.
    static let pickedLength = 110.0
    /// Close together from afar, boats shrink to this.
    private static let crowdedLength = 12.0
    /// The ring's height, over land and docks. The water is at 0.
    static let ringHeight = 0.00045
    static let moveTime = 0.6

    public var camera = BayCamera()
    public private(set) var terminals: [LiveTerminal] = []
    public private(set) var boats: [Vessel] = []
    public private(set) var picked: String?

    /// Where the rider is, once they asked: on the map only, in memory only.
    public var me: BayPoint?

    public let home: BayHome
    /// What the models are and where they have docks; nil until they have loaded.
    private(set) var pack: BayPack?
    private var docks: [BayBerths.Float] { pack?.docks ?? [] }
    /// The opening view is on screen, so it is framed again when the viewport changes.
    private var atHome = true
    /// What the opening view frames: the rider and their dock, or the usual home when empty.
    private var near: [BayPoint] = []
    /// `Whole bay` keeps the whole bay until the tab opens again.
    private var opens = true
    /// A pick made before the map had its size or its models, and whether it zooms in: it is framed again once they are there.
    private var early: Bool?
    private var paused = true
    /// Where each gliding boat set out from: its last report, or where it was drawn when the next came early.
    private var origins: [String: (fix: Fix, start: Double)] = [:]
    /// The way each boat points (`BayCourse`).
    private(set) var headings: [String: Double] = [:]
    /// The berth each boat at a dock lies in.
    private(set) var berths: [String: BayBerths.Berth] = [:]
    /// The reports before the ones on show: a boat with no bearing points the way it moved since.
    private var previous: [String: Vessel] = [:]
    /// The time the scene was last moved on to.
    private var time = 0.0
    private var move: (from: BayCamera, to: BayCamera, start: Double)?

    public init(home: BayHome = .bay, pack: BayPack? = nil) {
        self.home = home
        self.pack = pack
        camera = camera.home(home)
    }

    public var moving: Bool { !origins.isEmpty || move != nil }
    /// The camera is on its way somewhere, which needs every frame; a glide is slow enough for fewer.
    public var steering: Bool { move != nil }

    /// A poll's boats. They glide from their last reports from `time`; with none
    /// (Reduce Motion, Wave motion off) they are placed at once, as after a pause.
    public mutating func update(terminals: [LiveTerminal], boats next: [Vessel], at time: Double?) {
        self.terminals = terminals
        let shown = next.filter { BayPoint(lat: $0.lat, lon: $0.lon).onTable }.sorted { $0.name < $1.name }
        if let picked, !shown.contains(where: { $0.id == picked }) { self.picked = nil }
        guard shown != boats else {
            paused = false
            return
        }
        let last = Dictionary(boats.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        if let time { self.time = time }
        let drawn = last.mapValues { fix($0) }
        let going = origins
        settle()
        moor(shown, last: last)
        previous = last
        if !paused, let time {
            for b in shown {
                guard let from = last[b.id] else { continue }
                // One with no newer report finishes the glide it is on, on time.
                if from.observedAt == b.observedAt {
                    origins[b.id] = going[b.id]
                } else if Self.glides(from: from, to: b) {
                    origins[b.id] = drawn[b.id].map { ($0, time) }
                }
            }
        }
        paused = false
        boats = shown
    }

    /// The models have loaded: the boats lie at their docks, at once.
    public mutating func use(_ pack: BayPack) {
        self.pack = pack
        settle()
        berths = [:]
        // Ways worked out without the docks would turn a boat around at its berth.
        headings = [:]
        moor(boats, last: previous)
        refocus()
    }

    /// Gives each boat its berth and its way, from their last reports.
    private mutating func moor(_ boats: [Vessel], last: [String: Vessel]) {
        berths = BayBerths.moor(boats, held: berths, in: docks)
        for b in boats {
            let way = berths[b.id].map { docks[$0.float].way }
            headings[b.id] = BayCourse.of(
                b, last: last[b.id], held: headings[b.id], terminals: terminals, berths: pack?.headings ?? [:], way: way)
        }
    }

    /// The view is off screen: motion ends at the reports, and the next boats are placed at once.
    public mutating func pause() {
        paused = true
        settle()
        if let to = move?.to { land(to) }
    }

    /// Motion is turned off: glides end at the reports, and with `camera` so does its move.
    public mutating func calm(camera: Bool) {
        settle()
        if camera, let to = move?.to { land(to) }
    }

    public mutating func pick(_ id: String?) {
        picked = id.flatMap { id in boats.contains { $0.id == id } ? id : nil }
    }

    /// Centres the picked boat, closer in from the whole bay; at once without a `time`.
    public mutating func focus(at time: Double?) {
        guard let boat = boats.first(where: { $0.id == picked }) else { return }
        let view = move?.to ?? camera
        // The opening view near the rider is no zoom of theirs: a pick zooms in from it too.
        let closer = early ?? (view.zoom < 1.7 || (atHome && !near.isEmpty))
        opens = false
        go(aim(view, at: boat, closer: closer), at: time)
        early = ready ? nil : closer
    }

    /// The map has its size and its models, which say how close a pick goes and where a docked boat lies.
    private var ready: Bool { pack != nil && camera.width > 1 && camera.height > 1 }

    /// Frames an early pick again, at once.
    private mutating func refocus() {
        guard let closer = early, let boat = boats.first(where: { $0.id == picked }) else { return }
        land(aim(camera, at: boat, closer: closer))
        if ready { early = nil }
    }

    private func aim(_ view: BayCamera, at boat: Vessel, closer: Bool) -> BayCamera {
        var to = view
        if closer {
            // A boat at a dock or beside another fills a good part of the map.
            let close = spacing(boat) < 0.003 || berths[boat.id] != nil
            let filled = to.zoom * Self.pickedLength / (hull(boat).length / 1000 * to.scale)
            to.zoom = close ? max(24, min(BayCamera.maxZoom, filled)) : 24
        }
        let at = fix(boat)
        to.look(at: BayPoint(lat: at.lat, lon: at.lon))
        return to
    }

    /// Goes in on boats at one dock, close enough to tell them apart.
    public mutating func focus(on ids: [String], at time: Double?) {
        let places = boats.filter { ids.contains($0.id) }.map { spot($0) }
        guard !places.isEmpty else { return }
        var to = move?.to ?? camera
        let count = Double(places.count)
        to.look(at: BayPoint(lat: places.map(\.lat).reduce(0, +) / count, lon: places.map(\.lon).reduce(0, +) / count))
        to.zoom = max(48, min(BayCamera.maxZoom, to.zoom * 2))
        opens = false
        go(to, at: time)
    }

    /// Whether a boat lies beside a float.
    func isBerthed(_ boat: Vessel) -> Bool { berths[boat.id] != nil }

    /// The terminal whose float a boat lies beside.
    func dock(of boat: Vessel) -> String? { berths[boat.id].map { docks[$0.float].at } }

    /// Where a boat is on the screen, and how long it is there, in points.
    func drawn(_ boat: Vessel) -> (at: (x: Double, y: Double), length: Double) {
        let fix = fix(boat)
        let size = length(boat, symbol: fix.symbol)
        return (camera.project(BayPoint(lat: fix.lat, lon: fix.lon, height: size * 0.036)), size * camera.scale)
    }

    /// Centres a place, with the streets around it in view.
    public mutating func focus(on place: BayPoint, at time: Double?) {
        var to = move?.to ?? camera
        to.look(at: place)
        to.zoom = min(40, max(16, to.zoom))
        opens = false
        go(to, at: time)
    }

    /// The opening view again: the whole bay, or the estuary.
    public mutating func reset(at time: Double?) {
        near = []
        opens = false
        go(camera.home(home), at: time)
        atHome = true
    }

    /// Opens on the rider and their dock, or as usual with nil, until a hand, a pick or `reset` has moved the map.
    public mutating func open(_ opening: LiveOpening?, me rider: BayPoint, at time: Double?) {
        guard opens else { return }
        let docks = terminals.filter { opening?.docks.contains($0.id) == true }.map { BayPoint(lat: $0.lat, lon: $0.lon) }
        let places = docks + [rider]
        // A rider off the table's edge has no dot to frame.
        near = !docks.isEmpty && places.allSatisfy(\.onTable) ? places : []
        // Nothing to open on: a view kept from the last visit stays.
        guard atHome || !near.isEmpty else { return }
        go(camera.home(home, near: near), at: time)
        atHome = true
    }

    /// Drops the rider's place: location went off, or the tab `closed`, and then the next `open` may move the map.
    public mutating func leave(closed: Bool) {
        me = nil
        if closed { opens = true }
        guard !near.isEmpty else { return }
        near = []
        if atHome { land(camera.home(home)) }
    }

    /// A hand on the map: the camera is the rider's from here.
    public mutating func grab() {
        move = nil
        early = nil
        atHome = false
        opens = false
    }

    /// The viewport, or what covers it, changed.
    public mutating func resize(_ edit: (inout BayCamera) -> Void) {
        edit(&camera)
        if atHome { land(camera.home(home, near: near)) }
        refocus()
    }

    /// Moves everything on to `time`. Returns whether there is more to come.
    @discardableResult public mutating func tick(_ time: Double) -> Bool {
        self.time = time
        origins = origins.filter { time - $0.value.start < Self.glideTime }
        if let m = move {
            let t = Self.ease((time - m.start) / Self.moveTime)
            if t >= 1 {
                land(m.to)
            } else {
                camera.target = BayPoint(
                    m.from.target.x + (m.to.target.x - m.from.target.x) * t, 0,
                    m.from.target.z + (m.to.target.z - m.from.target.z) * t)
                camera.zoom = m.from.zoom * pow(m.to.zoom / m.from.zoom, t)
                camera.turn = m.from.turn + (m.to.turn - m.from.turn).remainder(dividingBy: 2 * .pi) * t
                camera.tilt = m.from.tilt + (m.to.tilt - m.from.tilt) * t
            }
        }
        return moving
    }

    private mutating func settle() {
        origins = [:]
    }

    private mutating func go(_ to: BayCamera, at time: Double?) {
        atHome = false
        early = nil
        if let time { move = (camera, to, time) } else { land(to) }
    }

    /// Takes a view, keeping the viewport, which may have changed on the way there.
    private mutating func land(_ to: BayCamera) {
        camera.target = to.target
        camera.zoom = to.zoom
        camera.turn = to.turn
        camera.tilt = to.tilt
        move = nil
    }

    static func ease(_ t: Double) -> Double { (1 - cos(.pi * min(1, max(0, t)))) / 2 }

    /// Whether a boat moves between two reports on screen: a short step in at most a minute.
    static func glides(from: Vessel, to: Vessel) -> Bool {
        guard let start = WBTime.parse(from.observedAt), let end = WBTime.parse(to.observedAt) else { return false }
        let elapsed = end.timeIntervalSince(start)
        guard elapsed > 0, elapsed <= 60, from.state == "underway" || to.state == "underway" else { return false }
        let metres = hypot((to.lon - from.lon) * 87_840, (to.lat - from.lat) * 111_240)
        // Coming to a dock or leaving it moves the boat to or from its berth, however short the step.
        return (metres >= 3 || from.state != to.state) && metres <= 1200
    }

    /// Where a boat is drawn: between its last two reports while it glides, never past the last one.
    func fix(_ boat: Vessel) -> Fix {
        let at = spot(boat)
        let end = Fix(lat: at.lat, lon: at.lon, bearing: headings[boat.id] ?? 90, symbol: berths[boat.id] == nil ? 1 : 0)
        guard let (from, start) = origins[boat.id] else { return end }
        // At a steady speed: easing in and out at every report would look like stopping.
        let t = min(1, max(0, (time - start) / Self.glideTime))
        let a = from.bearing
        // It has turned by a fifth of the way, as a boat follows its bow.
        let turned = (end.bearing - a).remainder(dividingBy: 360) * Self.ease(min(1, t * 5))
        let bearing = (a + turned + 360).truncatingRemainder(dividingBy: 360)
        return Fix(
            lat: from.lat + (end.lat - from.lat) * t, lon: from.lon + (end.lon - from.lon) * t, bearing: bearing,
            symbol: from.symbol + (end.symbol - from.symbol) * t)
    }

    /// The land model's meshes to draw at this zoom.
    public func shows(land name: String) -> Bool { camera.zoom >= (pack?.layers[name] ?? 0) }

    /// How long a boat is drawn, in metres: its own length, or in open water long enough to see. Close neighbors
    /// shrink towards their own reports. Beside a float (`symbol` 0) a boat is always its own size, so it never
    /// reaches into a dock, the shore or the next boat.
    private func length(_ boat: Vessel, symbol: Double) -> Double {
        let real = hull(boat).length / 1000
        let seen = max(real, Self.crowdedLength / camera.scale, min(Self.symbolLength / camera.scale, spacing(boat)))
        return real + (seen - real) * symbol
    }

    private func hull(_ boat: Vessel) -> BayBerths.Hull { pack?.hull(of: boat.name) ?? BayBerths.usual }

    /// Where a boat lies: its berth, or its report.
    private func spot(_ boat: Vessel) -> (lat: Double, lon: Double) {
        berths[boat.id].map { BayBerths.place($0, hull: hull(boat), in: docks) } ?? (lat: boat.lat, lon: boat.lon)
    }

    /// How far the nearest other boat is, in the table's metres.
    private func spacing(_ boat: Vessel) -> Double {
        let at = spot(boat)
        let here = BayPoint(lat: at.lat, lon: at.lon)
        return boats.filter { $0.id != boat.id }
            .map { other in
                let at = spot(other)
                let there = BayPoint(lat: at.lat, lon: at.lon)
                return hypot(here.x - there.x, here.z - there.z)
            }
            .min() ?? .infinity
    }

    /// The ring around the picked boat, which goes under every boat, then the boats.
    public func instances() -> [Instance] {
        var out: [Instance] = []
        for boat in boats {
            let fix = fix(boat)
            let size = length(boat, symbol: fix.symbol)
            if boat.id == picked {
                // The ring stays wide enough to see around a boat that isn't. It goes up toward the eye, so that it circles the boat on screen.
                let up = Self.ringHeight / camera.back.y
                var ring = BayPoint(lat: fix.lat, lon: fix.lon, height: Self.ringHeight)
                ring.x += camera.back.x * up
                ring.z += camera.back.z * up
                let wide = max(size * 1.32, 30 / camera.scale)
                out.insert(Instance(model: BayPack.ring, position: ring, scale: wide / 0.056, turn: 0), at: 0)
            }
            out.append(
                Instance(
                    model: pack?.model(for: boat.name) ?? BayPack.fallback,
                    position: BayPoint(lat: fix.lat, lon: fix.lon, height: size * 0.036), scale: size, turn: -fix.bearing * .pi / 180))
        }
        return out
    }

    /// The boat under a tap, or nil: the nearest within a fingertip or half its length.
    public func boat(x: Double, y: Double) -> String? {
        boats
            .map { boat -> (id: String, distance: Double, reach: Double) in
                let fix = fix(boat)
                let size = length(boat, symbol: fix.symbol)
                let p = camera.project(BayPoint(lat: fix.lat, lon: fix.lon, height: size * 0.036))
                return (boat.id, hypot(p.x - x, p.y - y), max(22, size * camera.scale / 2))
            }
            .filter { $0.distance < $0.reach }
            .min { $0.distance < $1.distance }?.id
    }
}
