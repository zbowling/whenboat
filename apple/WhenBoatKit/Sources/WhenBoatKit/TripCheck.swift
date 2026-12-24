import Foundation

// After a trip started with `On my way`: one notification that asks whether
// the rider made the boat, and reminds a rider who drove to pay for parking on
// a day it costs (docs/flows/trip-check.md). Pure; pinned by
// service/fixtures/trip-check/cases.json.

public struct TripCheck: Hashable, Sendable {
    /// Minutes after the boat leaves: everyone is aboard or has missed it.
    public static let delayMinutes = 5

    /// The lot at the terminal of a rider who drives there.
    public struct Lot: Sendable {
        public var doc: ParkingDoc
        public var terminal: String
        /// When the rider reaches the lot.
        public var at: Date
        /// When this device got `doc`.
        public var fetchedAt: Date

        public init(doc: ParkingDoc, terminal: String, at: Date, fetchedAt: Date) {
            self.doc = doc
            self.terminal = terminal
            self.at = at
            self.fetchedAt = fetchedAt
        }
    }

    public struct Trip: Sendable {
        /// The timetable's departure of the boat the trip follows: it names the boat.
        public var scheduled: Date
        /// The departure the trip plans for.
        public var departure: Date
        /// The boat won't sail, or doesn't stop here.
        public var cancelled: Bool
        /// Why the trip stopped reading location, if it did.
        public var stopped: LiveTripStopped?
        public var timeZone: String
        /// Nil for a rider who doesn't drive.
        public var parking: Lot?

        public init(scheduled: Date, departure: Date, cancelled: Bool, stopped: LiveTripStopped?, timeZone: String, parking: Lot?) {
            self.scheduled = scheduled
            self.departure = departure
            self.cancelled = cancelled
            self.stopped = stopped
            self.timeZone = timeZone
            self.parking = parking
        }
    }

    /// When to show it.
    public var at: Date
    public var title: String
    /// The parking reminder, or nil.
    public var body: String?

    /// The notification to schedule for a running trip, or nil: the boat won't
    /// sail, or the trip already said the rider can't reach the day's last boat.
    ///
    /// Flow: docs/flows/trip-check.md#decide-whether-to-ask
    public static func make(_ trip: Trip, now: Date, style: ClockStyle, lang: String = "en") -> Self? {
        guard !trip.cancelled, trip.stopped != .lastBoat else { return nil }
        let pay = trip.parking.map { Parking.costs($0.doc, terminal: $0.terminal, at: $0.at, now: now, fetchedAt: $0.fetchedAt) } ?? false
        let time = WBTime.clock(trip.scheduled, trip.timeZone, style)
        return Self(
            at: trip.departure.addingTimeInterval(Double(delayMinutes * 60)),
            title: L10n.tr(lang, "tripCheck.title", ["ferry": L10n.vehicle(lang, .ferry, .theTime, time: time)]),
            body: pay ? L10n.tr(lang, "tripCheck.payParking") : nil)
    }

    /// The two answers. The system holds them apart from the notification
    /// (its category), so they have no trip.
    public static func made(lang: String = "en") -> String { L10n.tr(lang, "tripCheck.made") }
    public static func missed(lang: String = "en") -> String { L10n.tr(lang, "tripCheck.missed") }
}
