import Foundation

// Both ends of the trip (docs/design/arrive-by.md): the places a rider saved,
// where they leave from, where they go after the ferry and the time they need
// to be there. In the device file (`TripDevice.ends`): out of backups, erased
// by Reset. Only a pin's point is asked about (`PlaceRouter.swift`).
// `ClockState+Ends.swift` answers with them.

/// A point the rider picked on the map. Redacted when printed.
public struct SavedPlace: Codable, Hashable, Identifiable, Sendable, LocationRedacted {
    public static let redactedName = "SavedPlace"
    public var id: String
    /// Empty: `Pinned spot`.
    public var name: String
    public var latE6: Int
    public var lonE6: Int
    /// Set on a map that said the pin is sent to work out the time. Without it the point never leaves this device.
    public var asks: Bool
    /// The router's answers, by `PlaceRoutes.key`.
    public var routes: [String: PlaceRoutes]

    public init(
        id: String = UUID().uuidString, name: String, latE6: Int, lonE6: Int, asks: Bool = false, routes: [String: PlaceRoutes] = [:]
    ) {
        self.id = id
        self.name = Self.kept(name)
        self.latE6 = latE6
        self.lonE6 = lonE6
        self.asks = asks
        self.routes = routes
    }

    /// A place from before pins were asked about has neither.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        latE6 = try c.decode(Int.self, forKey: .latE6)
        lonE6 = try c.decode(Int.self, forKey: .lonE6)
        asks = (try? c.decodeIfPresent(Bool.self, forKey: .asks)) ?? false
        routes = (try? c.decodeIfPresent([String: PlaceRoutes].self, forKey: .routes)) ?? [:]
    }

    /// What is still to be asked: nothing where the router has answered, or
    /// for a place the rider set without being told it is sent.
    /// Flow: docs/flows/arrive-by.md#ask-the-router
    public func question(_ terminal: String, _ leg: PlaceLeg) -> RouteQuestion? {
        guard asks, routes[PlaceRoutes.key(leg, terminal)] == nil else { return nil }
        return RouteQuestion(latE6: latE6, lonE6: lonE6, terminal: terminal, leg: leg)
    }

    /// The longest name kept: it has to fit the headline.
    public static let nameLength = 24

    /// One line, trimmed, with one space between words. No character is cut in half.
    private static func kept(_ name: String) -> String {
        let words = name.unicodeScalars.split { $0.properties.isWhitespace || $0.properties.generalCategory == .control }
        return words.map { String($0) }.joined(separator: " ").prefix(nameLength).trimmingCharacters(in: .whitespaces)
    }

    /// `Home`, or `Pinned spot`.
    public func label(_ lang: String) -> String { name.isEmpty ? L10n.tr(lang, "ends.pinned") : name }
}

/// A saved place at one end of the trip: how the rider gets between it and the ferry.
public struct PlaceChoice: Codable, Hashable, Sendable {
    public var place: String
    /// `other`: the rider's own minutes.
    public var mode: GettingThere
    /// The rider's own minutes, used with `other` and where the table has none.
    public var minutes: Int?

    public init(place: String, mode: GettingThere, minutes: Int? = nil) {
        self.place = place; self.mode = mode; self.minutes = minutes
    }
}

/// What the rider chose above a FROM terminal. No choice is `Where you are now`, or their typed time.
public enum FromChoice: Codable, Hashable, Sendable {
    /// The ×: no place and no time, until they choose again.
    case none
    case place(PlaceChoice)
}

/// What the rider chose below a TO terminal.
public enum ToChoice: Codable, Hashable, Sendable {
    case place(PlaceChoice)
    case minutes(Int)
    case usual
    case terminal
}

/// The time to be there by, going `to`. `from`, where they left from when they set it, may change.
public struct ArriveTime: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "ArriveTime"
    public var at: Date
    public var setAt: Date
    public var from: String
    public var to: String

    public init(at: Date, setAt: Date, from: String, to: String) {
        self.at = at; self.setAt = setAt; self.from = from; self.to = to
    }
}

/// Everything stored for both ends.
public struct TripEnds: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripEnds"
    public static let maxPlaces = 12
    /// The minutes offered beside the modes.
    public static let minuteChoices = [5, 10, 15, 20, 30, 45, 60, 90]

    public private(set) var places: [SavedPlace]
    /// Per FROM terminal.
    public private(set) var from: [String: FromChoice]
    /// Per TO terminal.
    public private(set) var to: [String: ToChoice]
    /// The rider's own minutes by place and terminal, kept while another choice is used.
    private var minutes: [String: Int]
    public var time: ArriveTime?

    public init() {
        places = []
        from = [:]
        to = [:]
        minutes = [:]
    }

    enum CodingKeys: String, CodingKey { case places, from, to, minutes, time }

    /// Tolerant: a file from before this existed, or a damaged part, reads as nothing set.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        places = (try? c.decodeIfPresent([SavedPlace].self, forKey: .places)) ?? []
        from = (try? c.decodeIfPresent([String: FromChoice].self, forKey: .from)) ?? [:]
        to = (try? c.decodeIfPresent([String: ToChoice].self, forKey: .to)) ?? [:]
        minutes = (try? c.decodeIfPresent([String: Int].self, forKey: .minutes)) ?? [:]
        time = try? c.decodeIfPresent(ArriveTime.self, forKey: .time)
    }

    // MARK: Places

    public var isFull: Bool { places.count >= Self.maxPlaces }

    public func place(_ id: String) -> SavedPlace? { places.first { $0.id == id } }

    /// A saved place somewhere else has the name: saving another one under it would move that place.
    public func hasElsewhere(_ name: String, latE6: Int, lonE6: Int) -> Bool {
        places.contains { $0.name == name && ($0.latE6 != latE6 || $0.lonE6 != lonE6) }
    }

    /// The place as stored, or nil when there are 12 already. One with the name
    /// of a saved place moves that place, at every terminal that uses it, and
    /// the rider's own minutes for the old spot go. No name is always another place.
    @discardableResult
    public mutating func add(_ place: SavedPlace) -> SavedPlace? {
        guard !place.name.isEmpty, let i = places.firstIndex(where: { $0.name == place.name }) else {
            guard !isFull else { return nil }
            places.append(place)
            return place
        }
        var moved = place
        moved.id = places[i].id
        places[i] = moved
        minutes = minutes.filter { !$0.key.hasPrefix("\(moved.id)|") }
        func without(_ c: PlaceChoice) -> PlaceChoice {
            c.place == moved.id ? PlaceChoice(place: c.place, mode: c.mode) : c
        }
        from = from.mapValues { if case .place(let c) = $0 { .place(without(c)) } else { $0 } }
        to = to.mapValues { if case .place(let c) = $0 { .place(without(c)) } else { $0 } }
        return moved
    }

    /// The place, and every choice and time of the rider's that used it.
    public mutating func remove(_ id: String) {
        places.removeAll { $0.id == id }
        from = from.filter { if case .place(let c) = $0.value { c.place != id } else { true } }
        to = to.filter { if case .place(let c) = $0.value { c.place != id } else { true } }
        minutes = minutes.filter { !$0.key.hasPrefix("\(id)|") }
    }

    /// Keeps the router's answer with every place it is about; one moved or removed meanwhile gets none.
    public mutating func keep(_ answer: PlaceRoutes, for q: RouteQuestion) {
        for i in places.indices where places[i].asks && places[i].latE6 == q.latE6 && places[i].lonE6 == q.lonE6 {
            places[i].routes[PlaceRoutes.key(q.leg, q.terminal)] = answer
        }
    }

    // MARK: Choices

    /// Nil forgets the choice: where the rider is now, or their typed time.
    public mutating func leave(from terminal: String, _ choice: FromChoice?) {
        from[terminal] = choice.map {
            guard case .place(let c) = $0 else { return $0 }
            return .place(remembering(c, terminal, .to))
        }
    }

    public mutating func go(after terminal: String, _ choice: ToChoice) {
        guard case .place(let c) = choice else { return to[terminal] = choice }
        to[terminal] = .place(remembering(c, terminal, .after))
    }

    /// The rider's own minutes for a place and terminal, last used or not.
    public func ownMinutes(_ place: String, _ terminal: String, _ leg: PlaceLeg) -> Int? { minutes[Self.key(place, terminal, leg)] }

    /// What a tap on `way` beside a place sets, or nil: `Custom time` changes
    /// nothing until the rider has picked its minutes.
    public func tapped(_ way: GettingThere, beside place: String, _ terminal: String, _ leg: PlaceLeg) -> PlaceChoice? {
        way == .other && ownMinutes(place, terminal, leg) == nil ? nil : PlaceChoice(place: place, mode: way)
    }

    /// The minutes offered under `Custom time`, with the rider's own when it is another.
    public static func minuteChoices(including own: Int?) -> [Int] { Set(minuteChoices + [own].compactMap(\.self)).sorted() }

    /// Whether the trip from `terminal` can start where the rider is: not from a saved place, nor after the ×.
    public func startsHere(_ terminal: String) -> Bool {
        switch from[terminal] {
        case nil: true
        case FromChoice.none?: false
        case .place(let c)?: place(c.place) == nil
        }
    }

    private static func key(_ place: String, _ terminal: String, _ leg: PlaceLeg) -> String { "\(place)|\(leg.rawValue)|\(terminal)" }

    private mutating func remembering(_ c: PlaceChoice, _ terminal: String, _ leg: PlaceLeg) -> PlaceChoice {
        let key = Self.key(c.place, terminal, leg)
        if let own = c.minutes { minutes[key] = own }
        return PlaceChoice(place: c.place, mode: c.mode, minutes: minutes[key])
    }

    /// Below TO: the rider's choice, else the place they leave from when this
    /// terminal is FROM, else their usual time, else the terminal. Their own
    /// minutes to the ferry say nothing about the way from it, so the place
    /// then starts on its likely way, unless they gave it minutes this way too.
    public func goingTo(_ terminal: String, table: PlaceTable, pace: String, usual: Int?) -> ToChoice {
        if let chosen = to[terminal] { return chosen }
        if case .place(let c)? = from[terminal] {
            let back = PlaceChoice(place: c.place, mode: c.mode, minutes: ownMinutes(c.place, terminal, .after))
            return .place(settled(back, terminal, .after, table: table, pace: pace))
        }
        return usual == nil ? .terminal : .usual
    }

    // MARK: The time

    /// The time set for going `to`, from any terminal, while it is still to come.
    public func time(to: String, now: Date) -> ArriveTime? {
        time.flatMap { $0.to == to && $0.at > now ? $0 : nil }
    }

    // MARK: Renamed terminals

    /// Every terminal id followed through the catalog's retirements. Where two
    /// ids are one terminal now, the entry stored under today's id counts,
    /// else the first old id in alphabetical order.
    public func following(_ catalog: TerminalCatalog?) -> Self {
        guard let catalog, !catalog.retired.isEmpty else { return self }
        func now(_ id: String) -> String { catalog.resolved(id) ?? id }
        func follow<T>(_ each: [String: T], _ renamed: (String) -> String) -> [String: T] {
            var out = each.filter { renamed($0.key) == $0.key }
            for (key, value) in each.sorted(by: { $0.key < $1.key }) where out[renamed(key)] == nil { out[renamed(key)] = value }
            return out
        }
        var s = self
        s.from = follow(from, now)
        s.to = follow(to, now)
        // The terminal is a key's last part.
        func last(_ key: String) -> String {
            var parts = key.components(separatedBy: "|")
            if let last = parts.popLast() { parts.append(now(last)) }
            return parts.joined(separator: "|")
        }
        s.minutes = follow(minutes, last)
        for i in s.places.indices { s.places[i].routes = follow(s.places[i].routes, last) }
        s.time = time.map { ArriveTime(at: $0.at, setAt: $0.setAt, from: now($0.from), to: now($0.to)) }
        return s
    }
}
