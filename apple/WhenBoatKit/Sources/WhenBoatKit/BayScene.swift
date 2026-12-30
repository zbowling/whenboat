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
    /// And one in open water, which leaves some of the bay in view.
    static let sailingLength = 64.0
    /// A pick goes in at least this far, and from farther out than this it goes in closer.
    static let pickZoom = 24.0
    /// Close together from afar, boats shrink to this.
    private static let crowdedLength = 12.0
    /// The ring's height, over land and docks. The water is at 0.
    static let ringHeight = 0.00045
    /// How far a point of a drag turns or tilts the table, in radians.
    public static let orbitStep = 0.006
    /// How long the camera takes to get somewhere at the same zoom, more for each doubling of it, and at most.
    static let moveTime = (least: 0.6, doubling: 0.09, most: 1.2)

    /// The camera's way to a view. `free`: a hand has the turn, the tilt and the zoom, and only the target still moves.
    private struct Move {
        var from: BayCamera
        var to: BayCamera
        var start: Double
        var free = false
    }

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
    /// Where each boat lies: its berth, or its report, clear of the docks.
    private var spots: [String: (lat: Double, lon: Double)] = [:]
    /// The reports before the ones on show: a boat with no bearing points the way it moved since.
    private var previous: [String: Vessel] = [:]
    /// The time the scene was last moved on to.
    private var time = 0.0
    private var move: Move?
    /// The boat the last pick went to, until it is unselected.
    private var subject: String?
    /// The camera stays on that boat as it moves, until the rider pans away.
    public private(set) var following = false
    /// The rider keeps the view on it: a drag turns and tilts the map around the boat instead of panning.
    public private(set) var pinned = false
    /// The view a pick left, for when the boat is unselected; `home` is the opening view, framed again on the way back.
    private var back: (view: BayCamera, home: Bool)?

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
        // The map stays where a boat that is gone from the report was.
        if let picked, !shown.contains(where: { $0.id == picked }) {
            self.picked = nil
            forget()
        }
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
        follow()
    }

    /// The models have loaded: the boats lie at their docks, at once.
    public mutating func use(_ pack: BayPack, ground: BayGround? = nil) {
        self.pack = pack
        camera.land = ground
        // A place gone to before there was any height.
        if !atHome {
            camera.target = camera.standing(camera.target)
            camera.rise()
        }
        if var m = move {
            (m.from.target, m.to.target) = (camera.standing(m.from.target), camera.standing(m.to.target))
            move = m
        }
        settle()
        berths = [:]
        // Ways worked out without the docks would turn a boat around at its berth.
        headings = [:]
        moor(boats, last: previous)
        follow()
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
        // Flow: docs/flows/live-boats.md#keep-boats-clear-of-the-docks
        spots = Dictionary(
            boats.map { b in
                let berthed = berths[b.id].map { BayBerths.place($0, hull: hull(b), in: docks) }
                let bearing = headings[b.id] ?? 90
                return (b.id, berthed ?? BayPilot.clear(lat: b.lat, lon: b.lon, bearing: bearing, hull: hull(b), of: docks))
            }, uniquingKeysWith: { a, _ in a })
    }

    /// The view is off screen: motion ends at the reports, and the next boats are placed at once.
    public mutating func pause() {
        paused = true
        settle()
        arrive()
    }

    /// Motion is turned off: glides end at the reports, and with `camera` so does its move.
    public mutating func calm(camera: Bool) {
        settle()
        if camera { arrive() } else { follow() }
    }

    /// Marks a boat, or none: then the view goes back to where it was before the pick, at once without a `time`.
    public mutating func pick(_ id: String?, at time: Double? = nil) {
        picked = id.flatMap { id in boats.contains { $0.id == id } ? id : nil }
        guard subject != nil, picked != subject else { return }
        guard picked == nil else {
            letGo()
            if pinned { focus(at: time) }
            return
        }
        let to = back
        forget()
        guard let to else { return }
        go(to.home ? camera.home(home, near: near) : to.view, at: time)
        atHome = to.home
    }

    /// Goes to the picked boat, closer in from afar, and stays on it as it moves; at once without a `time`.
    ///
    /// Flow: docs/flows/live-boats.md#follow-the-picked-boat
    public mutating func focus(at time: Double?) {
        guard let boat = boats.first(where: { $0.id == picked }) else { return }
        let view = heading
        // The opening view near the rider is no zoom of theirs: a pick zooms in from it too.
        let closer = early ?? (view.zoom < Self.pickZoom || (atHome && !near.isEmpty))
        // Another boat, or the same one again, keeps the way back.
        if subject == nil { back = (view, atHome) }
        subject = boat.id
        following = true
        opens = false
        go(aim(view, at: boat, closer: closer), at: time)
        early = ready ? nil : closer
    }

    /// Keeps the view on the picked boat, so that a drag turns the map around it, or gives the drag back to
    /// panning. Kept on after a pan away, it goes back to the boat.
    public mutating func keep(_ on: Bool, at time: Double?) {
        pinned = on && picked != nil
        if pinned, !following { focus(at: time) }
    }

    /// Where the camera is going, or is.
    private var heading: BayCamera { move.flatMap { $0.free ? nil : $0.to } ?? camera }

    /// The camera is the rider's: it stops following, and any move ends where it is.
    private mutating func letGo() {
        move = nil
        following = false
    }

    /// The camera goes somewhere of its own: a picked boat stays picked, with no way back.
    private mutating func forget() {
        letGo()
        subject = nil
        back = nil
        pinned = false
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
            let filled = to.zoom * (close ? Self.pickedLength : Self.sailingLength) / (hull(boat).length / 1000 * to.scale)
            to.zoom = max(Self.pickZoom, min(BayCamera.maxZoom, filled))
        }
        let at = fix(boat)
        to.look(at: BayPoint(lat: at.lat, lon: at.lon))
        return to
    }

    /// Goes in on boats at one dock, close enough to tell them apart.
    public mutating func focus(on ids: [String], at time: Double?) {
        let places = boats.filter { ids.contains($0.id) }.map { spot($0) }
        guard !places.isEmpty else { return }
        var to = heading
        let count = Double(places.count)
        to.look(at: BayPoint(lat: places.map(\.lat).reduce(0, +) / count, lon: places.map(\.lon).reduce(0, +) / count))
        to.zoom = max(48, min(BayCamera.maxZoom, to.zoom * 2))
        opens = false
        forget()
        go(to, at: time)
    }

    /// Whether a boat lies beside a float.
    func isBerthed(_ boat: Vessel) -> Bool { berths[boat.id] != nil }

    /// The terminal whose float a boat lies beside.
    func dock(of boat: Vessel) -> String? { berths[boat.id].map { docks[$0.float].at } }

    /// Where a boat is on the screen, and how long it is there, in points.
    func drawn(_ boat: Vessel) -> (at: (x: Double, y: Double), length: Double) {
        let fix = fix(boat)
        let size = length(boat, at: fix)
        let scale = camera.scale(at: BayPoint(lat: fix.lat, lon: fix.lon))
        return (camera.project(BayPoint(lat: fix.lat, lon: fix.lon, height: size * 0.036)), size * scale)
    }

    /// Centres a place, with the streets around it in view.
    public mutating func focus(on place: BayPoint, at time: Double?) {
        var to = heading
        to.look(at: camera.standing(place))
        to.zoom = min(40, max(16, to.zoom))
        opens = false
        forget()
        go(to, at: time)
    }

    /// The opening view again: the whole bay, or the estuary.
    public mutating func reset(at time: Double?) {
        near = []
        opens = false
        forget()
        go(camera.home(home), at: time)
        atHome = true
    }

    /// Opens on the rider and their dock, or as usual with nil, until a hand, a pick or `reset` has moved the map.
    /// A view kept on a boat stays there.
    public mutating func open(_ opening: LiveOpening?, me rider: BayPoint, at time: Double?) {
        guard opens else { return }
        let docks = terminals.filter { opening?.docks.contains($0.id) == true }.map { BayPoint(lat: $0.lat, lon: $0.lon) }
        let places = docks + [rider]
        // A rider off the table's edge has no dot to frame.
        near = !docks.isEmpty && places.allSatisfy(\.onTable) ? places : []
        // Nothing to open on: a view kept from the last visit stays.
        guard !pinned, atHome || !near.isEmpty else { return }
        forget()
        go(camera.home(home, near: near), at: time)
        atHome = true
    }

    /// Where the rider's dot goes on the screen: on the ground.
    public var rider: (x: Double, y: Double)? { me.flatMap { $0.onTable ? camera.project(camera.standing($0)) : nil } }

    /// Drops the rider's place: location went off, or the tab `closed`, and then the next `open` may move the map.
    public mutating func leave(closed: Bool) {
        me = nil
        if closed { opens = true }
        guard !near.isEmpty else { return }
        near = []
        if atHome { land(camera.home(home)) }
    }

    /// A hand on the map: the camera is the rider's from here. One it is taking to a boat still gets there.
    private mutating func grab() {
        early = nil
        atHome = false
        opens = false
        guard let m = move, !m.free else { return }
        var to = camera
        to.target = m.to.target
        move = following ? Move(from: camera, to: to, start: time, free: true) : nil
    }

    /// One finger, or the mouse: moves the table, or turns and tilts it around the boat the view is kept on.
    /// The finger is now at (x, y), or in the middle.
    public mutating func drag(dx: Double, dy: Double, x: Double? = nil, y: Double? = nil) {
        grab()
        if following && pinned {
            orbit(dx: dx, dy: dy)
        } else {
            letGo()
            camera.pan(dx: dx, dy: dy, x: x ?? camera.centerX, y: y ?? camera.centerY)
        }
    }

    /// Turns and tilts the table around the middle.
    public mutating func orbit(dx: Double, dy: Double) {
        grab()
        camera.turn(by: -dx * Self.orbitStep)
        tilt(by: -dy * Self.orbitStep)
    }

    /// Zooms at a point, whose fingers have `moved`: around the boat instead while the camera is on one.
    public mutating func zoom(by factor: Double, x: Double, y: Double, moved: (dx: Double, dy: Double) = (0, 0)) {
        grab()
        guard !following else { return camera.zoom(by: factor) }
        camera.pan(dx: moved.dx, dy: moved.dy, x: x, y: y)
        camera.zoom(by: factor, x: x, y: y)
    }

    public mutating func zoom(by factor: Double) {
        grab()
        camera.zoom(by: factor)
    }

    /// Turns the table around a point, or around the boat the camera is on.
    public mutating func turn(by angle: Double, x: Double, y: Double) {
        grab()
        if following { camera.turn(by: angle) } else { camera.turn(by: angle, x: x, y: y) }
    }

    public mutating func tilt(by angle: Double) {
        grab()
        camera.tilt(by: angle)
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
        follow()
        steer()
        return moving
    }

    /// Keeps the camera, or where it is going, on the boat it follows.
    private mutating func follow() {
        guard following, let boat = boats.first(where: { $0.id == subject }) else { return }
        let at = fix(boat)
        let here = BayPoint(lat: at.lat, lon: at.lon)
        if move != nil {
            move?.to.look(at: here)
        } else if camera.target != here {
            camera.look(at: here)
            camera.rise()
        }
    }

    /// Takes the camera along its move.
    private mutating func steer() {
        guard let m = move else { return }
        let doublings = abs(log2(m.to.zoom / m.from.zoom))
        let takes = min(Self.moveTime.most, Self.moveTime.least + Self.moveTime.doubling * doublings)
        let t = Self.ease((time - m.start) / takes)
        guard t < 1 else { return arrive() }
        // The place gone in on, or come out from, crosses the screen at a steady pace.
        let zoom = m.from.zoom * pow(m.to.zoom / m.from.zoom, t)
        let done = m.free ? t : m.to.zoom > m.from.zoom ? 1 - m.from.zoom / zoom * (1 - t) : m.to.zoom / zoom * t
        camera.target = BayPoint(
            m.from.target.x + (m.to.target.x - m.from.target.x) * done, m.from.target.y + (m.to.target.y - m.from.target.y) * done,
            m.from.target.z + (m.to.target.z - m.from.target.z) * done)
        guard !m.free else { return camera.rise() }
        camera.zoom = zoom
        camera.turn = m.from.turn + (m.to.turn - m.from.turn).remainder(dividingBy: 2 * .pi) * t
        camera.tilt = m.from.tilt + (m.to.tilt - m.from.tilt) * t
        camera.rise()
    }

    /// Ends a move where it was going.
    private mutating func arrive() {
        follow()
        guard let m = move else { return }
        if m.free {
            camera.target = m.to.target
            camera.rise()
            move = nil
        } else {
            land(m.to)
        }
    }

    private mutating func settle() {
        origins = [:]
    }

    private mutating func go(_ to: BayCamera, at time: Double?) {
        atHome = false
        early = nil
        if let time { move = Move(from: camera, to: to, start: time) } else { land(to) }
    }

    /// Takes a view, keeping the viewport, which may have changed on the way there.
    private mutating func land(_ to: BayCamera) {
        camera.target = to.target
        camera.zoom = to.zoom
        camera.turn = to.turn
        camera.tilt = to.tilt
        camera.rise()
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
        let place = BayPilot.pilot(from: from, to: end, fraction: t, bearing: bearing, hull: hull(boat), among: docks)
        return Fix(lat: place.lat, lon: place.lon, bearing: bearing, symbol: from.symbol + (end.symbol - from.symbol) * t)
    }

    /// The land model's meshes to draw at this zoom. One under a block of the city goes with its layer.
    public func shows(land name: String) -> Bool {
        camera.zoom >= (pack?.layers[name.prefix { $0 != " " }.description] ?? 0)
    }

    /// How long a boat is drawn, in metres: its own length, or in open water long enough to see. Close neighbors
    /// shrink towards their own reports. Beside a float (`symbol` 0) a boat is always its own size, so it never
    /// reaches into a dock, the shore or the next boat.
    private func length(_ boat: Vessel, at fix: Fix) -> Double {
        let real = hull(boat).length / 1000
        let scale = camera.scale(at: BayPoint(lat: fix.lat, lon: fix.lon))
        let seen = max(real, Self.crowdedLength / scale, min(Self.symbolLength / scale, spacing(boat)))
        return real + (seen - real) * fix.symbol
    }

    private func hull(_ boat: Vessel) -> BayBerths.Hull { pack?.hull(of: boat.name) ?? BayBerths.usual }

    /// Where a boat lies: its berth, or its report, clear of the docks.
    func spot(_ boat: Vessel) -> (lat: Double, lon: Double) { spots[boat.id] ?? (lat: boat.lat, lon: boat.lon) }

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
}

extension BayScene {
    /// The ring around the picked boat, which goes under every boat, then the boats.
    public func instances() -> [Instance] {
        var out: [Instance] = []
        for boat in boats {
            let fix = fix(boat)
            let size = length(boat, at: fix)
            if boat.id == picked {
                // The ring stays wide enough to see around a boat that isn't. It goes up toward the eye, so that it circles the boat on screen.
                let place = BayPoint(lat: fix.lat, lon: fix.lon)
                let up = camera.eye - place
                let ring = place + up * (Self.ringHeight / up.y)
                let wide = max(size * 1.32, 30 / camera.scale(at: place))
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
                let size = length(boat, at: fix)
                let place = BayPoint(lat: fix.lat, lon: fix.lon, height: size * 0.036)
                let p = camera.project(place)
                return (boat.id, hypot(p.x - x, p.y - y), max(22, size * camera.scale(at: place) / 2))
            }
            .filter { $0.distance < $0.reach }
            .min { $0.distance < $1.distance }?.id
    }
}
