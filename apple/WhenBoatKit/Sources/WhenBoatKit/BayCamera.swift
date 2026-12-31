import Foundation

// The 3D Live boats map's camera: what it shows, how it pans, zooms, turns and tilts,
// and where a place lands on the screen (docs/design/studies/bay/README.md).

/// A point on the tabletop Bay, in the models' metres: X east, Y up, Z south.
public struct BayPoint: Sendable, Equatable {
    public var x: Double
    public var y: Double
    public var z: Double

    public init(_ x: Double, _ y: Double, _ z: Double) {
        self.x = x
        self.y = y
        self.z = z
    }

    /// The projection the shoreline was drawn with (docs/design/studies/bay/coast.py).
    public init(lat: Double, lon: Double, height: Double = 0) {
        self.init((lon + 122.35) * 2.44, height, (37.89 - lat) * 3.09)
    }

    /// Whether a boat is within the live map.
    public var onTable: Bool { abs(x) <= Self.halfWidth && abs(z) <= Self.halfDepth }

    static let halfWidth = 0.56
    static let halfDepth = 0.8
    // The scenery continues south to SFO beyond the boat markers.
    static let southEdge = 0.895

    func dot(_ o: Self) -> Double { x * o.x + y * o.y + z * o.z }
}

/// Where the map opens, and goes back to.
public enum BayHome: Sendable {
    case bay
    /// The Oakland Estuary between the water shuttle's two docks (Woodstock).
    case estuary
}

/// The camera over the tabletop Bay: it stands back from `target` and sees with
/// perspective, with the framing and limits of the web board's
/// (web/src/lib/client/bay-camera.ts). Screen positions are in points from the
/// top left.
public struct BayCamera: Sendable, Equatable {
    public static let minZoom = 0.75
    public static let maxZoom = 1536.0
    static let maxTilt = Double.pi * 0.46
    /// Half of what the view shows from top to bottom, a metre away: 40 degrees in all.
    static let half = tan(20 * Double.pi / 180)
    private static let metre = 1.0 / 36000
    /// The camera stays this far over the ground.
    static let over = 25 * metre
    /// A place is looked for no farther than this many times the distance to the target: toward the horizon there is no end.
    private static let farthest = 4.0
    /// Where a place behind the camera goes: off the screen.
    private static let nowhere = (x: -1e6, y: -1e6)
    /// The whole bay is seen from (0.6, 4, 3.2).
    static let homeTurn = atan2(0.6, 3.2)
    static let homeTilt = atan2(hypot(0.6, 3.2), 4)

    public var target = BayPoint(0, 0, 0)
    /// The turn around the vertical, in radians.
    public var turn = homeTurn
    /// The angle from straight down, in radians.
    public var tilt = homeTilt
    public var zoom = 1.0
    public var width = 1.0
    public var height = 1.0
    /// How much of each side the list and the system's bars cover: the target is centred in the rest.
    public var sidebar = 0.0
    public var header = 0.0
    public var trailing = 0.0
    public var footer = 0.0
    /// What the list covers at the bottom now, when the map stays framed for another size of it: names keep above it.
    public var cover: Double?
    /// The ground, once the models have loaded; until then all of it is as low as the water.
    var land: BayGround?

    public init() {}

    public static func == (a: Self, b: Self) -> Bool {
        a.target == b.target && a.turn == b.turn && a.tilt == b.tilt && a.zoom == b.zoom && a.width == b.width && a.height == b.height
            && a.sidebar == b.sidebar && a.header == b.header && a.trailing == b.trailing && a.footer == b.footer && a.cover == b.cover
            && a.land === b.land
    }

    /// Half the height the whole bay is framed in, in metres.
    var top: Double { max(0.82, 0.71 * (height - header - footer) / max(1, width - sidebar - trailing)) }
    /// The height left for the map, in points.
    private var open: Double { max(1, height - header - footer) }
    /// How far the camera is from the target.
    public var away: Double { Self.away(top, zoom) }
    private static func away(_ top: Double, _ zoom: Double) -> Double { top / (half * zoom) }
    public var eye: BayPoint { target + back * away }
    /// Points per metre at the target.
    public var scale: Double { open * zoom / (2 * top) }
    /// And at any place.
    public func scale(at p: BayPoint) -> Double { open / (2 * Self.half * max(depth(p), near)) }
    /// How far a place is along the line of sight.
    private func depth(_ p: BayPoint) -> Double { (eye - p).dot(back) }
    public var centerX: Double { (width + sidebar - trailing) / 2 }
    public var centerY: Double { (height + header - footer) / 2 }
    public var right: BayPoint { BayPoint(cos(turn), 0, -sin(turn)) }
    public var up: BayPoint { BayPoint(-cos(tilt) * sin(turn), sin(tilt), -cos(tilt) * cos(turn)) }
    /// Towards the viewer.
    public var back: BayPoint { BayPoint(sin(tilt) * sin(turn), cos(tilt), sin(tilt) * cos(turn)) }

    /// Where the picture's edges are for each metre from the camera: left, right, bottom, top.
    public var edges: (left: Double, right: Double, bottom: Double, top: Double) {
        let step = 2 * Self.half / open
        return (-centerX * step, (width - centerX) * step, (centerY - height) * step, centerY * step)
    }
    private var clearance: Double { max(Self.over / 2, eye.y - ground(under: eye)) }
    /// The depths drawn: no more than is in view, or close layers would flicker.
    public var near: Double { max(clearance * 0.2, 5 * Self.metre) }
    public var far: Double { min(max(8, eye.y * 4), 0.3 + eye.y * 6 + 40 * clearance) }
    /// How far shadows reach: to the ground at the top of the picture. It grows in steps, so that their edges hold still.
    public var shade: Double {
        let angle = tilt + atan(centerY * 2 * Self.half / open)
        let reach = min(3, cos(tilt) / max(0.1, cos(min(angle, .pi / 2))))
        return exp2((log2(away * reach) * 2).rounded(.up) / 2)
    }

    /// The ground's height under a place.
    func ground(under p: BayPoint) -> Double { land?.height(x: p.x, z: p.z) ?? 0 }
    /// A place at the ground's height.
    public func standing(_ p: BayPoint) -> BayPoint { BayPoint(p.x, ground(under: p), p.z) }

    /// Where a point is on the screen.
    public func project(_ p: BayPoint) -> (x: Double, y: Double) {
        let depth = depth(p)
        guard depth > Self.metre else { return Self.nowhere }
        let d = p - target
        let scale = open / (2 * Self.half * depth)
        return (centerX + d.dot(right) * scale, centerY - d.dot(up) * scale)
    }

    /// The way from the camera to a screen position, a metre along the line of sight.
    private func way(x: Double, y: Double) -> BayPoint {
        let step = 2 * Self.half / open
        return right * ((x - centerX) * step) + up * ((centerY - y) * step) + back * -1
    }

    /// The point under a screen position on a table as high as `level`.
    private func point(x: Double, y: Double, level: Double) -> BayPoint {
        let (eye, way) = (eye, way(x: x, y: y))
        let most = Self.farthest * away
        let t = way.y < 0 ? min(most, (level - eye.y) / way.y) : most
        return BayPoint(eye.x + way.x * t, level, eye.z + way.z * t)
    }

    /// The point of the ground under a screen position.
    public func ground(x: Double, y: Double) -> BayPoint {
        guard let land, let t = land.hit(from: eye, way: way(x: x, y: y)), t <= Self.farthest * away else {
            return point(x: x, y: y, level: 0)
        }
        let p = eye + way(x: x, y: y) * t
        return point(x: x, y: y, level: p.y)
    }

    /// Moves the table with a finger that is now at (x, y), so that what was under it still is.
    public mutating func pan(dx: Double, dy: Double, x: Double, y: Double) {
        let held = ground(x: x - dx, y: y - dy)
        let now = point(x: x, y: y, level: held.y)
        look(at: BayPoint(target.x + held.x - now.x, target.y, target.z + held.z - now.z))
        settle()
    }

    /// Goes toward what is under (x, y), or back from it, which keeps it there.
    public mutating func zoom(by factor: Double, x: Double, y: Double) {
        let around = ground(x: x, y: y)
        let to = min(Self.maxZoom, max(Self.minZoom, zoom * factor))
        let share = zoom / to
        zoom = to
        look(at: around + (target - around) * share)
        settle()
    }

    /// Goes toward the target.
    public mutating func zoom(by factor: Double) {
        zoom = min(Self.maxZoom, max(Self.minZoom, zoom * factor))
        rise()
    }

    /// Turns the table clockwise by `angle` radians, around what is under (x, y).
    public mutating func turn(by angle: Double, x: Double, y: Double) {
        let around = ground(x: x, y: y)
        let d = target - around
        turn = (turn + angle).remainder(dividingBy: 2 * .pi)
        look(at: around + BayPoint(d.x * cos(angle) + d.z * sin(angle), d.y, d.z * cos(angle) - d.x * sin(angle)))
        settle()
    }

    /// Turns the table around the target.
    public mutating func turn(by angle: Double) {
        turn = (turn + angle).remainder(dividingBy: 2 * .pi)
        rise()
    }

    public mutating func tilt(by angle: Double) {
        tilt = min(Self.maxTilt, max(0, tilt + angle))
        rise()
    }

    /// Makes the ground in the middle of the view the target. The camera stays where it is.
    private mutating func settle() {
        if land != nil, abs(ground(under: target) - target.y) > 1e-9, let far = land?.hit(from: eye, way: back * -1) {
            let eye = eye
            zoom = min(Self.maxZoom, max(Self.minZoom, top / (Self.half * max(far, 1e-9))))
            // Where the zoom ends, the target isn't quite on the ground: the camera would move under the finger.
            look(at: eye + back * -(top / (Self.half * zoom)))
        }
        rise()
    }

    /// Keeps the camera over the ground: it goes up, and looks down at the same place.
    mutating func rise() {
        let eye = eye
        let least = ground(under: eye) + Self.over
        guard eye.y < least else { return }
        let from = BayPoint(eye.x, least, eye.z) - target
        let far = from.dot(from).squareRoot()
        zoom = max(Self.minZoom, top / (Self.half * far))
        tilt = acos(min(1, max(-1, from.y / far)))
    }

    /// The opening view again, in the same viewport: `near` (the rider and their dock) when there are places in it.
    public func home(_ home: BayHome = .bay, near: [BayPoint] = []) -> Self {
        var c = Self()
        c.width = width
        c.height = height
        c.sidebar = sidebar
        c.header = header
        c.trailing = trailing
        c.footer = footer
        c.cover = cover
        c.land = land
        if !near.isEmpty {
            // Clear of the zoom buttons, which would cover the rider or the dock.
            c.frame(near, closest: home == .estuary ? Self.estuaryZoom : Self.closestOpening, right: 80)
        } else if home == .estuary {
            c.look(at: BayPoint(lat: 37.79306, lon: -122.27809))
            c.zoom = Self.estuaryZoom
        } else {
            c.frame(Self.corners, closest: Self.closestBay, right: Self.margin.side)
        }
        return c
    }

    /// The outermost terminals: Vallejo, Mare Island, South San Francisco, Harbor Bay, Larkspur and Sausalito.
    static let corners = [
        (38.10012, -122.26263), (38.10127, -122.26949), (37.66268, -122.37725), (37.7366, -122.25692), (37.9448, -122.5087),
        (37.85637, -122.4783),
    ].map { BayPoint(lat: $0.0, lon: $0.1) }
    /// The room kept clear around them, in points: the sides, the buttons at the top and the credit at the bottom.
    static let margin = (side: 28.0, top: 72.0, bottom: 24.0)
    /// The closest the whole bay is ever framed: a pick from there still zooms in.
    static let closestBay = 1.65
    /// The closest the map opens on the rider and their dock: about 3 km across on a phone.
    static let closestOpening = 16.0
    static let estuaryZoom = 24.0

    /// Every place, as close as they fit between the margins: for the whole bay the terminals, not the whole table.
    private mutating func frame(_ places: [BayPoint], closest: Double, right side: Double) {
        let (wide, tall) = (width - sidebar - trailing, height - header - footer)
        // No viewport yet.
        guard wide > Self.margin.side + side, tall > Self.margin.top + Self.margin.bottom else { return }
        let across = Span(places, right, back, step: 2 * Self.half / tall, before: wide / 2 - Self.margin.side, after: wide / 2 - side)
        let down = Span(
            places, up, back, step: 2 * Self.half / tall, before: tall / 2 - Self.margin.bottom, after: tall / 2 - Self.margin.top)
        let least = max(across.away, down.away)
        let nearest = Self.away(top, closest)
        var (away, far) = (least, least)
        var eye = BayPoint(0, 0, 0)
        // A few steps until it is as far as it has to be.
        for _ in 0..<40 {
            eye = right * across.middle(away) + up * down.middle(away) + back * away
            far = eye.y / back.y
            away = max(least, away + nearest - far)
        }
        let fit = top / (Self.half * far)
        zoom = fit > closest - 1e-6 ? closest : max(Self.minZoom, fit)
        let middle = eye + back * -far
        target = BayPoint(middle.x, 0, middle.z)
    }

    /// Centres a point, no further out than the table's edge.
    public mutating func look(at p: BayPoint) {
        target = BayPoint(
            min(BayPoint.halfWidth, max(-BayPoint.halfWidth, p.x)), p.y, min(BayPoint.southEdge, max(-BayPoint.halfDepth, p.z)))
    }
}

/// What it takes to see some places along one direction of the picture: how far back at least, and where the middle is from there.
private struct Span {
    private let low: Double
    private let high: Double
    private let lowest: Double
    private let highest: Double

    /// `before` and `after`: the room on each side of the middle, in points; `step`: a point's size for each metre away.
    init(_ places: [BayPoint], _ way: BayPoint, _ back: BayPoint, step: Double, before: Double, after: Double) {
        let (low, high) = (max(1, before) * step, max(1, after) * step)
        self.low = low
        self.high = high
        lowest = places.map { $0.dot(back) * low - $0.dot(way) }.max() ?? 0
        highest = places.map { $0.dot(way) + $0.dot(back) * high }.max() ?? 0
    }

    var away: Double { (lowest + highest) / (low + high) }
    func middle(_ d: Double) -> Double { (low * d - lowest + highest - high * d) / 2 }
}
