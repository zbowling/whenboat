import Foundation

// The terminal picker's sheet: the list's sections, a row's second line, what
// the map opens on, and which dots and names fit on it
// (docs/flows/terminal-picker.md). Pinned by picker/cases.json.

/// A section of the picker's list.
public enum PickerArea: String, Sendable, CaseIterable {
    case near, sf, east, marin, north, more

    /// The area's terminals; `near` and `more` have no list of their own.
    public var terminals: [String] {
        switch self {
        case .near, .more: []
        case .sf: ["sf-ferry-building", "treasure-island", "south-san-francisco", "pier-41", "pier-48"]
        case .east:
            [
                "alameda-seaplane", "main-street-alameda", "harbor-bay", "alameda-bohol-circle", "oakland",
                "jack-london-water-shuttle",
            ]
        case .marin: ["sausalito", "tiburon", "tiburon-21-main", "angel-island", "larkspur"]
        case .north: ["richmond", "vallejo", "mare-island"]
        }
    }

    /// The section's heading; `near` is the apps' own `Near you`.
    public func title(_ lang: String) -> String? {
        self == .near ? nil : L10n.tr(lang, "picker.area.\(rawValue)")
    }
}

public struct PickerSection: Equatable, Identifiable, Sendable {
    public var area: PickerArea
    public var ids: [String]
    public var id: PickerArea { area }

    public init(_ area: PickerArea, _ ids: [String]) {
        self.area = area
        self.ids = ids
    }
}

public enum TerminalPicker {
    /// A row names this many destinations; more are counted.
    public static let namesAtMost = 4
    /// Dots closer than this, in points, join into one.
    public static let apart = 24.0

    /// The list: the near terminals in their own order, then each area's, every terminal once.
    /// Flow: docs/flows/terminal-picker.md#list-the-terminals
    public static func sections(_ ids: [String], near: [String]) -> [PickerSection] {
        let close = near.filter(ids.contains)
        let rest = ids.filter { !close.contains($0) }
        let known = PickerArea.allCases.flatMap(\.terminals)
        return PickerArea.allCases.map { area in
            switch area {
            case .near: PickerSection(area, close)
            case .more: PickerSection(area, rest.filter { !known.contains($0) })
            default: PickerSection(area, rest.filter(area.terminals.contains))
            }
        }.filter { !$0.ids.isEmpty }
    }

    /// `Ferries to Oakland and Vallejo`, `Ferries to 12 terminals`, or nothing.
    /// Flow: docs/flows/terminal-picker.md#say-where-the-ferries-go
    public static func goes(_ lang: String, _ names: [String]) -> String {
        if names.isEmpty { return "" }
        if names.count > namesAtMost { return L10n.tr(lang, "picker.goesMany", ["n": String(names.count)]) }
        return L10n.tr(lang, "picker.goes", ["names": L10n.listOf(lang, names)])
    }

    /// The terminals the map opens on.
    /// Flow: docs/flows/terminal-picker.md#open-the-map
    public static func opening(near: [String], from: String?, destinations: [String], all: [String]) -> [String] {
        if let from { return destinations.isEmpty ? all : [from] + destinations }
        return near.isEmpty ? all : near
    }

    public struct Point: Equatable, Sendable {
        public var id: String
        public var x: Double
        public var y: Double

        public init(_ id: String, x: Double, y: Double) {
            self.id = id
            self.x = x
            self.y = y
        }
    }

    public struct Group: Equatable, Identifiable, Sendable {
        public var ids: [String]
        public var x: Double
        public var y: Double
        public var id: String { ids.joined(separator: "|") }

        public init(ids: [String], x: Double, y: Double) {
            self.ids = ids
            self.x = x
            self.y = y
        }
    }

    /// The dots on the map: points too close to tap apart join into one.
    /// Flow: docs/flows/terminal-picker.md#join-dots-that-are-too-close
    public static func groups(_ points: [Point], apart: Double = Self.apart) -> [Group] {
        var groups = points.map { Group(ids: [$0.id], x: $0.x, y: $0.y) }
        var i = 0
        while i < groups.count {
            let a = groups[i]
            guard let j = groups.indices.first(where: { $0 > i && hypot(groups[$0].x - a.x, groups[$0].y - a.y) < apart }) else {
                i += 1
                continue
            }
            let b = groups.remove(at: j)
            let (n, m) = (Double(a.ids.count), Double(b.ids.count))
            groups[i] = Group(ids: a.ids + b.ids, x: (a.x * n + b.x * m) / (n + m), y: (a.y * n + b.y * m) / (n + m))
            i = 0  // The joined dot has moved, so look at every pair again.
        }
        return groups
    }

    public enum Side: String, Sendable { case below, right, left, above }

    /// A dot and the size of its name.
    public struct Mark: Equatable, Sendable {
        public var x: Double
        public var y: Double
        public var w: Double
        public var h: Double

        public init(x: Double, y: Double, w: Double, h: Double) {
            self.x = x
            self.y = y
            self.w = w
            self.h = h
        }
    }

    /// The dot's radius, the gap to its name, and the map's size.
    public struct Canvas: Equatable, Sendable {
        public var dot: Double
        public var gap: Double
        public var width: Double
        public var height: Double

        public init(dot: Double, gap: Double, width: Double, height: Double) {
            self.dot = dot
            self.gap = gap
            self.width = width
            self.height = height
        }
    }

    private struct Box {
        var left: Double
        var top: Double
        var right: Double
        var bottom: Double

        func overlaps(_ o: Self) -> Bool { left < o.right && o.left < right && top < o.bottom && o.top < bottom }
    }

    /// Where each name goes beside its dot, or nil when it has no room.
    /// Flow: docs/flows/terminal-picker.md#name-the-dots
    public static func labels(_ marks: [Mark], on canvas: Canvas) -> [Side?] {
        let off = canvas.dot + canvas.gap
        var taken = marks.map { Box(left: $0.x - canvas.dot, top: $0.y - canvas.dot, right: $0.x + canvas.dot, bottom: $0.y + canvas.dot) }
        return marks.map { m in
            let (w, h) = (m.w / 2, m.h / 2)
            let sides: [(Side, Box)] = [
                (.below, Box(left: m.x - w, top: m.y + off, right: m.x + w, bottom: m.y + off + m.h)),
                (.right, Box(left: m.x + off, top: m.y - h, right: m.x + off + m.w, bottom: m.y + h)),
                (.left, Box(left: m.x - off - m.w, top: m.y - h, right: m.x - off, bottom: m.y + h)),
                (.above, Box(left: m.x - w, top: m.y - off - m.h, right: m.x + w, bottom: m.y - off)),
            ]
            let fit = sides.first { _, b in
                b.left >= 0 && b.top >= 0 && b.right <= canvas.width && b.bottom <= canvas.height
                    && !taken.contains(where: b.overlaps)
            }
            guard let fit else { return nil }
            taken.append(fit.1)
            return fit.0
        }
    }
}
