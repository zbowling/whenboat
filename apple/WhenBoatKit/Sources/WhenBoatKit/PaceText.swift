import Foundation

// Words what the pace does to the estimate in hand, the footnote's travel segment and
// the answer at the terminal (docs/domain/commute-model.md section 3). Engine strings,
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
    /// The next line's own part of `spoken`, a whole sentence.
    public var spokenNext: String
    /// The next instant the headline changes (the caller adds the band's
    /// expiry when `atFrom` came from a band).
    public var nextChange: Date
}

extension Pace {
    /// What the choice does to the estimate in hand, for the footer under
    /// `Your pace`: `From here now: 21 min → 17 min.` Nil with no band and at
    /// 100%. No times, so it is the same in 12 h and 24 h.
    public static func paceEffect(band: PaceMinutes?, pace: String, lang: String = "en") -> Said? {
        let percent = percent(pace)
        guard let band, percent != 100 else { return nil }
        let n = scaleMinutes(band, percent: percent)
        let which = floorWon(band, percent: percent) ? "effectAtLeast" : "effect"
        let params = ["hi": "\(band.hiMinutes)", "n": "\(n)"]
        return Said(text: L10n.tr(lang, "pace.\(which)", params), spoken: L10n.tr(lang, "pace.spoken.\(which)", params))
    }

    /// One number, the one the leave time used: `21 min walk from here`,
    /// `17 min walk from here at your pace`, `at least 14 min walk from here`,
    /// `Your usual 21 min walk`, `15 min to the terminal`, then
    /// ` + 5 min early`. Nil at the terminal (no travel segment, no buffer).
    public static func travelFootnote(
        basis: FootnoteBasis, bufferMinutes: Int?, accessTo: AccessTarget, timeZone: String, style: ClockStyle,
        lang: String = "en"
    ) -> Said? {
        func words(_ key: String, _ params: [String: String]) -> Said {
            Said(text: L10n.tr(lang, "footnote.\(key)", params), spoken: L10n.tr(lang, "footnote.spoken.\(key)", params))
        }
        var said: Said
        let to = accessTo == .dock ? "Dock" : "Terminal"
        switch basis {
        case .atTerminal:
            return nil
        case .band(let mode, let band, let pace, let from):
            let percent = percent(pace)
            let n = "\(scaleMinutes(band, percent: percent))"
            let least = floorWon(band, percent: percent)
            let way = mode.noun(lang)
            if let from {
                let key = least ? "fromWhereAtLeast" : "fromWhere"
                said = Said(
                    text: L10n.tr(lang, "footnote.\(key)", ["n": n, "mode": way, "time": WBTime.clock(from, timeZone, style)]),
                    spoken: L10n.tr(
                        lang, "footnote.spoken.\(key)", ["n": n, "mode": way, "time": WBTime.full(from, timeZone, style, lang: lang)]))
            } else {
                said = words(least ? "fromHereAtLeast" : percent != 100 ? "fromHerePace" : "fromHere", ["n": n, "mode": way])
            }
        case .usual(let usual):
            // `Your usual` only once a date before today gives the number: a first run's look isn't a habit yet.
            if usual.source == .learned, usual.pastDate, let mode = usual.mode {
                said = words("usual", ["n": "\(usual.minutes)", "mode": mode.noun(lang)])
            } else {
                said = words("to\(to)", ["n": "\(usual.minutes)"])
            }
        case .driveFloor(let minutes):
            said = words("atLeastTo\(to)", ["n": "\(minutes)"])
        }
        let buffer = max(0, bufferMinutes ?? 0)
        guard buffer > 0 else { return said }
        let early = Engine.plusWords(lang, Engine.segmentWords(lang, "early", buffer))
        return Said(text: said.text + early.text, spoken: said.spoken + early.spoken)
    }

    /// One sailing after the primary on the same service date.
    public struct NextFerry: Hashable, Sendable {
        /// Its scheduled departure: the boat's name.
        public var ferry: Date
        public var arrival: Date?
        public init(ferry: Date, arrival: Date?) { self.ferry = ferry; self.arrival = arrival }
    }

    /// The time left to a departure, for a rider with no way to go: `Departs in 32 min`, `Departs at 4:35` from 3
    /// hours out, `Departing now` in the last minute. The panel's headline at the terminal, and your boat's caption
    /// on the track there. `nextChange` is when the words change.
    static func departureCountdown(
        now: Date, departure: Date, timeZone: String, style: ClockStyle, lang: String
    ) -> (said: Said, nextChange: Date) {
        let departs = WBTime.millis(departure)
        let seconds = Travel.floorDiv(departs - WBTime.millis(now), 1000)
        let minutes = Int(Travel.floorDiv(seconds, 60))
        if seconds < 60 {
            let words = L10n.tr(lang, "gate.departingNow")
            return (Said(text: words, spoken: words), departure)
        }
        guard minutes < 180 else {
            func at(_ time: String) -> String { L10n.tr(lang, "gate.departsAt", ["time": time]) }
            return (
                Said(text: at(WBTime.clock(departure, timeZone, style)), spoken: at(WBTime.full(departure, timeZone, style, lang: lang))),
                WBTime.date(millis: departs - 180 * 60_000 + 1)
            )
        }
        let (h, m) = (minutes / 60, minutes % 60)
        let key = h == 0 ? "departsInMin" : m == 0 ? "departsInHr" : "departsInHrMin"
        let params = ["n": "\(m)", "h": "\(h)", "m": "\(m)"]
        return (
            Said(text: L10n.tr(lang, "gate.\(key)", params), spoken: L10n.tr(lang, "gate.spoken.\(key)", params)),
            WBTime.date(millis: departs - Int64(minutes) * 60_000 + 1)
        )
    }

    /// The boat after the answer's, with no leave time: `Then 6:05 ferry · arrives 6:30`, or `Then 6:05 ferry` with no
    /// arrival in the timetable. `spoken` is the whole sentence, `Then the 6:05 PM ferry arrives at 6:30 PM.` `t` writes
    /// the times.
    static func thenLine(_ next: NextFerry, lang: String, spoken: Bool, _ t: (Date) -> String) -> String {
        let key = spoken ? "gate.spoken" : "gate"
        let ferry = L10n.vehicle(lang, .ferry, spoken ? .theTime : .time, time: t(next.ferry))
        guard let arrival = next.arrival else { return L10n.tr(lang, "\(key).then", ["ferry": ferry]) }
        return L10n.tr(lang, "\(key).thenArrives", ["ferry": ferry, "time": t(arrival)])
    }

    /// The answer state `atTerminal`: `Departs in 8 min` / `You're at the
    /// terminal · 5:20 ferry` / `Then 6:05 ferry · arrives 6:30`. `departure`
    /// is the primary's effective departure and `ferry` its scheduled
    /// departure. Basis 0, no pace, no buffer. `gate` ends the detail. `boat`
    /// replaces `You're at the terminal` for a rider who isn't there (the
    /// answer state `untimed`).
    public static func atTerminalText(
        now: Date, departure: Date, ferry: Date, next: NextFerry?, accessTo: AccessTarget, timeZone: String, style: ClockStyle,
        lang: String = "en", boat: Said? = nil, gate: String? = nil
    ) -> AtTerminalText {
        func clock(_ d: Date) -> String { WBTime.clock(d, timeZone, style) }
        func full(_ d: Date) -> String { WBTime.full(d, timeZone, style, lang: lang) }
        let left = departureCountdown(now: now, departure: departure, timeZone: timeZone, style: style, lang: lang)
        let at = accessTo == .dock ? "atDock" : "atTerminal"
        let detail =
            boat?.text
            ?? L10n.afterGate(lang, L10n.tr(lang, "gate.\(at)", ["ferry": L10n.vehicle(lang, .ferry, .time, time: clock(ferry))]), gate)
        // The sentence ends itself, so the gate goes in with the ferry.
        let heardFerry = L10n.said(lang, L10n.afterGate(lang, L10n.vehicle(lang, .ferry, .theTime, time: full(ferry)), gate))
        let heardDetail = boat?.spoken ?? L10n.tr(lang, "gate.spoken.\(at)", ["ferry": heardFerry])
        let then = next.map { thenLine($0, lang: lang, spoken: false, clock) } ?? L10n.tr(lang, "answer.lastBoat")
        let heardThen = next.map { thenLine($0, lang: lang, spoken: true, full) } ?? L10n.tr(lang, "gate.spoken.lastBoat")
        return AtTerminalText(
            headline: left.said.text, detail: detail, next: then,
            spoken: L10n.tr(lang, "gate.spoken", ["headline": left.said.spoken, "detail": heardDetail, "then": heardThen]),
            spokenNext: heardThen, nextChange: left.nextChange)
    }
}
