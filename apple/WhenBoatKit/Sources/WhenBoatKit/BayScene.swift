import Foundation

/// The boats on the tabletop Bay and the view of them: the rules of the web
/// board's 3D view (web/src/lib/client/live-model.ts, live-motion.ts). A boat
/// is drawn only where it reported, or gliding between two reports. Times are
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
        var bearing: Double?
    }

    /// The layers of the land model that appear on the way in, and the zoom each appears at.
    static let details = ["blocks": 3.0, "buildings": 5.0, "trees": 8.0]
    static let glideTime = 1.2
    static let moveTime = 0.6
    /// Landings used on event days only. They give riders their bearings, and add no stop to the feed.
    static let eventDocks = [(id: "oracle-park", lat: 37.7785, lon: -122.3866), (id: "pier-48", lat: 37.7751, lon: -122.3865)]

    public var camera = BayCamera()
    public private(set) var terminals: [LiveTerminal] = []
    public private(set) var boats: [Vessel] = []
    public private(set) var picked: String?

    public let home: BayHome
    private var paused = true
    private var origins: [String: Vessel] = [:]
    private var glideStart: Double?
    private var glided = 1.0
    private var move: (from: BayCamera, to: BayCamera, start: Double)?

    public init(home: BayHome = .bay) {
        self.home = home
        camera = camera.home(home)
    }

    public var moving: Bool { glideStart != nil || move != nil }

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
        settle()
        if !paused, let time {
            let last = Dictionary(boats.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            for b in shown {
                if let from = last[b.id], Self.glides(from: from, to: b) { origins[b.id] = from }
            }
            if !origins.isEmpty {
                glideStart = time
                glided = 0
            }
        }
        paused = false
        boats = shown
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
        var to = move?.to ?? camera
        to.look(at: BayPoint(lat: boat.lat, lon: boat.lon))
        if to.zoom < 1.7 { to.zoom = 16 }
        go(to, at: time)
    }

    /// The opening view again: the whole bay, or the estuary.
    public mutating func reset(at time: Double?) { go(camera.home(home), at: time) }

    /// A hand on the map: the camera is the rider's from here.
    public mutating func grab() { move = nil }

    /// Moves everything on to `time`. Returns whether there is more to come.
    @discardableResult public mutating func tick(_ time: Double) -> Bool {
        if let start = glideStart {
            glided = max(0, (time - start) / Self.glideTime)
            if glided >= 1 { settle() }
        }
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
        glideStart = nil
        glided = 1
        origins = [:]
    }

    private mutating func go(_ to: BayCamera, at time: Double?) {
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
        return metres >= 3 && metres <= 1200
    }

    /// Where a boat is drawn: between its last two reports while it glides, never past the last one.
    func fix(_ boat: Vessel) -> Fix {
        let end = Fix(lat: boat.lat, lon: boat.lon, bearing: boat.bearing)
        guard glided < 1, let from = origins[boat.id] else { return end }
        let t = Self.ease(glided)
        var bearing = end.bearing
        if let a = from.bearing, let b = end.bearing {
            bearing = (a + (b - a).remainder(dividingBy: 360) * t + 360).truncatingRemainder(dividingBy: 360)
        }
        return Fix(lat: from.lat + (end.lat - from.lat) * t, lon: from.lon + (end.lon - from.lon) * t, bearing: bearing)
    }

    /// The land model's meshes to draw at this zoom.
    public func shows(land name: String) -> Bool { camera.zoom >= (Self.details[name] ?? 0) }

    /// How long a boat is drawn, in metres. Boats are symbols: they grow with the zoom until one fits its channel.
    private func length(_ boat: Vessel) -> Double {
        let full = min(0.088, min(120, 14 + 13 * camera.zoom.squareRoot()) / camera.scale)
        if boat.id == picked { return full * 1.14 }
        // Close neighbors shrink towards their own reports.
        let here = BayPoint(lat: boat.lat, lon: boat.lon)
        let spacing =
            boats.filter { $0.id != boat.id }
            .map { other in
                let there = BayPoint(lat: other.lat, lon: other.lon)
                return hypot(here.x - there.x, here.z - there.z)
            }
            .min() ?? .infinity
        return max(full * 0.47, min(full, spacing))
    }

    /// The boats, and the ring around the picked one.
    public func instances() -> [Instance] {
        var out: [Instance] = []
        for boat in boats {
            let size = length(boat)
            let fix = fix(boat)
            if boat.id == picked {
                out.append(
                    Instance(
                        model: "selection", position: BayPoint(lat: fix.lat, lon: fix.lon, height: 0.00165), scale: size * 1.32 / 0.056,
                        turn: 0))
            }
            // With no course, the broadside faces the viewer from every side.
            let turn = fix.bearing.flatMap { $0.isFinite ? -$0 * .pi / 180 : nil } ?? camera.turn - 1.92
            out.append(
                Instance(
                    model: boat.hull, position: BayPoint(lat: fix.lat, lon: fix.lon, height: 0.00165 + size * 0.036), scale: size,
                    turn: turn))
        }
        return out
    }

    /// The boat under a tap, or nil: the nearest within a fingertip or half its length.
    public func boat(x: Double, y: Double) -> String? {
        boats
            .map { boat -> (id: String, distance: Double, reach: Double) in
                let size = length(boat)
                let fix = fix(boat)
                let p = camera.project(BayPoint(lat: fix.lat, lon: fix.lon, height: 0.00165 + size * 0.036))
                return (boat.id, hypot(p.x - x, p.y - y), max(22, size * camera.scale / 2))
            }
            .filter { $0.distance < $0.reach }
            .min { $0.distance < $1.distance }?.id
    }
}
