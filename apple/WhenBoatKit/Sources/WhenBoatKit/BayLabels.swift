import Foundation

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

extension BayScene {
    public static let labelHeight = 20.0
    private static let boatLabelHeight = 22.0

    /// The names that fit, the important ones first. `measure` gives a name's width in points,
    /// `events` the words for the event-day landings, `controls` the areas to keep clear.
    public func labels(events: [String: String], controls: [BayRect], measure: (String) -> Double) -> [BayLabel] {
        let selected = boats.first { $0.id == picked }
        let circles = instances().map { i -> (x: Double, y: Double, radius: Double) in
            let p = camera.project(i.position)
            return (p.x, p.y, max(10, i.scale * (i.model == BayPack.ring ? 0.028 : 0.5) * camera.scale))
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
        let r = ring.scale * 0.028 * camera.scale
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
