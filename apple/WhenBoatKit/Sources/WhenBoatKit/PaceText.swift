import Foundation

// The strings of section 3 (docs/domain/commute-model.md, a DRAFT built on
// its recommended defaults): what the pace does to the estimate in hand, the
// footnote's travel segment and the answer at the terminal. Engine strings,
// with 12 h, 24 h and spoken forms; UI code never rephrases them. Pinned by
// service/fixtures/pace/cases.json `paceEffect`, `footnote` and
// `atTerminalText`.

/// A string and what a screen reader says for it.
public struct Said: Hashable, Sendable {
    public var text: String
    public var spoken: String

    public init(text: String, spoken: String) { self.text = text; self.spoken = spoken }
}

/// What the footnote's travel segment is about.
public enum FootnoteBasis: Hashable, Sendable {
    /// An estimate. `from` is nil for `from here`, or the held band's fix
    /// time for `from where you were at …`.
    case band(mode: TravelMode, band: PaceMinutes, pace: String, from: Date?)
    case usual(UsualTime)
    /// Beyond the walk table, the drive figure as a floor.
    case driveFloor(minutes: Int)
    case atTerminal
}

/// The answer state at the terminal.
public struct AtTerminalText: Hashable, Sendable {
    public var headline: String
    public var detail: String
    public var next: String
    public var spoken: String
    /// The next instant the headline changes (the caller adds the band's
    /// expiry when `atFrom` came from a band).
    public var nextChange: Date
}

extension Pace {
    /// What the choice does to the estimate in hand, for the footer under
    /// `Your pace`: `From here now: 21 min → 17 min.` Nil with no band and at
    /// 100%. No times, so it is the same in 12 h and 24 h.
    public static func paceEffect(band: PaceMinutes?, pace: String) -> Said? {
        let percent = percent(pace)
        guard let band, percent != 100 else { return nil }
        let n = scaleMinutes(band, percent: percent)
        let least = floorWon(band, percent: percent) ? "at least " : ""
        return Said(
            text: "From here now: \(band.hiMinutes) min → \(least)\(n) min.",
            spoken: "From here now: \(Words.minutes(band.hiMinutes)), now \(least)\(Words.minutes(n)).")
    }

    /// One number, the one the leave time used: `21 min walk from here`,
    /// `17 min walk from here at your pace`, `at least 14 min walk from here`,
    /// `Your usual 21 min walk`, `15 min to the terminal`, then
    /// ` + 5 min early`. Nil at the terminal (no travel segment, no buffer).
    public static func travelFootnote(
        basis: FootnoteBasis, bufferMinutes: Int?, line: Int = 0, accessTo: AccessTarget, timeZone: String, style: ClockStyle
    ) -> Said? {
        var said: Said
        switch basis {
        case .atTerminal:
            return nil
        case .band(let mode, let band, let pace, let from):
            let percent = percent(pace)
            let n = scaleMinutes(band, percent: percent)
            let least = floorWon(band, percent: percent) ? "at least " : ""
            let paceWords = percent != 100 && least.isEmpty ? " at your pace" : ""
            func place(_ time: String?) -> String { time.map { "from where you were at \($0)" } ?? "from here\(paceWords)" }
            said = Said(
                text: "\(least)\(n) min \(mode.rawValue) \(place(from.map { WBTime.clock($0, timeZone, style) }))",
                spoken: "\(least)\(Words.possessive(n)) \(mode.rawValue) \(place(from.map { WBTime.full($0, timeZone, style) }))")
        case .usual(let usual):
            // `Your usual` only once a date before today gives the number: a first run's look isn't a habit yet.
            if usual.source == .learned, usual.pastDate, let mode = usual.mode {
                said = Said(
                    text: "Your usual \(usual.minutes) min \(mode.rawValue)",
                    spoken: "Your usual \(Words.possessive(usual.minutes)) \(mode.rawValue)")
            } else {
                said = toThe(accessTo, usual.minutes, least: "")
            }
        case .driveFloor(let minutes):
            said = toThe(accessTo, minutes, least: "at least ")
        }
        // The boarding-line allowance of the answer's sailing, between the travel and the buffer.
        let queue = Engine.lineWords(line)
        said = Said(text: said.text + queue.text, spoken: said.spoken + queue.spoken)
        let buffer = max(0, bufferMinutes ?? 0)
        guard buffer > 0 else { return said }
        return Said(text: "\(said.text) + \(buffer) min early", spoken: "\(said.spoken), plus \(Words.minutes(buffer)) early")
    }

    private static func toThe(_ accessTo: AccessTarget, _ minutes: Int, least: String) -> Said {
        Said(
            text: "\(least)\(minutes) min to the \(accessTo.rawValue)",
            spoken: "\(least)\(Words.minutes(minutes)) to the \(accessTo.rawValue)")
    }

    /// One sailing after the primary on the same service date.
    public struct NextFerry: Hashable, Sendable {
        /// Its scheduled departure: the boat's name.
        public var ferry: Date
        public var arrival: Date?
        public init(ferry: Date, arrival: Date?) { self.ferry = ferry; self.arrival = arrival }
    }

    /// The answer state `atTerminal`: `Departs in 8 min` / `You're at the
    /// terminal · 5:20 ferry` / `Then 6:05 ferry · arrives 6:30`. `departure`
    /// is the primary's effective departure and `ferry` its scheduled
    /// departure. Basis 0, no pace, no buffer.
    public static func atTerminalText(
        now: Date, departure: Date, ferry: Date, next: NextFerry?, accessTo: AccessTarget, timeZone: String, style: ClockStyle
    ) -> AtTerminalText {
        func clock(_ d: Date) -> String { WBTime.clock(d, timeZone, style) }
        func full(_ d: Date) -> String { WBTime.full(d, timeZone, style) }
        let departs = WBTime.millis(departure)
        let seconds = Travel.floorDiv(departs - WBTime.millis(now), 1000)
        let minutes = Int(Travel.floorDiv(seconds, 60))
        let (h, m) = (minutes / 60, minutes % 60)
        let headline: String
        let heard: String
        let nextChange: Int64
        if seconds < 60 {
            headline = "Departing now"
            heard = headline
            nextChange = departs
        } else if minutes < 180 {
            headline = h == 0 ? "Departs in \(m) min" : m == 0 ? "Departs in \(h) hr" : "Departs in \(h) hr \(m) min"
            let time = h == 0 ? Words.minutes(m) : m == 0 ? Words.hours(h) : "\(Words.hours(h)) \(Words.minutes(m))"
            heard = "Departs in \(time)"
            nextChange = departs - Int64(minutes) * 60_000 + 1
        } else {
            headline = "Departs at \(clock(departure))"
            heard = "Departs at \(full(departure))"
            nextChange = departs - 180 * 60_000 + 1
        }
        var then = "Last boat of the day"
        var heardThen = "Last boat of the day."
        if let next {
            then = "Then \(clock(next.ferry)) ferry" + (next.arrival.map { " · arrives \(clock($0))" } ?? "")
            heardThen = "Then the \(full(next.ferry)) ferry" + (next.arrival.map { " arrives at \(full($0))" } ?? "") + "."
        }
        return AtTerminalText(
            headline: headline, detail: "You're at the \(accessTo.rawValue) · \(clock(ferry)) ferry", next: then,
            spoken: "\(heard). You're at the \(accessTo.rawValue) for the \(full(ferry)) ferry. \(heardThen)",
            nextChange: WBTime.date(millis: nextChange))
    }
}
