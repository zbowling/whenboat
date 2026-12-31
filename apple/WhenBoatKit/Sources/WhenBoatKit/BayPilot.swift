import Foundation

/// How a boat with no berth keeps clear of the docks on the tabletop Bay
/// (`clear` and `pilot` in service/fixtures/live-map/berths.json; the web
/// board's live-berths.ts and Android's `BayPilot` have the same rules).
/// Rules: docs/flows/live-boats.md "Keep boats clear of the docks".
enum BayPilot {
    /// A place in table millimetres: seen from a float, `x` is right of its `way` and `y` along it.
    private struct Point {
        var x: Double
        var y: Double

        init(x: Double, y: Double) {
            self.x = x
            self.y = y
        }

        init(lat: Double, lon: Double) { self.init(x: lon * 2440, y: lat * 3090) }

        var place: (lat: Double, lon: Double) { (lat: y / 3090, lon: x / 2440) }
        func apart(_ other: Self) -> Double { hypot(x - other.x, y - other.y) }
    }

    /// The water a boat's middle keeps out of around a float, seen from the float.
    private struct Zone {
        var float: BayBerths.Float
        var left: Double
        var right: Double
        var back: Double
        var front: Double

        /// The float, its pilings and its ramp, and as much more as a boat pointing along `bearing` reaches.
        init(_ float: BayBerths.Float, bearing: Double, hull: BayBerths.Hull) {
            let turn = (bearing - float.way) * .pi / 180
            let along = abs(cos(turn)), across = abs(sin(turn))
            let beam = hull.beam * hull.length
            let end = float.length / 2 + BayBerths.gap + (along * hull.length + across * beam) / 2
            let side = float.half + BayBerths.gap + (across * hull.length + along * beam) / 2
            self.float = float
            front = end
            back = float.end ? -end - ramp : -end
            left = !float.end && float.sides.contains(1) ? -side - ramp : -side
            right = float.end || float.sides.contains(1) ? side : side + ramp
        }

        /// What this and another zone of the same float share, or with `wide` what either has.
        func with(_ other: Self, wide: Bool = false) -> Self {
            var zone = self
            zone.left = wide ? min(left, other.left) : max(left, other.left)
            zone.right = wide ? max(right, other.right) : min(right, other.right)
            zone.back = wide ? min(back, other.back) : max(back, other.back)
            zone.front = wide ? max(front, other.front) : min(front, other.front)
            return zone
        }

        func seen(_ p: Point) -> Point {
            let o = Point(lat: float.lat, lon: float.lon), way = float.way * .pi / 180
            let x = p.x - o.x, y = p.y - o.y
            return Point(x: x * cos(way) - y * sin(way), y: x * sin(way) + y * cos(way))
        }

        func unseen(_ p: Point) -> Point {
            let o = Point(lat: float.lat, lon: float.lon), way = float.way * .pi / 180
            return Point(x: o.x + p.x * cos(way) + p.y * sin(way), y: o.y - p.x * sin(way) + p.y * cos(way))
        }

        func holds(_ place: Point) -> Bool {
            let p = seen(place)
            return p.x > left + edge && p.x < right - edge && p.y > back + edge && p.y < front - edge
        }

        /// The ways out: beside the float where boats lie, or past an end without a ramp.
        func exits(from place: Point) -> [Point] {
            let p = seen(place)
            var out = float.sides.map { Point(x: $0 > 0 ? right : left, y: p.y) }
            out.append(Point(x: p.x, y: front))
            if !float.end { out.append(Point(x: p.x, y: back)) }
            return out.map(unseen)
        }

        /// The corners a boat goes around.
        var corners: [Point] {
            let face = float.sides.contains(1) ? right : left
            let ends = [Point(x: left, y: front), Point(x: right, y: front)]
            let open = float.end ? ends : [Point(x: face, y: back), Point(x: face, y: front)]
            return open.map(unseen)
        }

        /// Whether the straight line between two places goes through.
        func crosses(_ from: Point, _ to: Point) -> Bool {
            let a = seen(from), b = seen(to)
            var enter = 0.0, leave = 1.0
            for (start, end, low, high) in [(a.x, b.x, left + edge, right - edge), (a.y, b.y, back + edge, front - edge)] {
                if abs(end - start) < 1e-12 {
                    if start <= low || start >= high { return false }
                    continue
                }
                let t = (low - start) / (end - start), u = (high - start) / (end - start)
                enter = max(enter, min(t, u))
                leave = min(leave, max(t, u))
            }
            return leave > enter
        }
    }

    /// How far behind a float its ramp is in the way, in millimetres.
    private static let ramp = 1.0
    /// The furthest a float moves a boat aside in one frame of a glide: further would look like a jump.
    private static let nudge = 0.5
    private static let edge = 1e-6

    /// Where a boat with no berth is drawn: its reported place, or the nearest that is clear of the floats and their ramps.
    static func clear(
        lat: Double, lon: Double, bearing: Double, hull: BayBerths.Hull, of floats: [BayBerths.Float]
    ) -> (lat: Double, lon: Double) {
        outside(Point(lat: lat, lon: lon), floats.map { Zone($0, bearing: bearing, hull: hull) }).place
    }

    /// Where a boat is drawn part of the way from one place to another, pointing along `bearing` by then: on the
    /// straight line, or around the open end of a float that is in the way. A float that holds either place moves
    /// nothing: its neighbor's berth can be that close.
    static func pilot(
        from: BayScene.Fix, to: BayScene.Fix, fraction: Double, bearing: Double, hull: BayBerths.Hull, among floats: [BayBerths.Float]
    ) -> (lat: Double, lon: Double) {
        let start = Point(lat: from.lat, lon: from.lon), end = Point(lat: to.lat, lon: to.lon)
        let reach = start.apart(end) + 6
        var path = [start, end]
        var open: [BayBerths.Float] = []
        for float in floats where Point(lat: float.lat, lon: float.lon).apart(start) < reach {
            let a = Zone(float, bearing: from.bearing, hull: hull), b = Zone(float, bearing: to.bearing, hull: hull)
            if a.holds(start) || b.holds(end) { continue }
            open.append(float)
            // The boat turns on the way: what is in the way at both bearings, and the corners clear of it at either.
            path = around(a.with(b), corners: a.with(b, wide: true).corners, path)
        }
        let at = along(path, fraction)
        let aside = outside(at, open.map { Zone($0, bearing: bearing, hull: hull) })
        return (aside.apart(at) < nudge ? aside : at).place
    }

    /// The path, with each leg through the zone taken around its corners instead.
    private static func around(_ zone: Zone, corners: [Point], _ path: [Point]) -> [Point] {
        var out: [Point] = []
        for (p, next) in zip(path, path.dropFirst()) {
            var leg = [p, next]
            if zone.crosses(p, next) {
                let ways = [[corners[0]], [corners[1]], corners, corners.reversed()]
                    .map { [p] + $0 + [next] }
                    .filter { way in !zip(way, way.dropFirst()).contains { zone.crosses($0, $1) } }
                leg = ways.min { total($0) < total($1) } ?? leg
            }
            out += leg.dropLast()
        }
        return out + path.suffix(1)
    }

    private static func total(_ path: [Point]) -> Double {
        zip(path, path.dropFirst()).reduce(0) { $0 + $1.0.apart($1.1) }
    }

    private static func along(_ path: [Point], _ fraction: Double) -> Point {
        var left = total(path) * min(1, max(0, fraction))
        for (p, q) in zip(path, path.dropFirst()) {
            let step = p.apart(q)
            if left < step { return Point(x: p.x + (q.x - p.x) * left / step, y: p.y + (q.y - p.y) * left / step) }
            left -= step
        }
        return path[path.count - 1]
    }

    /// The nearest place outside every zone.
    private static func outside(_ place: Point, _ zones: [Zone]) -> Point {
        var edge = [place]
        for _ in 0..<4 {
            let free = edge.filter { p in !zones.contains { $0.holds(p) } }
            if let nearest = free.min(by: { $0.apart(place) < $1.apart(place) }) { return nearest }
            edge = edge.flatMap { p in zones.first { $0.holds(p) }?.exits(from: p) ?? [] }
        }
        return place
    }
}
