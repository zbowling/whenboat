import Foundation

// Wire types mirror service/contracts/openapi.yaml. Field names are identical
// on every platform so the shared fixtures decode everywhere
// (docs/architecture.md "Data shapes").

public struct TerminalRef: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var shortName: String

    public init(id: String, name: String, shortName: String) {
        self.id = id
        self.name = name
        self.shortName = shortName
    }
}

extension TerminalRef {
    /// This terminal as an app names it on screen (Woodstock's dock labels,
    /// keyed by id): the label becomes the short name the engine's reminder
    /// words use; the id and the official `name` stay the data's.
    public func named(_ labels: [String: String]) -> TerminalRef {
        guard let label = labels[id] else { return self }
        var t = self
        t.shortName = label
        return t
    }
}

public enum SailingStatus: String, Codable, Sendable { case scheduled, cancelled, skipped }
public enum StopAccess: String, Codable, Sendable { case normal, phone, coordinate, none }
public enum DateStatus: String, Codable, Sendable { case service, noService, notCovered, unknown }
public enum RealtimeStatus: String, Codable, Sendable { case none, fresh, stale, unavailable }

public struct Coverage: Codable, Hashable, Sendable {
    /// Service dates `[start, end)`.
    public var start: String
    public var end: String
    public init(start: String, end: String) { self.start = start; self.end = end }
}

public struct ScheduleInfo: Codable, Hashable, Sendable {
    public struct Source: Codable, Hashable, Sendable {
        public var id: String
        public var name: String
        public var feedVersion: String?
        public var url: String?
    }
    public var version: String
    public var synthetic: Bool
    public var source: Source
    public var coverage: Coverage?
    /// In a day file: every operator. On a board: the pair's operators.
    /// Absent: one operator, `source`.
    public var operators: [ScheduleOperator]?
}

/// One operator's part of a schedule version (multi-operator versions, or
/// carried-forward dates).
public struct ScheduleOperator: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    /// Service dates this operator's sailings are published for, `[start, end)`.
    public var coverage: Coverage
    /// First date repeating the operator's standing weekly pattern instead of
    /// its feed's calendar, or nil.
    public var carriedForwardFrom: String?
    public var realtime: Bool
}

public struct Sailing: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var serviceDate: String
    public var tripId: String
    public var routeId: String
    public var scheduledDeparture: String
    public var scheduledArrival: String?
    public var predictedDeparture: String?
    public var predictionObservedAt: String?
    public var status: SailingStatus
    public var boarding: StopAccess
    public var alighting: StopAccess
    public var alertIds: [String]
    /// The gate the boat boards at (`G`), where the from-terminal has gates. Display only.
    public var gate: String?
    /// Set on this device from the operator's alerts (`DepartureBoard.marked`): the boat may not run.
    public var suspension: BoatSuspension?

    /// `scheduledDeparture` as an instant. It parses: a day file whose times don't is refused when it is
    /// downloaded or read back (`DayFile.usable`), and the bundled ones are checked when they are built.
    public var scheduledInstant: Date { WBTime.parse(scheduledDeparture)! }  // swiftlint:disable:this parsed_unwrap
}

public struct Alert: Codable, Hashable, Sendable, Identifiable {
    public struct Period: Codable, Hashable, Sendable {
        public var start: String?
        public var end: String?
    }
    public var id: String
    public var header: String
    public var description: String?
    public var url: String?
    public var effect: String?
    public var activePeriods: [Period]
}

public struct DatedStatus: Codable, Hashable, Sendable {
    public var date: String
    public var status: DateStatus
    /// `true` when the date's sailings for this pair repeat a standing weekly
    /// pattern (never `false`: omitted otherwise).
    public var carriedForward: Bool?
}

public struct BoardRealtime: Codable, Hashable, Sendable {
    public var status: RealtimeStatus
    public var observedAt: String?
    public var fetchedAt: String?
    public static let none = Self(status: .none, observedAt: nil, fetchedAt: nil)
}

public struct DepartureBoard: Codable, Hashable, Sendable {
    public var apiVersion: Int
    public var region: String
    public var timeZone: String
    public var from: TerminalRef
    public var to: TerminalRef
    public var generatedAt: String
    public var schedule: ScheduleInfo
    public var realtime: BoardRealtime
    public var dates: [DatedStatus]
    public var sailings: [Sailing]
    public var alerts: [Alert]
}

extension DepartureBoard {
    /// The board the reminder's words are planned on: its two terminals
    /// `named` as the app shows them (Woodstock's dock labels), so the alert
    /// card and the notification say what the sheet's From and To rows say.
    /// Unchanged without labels (WhenBoat).
    public func named(_ labels: [String: String]) -> DepartureBoard {
        guard !labels.isEmpty else { return self }
        var b = self
        b.from = from.named(labels)
        b.to = to.named(labels)
        return b
    }
}

extension ArmedReminder {
    /// The reminder with its two terminals as an app names them on screen
    /// (`TerminalRef.named`: Woodstock's dock labels), for the words alone.
    /// The key, ids and official names are unchanged; unchanged without labels.
    public func named(_ labels: [String: String]) -> Self {
        guard !labels.isEmpty else { return self }
        var r = self
        r.from = from.named(labels)
        r.to = to.named(labels)
        return r
    }
}

// MARK: Offline data files

public struct DayStop: Codable, Hashable, Sendable {
    public var terminal: String
    public var stopId: String
    public var arrival: String?
    public var departure: String?
    public var pickup: StopAccess
    public var dropOff: StopAccess
    /// The gate the boat uses at the terminal (`G`), where the terminal has gates.
    public var gate: String?
}

public struct DayTrip: Codable, Hashable, Sendable {
    public var tripId: String
    public var routeId: String
    /// The operator running the trip (multi-operator versions).
    public var `operator`: String?
    public var headsign: String?
    public var stops: [DayStop]
}

public struct DayFile: Codable, Hashable, Sendable {
    public enum Status: String, Codable, Sendable { case service, noService }
    public var apiVersion: Int
    public var region: String
    public var date: String
    public var status: Status
    public var timeZone: String
    public var schedule: ScheduleInfo
    /// Operators whose sailings on this date repeat a standing weekly pattern.
    public var carriedForward: [String]?
    public var trips: [DayTrip]

    /// `data` as `manifest`'s file for `date`, with every stop's times readable: the board and the engine rely on both.
    /// Nil for any other file. Checked when a file comes, before a sync keeps one it finds, and when it is read back.
    /// Flow: docs/flows/timetable-data.md#sync-the-timetable
    static func usable(_ data: Data, on date: String, of manifest: Manifest?) -> Self? {
        guard let file = try? JSONDecoder.wb.decode(Self.self, from: data), file.date == date, file.timesParse else { return nil }
        guard let manifest else { return file }
        return file.region == manifest.region && file.schedule.version == manifest.schedule.version ? file : nil
    }

    private var timesParse: Bool {
        trips.allSatisfy { trip in
            trip.stops.allSatisfy { [$0.arrival, $0.departure].allSatisfy { $0 == nil || $0.flatMap(WBTime.parse) != nil } }
        }
    }
}

public struct RealtimeDoc: Codable, Hashable, Sendable {
    public struct Trip: Codable, Hashable, Sendable {
        public struct Stop: Codable, Hashable, Sendable {
            public var terminal: String
            public var predictedDeparture: String?
            public var skipped: Bool
        }
        public var serviceDate: String
        public var tripId: String
        public var status: String
        public var observedAt: String?
        public var stops: [Stop]
    }
    public struct RealtimeAlert: Codable, Hashable, Sendable {
        public var id: String
        public var header: String
        public var description: String?
        public var url: String?
        public var effect: String?
        public var activePeriods: [Alert.Period]
        public var routes: [String]
        public var terminals: [String]

        var boardAlert: Alert {
            Alert(id: id, header: header, description: description, url: url, effect: effect, activePeriods: activePeriods)
        }
    }
    public var apiVersion: Int
    public var region: String
    public var status: RealtimeStatus
    public var observedAt: String?
    public var fetchedAt: String?
    public var trips: [Trip]
    public var alerts: [RealtimeAlert]
}

public struct Manifest: Codable, Hashable, Sendable {
    public struct Schedule: Codable, Hashable, Sendable {
        public var version: String
        public var synthetic: Bool
        public var coverage: Coverage?
        public var publishedAt: String?
        public var source: ScheduleInfo.Source
        /// Each operator's own range, with several operators or carried-forward dates.
        public var operators: [ScheduleOperator]?
    }
    public struct Realtime: Codable, Hashable, Sendable {
        public var supported: Bool
        public var status: RealtimeStatus
        public var observedAt: String?
        public var pollSeconds: Int?
    }
    public struct Operator: Codable, Hashable, Sendable {
        public var id: String
        public var name: String
        public var url: String
        public var attribution: String
    }
    public struct Links: Codable, Hashable, Sendable {
        public var terminals: String
        public var day: String
        public var realtime: String
        /// `GET /trips`: delays and cancellations for clients that show their
        /// 511.org credit. Absent where the service has none.
        public var trips: String?
        /// `GET /alerts`: advisories and operator alerts. Absent from manifests
        /// that predate it (then `/v1/regions/{region}/alerts`).
        public var alerts: String?
        /// `GET /parking`: absent where the service has none.
        public var parking: String?
        /// `GET /busy`: absent where the service has none.
        public var busy: String?
    }
    public var apiVersion: Int
    public var region: String
    public var name: String
    public var timeZone: String
    public var schedule: Schedule
    public var realtime: Realtime
    public var operators: [Operator]
    public var links: Links

    /// Where the delays and cancellations are; nil without any.
    public var realtimeLink: String? { links.trips ?? (realtime.supported ? links.realtime : nil) }
}

public struct Terminal: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var shortName: String
    public var `operator`: String
    /// Every operator serving the terminal (multi-operator versions); absent
    /// means `[operator]`.
    public var operators: [String]?
    public var url: String?
    public var wheelchairBoarding: Bool?
    public var destinations: [String]

    public var ref: TerminalRef { TerminalRef(id: id, name: name, shortName: shortName) }
}

public struct TerminalCatalog: Codable, Hashable, Sendable {
    public struct Retired: Codable, Hashable, Sendable {
        public var id: String
        public var replacedBy: String?
    }
    public var apiVersion: Int
    public var region: String
    public var scheduleVersion: String
    public var terminals: [Terminal]
    public var retired: [Retired]

    /// A saved terminal id as this catalog names it now: itself when the
    /// catalog lists it, else its replacement through `retired[].replacedBy`
    /// (a renamed terminal; at most 4 hops, as on the web board's
    /// `resolveRetired`). Nil when the terminal is gone for good, the chain
    /// loops or runs longer, or it ends at an id the catalog doesn't list.
    public func resolved(_ id: String) -> String? {
        var current = id
        for _ in 0...4 {
            if terminals.contains(where: { $0.id == current }) { return current }
            guard let next = retired.first(where: { $0.id == current })?.replacedBy else { return nil }
            current = next
        }
        return nil
    }
}
