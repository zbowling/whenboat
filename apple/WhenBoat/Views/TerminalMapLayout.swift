import CoreGraphics
import Foundation
import WhenBoatKit

// Where each dot and name goes on the terminal picker's map: which terminals
// share a dot, and what it is called (docs/flows/terminal-picker.md). Pure: the
// map says where a place is in points, and how wide a name is.

/// A terminal on the map.
struct TerminalDot: Equatable, Identifiable {
    var id: String
    var lat: Double
    var lon: Double
    var short: String
    /// A ferry goes there from FROM; always when FROM is being chosen.
    var reached = true
}

/// What the map draws.
struct TerminalMapContent: Equatable {
    /// The ones to name first come first.
    var dots: [TerminalDot] = []
    var selected: String?
    /// FROM, while TO is being chosen.
    var from: String?
    /// The pairs to draw a line for.
    var lines: [[String]] = []
}

/// One dot as drawn.
struct DrawnDot: Equatable, Identifiable {
    var ids: [String]
    var lat: Double
    var lon: Double
    /// It stands for places a closer look takes apart.
    var many: Bool
    /// A ferry goes there, or it is part of the trip.
    var open: Bool
    var name: String
    /// Where the name goes; nil when it has no room.
    var side: TerminalPicker.Side?

    var id: String { ids.joined(separator: "|") }
}

/// The map's size in points, where a place is on it, and how large a name is.
struct TerminalMapSpace {
    var width: Double
    var height: Double
    var at: (_ lat: Double, _ lon: Double) -> (x: Double, y: Double)
    var textWidth: (String) -> Double
    var textHeight: Double
    /// Under the button over the map, and the map's credit.
    var covered: [CGRect] = []

    func point(_ lat: Double, _ lon: Double) -> CGPoint {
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

struct TerminalMapLayout {
    /// Docks this close in degrees share one dot: no zoom takes them apart.
    private static let samePlace = 0.0005
    private static let dot = 10.0
    private static let gap = 3.0

    let lang: String
    let content: TerminalMapContent
    let space: TerminalMapSpace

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
    func drawn(rider: (lat: Double, lon: Double)?) -> [DrawnDot] {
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
