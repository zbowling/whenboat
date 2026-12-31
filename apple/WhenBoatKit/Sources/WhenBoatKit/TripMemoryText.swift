import Foundation

// `Trips WhenBoat remembers` (docs/domain/commute-model.md "Trip memory"):
// every field of an entry in words, so nothing is stored that the list
// doesn't show. UI labels (spec copy), kept here so one test can fail when a
// field is added to `TripEntry` without a word for it.

/// One remembered trip as the list prints it.
public struct TripMemoryRow: Hashable, Sendable, Identifiable {
    public var id: String
    /// `Friday, December 4`: the entry's date (the list groups by it, under this heading).
    public var date: String
    /// `Alameda Seaplane Lagoon → San Francisco`.
    public var title: String
    /// `around 6:45 AM · boat around 7:15 AM · nearest Alameda Seaplane Lagoon · 12 min walk away`.
    public var detail: String
    /// `you picked this`, `WhenBoat's guess` or `from your old commute`; nil for a plain look.
    public var kind: String?
    /// The whole row as a screen reader says it.
    public var spoken: String
}

/// The list's own words (spec copy) in the app's language: the app builds
/// them from its String Catalog (`TripMemoryWords.localized` in the app
/// target, so WhenBoat and Woodstock each use their own catalog); English
/// by default. `lang` is the engine language for the times, the way of
/// getting there, the spoken route and the dates (docs/localization.md).
public struct TripMemoryWords: Sendable {
    public var lang = "en"
    public var today = "Today"
    public var yesterday = "Yesterday"
    public var around: @Sendable (String) -> String = { "around \($0)" }
    /// `6:45 to 7:30 AM`.
    public var span: @Sendable (String, String) -> String = { "\($0) to \($1)" }
    public var boat: @Sendable (String) -> String = { "boat around \($0)" }
    public var nearest: @Sendable (String) -> String = { "nearest \($0)" }
    /// `12 min walk away`: the minutes and the engine's word for the way there.
    public var away: @Sendable (Int, String) -> String = { "\($0) min \($1) away" }
    public var awaySpoken: @Sendable (Int, String) -> String = { "\($0) minute \($1) away" }
    public var picked = "you picked this"
    /// `WhenBoat's guess`, with the app's name.
    public var guess: @Sendable (String) -> String = { "\($0)'s guess" }
    public var seeded = "from your old commute"
    public var pickAt: @Sendable (String) -> String = { "your choice at \($0)" }
    public var pickNear: @Sendable (String) -> String = { "picked near \($0)" }
    public var pickOr = " or "
    public var pickKept = "kept for 2 hours after you last look"

    public init() {}

    public static let english = Self()
}

public enum TripMemoryText {
    /// The stored fields the row has words for: a new field of `TripEntry`
    /// must be added here and to `row` (`TripMemoryTextTests`).
    public static let printedFields: Set<String> = [
        "date", "near", "from", "to", "firstAt", "lastAt", "boatAt", "picked", "guessed", "est", "seeded",
    ]

    /// `6:45 AM` for a minute of the day on a date (1440 is the next midnight).
    static func time(_ minutes: Int, date: String, zone: String, style: ClockStyle, lang: String = "en") -> String {
        let day = minutes >= 1440 ? WBTime.addDays(date, 1) : date
        let m = minutes >= 1440 ? minutes - 1440 : minutes
        return WBTime.full(WBTime.instant(date: day, hour: m / 60, minute: m % 60, zone: zone), zone, style, lang: lang)
    }

    /// The route as a screen reader says it: the engine's `route.spoken` (`Seaplane to Ferry Building`).
    static func spokenPair(_ from: String, _ to: String, lang: String) -> String {
        L10n.tr(lang, "route.spoken", ["from": from, "to": to])
    }

    public static func row(
        _ e: TripEntry, index: Int, name: (String) -> String, appName: String, timeZone: String, style: ClockStyle,
        words: TripMemoryWords = .english
    ) -> TripMemoryRow {
        let lang = words.lang
        var parts: [String] = []
        let first = time(e.firstAt, date: e.date, zone: timeZone, style: style, lang: lang)
        let last = time(e.lastAt, date: e.date, zone: timeZone, style: style, lang: lang)
        if e.firstAt == e.lastAt {
            parts.append(words.around(first))
        } else {
            // `6:45 to 7:30 AM`: the day period once when both share it.
            var lead = first
            for key in ["time.am", "time.pm"] {
                let period = " " + L10n.tr(lang, key)
                if first.hasSuffix(period), last.hasSuffix(period) { lead = String(first.dropLast(period.count)) }
            }
            parts.append(words.span(lead, last))
        }
        if let boat = e.boatAt { parts.append(words.boat(time(boat, date: e.date, zone: timeZone, style: style, lang: lang))) }
        if let near = e.near { parts.append(words.nearest(name(near))) }
        var spokenParts = parts
        if let est = e.est {
            // The estimate as it was kept: its minutes and the engine's word for the way of getting
            // there (`12 min walk away`, `12 min bike ride away`, as on Android and the web). Its floor
            // has no words (commute-model.md "Trip memory").
            parts.append(words.away(est.hi, est.mode.noun(lang)))
            spokenParts.append(words.awaySpoken(est.hi, est.mode.noun(lang)))
        }
        // Exactly one, in the spec's order (as on Android and the web).
        let kind: String? = e.picked ? words.picked : e.guessed ? words.guess(appName) : e.seeded ? words.seeded : nil
        let title = "\(name(e.from)) → \(name(e.to))"
        // The grouping key the list's sections match on (the heading is `heading`).
        let date = WBTime.longDate(e.date)
        let detail = parts.joined(separator: " · ")
        // `Alameda Seaplane Lagoon to San Francisco, around 6:45 AM, …, 12 minute walk away, you picked this.`
        // The day is the heading above it, so the row doesn't repeat it.
        let spoken =
            ([spokenPair(name(e.from), name(e.to), lang: lang)] + spokenParts + [kind].compactMap { $0 })
            .joined(separator: L10n.tr(lang, "punct.spokenSeparator")) + L10n.tr(lang, "punct.sentenceEnd")
        return TripMemoryRow(
            id: "\(index)|\(e.date)|\(e.near ?? "")|\(e.from)|\(e.to)", date: date, title: title, detail: detail, kind: kind,
            spoken: spoken)
    }

    /// The day heading: `Today`, `Yesterday`, else `Friday, December 4` (as on
    /// Android and the web). Other languages name the day from the engine
    /// catalog (`absoluteDate`), never the platform's locale data.
    public static func heading(_ date: String, today: String, words: TripMemoryWords = .english) -> String {
        if date == today { return words.today }
        if date == WBTime.addDays(today, -1) { return words.yesterday }
        return words.lang == "en" ? WBTime.longDate(date) : WBTime.absoluteDate(date, lang: words.lang)
    }

    /// The stored pick while there is one: device data like the memory, so
    /// the list names it (commute-model.md, Pinned), in the web's and
    /// Android's words, under `Your choice now`.
    public static func pickRow(
        _ pick: TripPick, name: (String) -> String, timeZone: String, style: ClockStyle, words: TripMemoryWords = .english
    ) -> TripMemoryRow {
        let at = WBTime.full(pick.setAt, timeZone, style, lang: words.lang)
        var parts = [words.pickAt(at)]
        if !pick.at.isEmpty { parts.append(words.pickNear(pick.at.map(name).joined(separator: words.pickOr))) }
        parts.append(words.pickKept)
        let title = "\(name(pick.from)) → \(name(pick.to))"
        return TripMemoryRow(
            id: "pick", date: "", title: title, detail: parts.joined(separator: " · "), kind: nil,
            spoken: ([spokenPair(name(pick.from), name(pick.to), lang: words.lang)] + parts)
                .joined(separator: L10n.tr(words.lang, "punct.spokenSeparator")) + L10n.tr(words.lang, "punct.sentenceEnd"))
    }
}
