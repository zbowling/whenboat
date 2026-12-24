import Foundation

// How full a lot usually is (docs/domain/parking.md "Usual levels"): the level
// for a minute, and for each boat of the timetable. Pure; pinned by
// service/fixtures/parking/cases.json `text` and `rows`.

/// How much of a lot is taken, in words.
public enum ParkingBand: String, Hashable, Sendable {
    case room, half, almost, full

    init(percent: Int) {
        switch percent {
        case 95...: self = .full
        case 80...: self = .almost
        case 50...: self = .half
        default: self = .room
        }
    }

    private var suffix: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
    var usualKey: String { "parking.usual\(suffix)" }
    var wordKey: String { "parking.band\(suffix)" }
}

/// The bar: how much of the lot is taken when the rider gets there.
public struct ParkingFill: Hashable, Sendable {
    public var percent: Int
    public var band: ParkingBand
    /// A live count; else the usual level.
    public var live: Bool
}

/// One hour of the chart: the fullest the lot usually is in it.
public struct ParkingHour: Hashable, Sendable {
    /// `6:00`, every third hour.
    public var label: String?
    public var percent: Int
    public var band: ParkingBand
    /// The rider gets there in this hour.
    public var here: Bool
    public var spoken: String
}

/// The usual level for each boat of one day of the timetable.
public struct ParkingRows: Hashable, Sendable {
    public struct Row: Hashable, Sendable {
        public var percent: Int
        public var band: ParkingBand
        public var label: String

        public init(percent: Int, band: ParkingBand, label: String) {
            self.percent = percent
            self.band = band
            self.label = label
        }
    }
    /// `Lot usually full from 8:10 AM`, above the row at `index`.
    public struct Divider: Hashable, Sendable {
        public var index: Int
        public var label: String
    }
    /// For each boat, how full the lot usually is when the rider gets there; nil where it isn't known.
    public var rows: [Row?]
    /// Nil unless a boat before it finds room.
    public var divider: Divider?
    public var demo: Bool
}

/// One weekday's levels. Between two of them it rises evenly and rounds up, toward full.
struct UsualDay {
    /// A stretch the lot is full for, in minutes of the day.
    struct Full {
        /// Rounded down to 10 minutes.
        var from: Int
        /// When it passes the level itself.
        var crossing: Int
        var until: Int
    }

    let levels: ParkingDoc.UsualLevels
    private let start: Int
    private let end: Int
    private var full: [Full] = []

    init(_ levels: ParkingDoc.UsualLevels) {
        self.levels = levels
        start = Self.minute(levels.start)
        end = start + (levels.levels.count - 1) * levels.stepMinutes
        var after = start
        while after <= end, let crossing = (after...end).first(where: { isFull($0) }) {
            let until = (crossing...end).first { !isFull($0) } ?? end + 1
            full.append(Full(from: max(after, crossing - crossing % 10), crossing: crossing, until: until))
            after = until
        }
    }

    /// The stretch the lot is full for at `minute`, else the next one.
    func fullAt(_ minute: Int) -> Full? { full.first { minute < $0.until } }

    static func minute(_ hm: String) -> Int {
        let parts = hm.split(separator: ":").compactMap { Int($0) }
        return (parts.first ?? 0) * 60 + (parts.last ?? 0)
    }

    private func isFull(_ minute: Int) -> Bool { counted(minute).map { ParkingBand(percent: $0) == .full } ?? false }

    private func counted(_ minute: Int) -> Int? {
        guard minute >= start, minute <= end else { return nil }
        let step = levels.stepMinutes
        let (i, past) = (minute - start).quotientAndRemainder(dividingBy: step)
        let next = i + 1 < levels.levels.count ? levels.levels[i + 1] : 0
        return (levels.levels[i] * (step - past) + next * past + step - 1) / step
    }

    /// Percent taken at a local minute of the day, or nil outside the hours counted.
    func level(_ minute: Int) -> Int? {
        if let full = fullAt(minute), minute >= full.from, minute < full.crossing { return 95 }
        return counted(minute)
    }
}

/// How full the lot usually is at the `minute` the rider gets there.
struct UsualAt {
    var day: UsualDay
    var minute: Int
    var percent: Int
    var band: ParkingBand { ParkingBand(percent: percent) }
    /// When the lot is full, in minutes of the day: the stretch it is in, else the next.
    var fullFrom: Int? { day.fullAt(minute)?.from }
}

extension Parking {
    /// Usual levels are dropped this many days after the last count.
    static let usualMaxDays = 180

    /// How full `lot` usually is at an instant, or nil: a weekday or an hour
    /// that wasn't counted, a holiday, or a date too long after the counts
    /// (`notOn` has no holidays past it).
    ///
    /// Flow: docs/flows/parking.md#say-how-full-it-usually-is
    static func usual(_ doc: ParkingDoc, lot: String, at: Date) -> UsualAt? {
        let date = WBTime.localDate(at, doc.timeZone)
        let weekday = WBTime.isoWeekday(date)
        guard let levels = doc.usual?.profiles.first(where: { $0.lot == lot && $0.days.contains(weekday) }),
            !levels.notOn.contains(date), WBTime.daysBetween(levels.to, date) <= usualMaxDays
        else { return nil }
        let day = UsualDay(levels)
        let local = WBTime.parts(at, doc.timeZone)
        let minute = local.hour * 60 + local.minute
        return day.level(minute).map { UsualAt(day: day, minute: minute, percent: $0) }
    }

    /// The usual level for each boat of one day of the timetable. `ats`: when
    /// the rider reaches the lot for each, in order; nil for a boat they can't take.
    ///
    /// Flow: docs/flows/parking.md#show-it-on-the-timetable
    public static func rows(
        _ doc: ParkingDoc, terminal: String, ats: [Date?], style: ClockStyle, lang: String = "en"
    ) -> ParkingRows {
        let lot = doc.lots.first { $0.terminal == terminal }
        let usual = ats.map { at -> UsualAt? in
            guard let lot, let at else { return nil }
            return self.usual(doc, lot: lot.id, at: at)
        }
        var divider: ParkingRows.Divider?
        if let roomy = usual.firstIndex(where: { $0.map { $0.band != .full } ?? false }),
            let index = usual.indices.first(where: { $0 > roomy && usual[$0]?.band == .full }),
            let from = usual[index]?.fullFrom, let at = ats[index]
        {
            let start = WBTime.instant(date: WBTime.localDate(at, doc.timeZone), hour: from / 60, minute: from % 60, zone: doc.timeZone)
            divider = .init(
                index: index, label: L10n.tr(lang, "parking.lotFullFrom", ["time": WBTime.full(start, doc.timeZone, style, lang: lang)]))
        }
        return ParkingRows(
            rows: usual.map { u in u.map { .init(percent: $0.percent, band: $0.band, label: L10n.tr(lang, $0.band.usualKey)) } },
            divider: divider, demo: doc.usual?.synthetic == true && usual.contains { $0 != nil })
    }
}

extension Parking.Words {
    private func instant(minute: Int) -> Date { WBTime.instant(date: date, hour: minute / 60, minute: minute % 60, zone: zone) }

    /// What the rider pays then, short; nil when the price isn't known.
    private func cost() -> String? {
        guard let rule else { return nil }
        let windows = rule.paid.filter { $0.days.contains(WBTime.isoWeekday(date)) }
        if let next = windows.first(where: { at < instant(minute: UsualDay.minute($0.end)) }) {
            return tr("costDay", ["price": Parking.dollars(next.dailyCents)])
        }
        return windows.last.map { tr("costFreeAfter", ["time": time($0.end)]) } ?? tr("costFree")
    }

    /// `Usually full from 8:10 AM`, until the lot starts to empty.
    private func fullFrom(_ usual: UsualAt) -> String? {
        usual.fullFrom.map { tr("fullFrom", ["time": WBTime.full(instant(minute: $0), zone, style, lang: lang)]) }
    }

    func usual(_ usual: UsualAt) -> Parking.Line {
        line(L10n.tr(lang, usual.band.usualKey), fullFrom(usual) ?? spaces, cost())
    }

    func usualFacts(_ usual: UsualAt) -> [String] {
        let levels = usual.day.levels
        return [
            tr("arrive", ["time": WBTime.full(at, zone, style, lang: lang)]),
            fullFrom(usual),
            tr(
                "counted",
                [
                    "n": "\(levels.daysCounted)", "days": Parking.days(levels.days, lang: lang),
                    "first": WBTime.absoluteDate(levels.from, lang: lang), "last": WBTime.absoluteDate(levels.to, lang: lang),
                    "year": String(levels.to.prefix(4)),
                ]),
        ].compactMap { $0 }
    }

    /// The usual day by the clock hour, each at the fullest it gets.
    func hours(_ usual: UsualAt) -> [ParkingHour] {
        (0..<24).compactMap { hour in
            guard let percent = (hour * 60..<(hour + 1) * 60).compactMap(usual.day.level).max() else { return nil }
            let band = ParkingBand(percent: percent)
            let start = instant(minute: hour * 60)
            return ParkingHour(
                label: hour % 3 == 0 ? WBTime.clock(start, zone, style) : nil, percent: percent, band: band,
                here: usual.minute / 60 == hour,
                spoken: L10n.said(lang, "\(WBTime.full(start, zone, style, lang: lang)) · \(L10n.tr(lang, band.wordKey))"))
        }
    }
}
