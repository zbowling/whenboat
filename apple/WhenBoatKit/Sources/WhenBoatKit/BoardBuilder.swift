import Foundation

// Offline board building: cached day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json.

public enum BoardBuilder {
    public static let realtimeFreshSeconds = 600

    /// A terminal as the catalog lists it. Without `operator` and `operators`
    /// it names no operator: the pair's operators are then unknown and the
    /// board is built without any of the several-operator rules
    /// (docs/domain/leave-time.md "Several operators").
    public struct PairTerminal: Codable, Hashable, Sendable {
        public var id: String
        public var name: String
        public var shortName: String
        public var `operator`: String?
        public var operators: [String]?
        public var destinations: [String]?

        public init(_ t: Terminal) {
            id = t.id; name = t.name; shortName = t.shortName; `operator` = t.operator; operators = t.operators
            destinations = t.destinations
        }
        public init(_ t: TerminalRef) { id = t.id; name = t.name; shortName = t.shortName }
        public var ref: TerminalRef { TerminalRef(id: id, name: name, shortName: shortName) }
        var served: [String]? { operators ?? `operator`.map { [$0] } }
    }

    /// The operators serving both terminals, in the `from` terminal's order;
    /// nil when the catalog names no operator for either.
    /// Flow: docs/flows/timetable-data.md#know-whose-boats-these-are
    public static func pairOperators(_ from: PairTerminal, _ to: PairTerminal) -> [String]? {
        guard let a = from.served, let b = to.served else { return nil }
        return a.filter(b.contains)
    }

    /// Whether the travel table's estimate may be used for the pair. The table
    /// holds one set of gates per terminal, the terminal's first operator's,
    /// so it applies only when that operator is the pair's only one: another
    /// operator's boats leave from other gates, and an estimate to the wrong
    /// gate could be too short. True when the catalog names no operator.
    public static func locationApplies(_ from: PairTerminal, _ to: PairTerminal) -> Bool {
        guard let pair = pairOperators(from, to), let first = from.operator ?? from.operators?.first else { return true }
        return pair.allSatisfy { $0 == first }
    }

    public struct Input: Sendable {
        public var region: String
        public var timeZone: String
        public var from: PairTerminal
        public var to: PairTerminal
        public var feedCoverage: Coverage?
        /// The manifest's `schedule.operators`, when it lists them.
        public var operators: [ScheduleOperator]?
        public var cached: Coverage?
        public var days: [String: DayFile]
        public var windowStart: String
        public var windowDays: Int
        public var realtime: RealtimeDoc?
        public var now: Date

        public init(
            region: String, timeZone: String, from: PairTerminal, to: PairTerminal, feedCoverage: Coverage?,
            operators: [ScheduleOperator]? = nil, cached: Coverage?,
            days: [String: DayFile], windowStart: String, windowDays: Int, realtime: RealtimeDoc?, now: Date
        ) {
            self.region = region; self.timeZone = timeZone; self.from = from; self.to = to; self.feedCoverage = feedCoverage
            self.operators = operators
            self.cached = cached; self.days = days; self.windowStart = windowStart; self.windowDays = windowDays
            self.realtime = realtime; self.now = now
        }

        /// Plain terminal references: no operator is named, so the pair's operators are unknown.
        public init(
            region: String, timeZone: String, from: TerminalRef, to: TerminalRef, feedCoverage: Coverage?, cached: Coverage?,
            days: [String: DayFile], windowStart: String, windowDays: Int, realtime: RealtimeDoc?, now: Date
        ) {
            self.init(
                region: region, timeZone: timeZone, from: PairTerminal(from), to: PairTerminal(to), feedCoverage: feedCoverage,
                cached: cached, days: days, windowStart: windowStart, windowDays: windowDays, realtime: realtime, now: now)
        }
    }

    /// Feed coverage ∩ cached range ∩ every pair operator's own range (an
    /// operator the manifest's list doesn't name covers nothing). An empty
    /// intersection is left as it falls: `end` is still the day after the
    /// last covered one.
    /// Flow: docs/flows/timetable-data.md#know-whose-boats-these-are
    static func pairCoverage(_ input: Input, pair: [String]?) -> Coverage? {
        guard let f = input.feedCoverage, let c = input.cached else { return nil }
        var coverage = Coverage(start: max(f.start, c.start), end: min(f.end, c.end))
        guard let pair, let ranges = input.operators else { return coverage }
        for id in pair {
            let r = ranges.first { $0.id == id }?.coverage ?? Coverage(start: coverage.start, end: coverage.start)
            coverage = Coverage(start: max(coverage.start, r.start), end: min(coverage.end, r.end))
        }
        return coverage
    }

    /// A realtime time as received; nil when it is missing or can't be read.
    private static func readable(_ iso: String?) -> String? { iso.flatMap(WBTime.parse) == nil ? nil : iso }

    /// Board realtime status, recomputed at `now`: fresh within 600 s.
    static func boardRealtime(_ doc: RealtimeDoc?, now: Date) -> BoardRealtime {
        if let rt = doc, let obs = rt.observedAt, let observed = WBTime.parse(obs) {
            let age = Int((now.timeIntervalSince1970 - observed.timeIntervalSince1970).rounded(.down))
            return BoardRealtime(status: age <= realtimeFreshSeconds ? .fresh : .stale, observedAt: obs, fetchedAt: rt.fetchedAt)
        }
        if let rt = doc, rt.status == .unavailable {
            return BoardRealtime(status: .unavailable, observedAt: nil, fetchedAt: rt.fetchedAt)
        }
        return .none
    }

    /// Flow: docs/flows/timetable-data.md#build-the-board
    public static func build(_ input: Input) -> DepartureBoard {
        let from = input.from.ref, to = input.to.ref
        // Several operators: everything below that reads `pair` is off when
        // the catalog names no operator (pair == nil).
        let pair = pairOperators(input.from, input.to)
        let listedDestinations = input.from.destinations ?? []
        let sold = pair == nil || (from.id != to.id && (listedDestinations.isEmpty || listedDestinations.contains(to.id)))
        let coverage = pairCoverage(input, pair: pair)
        /// The day file's own word on the date: it must hold every pair operator's boats.
        func fileCovers(_ day: DayFile, _ date: String) -> Bool {
            guard let pair else { return true }
            if let listed = day.schedule.operators {
                return pair.allSatisfy { id in
                    listed.first { $0.id == id }.map { date >= $0.coverage.start && date < $0.coverage.end } ?? false
                }
            }
            return input.operators == nil || pair.allSatisfy { $0 == day.schedule.source.id }
        }
        func covered(_ date: String) -> DayFile? {
            guard let c = coverage, date >= c.start, date < c.end, let day = input.days[date], fileCovers(day, date) else { return nil }
            return day
        }
        let windowDates = (0..<input.windowDays).map { WBTime.addDays(input.windowStart, $0) }
        // The schedule the board uses: the first covered date's, else any day
        // file's (the earliest date, so every platform picks the same one).
        var base =
            windowDates.lazy.compactMap(covered).first?.schedule
            ?? input.days.keys.min().flatMap { input.days[$0]?.schedule }
            ?? ScheduleInfo(
                version: "none", synthetic: false, source: .init(id: "none", name: "No timetable", feedVersion: nil, url: nil),
                coverage: nil)
        // Realtime belongs to an operator: a pair none of whose operators has
        // any never reads the document (no borrowed "fresh", estimates or alerts).
        let listed = base.operators
        var doc = input.realtime
        if let pair, !pair.isEmpty, let listed, !pair.contains(where: { id in listed.contains { $0.id == id && $0.realtime } }) {
            doc = nil
        }
        var rtByKey: [String: RealtimeDoc.Trip] = [:]
        for t in doc?.trips ?? [] { rtByKey["\(t.serviceDate)|\(t.tripId)"] = t }
        let alerts = doc?.alerts ?? []

        var dates: [DatedStatus] = []
        var sailings: [Sailing] = []
        for date in windowDates {
            guard let day = covered(date) else {
                dates.append(DatedStatus(date: date, status: coverage == nil ? .unknown : .notCovered))
                continue
            }
            // Per pair: a service day on which no trip visits `from` and later
            // `to` is a no-service day for this pair. Only the timetable decides;
            // realtime never changes a date's status.
            let trips = sold ? day.trips : []
            let runs = day.status == .service && trips.contains { visits($0, from: from.id, to: to.id) }
            let carried = pair.map { p in day.carriedForward?.contains(where: p.contains) ?? false } ?? false
            dates.append(DatedStatus(date: date, status: runs ? .service : .noService, carriedForward: carried ? true : nil))
            for trip in trips {
                guard var s = sailing(region: input.region, date: date, trip: trip, from: from.id, to: to.id) else { continue }
                // Flow: docs/flows/timetable-data.md#lay-realtime-over-it
                if let rt = rtByKey["\(date)|\(trip.tripId)"] {
                    if rt.status == "cancelled" { s.status = .cancelled }
                    let atFrom = rt.stops.first { $0.terminal == from.id }
                    let atTo = rt.stops.first { $0.terminal == to.id }
                    if s.status == .scheduled, atFrom?.skipped == true || atTo?.skipped == true { s.status = .skipped }
                    if let p = readable(atFrom?.predictedDeparture) {
                        s.predictedDeparture = p
                        s.predictionObservedAt = readable(rt.observedAt) ?? readable(doc?.observedAt)
                    }
                }
                s.alertIds = alerts.filter { $0.routes.contains(s.routeId) }.map(\.id)
                sailings.append(s)
            }
        }
        sailings.sort {
            let a = $0.scheduledInstant, b = $1.scheduledInstant
            return a != b ? a < b : $0.tripId.utf16.lexicographicallyPrecedes($1.tripId.utf16)
        }
        let used = Set(sailings.flatMap(\.alertIds))
        let boardAlerts = alerts.filter {
            used.contains($0.id) || $0.terminals.contains(from.id) || $0.terminals.contains(to.id)
                || ($0.routes.isEmpty && $0.terminals.isEmpty)
        }.map(\.boardAlert)

        let realtime = boardRealtime(doc, now: input.now)

        base.coverage = coverage
        // A board says whose times it shows: the pair's operators, in pair order.
        if let pair, let listed { base.operators = pair.flatMap { id in listed.filter { $0.id == id } } }
        return DepartureBoard(
            apiVersion: 1, region: input.region, timeZone: input.timeZone, from: from, to: to,
            generatedAt: isoUTC(input.now), schedule: base, realtime: realtime, dates: dates,
            sailings: sailings, alerts: boardAlerts)
    }

    /// The schedule of a board with no day file (the timetable has ended or
    /// hasn't started): the manifest's, with the pair's operators only, in pair
    /// order, and the board's own coverage.
    static func schedule(of manifest: Manifest, from: PairTerminal, to: PairTerminal, coverage: Coverage?) -> ScheduleInfo {
        let s = manifest.schedule
        var operators = s.operators
        if let pair = pairOperators(from, to), let listed = operators {
            operators = pair.flatMap { id in listed.filter { $0.id == id } }
        }
        return ScheduleInfo(version: s.version, synthetic: s.synthetic, source: s.source, coverage: coverage, operators: operators)
    }

    /// Whether operator alerts from `/alerts` belong on this pair, and whose
    /// they are: off only when the board lists operators and none has
    /// realtime; `name` is the one listed operator with realtime, else nil.
    public static func operatorAlerts(_ board: DepartureBoard) -> (show: Bool, name: String?) {
        guard let listed = board.schedule.operators else { return (true, nil) }
        let live = listed.filter(\.realtime)
        return (!live.isEmpty, live.count == 1 ? live[0].name : nil)
    }

    /// Whether the trip visits `from` and later visits `to`, whatever the
    /// pickup, drop-off or realtime status: the test for a pair's date status
    /// and for its route ids (docs/domain/advisories.md).
    public static func visits(_ trip: DayTrip, from: String, to: String) -> Bool {
        guard let i = trip.stops.firstIndex(where: { $0.terminal == from }) else { return false }
        return trip.stops[(i + 1)...].contains { $0.terminal == to }
    }

    /// A sailing exists when the trip visits `from` and later visits `to`.
    /// Flow: docs/flows/timetable-data.md#build-the-board
    public static func sailing(region: String, date: String, trip: DayTrip, from: String, to: String) -> Sailing? {
        for i in trip.stops.indices where trip.stops[i].terminal == from {
            for j in trip.stops.indices where j > i && trip.stops[j].terminal == to {
                let a = trip.stops[i], b = trip.stops[j]
                guard let dep = a.departure ?? a.arrival else { return nil }
                return Sailing(
                    id: "\(region):\(date):\(trip.tripId):\(from):\(to)", serviceDate: date, tripId: trip.tripId,
                    routeId: trip.routeId, scheduledDeparture: dep, scheduledArrival: b.arrival ?? b.departure,
                    predictedDeparture: nil, predictionObservedAt: nil, status: .scheduled,
                    boarding: a.pickup, alighting: b.dropOff, alertIds: [], gate: a.gate)
            }
        }
        return nil
    }

    static func isoUTC(_ d: Date) -> String {
        let p = WBTime.parts(d, "UTC")
        return String(format: "%04d-%02d-%02dT%02d:%02d:%02dZ", p.year, p.month, p.day, p.hour, p.minute, p.second)
    }
}
