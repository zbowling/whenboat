import Foundation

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

/// The camera over the tabletop Bay: orthographic, looking at `target`, with
/// the framing and limits of the web board's (web/src/lib/client/live-model.ts).
/// Screen positions are in points from the top left.
public struct BayCamera: Sendable, Equatable {
    public static let minZoom = 0.75
    public static let maxZoom = 1536.0
    static let maxTilt = Double.pi * 0.46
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

    public init() {}

    /// Half the height the whole bay is framed in, in metres.
    var top: Double { max(0.82, 0.71 * (height - header - footer) / max(1, width - sidebar - trailing)) }
    /// Points per metre.
    public var scale: Double { max(1, height - header - footer) * zoom / (2 * top) }
    public var centerX: Double { (width + sidebar - trailing) / 2 }
    public var centerY: Double { (height + header - footer) / 2 }
    public var right: BayPoint { BayPoint(cos(turn), 0, -sin(turn)) }
    public var up: BayPoint { BayPoint(-cos(tilt) * sin(turn), sin(tilt), -cos(tilt) * cos(turn)) }
    /// Towards the viewer.
    public var back: BayPoint { BayPoint(sin(tilt) * sin(turn), cos(tilt), sin(tilt) * cos(turn)) }

    /// Where a point is on the screen.
    public func project(_ p: BayPoint) -> (x: Double, y: Double) {
        let d = BayPoint(p.x - target.x, p.y - target.y, p.z - target.z)
        return (centerX + d.dot(right) * scale, centerY - d.dot(up) * scale)
    }

    /// The point of the table's surface under a screen position.
    public func ground(x: Double, y: Double) -> BayPoint {
        let across = (x - centerX) / scale
        let away = (centerY - y) / scale / cos(tilt)
        return BayPoint(target.x + across * cos(turn) - away * sin(turn), 0, target.z - across * sin(turn) - away * cos(turn))
    }

    /// Moves the table with a finger.
    public mutating func pan(dx: Double, dy: Double) {
        look(at: ground(x: centerX - dx, y: centerY - dy))
    }

    /// Zooms, keeping what is under (x, y) there.
    public mutating func zoom(by factor: Double, x: Double, y: Double) {
        hold(x, y) { $0.zoom = min(Self.maxZoom, max(Self.minZoom, $0.zoom * factor)) }
    }

    public mutating func zoom(by factor: Double) {
        zoom(by: factor, x: centerX, y: centerY)
    }

    /// Turns the table clockwise by `angle` radians, around what is under (x, y).
    public mutating func turn(by angle: Double, x: Double, y: Double) {
        hold(x, y) { $0.turn = ($0.turn + angle).remainder(dividingBy: 2 * .pi) }
    }

    public mutating func tilt(by angle: Double) {
        tilt = min(Self.maxTilt, max(0, tilt + angle))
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
        let us = places.map { $0.dot(right) }
        let vs = places.map { $0.dot(up) }
        guard let left = us.min(), let east = us.max(), let low = vs.min(), let high = vs.max() else { return }
        let wide = width - sidebar - trailing - Self.margin.side - side
        let tall = height - header - footer - Self.margin.top - Self.margin.bottom
        // No viewport yet.
        guard wide > 0, tall > 0 else { return }
        zoom = min(closest, max(1, min(wide / ((east - left) * scale), tall / ((high - low) * scale))))
        // The middle of what is left between the margins.
        let across = (left + east) / 2 + (side - Self.margin.side) / 2 / scale
        let away = ((low + high) / 2 + (Self.margin.top - Self.margin.bottom) / 2 / scale) / cos(tilt)
        target = BayPoint(across * cos(turn) - away * sin(turn), 0, -across * sin(turn) - away * cos(turn))
    }

    /// Centres a point of the surface, no further out than the table's edge.
    public mutating func look(at p: BayPoint) {
        target = BayPoint(
            min(BayPoint.halfWidth, max(-BayPoint.halfWidth, p.x)), 0, min(BayPoint.southEdge, max(-BayPoint.halfDepth, p.z)))
    }

    private mutating func hold(_ x: Double, _ y: Double, _ change: (inout Self) -> Void) {
        let before = ground(x: x, y: y)
        change(&self)
        let after = ground(x: x, y: y)
        look(at: BayPoint(target.x + before.x - after.x, 0, target.z + before.z - after.z))
    }
}
