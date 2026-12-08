import Foundation

// `Trips WhenBoat remembers` (docs/domain/commute-model.md "Trip memory"):
// every field of an entry in words, so nothing is stored that the list
// doesn't show. UI labels (owner copy), kept here so one test can fail when a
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

public enum TripMemoryText {
    /// The stored fields the row has words for: a new field of `TripEntry`
    /// must be added here and to `row` (`TripMemoryTextTests`).
    public static let printedFields: Set<String> = [
        "date", "near", "from", "to", "firstAt", "lastAt", "boatAt", "picked", "guessed", "est", "seeded",
    ]

    /// `6:45 AM` for a minute of the day on a date (1440 is the next midnight).
    static func time(_ minutes: Int, date: String, zone: String, style: ClockStyle) -> String {
        let day = minutes >= 1440 ? WBTime.addDays(date, 1) : date
        let m = minutes >= 1440 ? minutes - 1440 : minutes
        return WBTime.full(WBTime.instant(date: day, hour: m / 60, minute: m % 60, zone: zone), zone, style)
    }

    public static func row(
        _ e: TripEntry, index: Int, name: (String) -> String, appName: String, timeZone: String, style: ClockStyle
    ) -> TripMemoryRow {
        var parts: [String] = []
        let first = time(e.firstAt, date: e.date, zone: timeZone, style: style)
        let last = time(e.lastAt, date: e.date, zone: timeZone, style: style)
        if e.firstAt == e.lastAt {
            parts.append("around \(first)")
        } else {
            // `6:45 to 7:30 AM`: the day period once when both share it.
            var lead = first
            for period in [" AM", " PM"] where first.hasSuffix(period) && last.hasSuffix(period) {
                lead = String(first.dropLast(period.count))
            }
            parts.append("\(lead) to \(last)")
        }
        if let boat = e.boatAt { parts.append("boat around \(time(boat, date: e.date, zone: timeZone, style: style))") }
        if let near = e.near { parts.append("nearest \(name(near))") }
        var spokenParts = parts
        if let est = e.est {
            // The estimate as it was kept: its minutes and the engine's word for the way of getting
            // there (`12 min walk away`, `12 min bike ride away`, as on Android and the web). Its floor
            // has no words yet: owner copy still to be written (commute-model.md "Trip memory").
            parts.append("\(est.hi) min \(est.mode.word) away")
            spokenParts.append("\(est.hi) minute \(est.mode.word) away")
        }
        // Exactly one, in the spec's order (as on Android and the web).
        let kind: String? =
            e.picked ? "you picked this" : e.guessed ? "\(appName)'s guess" : e.seeded ? "from your old commute" : nil
        let title = "\(name(e.from)) → \(name(e.to))"
        let date = WBTime.longDate(e.date)
        let detail = parts.joined(separator: " · ")
        // `Alameda Seaplane Lagoon to San Francisco, around 6:45 AM, …, 12 minute walk away, you picked this.`
        // The day is the heading above it, so the row doesn't repeat it.
        let spoken = (["\(name(e.from)) to \(name(e.to))"] + spokenParts + [kind].compactMap { $0 }).joined(separator: ", ") + "."
        return TripMemoryRow(
            id: "\(index)|\(e.date)|\(e.near ?? "")|\(e.from)|\(e.to)", date: date, title: title, detail: detail, kind: kind,
            spoken: spoken)
    }

    /// The day heading: `Today`, `Yesterday`, else `Friday, December 4` (as on Android and the web).
    public static func heading(_ date: String, today: String) -> String {
        date == today ? "Today" : date == WBTime.addDays(today, -1) ? "Yesterday" : WBTime.longDate(date)
    }

    /// The stored pick while there is one: device data like the memory, so
    /// the list names it (commute-model.md, Pinned), in the web's and
    /// Android's words, under `Your choice now`.
    public static func pickRow(_ pick: TripPick, name: (String) -> String, timeZone: String, style: ClockStyle) -> TripMemoryRow {
        let at = WBTime.full(pick.setAt, timeZone, style)
        var parts = ["your choice at \(at)"]
        if !pick.at.isEmpty { parts.append("picked near \(pick.at.map(name).joined(separator: " or "))") }
        parts.append("kept for 2 hours after you last look")
        let title = "\(name(pick.from)) → \(name(pick.to))"
        return TripMemoryRow(
            id: "pick", date: "", title: title, detail: parts.joined(separator: " · "), kind: nil,
            spoken: (["\(name(pick.from)) to \(name(pick.to))"] + parts).joined(separator: ", ") + ".")
    }
}
