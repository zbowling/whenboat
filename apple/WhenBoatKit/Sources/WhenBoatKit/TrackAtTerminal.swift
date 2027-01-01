import Foundation

// The track's captions while the rider is at the terminal
// (docs/design/track-continuum.md "At the terminal"): nothing there says when
// to leave for a boat that departs today, whatever boat the answer is about.
// Pinned by the `at-the-terminal-*` cases of service/fixtures/track/continuum.json;
// TypeScript and Kotlin implement the same rules.

extension Engine {
    /// What a boat's caption says instead of a leave time: the time left to your boat, as the panel's headline does,
    /// and for any other boat its arrival, as its row does, else its departure. Nil when the rider isn't at the
    /// terminal, for a boat that has left, and for one that departs after midnight or on another day, which keeps the
    /// usual time.
    /// Flow: docs/flows/track.md#place-boats-by-time-alone
    static func gateWords(_ b: RailBoat, _ e: Evaluated, _ words: RailWords) -> (status: String, spoken: [String])? {
        let (zone, style, lang, now) = (words.zone, words.style, words.lang, words.now)
        guard words.plan.trip?.atFrom == true, b.role != .departed,
            WBTime.localDate(e.effectiveDeparture, zone) == WBTime.localDate(now, zone)
        else { return nil }
        func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(lang, key, params) }
        if b.role == .primary {
            let left = Pace.departureCountdown(now: now, departure: e.effectiveDeparture, timeZone: zone, style: style, lang: lang).said
            return b.phase == .boarding
                ? (tr("track.status.yourBoatBoarding"), [tr("track.spoken.yourBoatBoarding"), left.spoken])
                : (left.text, [tr("track.spoken.yourBoat"), left.spoken])
        }
        func arrival(_ form: Labels.ArrivalStyle) -> Labels.Arrival? {
            Labels.arrival(e.sailing, now: now, timeZone: zone, clock: style, style: form, lang: lang)
        }
        let status = arrival(.row)?.text ?? tr("gate.departsAt", ["time": WBTime.clock(e.effectiveDeparture, zone, style)])
        let heard =
            arrival(.line)?.spoken ?? tr("gate.departsAt", ["time": WBTime.full(e.effectiveDeparture, zone, style, lang: lang)])
        return (status, (b.next ? [tr("track.spoken.nextOption")] : []) + [heard])
    }
}
