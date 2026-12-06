import Foundation

// Offline board building: cached day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json.

public enum BoardBuilder {
    public static let realtimeFreshSeconds = 600

    public struct Input: Sendable {
        public var region: String
        public var timeZone: String
        public var from: TerminalRef
        public var to: TerminalRef
        public var feedCoverage: Coverage?
        public var cached: Coverage?
        public var days: [String: DayFile]
        public var windowStart: String
        public var windowDays: Int
        public var realtime: RealtimeDoc?
        public var now: Date

        public init(
            region: String, timeZone: String, from: TerminalRef, to: TerminalRef, feedCoverage: Coverage?, cached: Coverage?,
            days: [String: DayFile], windowStart: String, windowDays: Int, realtime: RealtimeDoc?, now: Date
        ) {
            self.region = region; self.timeZone = timeZone; self.from = from; self.to = to; self.feedCoverage = feedCoverage
            self.cached = cached; self.days = days; self.windowStart = windowStart; self.windowDays = windowDays
            self.realtime = realtime; self.now = now
        }
    }

    public static func build(_ input: Input) -> DepartureBoard {
        var coverage: Coverage?
        if let f = input.feedCoverage, let c = input.cached {
            coverage = Coverage(start: max(f.start, c.start), end: min(f.end, c.end))
        }
        var rtByKey: [String: RealtimeDoc.Trip] = [:]
        for t in input.realtime?.trips ?? [] { rtByKey["\(t.serviceDate)|\(t.tripId)"] = t }
        let alerts = input.realtime?.alerts ?? []

        var dates: [DatedStatus] = []
        var sailings: [Sailing] = []
        var schedule: ScheduleInfo?
        for i in 0..<input.windowDays {
            let date = WBTime.addDays(input.windowStart, i)
            let covered = coverage.map { date >= $0.start && date < $0.end } ?? false
            guard covered, let day = input.days[date] else {
                dates.append(DatedStatus(date: date, status: coverage == nil ? .unknown : .notCovered))
                continue
            }
            if schedule == nil { schedule = day.schedule }
            // Per pair: a service day on which no trip visits `from` and later
            // `to` is a no-service day for this pair. Only the timetable decides;
            // realtime never changes a date's status.
            let runs = day.status == .service && day.trips.contains { visits($0, from: input.from.id, to: input.to.id) }
            dates.append(DatedStatus(date: date, status: runs ? .service : .noService))
            for trip in day.trips {
                guard var s = sailing(region: input.region, date: date, trip: trip, from: input.from.id, to: input.to.id) else { continue }
                if let rt = rtByKey["\(date)|\(trip.tripId)"] {
                    if rt.status == "cancelled" { s.status = .cancelled }
                    let atFrom = rt.stops.first { $0.terminal == input.from.id }
                    let atTo = rt.stops.first { $0.terminal == input.to.id }
                    if s.status == .scheduled, atFrom?.skipped == true || atTo?.skipped == true { s.status = .skipped }
                    if let p = atFrom?.predictedDeparture {
                        s.predictedDeparture = p
                        s.predictionObservedAt = rt.observedAt ?? input.realtime?.observedAt
                    }
                }
                s.alertIds = alerts.filter { $0.routes.contains(s.routeId) }.map(\.id)
                sailings.append(s)
            }
        }
        sailings.sort {
            let a = WBTime.parse($0.scheduledDeparture)!, b = WBTime.parse($1.scheduledDeparture)!
            return a != b ? a < b : $0.tripId < $1.tripId
        }
        let used = Set(sailings.flatMap(\.alertIds))
        let boardAlerts = alerts.filter {
            used.contains($0.id) || $0.terminals.contains(input.from.id) || $0.terminals.contains(input.to.id)
                || ($0.routes.isEmpty && $0.terminals.isEmpty)
        }.map(\.boardAlert)

        var realtime = BoardRealtime.none
        if let rt = input.realtime, let obs = rt.observedAt, let observed = WBTime.parse(obs) {
            let age = Int((input.now.timeIntervalSince1970 - observed.timeIntervalSince1970).rounded(.down))
            realtime = BoardRealtime(status: age <= realtimeFreshSeconds ? .fresh : .stale, observedAt: obs, fetchedAt: rt.fetchedAt)
        } else if let rt = input.realtime, rt.status == .unavailable {
            realtime = BoardRealtime(status: .unavailable, observedAt: nil, fetchedAt: rt.fetchedAt)
        }

        var base =
            schedule ?? input.days.values.first?.schedule
            ?? ScheduleInfo(
                version: "none", synthetic: false, source: .init(id: "none", name: "No timetable", feedVersion: nil, url: nil),
                coverage: nil)
        base.coverage = coverage
        return DepartureBoard(
            apiVersion: 1, region: input.region, timeZone: input.timeZone, from: input.from, to: input.to,
            generatedAt: isoUTC(input.now), schedule: base, realtime: realtime, dates: dates,
            sailings: sailings, alerts: boardAlerts)
    }

    /// Whether the trip visits `from` and later visits `to`, whatever the
    /// pickup, drop-off or realtime status: the test for a pair's date status
    /// and for its route ids (docs/domain/advisories.md).
    public static func visits(_ trip: DayTrip, from: String, to: String) -> Bool {
        guard let i = trip.stops.firstIndex(where: { $0.terminal == from }) else { return false }
        return trip.stops[(i + 1)...].contains { $0.terminal == to }
    }

    /// A sailing exists when the trip visits `from` and later visits `to`.
    public static func sailing(region: String, date: String, trip: DayTrip, from: String, to: String) -> Sailing? {
        for i in trip.stops.indices where trip.stops[i].terminal == from {
            for j in trip.stops.indices where j > i && trip.stops[j].terminal == to {
                let a = trip.stops[i], b = trip.stops[j]
                guard let dep = a.departure ?? a.arrival else { return nil }
                return Sailing(
                    id: "\(region):\(date):\(trip.tripId):\(from):\(to)", serviceDate: date, tripId: trip.tripId,
                    routeId: trip.routeId, scheduledDeparture: dep, scheduledArrival: b.arrival ?? b.departure,
                    predictedDeparture: nil, predictionObservedAt: nil, status: .scheduled,
                    boarding: a.pickup, alighting: b.dropOff, alertIds: [])
            }
        }
        return nil
    }

    static func isoUTC(_ d: Date) -> String {
        let p = WBTime.parts(d, "UTC")
        return String(format: "%04d-%02d-%02dT%02d:%02d:%02dZ", p.year, p.month, p.day, p.hour, p.minute, p.second)
    }
}
