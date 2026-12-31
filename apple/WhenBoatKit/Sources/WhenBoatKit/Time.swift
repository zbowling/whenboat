// The injected clock, and how every surface reads and writes a time in the terminal's zone
// (docs/domain/leave-time.md).

import Foundation

/// The single source of "now". Production uses `.system`; tests, previews,
/// widgets and screenshots inject a fixed instant.
public struct WBClock: Sendable {
    public var now: @Sendable () -> Date
    public init(now: @escaping @Sendable () -> Date) { self.now = now }
    public static let system = Self { Date() }
    public static func fixed(_ date: Date) -> Self { Self { date } }
}

public enum ClockStyle: String, Codable, Sendable, CaseIterable {
    case h12, h24
    /// The device's preference, read once per call (not cached: users change it).
    public static var device: Self {
        let format = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? "h"
        return format.contains("a") ? .h12 : .h24
    }
}

/// Instant parsing and zone-aware formatting with no locale surprises:
/// every platform builds the same strings by hand (see docs/domain/leave-time.md).
public enum WBTime {
    /// Parses RFC 3339 like `2026-12-07T17:20:00-08:00` or `…Z` (optional fraction).
    public static func parse(_ s: String) -> Date? {
        let u = Array(s.utf8)
        func num(_ a: Int, _ n: Int) -> Int? {
            guard a + n <= u.count else { return nil }
            var v = 0
            for i in a..<(a + n) {
                let c = u[i]
                guard c >= 48, c <= 57 else { return nil }
                v = v * 10 + Int(c - 48)
            }
            return v
        }
        guard u.count >= 20, let y = num(0, 4), let mo = num(5, 2), let d = num(8, 2),
            let h = num(11, 2), let mi = num(14, 2), let se = num(17, 2)
        else { return nil }
        var i = 19
        var frac = 0.0
        if i < u.count, u[i] == UInt8(ascii: ".") {
            var scale = 0.1
            i += 1
            while i < u.count, u[i] >= 48, u[i] <= 57 { frac += Double(u[i] - 48) * scale; scale /= 10; i += 1 }
        }
        guard i < u.count else { return nil }
        var offset = 0
        if u[i] == UInt8(ascii: "Z") || u[i] == UInt8(ascii: "z") {
            offset = 0
        } else if u[i] == UInt8(ascii: "+") || u[i] == UInt8(ascii: "-"), let oh = num(i + 1, 2), let om = num(i + 4, 2) {
            offset = (oh * 3600 + om * 60) * (u[i] == UInt8(ascii: "-") ? -1 : 1)
        } else {
            return nil
        }
        let days = daysFromCivil(y, mo, d)
        let secs = Double(days) * 86400 + Double(h * 3600 + mi * 60 + se) - Double(offset) + frac
        return Date(timeIntervalSince1970: secs)
    }

    /// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
    static func daysFromCivil(_ y0: Int, _ m: Int, _ d: Int) -> Int {
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097 + doe - 719468
    }

    public struct Parts: Sendable { public var year, month, day, hour, minute, second: Int }

    public static func calendar(_ zone: String) -> Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: zone) ?? .gmt
        cal.locale = Locale(identifier: "en_US_POSIX")
        return cal
    }

    public static func parts(_ date: Date, _ zone: String) -> Parts {
        let c = calendar(zone).dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        return Parts(year: c.year!, month: c.month!, day: c.day!, hour: c.hour!, minute: c.minute!, second: c.second!)
    }

    public static func localDate(_ date: Date, _ zone: String) -> String {
        let p = parts(date, zone)
        return String(format: "%04d-%02d-%02d", p.year, p.month, p.day)
    }

    /// Instant for a wall-clock time in a zone (DST gap → the later instant).
    public static func instant(date: String, hour: Int, minute: Int, zone: String) -> Date {
        let (y, m, d) = ymd(date)
        var comps = DateComponents(year: y, month: m, day: d, hour: hour, minute: minute)
        comps.second = 0
        return calendar(zone).date(from: comps)!
    }

    /// The same time's second instant where the clocks go back over it (01:30 on that night), else nil.
    static func repeated(date: String, hour: Int, minute: Int, zone: String) -> Date? {
        let first = instant(date: date, hour: hour, minute: minute, zone: zone)
        let tz = calendar(zone).timeZone
        guard let change = tz.nextDaylightSavingTimeTransition(after: first) else { return nil }
        let back = tz.secondsFromGMT(for: first) - tz.secondsFromGMT(for: change)
        let second = first.addingTimeInterval(Double(back))
        return back > 0 && second >= change ? second : nil
    }

    /// The next terminal-local midnight after `date`: 00:00 on the following local day.
    /// "Today" changes there, so every surface that can't tick refreshes at it.
    public static func nextMidnight(after date: Date, _ zone: String) -> Date {
        instant(date: addDays(localDate(date, zone), 1), hour: 0, minute: 0, zone: zone)
    }

    static func ymd(_ date: String) -> (Int, Int, Int) {
        let parts = date.split(separator: "-").compactMap { Int($0) }
        return (parts[0], parts[1], parts[2])
    }

    public static func addDays(_ date: String, _ n: Int) -> String {
        let (y, m, d) = ymd(date)
        let days = daysFromCivil(y, m, d) + n
        // civil_from_days
        let z = days + 719468
        let era = (z >= 0 ? z : z - 146096) / 146097
        let doe = z - era * 146097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let dd = doy - (153 * mp + 2) / 5 + 1
        let mm = mp < 10 ? mp + 3 : mp - 9
        let yy = yoe + era * 400 + (mm <= 2 ? 1 : 0)
        return String(format: "%04d-%02d-%02d", yy, mm, dd)
    }

    public static func daysBetween(_ a: String, _ b: String) -> Int {
        let (ya, ma, da) = ymd(a)
        let (yb, mb, db) = ymd(b)
        return daysFromCivil(yb, mb, db) - daysFromCivil(ya, ma, da)
    }

    /// ISO weekday, Monday = 1 … Sunday = 7.
    public static func isoWeekday(_ date: String) -> Int {
        let (y, m, d) = ymd(date)
        let w = (daysFromCivil(y, m, d) % 7 + 7 + 3) % 7  // 1970-01-01 was a Thursday
        return w + 1
    }

    /// `5:20` or `17:20`: compact, no day period.
    public static func clock(_ date: Date, _ zone: String, _ style: ClockStyle) -> String {
        let p = parts(date, zone)
        switch style {
        case .h24: return String(format: "%02d:%02d", p.hour, p.minute)
        case .h12: return String(format: "%d:%02d", p.hour % 12 == 0 ? 12 : p.hour % 12, p.minute)
        }
    }

    /// `5:20 PM` or `17:20`: for notifications and confirmations; the day
    /// period comes from the catalog (`下午5:20`, `5:20 p. m.`).
    public static func full(_ date: Date, _ zone: String, _ style: ClockStyle, lang: String = "en") -> String {
        let p = parts(date, zone)
        switch style {
        case .h24: return String(format: "%02d:%02d", p.hour, p.minute)
        case .h12:
            return L10n.tr(
                lang, "time.withPeriod",
                [
                    "time": String(format: "%d:%02d", p.hour % 12 == 0 ? 12 : p.hour % 12, p.minute),
                    "period": L10n.tr(lang, p.hour < 12 ? "time.am" : "time.pm"),
                ])
        }
    }

    /// Which kind of day label a date gets, relative to `today`.
    public enum DayKind: String, Sendable { case today, tomorrow, weekday, date }

    public static func dayKind(_ date: String, today: String) -> DayKind {
        let diff = daysBetween(today, date)
        if diff == 0 { return .today }
        if diff == 1 { return .tomorrow }
        if (2...6).contains(diff) { return .weekday }
        return .date
    }

    /// `today`, `tomorrow`, `Mon` (within a week) or `Mon Dec 14`, in `lang`.
    public static func dayLabel(_ date: String, today: String, lang: String = "en") -> String {
        switch dayKind(date, today: today) {
        case .today: return L10n.tr(lang, "day.today")
        case .tomorrow: return L10n.tr(lang, "day.tomorrow")
        case .weekday: return L10n.tr(lang, "weekday.\(isoWeekday(date))")
        case .date: return absoluteDate(date, lang: lang)
        }
    }

    /// `Sun Dec 6` (`dom 6 dic`, `12月6日 週日`).
    public static func absoluteDate(_ date: String, lang: String = "en") -> String {
        let (_, m, d) = ymd(date)
        return L10n.tr(
            lang, "date.absolute",
            ["weekday": L10n.tr(lang, "weekday.\(isoWeekday(date))"), "month": L10n.tr(lang, "month.\(m)"), "day": "\(d)"])
    }

    /// A time with the day it falls on, when that isn't the day already
    /// named: `5:20` (`same`, a nil `date`), `tomorrow 5:20`, `Mon 5:20`;
    /// Spanish carries its `a las` here.
    public static func dayTime(_ time: String, date: String?, today: String, lang: String = "en") -> String {
        guard let date else { return L10n.tr(lang, "dayTime.same", ["time": time]) }
        switch dayKind(date, today: today) {
        case .today: return L10n.tr(lang, "dayTime.today", ["time": time])
        case .tomorrow: return L10n.tr(lang, "dayTime.tomorrow", ["time": time])
        case .weekday, .date: return L10n.tr(lang, "dayTime.on", ["day": dayLabel(date, today: today, lang: lang), "time": time])
        }
    }

    /// `tomorrow 7:00 AM ferry`, `Mon 7:00 AM shuttle`: a boat named with its day.
    public static func dayVehicle(_ noun: L10n.Noun, time: String, date: String, today: String, lang: String = "en") -> String {
        let n = noun.rawValue
        switch dayKind(date, today: today) {
        case .today: return L10n.tr(lang, "\(n).dayToday", ["time": time])
        case .tomorrow: return L10n.tr(lang, "\(n).dayTomorrow", ["time": time])
        case .weekday, .date: return L10n.tr(lang, "\(n).dayOn", ["day": dayLabel(date, today: today, lang: lang), "time": time])
        }
    }

    static let longWeekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    static let longMonths = [
        "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
    ]

    /// `Friday, December 4`: a heading a screen reader reads in full.
    public static func longDate(_ date: String) -> String {
        let (_, m, d) = ymd(date)
        return "\(longWeekdays[isoWeekday(date) - 1]), \(longMonths[m - 1]) \(d)"
    }

    /// `Pacific Time`: the catalog's name for the zone in `lang`, else the
    /// generic long English name.
    public static func zoneName(_ zone: String, lang: String = "en") -> String {
        let key = "zone.\(zone)"
        if engineCatalog["en"]?[key] != nil { return L10n.tr(lang, key) }
        return TimeZone(identifier: zone)?.localizedName(for: .generic, locale: Locale(identifier: "en_US")) ?? zone
    }

    /// `2026-12-07T17:20:00-08:00`: an instant written with the zone's offset.
    public static func rfc3339(_ date: Date, _ zone: String) -> String {
        let off = (TimeZone(identifier: zone) ?? .gmt).secondsFromGMT(for: date)
        let p = parts(date, zone)
        let sign = off < 0 ? "-" : "+"
        return String(
            format: "%04d-%02d-%02dT%02d:%02d:%02d%@%02d:%02d", p.year, p.month, p.day, p.hour, p.minute, p.second,
            sign, abs(off) / 3600, (abs(off) % 3600) / 60)
    }

    /// Whole milliseconds since 1970: instants compared at the fixtures' precision.
    public static func millis(_ date: Date) -> Int64 { Int64((date.timeIntervalSince1970 * 1000).rounded()) }

    /// Accessibility: `5:20 PM` always, regardless of compact display style.
    public static func spoken(_ date: Date, _ zone: String, _ style: ClockStyle, lang: String = "en") -> String {
        full(date, zone, style, lang: lang)
    }
}
