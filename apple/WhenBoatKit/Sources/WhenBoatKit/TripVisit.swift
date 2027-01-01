import Foundation

// The main screen's trip across one visit (docs/domain/commute-model.md
// section 2, "Nothing changes under the rider's thumb", and "A manual pick").
//
// - The trip is chosen again only when something the rider can see happen
//   changes: a new visit (the screen was shown), a newly located terminal or
//   a new fix (rule 5 reads it), On my way starting or ending, a pick or
//   `Closest to me`, the trip memory, the seed, location turned on or off, or
//   a new timetable. Never on a clock tick: rules that turn with the clock
//   (the way back, noon) apply the next time the screen is shown.
// - Each visit that shows a pick renews its `lastShownAt`, so a pick stays
//   while the rider keeps coming back to it, and lapses two hours after the
//   last visit that showed it.
// - At most one announcement per visit, and only when location changed the
//   trip within it. A rider's own pick, a new visit and a clock rule
//   announce nothing.

public struct TripVisit: Sendable {
    /// What one recompute of the main screen draws.
    public struct Outcome: Hashable, Sendable {
        /// The trip on screen.
        public var choice: TripChoice
        /// The pick to store: settled (a lapsed one erased, where the rider
        /// was filled in) and, on the first draw of a visit that shows it,
        /// renewed.
        public var pick: TripPick?
        /// `Now showing … to …`, to post politely, or nil.
        public var announcement: String?
    }

    struct Key: Hashable {
        var visit: Int
        var located: Located?
        var fix: TripChooser.Fix?
        var locationOn: Bool
        var trip: TripPair?
        var pick: TripPick?
        var memory: [TripEntry]
        var seed: TripPair?
        var data: String
    }

    /// The visit in progress: 0 before the main screen was first shown.
    public private(set) var number = 0
    private var last: (key: Key, choice: TripChoice)?
    private var announcedIn = -1

    public init() {}

    /// The keys differ only in the fix.
    static func onlyTheFix(_ a: Key, _ b: Key) -> Bool {
        var a = a
        a.fix = b.fix
        return a == b
    }

    /// The main screen was shown: a new visit.
    public mutating func show() { number += 1 }

    /// Reset: the next draw chooses afresh, as on a first launch.
    public mutating func reset() {
        last = nil
        announcedIn = -1
    }

    /// The trip for this recompute. `input.pick` is the stored pick; `data`
    /// names the timetable (a new one chooses again); `visible` is whether
    /// the main screen is showing (a pick is renewed only by a visit that
    /// shows it, never by a background refresh).
    /// Flow: docs/flows/trip.md#hold-the-trip-on-screen
    public mutating func choose(_ input: TripChooser.Input, data: String, locationOn: Bool, visible: Bool) -> Outcome {
        let key = Key(
            visit: number, located: input.located, fix: input.fix, locationOn: locationOn, trip: input.trip, pick: input.pick,
            memory: input.memory, seed: input.seed, data: data)
        if let last, last.key == key { return Outcome(choice: last.choice, pick: input.pick, announcement: nil) }
        var settled = input
        var pick = TripChooser.settle(input.pick, located: input.located, now: input.now)
        settled.pick = pick
        if let last, Self.onlyTheFix(last.key, key), TripChooser.neverTowardsHere(settled, last.choice) == last.choice {
            // A new fix, and nothing else, that leaves the trip on screen as it is (rule 5): the clock rules wait for a show.
            var stored = last.key
            stored.fix = key.fix
            self.last = (stored, last.choice)
            return Outcome(choice: last.choice, pick: input.pick, announcement: nil)
        }
        let choice = TripChooser.choose(settled)
        let firstOfVisit = last?.key.visit != number
        if firstOfVisit, visible, choice.source == .pick, var shown = pick {
            shown.lastShownAt = input.now
            pick = shown
        }
        var announcement: String?
        if let last, !firstOfVisit, announcedIn != number {
            var onlyLocated = last.key
            onlyLocated.located = key.located
            onlyLocated.fix = key.fix
            if onlyLocated == key,
                let words = TripChooser.announcement(
                    previous: last.choice, next: choice, catalog: input.catalog, lang: input.lang)
            {
                announcement = words
                announcedIn = number
            }
        }
        var stored = key
        stored.pick = pick
        last = (stored, choice)
        return Outcome(choice: choice, pick: pick, announcement: announcement)
    }
}
