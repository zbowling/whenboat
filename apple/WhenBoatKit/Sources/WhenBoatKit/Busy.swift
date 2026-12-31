import Foundation

// How full a boat usually is, from past counts (docs/flows/how-full.md).
// Pure; pinned by service/fixtures/busy/cases.json. It never changes an
// answer, a row's words or a reminder.

/// `GET /v1/regions/{region}/busy`, the fields the words read.
public struct BusyDoc: Codable, Hashable, Sendable {
    public struct Size: Codable, Hashable, Sendable {
        public var people: Int
        public var bikes: Int
    }
    /// The last trips of one departure on one weekday, oldest first; `on`, `people` and `bikes` line up.
    public struct Trip: Codable, Hashable, Sendable {
        public var from: String
        /// Every later stop.
        public var to: [String]
        /// Local `HH:MM`.
        public var departs: String
        /// ISO weekday, Monday = 1.
        public var day: Int
        public var on: [String]
        public var people: [Int]
        public var bikes: [Int]
        /// The size that ran most often on these trips.
        public var usualBoat: Size
    }
    public var timeZone: String
    public var synthetic: Bool
    /// Whose counts they are.
    public var source: String
    public var from: String
    public var to: String
    public var notOn: [String]
    public var trips: [Trip]
}

public enum BusyLevel: String, Hashable, Sendable {
    case empty, room, busier, almost

    init(percent: Int) {
        switch percent {
        case 80...: self = .almost
        case 50...: self = .busier
        case 15...: self = .room
        default: self = .empty
        }
    }
}

/// A timetable row's people, with words only where the boat is busier or its bike spots often fill.
public struct BusyRow: Hashable, Sendable {
    public var percent: Int
    /// Of 5.
    public var icons: Int
    public var label: String?
    public var bikes: String?
    public var spoken: String
}

public struct BusyText: Hashable, Sendable {
    public struct Bikes: Hashable, Sendable {
        public var title: String
        public var detail: String
    }
    /// The counts are invented: mark them Demo.
    public var demo: Bool
    public var percent: Int
    public var level: BusyLevel
    /// Of 10.
    public var icons: Int
    public var eyebrow: String
    public var title: String
    public var detail: String
    public var bikes: Bikes?
    public var row: BusyRow
    public var past: BusyPast
}

/// The trips behind the level, oldest first.
public struct BusyPast: Hashable, Sendable {
    /// A chart's heading, and the boat's size as its line.
    public struct Limit: Hashable, Sendable {
        public var title: String
        public var limit: String
        public var of: Int
    }
    public struct Trip: Hashable, Sendable {
        public var day: String
        public var people: Int
        public var bikes: Int
        public var spoken: String
    }
    public var people: Limit
    public var bikes: Limit
    public var trips: [Trip]
    public var how: String
    public var source: String
}

public enum Busy {
    /// Fewer trips than this say nothing.
    static let trips = 4
    /// A date later than this many days after the last count has no level.
    static let maxDays = 90
    static let icons = 10
    static let rowIcons = 5

    /// n ÷ d rounded half up, in whole numbers.
    private static func rounded(_ n: Int, _ d: Int) -> Int { (2 * n + d) / (2 * d) }
    private static func icons(_ percent: Int, of: Int) -> Int { max(1, rounded(percent * of, 100)) }
    private static func days(_ date: String, _ lang: String) -> String { L10n.tr(lang, "busy.day\(WBTime.isoWeekday(date))") }

    /// The past trips of one departure, or nil where they say nothing about it.
    ///
    /// Flow: docs/flows/how-full.md#find-the-same-departure
    private static func trip(_ doc: BusyDoc, from: String, to: String, departure: Date) -> BusyDoc.Trip? {
        let date = WBTime.localDate(departure, doc.timeZone)
        let age = WBTime.daysBetween(doc.to, date)
        guard age > 0, age <= maxDays, !doc.notOn.contains(date) else { return nil }
        let departs = WBTime.clock(departure, doc.timeZone, .h24)
        let day = WBTime.isoWeekday(date)
        let trip = doc.trips.first { $0.day == day && $0.departs == departs && $0.from == from && $0.to.contains(to) }
        return trip.flatMap { $0.people.count >= trips ? $0 : nil }
    }

    /// How full the boat usually is, for the main screen, its details and the
    /// timetable's row. `boat`: the likely boat's published size, or nil.
    ///
    /// Flow: docs/flows/how-full.md#compare-people-with-the-likely-boat
    public static func text(
        _ doc: BusyDoc, from: String, to: String, departure: Date, boat: (people: Int?, bikes: Int?)?, lang: String = "en"
    ) -> BusyText? {
        guard let trip = trip(doc, from: from, to: to, departure: departure) else { return nil }
        var known = false
        var size = trip.usualBoat
        if let people = boat?.people, let bikes = boat?.bikes, people > 0 {
            size = .init(people: people, bikes: bikes)
            known = true
        }
        let count = trip.people.count
        let sum = trip.people.reduce(0, +)
        let percent = min(100, rounded(100 * sum, count * size.people))
        let level = BusyLevel(percent: percent)
        let title = L10n.tr(lang, "busy.\(level.rawValue)")
        let people = max(5, 5 * rounded(sum, 5 * count))
        let bikes = bikes(trip, size, known: known, lang)
        let rowBikes = bikes.map { _ in L10n.tr(lang, "busy.rowBikes") }
        return BusyText(
            demo: doc.synthetic, percent: percent, level: level, icons: icons(percent, of: icons),
            eyebrow: L10n.tr(lang, "busy.on", ["days": days(WBTime.localDate(departure, doc.timeZone), lang)]), title: title,
            detail: L10n.tr(
                lang, known ? "busy.people" : "busy.peopleUsual", ["people": String(people), "capacity": String(size.people)]),
            bikes: bikes,
            row: BusyRow(
                percent: percent, icons: icons(percent, of: rowIcons),
                label: level == .busier || level == .almost ? L10n.tr(lang, "busy.rowBusier") : nil, bikes: rowBikes,
                spoken: [title, rowBikes].compactMap { $0 }.joined(separator: L10n.tr(lang, "punct.sentenceJoin"))),
            past: past(doc, trip, size, lang))
    }

    /// The warning, when at least half of the trips filled the boat's bike spots.
    ///
    /// Flow: docs/flows/how-full.md#warn-about-bike-spots
    private static func bikes(_ trip: BusyDoc.Trip, _ size: BusyDoc.Size, known: Bool, _ lang: String) -> BusyText.Bikes? {
        let n = trip.bikes.filter { $0 >= size.bikes }.count
        guard size.bikes > 0, 2 * n >= trip.bikes.count else { return nil }
        return .init(
            title: L10n.tr(lang, "busy.bikesTitle"),
            detail: L10n.tr(
                lang, known ? "busy.bikes" : "busy.bikesUsual",
                ["n": String(n), "of": String(trip.bikes.count), "spots": String(size.bikes)]))
    }

    private static func past(_ doc: BusyDoc, _ trip: BusyDoc.Trip, _ size: BusyDoc.Size, _ lang: String) -> BusyPast {
        BusyPast(
            people: .init(
                title: L10n.tr(lang, "busy.onBoard"), limit: L10n.tr(lang, "busy.holds", ["n": String(size.people)]), of: size.people),
            bikes: .init(
                title: L10n.tr(lang, "busy.bikesOnBoard"), limit: L10n.tr(lang, "busy.spots", ["n": String(size.bikes)]), of: size.bikes),
            trips: trip.on.indices.map { i in
                let (date, people, bikes) = (trip.on[i], trip.people[i], trip.bikes[i])
                let (_, month, day) = WBTime.ymd(date)
                return .init(
                    day: L10n.tr(lang, "busy.date", ["month": L10n.tr(lang, "month.\(month)"), "day": String(day)]), people: people,
                    bikes: bikes,
                    spoken: L10n.tr(
                        lang, "busy.trip",
                        ["date": WBTime.absoluteDate(date, lang: lang), "people": String(people), "bikes": String(bikes)]))
            },
            how: L10n.tr(lang, "busy.how"),
            source: L10n.tr(
                lang, "busy.source",
                ["name": doc.source, "date": WBTime.absoluteDate(doc.to, lang: lang), "year": String(WBTime.ymd(doc.to).0)]))
    }

    /// The line under a timetable day that shows a level: `How full: from past Wednesdays, not live`.
    public static func note(_ date: String, lang: String = "en") -> String { L10n.tr(lang, "busy.note", ["days": days(date, lang)]) }

    /// The column's head where a day has levels and no boat to name.
    public static func head(_ lang: String) -> String { L10n.tr(lang, "busy.head") }
}
