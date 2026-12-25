import Foundation

// After a trip started with `On my way`: one notification that asks whether
// the rider made the boat, and reminds a rider who drove to pay for parking on
// a day it costs (docs/flows/trip-check.md). Pure; pinned by
// service/fixtures/trip-check/cases.json.

public struct TripCheck: Hashable, Sendable {
    /// Minutes after the boat leaves: everyone is aboard or has missed it.
    public static let delayMinutes = 5

    /// What the rule decides, with the keys of the strings that say it.
    struct Ruling: Equatable, Sendable {
        /// Minutes after the departure the trip plans for; nil: nothing is asked.
        var afterMinutes: Int?
        var title = ""
        /// The parking reminder, or nil.
        var body: String?

        static let nothing = Self()
    }

    /// The lot at the terminal of a rider who drives there.
    public struct Lot: Sendable, Encodable {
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

    public struct Trip: Sendable, Encodable {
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

    /// The departure the trip plans for.
    public var departure: Date
    /// When to show it.
    public var at: Date
    public var title: String
    /// The parking reminder, or nil.
    public var body: String?

    /// Whether to ask, when, and whether to remind the rider to pay. Nothing is
    /// asked when the boat won't sail, or the trip already said the rider can't
    /// reach the day's last boat.
    ///
    /// Flow: docs/flows/trip-check.md#decide-whether-to-ask
    static func rule(_ trip: Trip, now: Date) -> Ruling {
        guard !trip.cancelled, trip.stopped != .lastBoat else { return .nothing }
        let pay = trip.parking.map { Parking.costs($0.doc, terminal: $0.terminal, at: $0.at, now: now, fetchedAt: $0.fetchedAt) } ?? false
        return Ruling(afterMinutes: delayMinutes, title: "tripCheck.title", body: pay ? "tripCheck.payParking" : nil)
    }

    /// The notification to schedule for a running trip, or nil: nothing to ask.
    /// A downloaded rule decides when there is one, and the built-in one whenever that fails.
    public static func make(
        _ trip: Trip, now: Date, style: ClockStyle, lang: String = "en", rules: RuleScript? = AppContent.rules
    ) async -> Self? {
        let ruling = await rules?.tripCheck(trip, now: now, lang: lang) ?? rule(trip, now: now)
        guard let minutes = ruling.afterMinutes else { return nil }
        let time = WBTime.clock(trip.scheduled, trip.timeZone, style)
        return Self(
            departure: trip.departure, at: trip.departure.addingTimeInterval(Double(minutes * 60)),
            title: L10n.tr(lang, ruling.title, ["ferry": L10n.vehicle(lang, .ferry, .theTime, time: time)]),
            body: ruling.body.map { L10n.tr(lang, $0) })
    }

    /// The two answers. The system holds them apart from the notification
    /// (its category), so they have no trip.
    public static func made(lang: String = "en") -> String { L10n.tr(lang, "tripCheck.made") }
    public static func missed(lang: String = "en") -> String { L10n.tr(lang, "tripCheck.missed") }
}
