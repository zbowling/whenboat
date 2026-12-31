import Foundation

// Where the 3D Live boats map writes the names of the docks, places and boats, so none
// overlap (docs/design/studies/bay/README.md).

/// A rectangle on the screen, in points.
public struct BayRect: Sendable, Equatable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }

    public var maxX: Double { x + width }
    public var maxY: Double { y + height }

    func overlaps(_ o: Self) -> Bool { x < o.maxX && maxX > o.x && y < o.maxY && maxY > o.y }
}

/// A name on the tabletop Bay, placed clear of the boats, the controls and the other names.
public struct BayLabel: Sendable, Equatable {
    public enum Kind: Sendable { case place, stop, event, boat }

    public var text: String
    public var kind: Kind
    public var rect: BayRect
    /// The line from the place to its name (x, y at each end); nil for a boat's.
    public var line: [Double]?
}

/// Points to a boat too small to make out, by name, or to several at one dock that would share a spot, by their number.
public struct BayCallout: Sendable, Equatable {
    public var text: String
    /// Nil where there is no room for the words.
    public var rect: BayRect?
    /// The boat's place, and where the line to it leaves the words.
    public var x: Double
    public var y: Double
    public var from: [Double]
    /// The boat is too small to see: a dot marks it.
    public var dot: Bool
    public var boats: [String]
}

extension BayScene {
    /// A boat drawn shorter than this, in points, has a callout.
    private static let calloutUnder = 30.0
    public static let calloutHeight = 18.0

    /// Boats that share a callout: one, or several in berths at one dock.
    private struct Group {
        var x: Double
        var y: Double
        var at: String?
        var berthed: Bool
        var dot: Bool
        var boats: [Vessel]
    }

    /// The callouts that fit around the `labels`. `measure` gives their words' width in points.
    public func callouts(around labels: [BayLabel], controls: [BayRect], measure: (String) -> Double) -> [BayCallout] {
        let cover = camera.cover ?? camera.footer
        let right = camera.width - camera.trailing
        var avoid =
            controls + labels.map { BayRect(x: $0.rect.x - 4, y: $0.rect.y - 4, width: $0.rect.width + 8, height: $0.rect.height + 8) }
        var groups: [Group] = []
        for boat in boats {
            let (p, length) = drawn(boat)
            let radius = max(10, length / 2)
            avoid.append(BayRect(x: p.x - radius, y: p.y - radius, width: 2 * radius, height: 2 * radius))
            guard boat.id != picked, length <= Self.calloutUnder, p.x >= camera.sidebar, p.x <= right, p.y >= camera.header,
                p.y <= camera.height - cover
            else { continue }
            let at = dock(of: boat)
            if at != nil, let i = groups.firstIndex(where: { $0.at == at && hypot($0.x - p.x, $0.y - p.y) < 26 }) {
                groups[i].boats.append(boat)
            } else {
                groups.append(Group(x: p.x, y: p.y, at: at, berthed: at != nil, dot: length < 9, boats: [boat]))
            }
        }
        // Boats under way first: the ones at docks stay put.
        return (groups.filter { !$0.berthed } + groups.filter(\.berthed)).map { g in
            let text = g.boats.count > 1 ? String(g.boats.count) : g.boats[0].name
            let width = measure(text) + 27
            let rect = Self.spots(x: g.x, y: g.y, width: width)
                .first { r in
                    r.x > camera.sidebar + 4 && r.maxX < right - 4 && r.y > camera.header + 4 && r.maxY < camera.height - cover - 27
                        && !avoid.contains(where: r.overlaps)
                }
            if let rect { avoid.append(BayRect(x: rect.x - 3, y: rect.y - 3, width: width + 6, height: rect.height + 6)) }
            var from = [g.x, g.y]
            if let rect { from = [max(rect.x + 9, min(g.x, rect.maxX - 9)), max(rect.y + 4, min(g.y, rect.maxY - 4))] }
            return BayCallout(text: text, rect: rect, x: g.x, y: g.y, from: from, dot: g.dot, boats: g.boats.map(\.id))
        }
    }

    /// Where a callout may go around its boat, nearest first.
    private static func spots(x: Double, y: Double, width: Double) -> [BayRect] {
        let height = calloutHeight
        var out: [BayRect] = []
        for d in [14.0, 30, 50, 74] {
            let (up, side) = (y - d - height, y - d - height / 2)
            out.append(BayRect(x: x - width / 2, y: up, width: width, height: height))
            out.append(BayRect(x: x + d * 0.7, y: side, width: width, height: height))
            out.append(BayRect(x: x - d * 0.7 - width, y: side, width: width, height: height))
            out.append(BayRect(x: x - width / 2, y: y + d, width: width, height: height))
            out.append(BayRect(x: x + d, y: y - height / 2, width: width, height: height))
            out.append(BayRect(x: x - d - width, y: y - height / 2, width: width, height: height))
        }
        return out
    }

    public static let labelHeight = 20.0
    private static let boatLabelHeight = 22.0

    /// The names that fit, the important ones first. `measure` gives a name's width in points,
    /// `events` the words for the event-day landings, `controls` the areas to keep clear.
    public func labels(events: [String: String], controls: [BayRect], measure: (String) -> Double) -> [BayLabel] {
        let selected = boats.first { $0.id == picked }
        let circles = instances().map { i -> (x: Double, y: Double, radius: Double) in
            let p = camera.project(i.position)
            return (p.x, p.y, max(10, i.scale * (i.model == BayPack.ring ? 0.028 : 0.5) * camera.scale(at: i.position)))
        }
        var avoid =
            controls + circles.map { BayRect(x: $0.x - $0.radius, y: $0.y - $0.radius, width: 2 * $0.radius, height: 2 * $0.radius) }
        if camera.sidebar > 0 { avoid.append(BayRect(x: 0, y: 0, width: camera.sidebar + 5, height: camera.height)) }
        if camera.header > 0 { avoid.append(BayRect(x: 0, y: 0, width: camera.width, height: camera.header)) }
        let right = camera.width - camera.trailing
        let cover = camera.cover ?? camera.footer
        if camera.trailing > 0 { avoid.append(BayRect(x: right, y: 0, width: camera.trailing, height: camera.height)) }
        if cover > 0 { avoid.append(BayRect(x: 0, y: camera.height - cover, width: camera.width, height: cover)) }
        var out: [BayLabel] = []
        var name: BayLabel?
        if let selected, let n = boatLabel(selected, avoid, measure) {
            name = n
            avoid.append(BayRect(x: n.rect.x - 4, y: n.rect.y - 4, width: n.rect.width + 8, height: n.rect.height + 8))
        }
        let trip = selected?.trip
        let stops = [selected?.at, trip?.to, trip?.from, trip?.nextStop].compactMap { $0 }
        for place in places(stops, events) {
            let p = camera.project(BayPoint(lat: place.lat, lon: place.lon, height: 0.0008))
            guard p.x >= camera.sidebar, p.x <= right, p.y >= 0, p.y <= camera.height - cover else { continue }
            let width = measure(place.text) + 14
            guard let rect = spot(place, p, width, avoid) else { continue }
            avoid.append(BayRect(x: rect.x - 4, y: rect.y - 4, width: width + 8, height: rect.height + 8))
            // The line starts at the edge of a boat that covers its place.
            let end = (x: max(rect.x + 8, min(p.x, rect.maxX - 8)), y: rect.y + rect.height / 2)
            let length = max(1, hypot(end.x - p.x, end.y - p.y))
            let (ux, uy) = ((end.x - p.x) / length, (end.y - p.y) / length)
            let start = min(length, circles.map { Self.exit(p, ux, uy, x: $0.x, y: $0.y, radius: $0.radius + 3) }.max() ?? 0)
            out.append(
                BayLabel(
                    text: place.text, kind: stops.contains(place.id) ? .stop : place.event ? .event : .place, rect: rect,
                    line: [p.x + ux * start, p.y + uy * start, end.x, end.y]))
        }
        return out + [name].compactMap { $0 }
    }

    /// How far a line from `p` towards (ux, uy) runs before it leaves a circle; 0 from outside it.
    private static func exit(_ p: (x: Double, y: Double), _ ux: Double, _ uy: Double, x: Double, y: Double, radius: Double) -> Double {
        let (dx, dy) = (p.x - x, p.y - y)
        let inside = radius * radius - dx * dx - dy * dy
        guard inside > 0 else { return 0 }
        let along = dx * ux + dy * uy
        return (along * along + inside).squareRoot() - along
    }

    private struct Place {
        var id: String
        var text: String
        var lat: Double
        var lon: Double
        var event: Bool
    }

    /// The places named at this zoom, most important first: the picked boat's stops, then the rest.
    private func places(_ stops: [String], _ events: [String: String]) -> [Place] {
        var all = terminals.map { Place(id: $0.id, text: $0.shortName, lat: $0.lat, lon: $0.lon, event: false) }
        if camera.zoom >= 9 {
            // A landing that the feed reports is a terminal, not an event dock.
            all += (pack?.places ?? []).compactMap { dock in
                guard !all.contains(where: { $0.id == dock.id }) else { return nil }
                return Place(id: dock.id, text: events[dock.id] ?? dock.name, lat: dock.lat, lon: dock.lon, event: true)
            }
        }
        let order = camera.zoom > 1.7 || home != .bay ? stops + all.map(\.id) : ["sf-ferry-building", "vallejo", "oakland", "richmond"]
        var seen: Set<String> = []
        return order.filter { seen.insert($0).inserted }.compactMap { id in all.first { $0.id == id } }
    }

    /// Where a place's name fits, nearest first on its own side of the water.
    private func spot(_ place: Place, _ p: (x: Double, y: Double), _ width: Double, _ avoid: [BayRect]) -> BayRect? {
        // Alameda's and Oakland's names stay on opposite banks as the table turns.
        let south = ["alameda-bohol-circle", "main-street-alameda"].contains(place.id)
        let north = ["oakland", "jack-london-water-shuttle"].contains(place.id)
        let above = south || north ? north == (cos(camera.turn) >= 0) : place.id != "south-san-francisco"
        let left = (place.lon < -122.35 && !place.event) || place.id == "oakland"
        let across = [left ? -width - 12 : 12, -width / 2, left ? 12 : -width - 12]
        let near = [16.0, 40, 68, 96, 124].map { above ? -$0 - Self.labelHeight : $0 }
        for dy in near + near.map({ -$0 - Self.labelHeight }) {
            for dx in across {
                let r = BayRect(x: p.x + dx, y: p.y + dy, width: width, height: Self.labelHeight)
                if r.x > 4, r.maxX < camera.width - 4, r.y > 4, r.maxY < camera.height - (camera.cover ?? camera.footer) - 27,
                    !avoid.contains(where: r.overlaps)
                {
                    return r
                }
            }
        }
        return nil
    }

    /// The picked boat's name beside its ring.
    private func boatLabel(_ boat: Vessel, _ avoid: [BayRect], _ measure: (String) -> Double) -> BayLabel? {
        guard let ring = instances().first(where: { $0.model == "selection" }) else { return nil }
        let p = camera.project(ring.position)
        let r = ring.scale * 0.028 * camera.scale(at: ring.position)
        let width = measure(boat.name) + 18
        let spots = [
            (p.x - width / 2, p.y - r - 30), (p.x + r + 6, p.y - 11), (p.x - width / 2, p.y + r + 6), (p.x - r - width - 6, p.y - 11),
        ]
        return spots.map { BayRect(x: $0.0, y: $0.1, width: width, height: Self.boatLabelHeight) }
            .first { s in
                s.x > 0 && s.maxX < camera.width && s.y > 0 && s.maxY < camera.height && !avoid.contains(where: s.overlaps)
            }
            .map { BayLabel(text: boat.name, kind: .boat, rect: $0, line: nil) }
    }
}
