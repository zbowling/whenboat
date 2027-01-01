import Foundation

// The main screen's answer with both ends of the trip set
// (docs/design/arrive-by.md): the plan from a saved place, or none, and the
// boat for a time to be there by. Only the app's main screen asks; every
// other surface stays on the next boat.

/// Where the rider leaves from, as the row above FROM shows it.
public enum FromEnd: Hashable, Sendable {
    /// Nothing says how long they take: the blue text, and the untimed answer.
    case unset
    case here
    /// `12 min to the ferry`, `Set manually`.
    case own(Int)
    /// `Your usual time`: learned from their trips.
    case usual(Int)
    /// `minutes` is nil where the table has none and the rider picked none.
    case place(SavedPlace, mode: GettingThere, minutes: Int?)

    /// The headline names it, never `here`.
    public var isPlace: Bool { if case .place = self { true } else { false } }

    /// The rider leaves from where they are, so the ways the mode row offers are about this trip.
    public var countsFromHere: Bool { !isPlace && self != .unset }
}

/// Where the rider goes after the ferry, as the row below TO shows it.
public enum ToEnd: Hashable, Sendable {
    case terminal
    case own(Int)
    case usual(Int)
    case place(SavedPlace, mode: GettingThere, minutes: Int?)

    /// From the ferry; nil until the rider picks them.
    public var minutes: Int? {
        switch self {
        case .terminal: 0
        case .own(let m), .usual(let m): m
        case .place(_, _, let m): m
        }
    }
}

/// The travel table for a place's minutes at one terminal.
public struct PlaceTable: Sendable {
    public var table: TravelTable?
    /// The trip's boats use the gates the table counts to. The router answers for every operator's.
    public var covers: Bool

    public init(_ table: TravelTable?, covers: Bool = true) { self.table = table; self.covers = covers }
}

/// What working out an end needs besides the rider's choice.
public struct EndsInput: Sendable {
    public var table: PlaceTable
    public var pace: String
    /// Location is in use.
    public var locationOn: Bool
    /// The way of getting to FROM, as the mode row shows it.
    public var way: GettingThere
    /// The usual time to FROM, as the answer without ends uses it.
    public var usual: UsualTime

    public init(table: PlaceTable, pace: String, locationOn: Bool, way: GettingThere, usual: UsualTime) {
        self.table = table; self.pace = pace; self.locationOn = locationOn; self.way = way; self.usual = usual
    }
}

extension TripEnds {
    /// The minutes between a saved place and a terminal for the way chosen: the
    /// router's when it has answered, else the table's, else the rider's own.
    /// `mode` is `other` for their own.
    /// Flow: docs/flows/arrive-by.md#time-a-place
    public static func minutes(
        _ c: PlaceChoice, _ place: SavedPlace, terminal: String, leg: PlaceLeg, table: PlaceTable, pace: String
    ) -> (mode: GettingThere, minutes: Int?) {
        guard c.mode != .other, let mode = AccessMode(rawValue: c.mode.rawValue) else { return (.other, c.minutes) }
        let routed = Engine.routedMinutes(
            table: table.table, terminal: terminal, mode: mode, routed: place.routes[PlaceRoutes.key(leg, terminal)]?.paths(mode),
            leg: leg, pace: pace, parking: nil)
        if case .minutes(let m) = routed { return (c.mode, m) }
        let found = Engine.placeMinutes(
            table: table.covers ? table.table : nil, terminal: terminal, mode: mode, latE6: place.latE6, lonE6: place.lonE6, leg: leg,
            pace: pace, parking: nil)
        if case .minutes(let m) = found { return (c.mode, m) }
        return c.minutes.map { (.other, $0) } ?? (c.mode, nil)
    }

    /// The way a place starts on (`Engine.likelyWay`); `other` when no way has a time.
    public static func likelyMode(
        _ place: SavedPlace, terminal: String, leg: PlaceLeg, table: PlaceTable, pace: String
    ) -> GettingThere {
        func time(_ way: GettingThere) -> Int? {
            minutes(PlaceChoice(place: place.id, mode: way), place, terminal: terminal, leg: leg, table: table, pace: pace).minutes
        }
        let way = Engine.likelyWay(walk: time(.walk), bike: time(.bike), drive: time(.drive))
        return way.flatMap { GettingThere(rawValue: $0.rawValue) } ?? .other
    }

    /// `Custom time` with no minutes, as for a place that has moved: its likely way, or a walk when none has a time.
    func settled(_ c: PlaceChoice, _ terminal: String, _ leg: PlaceLeg, table: PlaceTable, pace: String) -> PlaceChoice {
        guard c.mode == .other, c.minutes == nil, let place = place(c.place) else { return c }
        let way = Self.likelyMode(place, terminal: terminal, leg: leg, table: table, pace: pace)
        return PlaceChoice(place: c.place, mode: way == .other ? .walk : way)
    }

    /// The longest of a place's minutes to `terminal`: every way the table has, the rider's own, and the `inUse` ones.
    public func slowest(from place: SavedPlace, inUse: Int?, terminal: String, table: PlaceTable, pace: String) -> Int? {
        let ways = [GettingThere.walk, .bike, .drive].map {
            Self.minutes(PlaceChoice(place: place.id, mode: $0), place, terminal: terminal, leg: .to, table: table, pace: pace).minutes
        }
        return (ways + [ownMinutes(place.id, terminal, .to), inUse]).compactMap { $0 }.max()
    }

    /// The row above FROM.
    public func fromEnd(_ terminal: String, _ input: EndsInput) -> FromEnd {
        switch from[terminal] {
        case FromChoice.none?: return .unset
        case .place(let c)?:
            // A place that was removed leaves no choice behind.
            guard let place = place(c.place) else { break }
            let found = Self.minutes(
                settled(c, terminal, .to, table: input.table, pace: input.pace), place, terminal: terminal, leg: .to, table: input.table,
                pace: input.pace)
            return .place(place, mode: found.mode, minutes: found.minutes)
        case nil: break
        }
        if input.locationOn, input.way != .other { return .here }
        switch input.usual.source {
        case .typed: return .own(input.usual.minutes)
        case .learned: return .usual(input.usual.minutes)
        // With location on, `Custom time` before a time is set counts the default.
        case .standard: return input.locationOn ? .own(input.usual.minutes) : .unset
        }
    }

    /// The row below TO. `usual`: the learned time to that terminal, when there is one.
    public func toEnd(_ terminal: String, table: PlaceTable, pace: String, usual: Int?) -> ToEnd {
        resolve(
            goingTo(terminal, table: table, pace: pace, usual: usual), terminal, table: table, pace: pace, usual: usual)
    }

    /// What to ask the router for the trip on screen: about the places in use at either end.
    /// Flow: docs/flows/arrive-by.md#ask-the-router
    public static func questions(_ from: FromEnd, _ fromId: String, _ to: ToEnd, _ toId: String) -> [RouteQuestion] {
        var out: [RouteQuestion?] = []
        if case .place(let place, _, _) = from { out.append(place.question(fromId, .to)) }
        if case .place(let place, _, _) = to { out.append(place.question(toId, .after)) }
        return out.compactMap { $0 }
    }

    /// One choice below TO, saved or still being made.
    public func resolve(_ choice: ToChoice, _ terminal: String, table: PlaceTable, pace: String, usual: Int?) -> ToEnd {
        switch choice {
        case .terminal: return .terminal
        case .minutes(let m): return .own(m)
        case .usual: return usual.map { .usual($0) } ?? .terminal
        case .place(let c):
            guard let place = place(c.place) else { return .terminal }
            let found = Self.minutes(
                settled(c, terminal, .after, table: table, pace: pace), place, terminal: terminal, leg: .after, table: table, pace: pace)
            return .place(place, mode: found.mode, minutes: found.minutes)
        }
    }
}

extension ClockState {
    /// The answer for a rider who leaves from `end`: from a saved place, its
    /// minutes and name; with nothing set, the untimed answer. Where they are
    /// now and their own time are this state as it is.
    public func leaving(_ end: FromEnd, pace: String, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Self {
        var minutes: Int?
        switch end {
        case .here, .own, .usual: return self
        case .unset: break
        case .place(_, _, let m): minutes = m
        }
        // The boat the rider would have been told about stays behind an answer with no time, for a reminder's minutes.
        guard minutes != nil || !plan.untimed else { return self }
        var s = self
        if let minutes, case .place(let place, let mode, _) = end {
            var plan = Plan(
                accessMinutes: minutes, marginMinutes: leavePlan.marginMinutes, placeLabel: place.name.isEmpty ? nil : place.name,
                trip: TripPlan(usual: UsualTime(minutes: minutes, source: .typed, mode: nil), pace: pace, line: mode == .drive))
            plan.line = leavePlan.line
            plan.origin = true
            s.plan = plan
            s.timedPlan = nil
        } else {
            s.plan = .untimed(to: plan.accessTo, line: leavePlan.line)
            // A reminder starts at the rider's usual minutes, with nothing from where they are now.
            var usual = leavePlan
            usual.trip = usual.trip.map { TripPlan(usual: $0.usual, pace: $0.pace, line: $0.line) }
            usual.tooFar = nil
            usual.unplaced = false
            s.timedPlan = usual
        }
        // Nothing from where they are now is about this start.
        s.here = nil
        s.journey = nil
        s.answer = Engine.answer(board: board, now: now, plan: s.plan, deviceTimeZone: deviceTimeZone, style: style, lang: lang)
        s.nextChange = min(nextChange, Engine.nextTextChange(s.answer, now: now))
        return s
    }

    /// The answer about the boat for a time, and the lines beside it.
    /// `picked`: a boat the rider tapped, which stays the answer.
    public func arriving(
        by arriveBy: ArriveBy, picked: String? = nil, now: Date, deviceTimeZone: String = TimeZone.current.identifier
    ) -> (state: Self, arrive: Arrive?) {
        let found = Engine.arriving(
            board: board, now: now, plan: plan, arriveBy: arriveBy, here: here, deviceTimeZone: deviceTimeZone, style: style, lang: lang,
            picked: picked)
        var s = self
        s.answer = found.answer
        s.nextChange = min(nextChange, Engine.nextTextChange(found.answer, now: now))
        if arriveBy.at > now { s.nextChange = min(s.nextChange, arriveBy.at) }
        return (s, found.arrive)
    }

    /// The footnote with the credit for the map a saved place's minutes come from: once, before the demo markers.
    public func creditingTheMap() -> Self {
        guard !answer.footnote.contains(where: { $0.kind == .attribution }) else { return self }
        var s = self
        let end = answer.footnote.firstIndex { $0.kind == .demo } ?? answer.footnote.endIndex
        s.answer.footnote.insert(Engine.attribution(lang), at: end)
        return s
    }

    /// The time to offer when one can't be met.
    public func instead(of arriveBy: ArriveBy, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Date? {
        Engine.useInstead(board: board, now: now, plan: plan, arriveBy: arriveBy, here: here, deviceTimeZone: deviceTimeZone)
    }

    /// The time a sheet starts at before one is set.
    public func firstTime(afterMinutes: Int, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Date {
        Engine.firstTime(board: board, now: now, plan: plan, afterMinutes: afterMinutes, here: here, deviceTimeZone: deviceTimeZone)
    }

    /// `at` while a boat makes it with these minutes after the ferry, else a new first time.
    public func firstTime(keeping at: Date, afterMinutes: Int, now: Date) -> Date {
        let by = ArriveBy(at: at, setAt: now, afterMinutes: afterMinutes)
        return arriving(by: by, now: now).arrive?.problem == nil ? at : firstTime(afterMinutes: afterMinutes, now: now)
    }

    /// The main rows with a time set: the day's boats from the one before the
    /// answer's, `limit` at most. A boat the engine gives no arrival keeps its
    /// words, without the timetable's arrival.
    /// Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
    public static func rows(_ all: [SailingRowData], _ arrive: Arrive, around answer: String?, limit: Int = 4) -> [SailingRowData] {
        let listed = Set(arrive.listed), known = Set(arrive.rows.map(\.sailingId))
        let table = all.filter { listed.contains($0.sailing.id) }
        let at = table.firstIndex { $0.sailing.id == answer } ?? 0
        return table.dropFirst(max(0, at - 1)).prefix(limit).map { row in
            guard !known.contains(row.sailing.id) else { return row }
            var row = row
            row.arrival = nil
            row.spokenArrival = nil
            row.cells.arrives = nil
            return row
        }
    }
}

extension Arrive {
    /// The panel as heard: why it can't be done, then the answer, then when it
    /// gets the rider there, unless the row under TO has said the soonest arrival.
    /// `soonest`: the panel comes before that row, so it says it too.
    public func spoken(around answer: String, lang: String, soonest: Bool = false) -> String {
        let before = [problem?.title, problem?.aboard, soonest ? problem?.soonest : nil]
        return L10n.sentences(
            lang, before.compactMap { $0?.spoken } + [answer] + [problem == nil ? there : nil, next].compactMap { $0?.spoken })
    }
}

/// The rows' words (`ends.*`), the engine's.
public enum EndsText {
    /// `14 min drive to the ferry`, `12 min walk from the ferry`.
    public static func minutes(_ n: Int, _ mode: GettingThere, _ leg: PlaceLeg, lang: String) -> String {
        L10n.tr(lang, "ends.\(leg.rawValue).\(mode.rawValue)", ["n": "\(n)"])
    }
}

extension EndsText {
    /// A line as VoiceOver hears it: `15 min to the ferry` with `15 minutes`,
    /// in the engine's words for a length, and `, ` for ` · `.
    public static func heard(_ text: String, lang: String) -> String {
        let shown = NSRegularExpression.escapedPattern(for: L10n.tr(lang, "arrive.min", ["n": "#"])).replacingOccurrences(
            of: "#", with: "(\\d+)")
        guard let length = try? NSRegularExpression(pattern: shown + "(?!\\p{L})") else { return L10n.said(lang, text) }
        var out = text
        let found = length.matches(in: text, range: NSRange(text.startIndex..., in: text))
        for m in found.reversed() {
            guard let all = Range(m.range, in: out), let n = Range(m.range(at: 1), in: out) else { continue }
            out.replaceSubrange(all, with: L10n.tr(lang, "arrive.spoken.min", ["n": String(out[n])]))
        }
        return L10n.said(lang, out)
    }

    /// `Work · 12 min walk from the ferry`, `Just the ferry terminal`.
    public static func going(_ end: ToEnd, lang: String) -> String {
        let parts: [String] =
            switch end {
            case .terminal: [L10n.tr(lang, "ends.terminal")]
            case .own(let n): [minutes(n, .other, .after, lang: lang), L10n.tr(lang, "ends.ownTime")]
            case .usual(let n): [L10n.tr(lang, "ends.usual"), minutes(n, .other, .after, lang: lang)]
            case .place(let place, let mode, let n):
                [place.label(lang), n.map { minutes($0, mode, .after, lang: lang) } ?? L10n.tr(lang, "ends.setMinutes")]
            }
        return parts.joined(separator: " · ")
    }
}
