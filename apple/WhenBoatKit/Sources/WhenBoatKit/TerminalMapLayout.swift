import CoreGraphics
import Foundation

// Where each dot and name goes on the terminal picker's map: which terminals
// share a dot, and what it is called (docs/flows/terminal-picker.md). Pure: the
// map says where a place is in points, and how wide a name is. Pinned by
// picker/cases.json.

/// A terminal on the map.
public struct TerminalDot: Equatable, Identifiable, Sendable {
    public var id: String
    public var lat: Double
    public var lon: Double
    public var short: String
    /// A ferry goes there from FROM; always when FROM is being chosen.
    public var reached = true

    public init(id: String, lat: Double, lon: Double, short: String, reached: Bool = true) {
        self.id = id
        self.lat = lat
        self.lon = lon
        self.short = short
        self.reached = reached
    }
}

/// What the map draws.
public struct TerminalMapContent: Equatable, Sendable {
    /// The ones to name first come first.
    public var dots: [TerminalDot] = []
    public var selected: String?
    /// FROM, while TO is being chosen.
    public var from: String?
    /// The pairs to draw a line for.
    public var lines: [[String]] = []

    public init(dots: [TerminalDot] = [], selected: String? = nil, from: String? = nil, lines: [[String]] = []) {
        self.dots = dots
        self.selected = selected
        self.from = from
        self.lines = lines
    }
}

/// One dot as drawn.
public struct DrawnDot: Equatable, Identifiable, Sendable {
    public var ids: [String]
    public var lat: Double
    public var lon: Double
    /// It stands for places a closer look takes apart.
    public var many: Bool
    /// A ferry goes there, or it is part of the trip.
    public var open: Bool
    public var name: String
    /// Where the name goes; nil when it has no room.
    public var side: TerminalPicker.Side?

    public var id: String { ids.joined(separator: "|") }
}

/// The map's size in points, where a place is on it, and how large a name is.
public struct TerminalMapSpace {
    public var width: Double
    public var height: Double
    public var at: (_ lat: Double, _ lon: Double) -> (x: Double, y: Double)
    public var textWidth: (String) -> Double
    public var textHeight: Double
    /// Under the button over the map, and the map's credit.
    public var covered: [CGRect] = []

    public init(
        width: Double, height: Double, at: @escaping (_ lat: Double, _ lon: Double) -> (x: Double, y: Double),
        textWidth: @escaping (String) -> Double, textHeight: Double, covered: [CGRect] = []
    ) {
        self.width = width
        self.height = height
        self.at = at
        self.textWidth = textWidth
        self.textHeight = textHeight
        self.covered = covered
    }

    public func point(_ lat: Double, _ lon: Double) -> CGPoint {
        let p = at(lat, lon)
        return CGPoint(x: p.x, y: p.y)
    }

    /// The covered parts as marks with no names, which names keep off.
    func blocks(_ dot: Double) -> [TerminalPicker.Mark] {
        func middles(_ from: Double, _ to: Double) -> [Double] {
            Array(stride(from: from + dot, to: to - dot, by: 2 * dot)) + [to - dot]
        }
        return covered.flatMap { part in
            middles(part.minY, part.maxY).flatMap { y in
                middles(part.minX, part.maxX).map { .init(x: $0, y: y, w: 0, h: 0) }
            }
        }
    }
}

public struct TerminalMapLayout {
    /// Docks this close in degrees share one dot: no zoom takes them apart.
    private static let samePlace = 0.0005
    private static let dot = 10.0
    private static let gap = 3.0

    public let lang: String
    public let content: TerminalMapContent
    public let space: TerminalMapSpace

    public init(lang: String, content: TerminalMapContent, space: TerminalMapSpace) {
        self.lang = lang
        self.content = content
        self.space = space
    }

    private struct Joined {
        var group: TerminalPicker.Group
        var all: [TerminalDot]
        var leads: [TerminalDot]
        var open: Bool
        var name: String
        var many: Bool { leads.count > 1 }
    }

    /// Every dot, and its name where there is room. Names keep off the rider's dot too.
    /// Flow: docs/flows/terminal-picker.md#name-the-dots
    public func drawn(rider: (lat: Double, lon: Double)?) -> [DrawnDot] {
        let dots = joined()
        // The rider and the button come last, with no names of their own to place.
        let you = rider.map { space.at($0.lat, $0.lon) }.map { [TerminalPicker.Mark(x: $0.x, y: $0.y, w: 0, h: 0)] } ?? []
        let blocks = space.blocks(Self.dot)
        let canvas = TerminalPicker.Canvas(dot: Self.dot, gap: Self.gap, width: space.width, height: space.height)
        func sides(_ names: [String]) -> [TerminalPicker.Side?] {
            TerminalPicker.labels(
                zip(dots, names).map { .init(x: $0.group.x, y: $0.group.y, w: space.textWidth($1), h: space.textHeight) } + you + blocks,
                on: canvas)
        }
        let long = sides(dots.map(\.name))
        // A joined dot whose long name has no room goes by its first terminal's.
        let names = zip(dots, long).map { d, side in d.many && side == nil ? d.leads[0].short : d.name }
        let placed = names == dots.map(\.name) ? long : sides(names)
        return dots.indices.map { i in
            let d = dots[i]
            let n = Double(d.leads.count)
            return DrawnDot(
                ids: d.all.map(\.id), lat: d.leads.map(\.lat).reduce(0, +) / n, lon: d.leads.map(\.lon).reduce(0, +) / n,
                many: d.many, open: d.open, name: names[i], side: placed[i])
        }
    }

    private func joined() -> [Joined] {
        // One per place, before the distance on screen is looked at.
        var places: [[TerminalDot]] = []
        for d in content.dots {
            if let i = places.firstIndex(where: { max(abs($0[0].lat - d.lat), abs($0[0].lon - d.lon)) < Self.samePlace }) {
                places[i].append(d)
            } else {
                places.append([d])
            }
        }
        // A terminal no ferry goes to never joins one that can be picked, and gives way to it.
        let open = { (ds: [TerminalDot]) in ds.contains { $0.reached || $0.id == content.from || $0.id == content.selected } }
        let grouped = { (some: [[TerminalDot]]) in
            TerminalPicker.groups(
                some.map { ds in
                    let at = space.at(ds[0].lat, ds[0].lon)
                    return .init(ds[0].id, x: at.x, y: at.y)
                })
        }
        let picks = grouped(places.filter(open))
        let rest = grouped(places.filter { !open($0) }).filter { g in
            !picks.contains { hypot($0.x - g.x, $0.y - g.y) < TerminalPicker.apart }
        }
        return (picks + rest).map { g in
            let here = places.filter { g.ids.contains($0[0].id) }
            let leads = here.map { $0[0] }
            let all = here.flatMap(\.self)
            return Joined(group: g, all: all, leads: leads, open: open(all), name: name(leads))
        }
    }

    private func name(_ leads: [TerminalDot]) -> String {
        switch leads.count {
        case 1: leads[0].short
        case 2: L10n.listOf(lang, leads.map(\.short))
        default: (PickerArea.allCases.first { $0.terminals.contains(leads[0].id) } ?? .more).title(lang) ?? leads[0].short
        }
    }
}
