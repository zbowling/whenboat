import Foundation

// The Apple Watch's own trip choice (docs/platforms/apple.md "The watch's own
// choice", and docs/design/surfaces.md):
//
// - the swap button reverses the trip on the wrist, and the picker (`Your
//   trips`, then `Leaving from`, then `Going to`) chooses another;
// - the choice is local to the watch: a file in the watch's App Group, beside
//   the decision, outside backups, never sent anywhere (the phone never learns
//   it, and it never feeds the trip memory);
// - it shows no caption (the engine's caption for a pick is none) and holds until
//   the phone sends a new decision whose trip differs, which then wins;
//   `Use iPhone's trip` clears it at once, and so does a swap or pick that
//   lands on the phone's own trip (`choosing`), and so does the phone's own
//   timeline reaching the chosen trip (`caughtUp` / `ended`, item W7);
// - the complications read the same file, so they follow the watch's choice.
//
// The phone's decision and settings are all the watch has: `Your trips` comes
// from the decision's legs, the seed and their reverses, never from the trip
// memory, which stays on the phone.

/// A trip chosen on the watch.
public struct WatchChoice: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "WatchChoice"
    public var from: String
    public var to: String
    public var setAt: Date

    public init(from: String, to: String, setAt: Date) { self.from = from; self.to = to; self.setAt = setAt }

    public var pair: TripPair { TripPair(from: from, to: to) }
}

public enum WatchTrip {
    /// How many trips `Your trips` lists at most: a short list on the wrist.
    public static let maxUsualTrips = 4

    /// The choice as the catalog names its terminals now, or nil when the
    /// pair is no longer served (a terminal gone, a route dropped): the
    /// watch then follows the phone again.
    public static func live(_ choice: WatchChoice?, catalog: TerminalCatalog?) -> TripPair? {
        guard let choice else { return nil }
        return served(choice.pair, catalog: catalog)
    }

    /// `pair` resolved through retirements when the catalog serves it, else nil.
    /// Without a catalog nothing can be checked, and nothing is offered.
    public static func served(_ pair: TripPair, catalog: TerminalCatalog?) -> TripPair? {
        guard let catalog, let from = catalog.resolved(pair.from), let to = catalog.resolved(pair.to), from != to,
            catalog.terminals.first(where: { $0.id == from })?.destinations.contains(to) == true
        else { return nil }
        return TripPair(from: from, to: to)
    }

    /// What the watch follows: its own choice as a one-leg decision (so it
    /// holds, with no later leg), else the phone's decision. The leg's
    /// minutes are the usual time the phone's decision has for that FROM,
    /// else the typed time; `TripSurface.leg` then keeps the longer of that
    /// and the typed time, as for every leg. The complications read this too.
    public static func decision(
        phone: TripDecision?, choice: WatchChoice?, settings: UserSettings, catalog: TerminalCatalog?
    ) -> TripDecision? {
        guard let choice, let pair = live(choice, catalog: catalog) else { return phone }
        let usual = TripSurface.usual(settings: settings.following(catalog), decision: phone, from: pair.from, catalog: catalog)
        let leg = TripLeg(
            at: choice.setAt, from: pair.from, to: pair.to, minutes: usual.minutes, mode: usual.source == .learned ? usual.mode : nil,
            pastDate: usual.pastDate)
        // Once the phone's own timeline reaches the chosen trip, the phone has
        // caught up: from that leg on the watch follows the phone again (the
        // complications' later entries too, not only the app after `ended`).
        if let phone, let caught = caughtUp(choice, phone: phone) {
            return phone.following(madeAt: choice.setAt, timeline: [leg] + phone.timeline.filter { $0.at >= caught.at })
        }
        return phone?.following(madeAt: choice.setAt, timeline: [leg]) ?? TripDecision(madeAt: choice.setAt, timeline: [leg])
    }

    /// The phone's first leg after the choice was made that is the chosen
    /// trip itself (item W7): e.g. a morning swap to the
    /// way home, then the phone's evening leg is that same trip.
    public static func caughtUp(_ choice: WatchChoice, phone: TripDecision?) -> TripLeg? {
        phone?.timeline.first { $0.at > choice.setAt && $0.pair == choice.pair }
    }

    /// Whether the choice has ended because the phone caught up by `now`:
    /// the app then clears it.
    public static func ended(_ choice: WatchChoice?, phone: TripDecision?, now: Date) -> Bool {
        guard let choice, let caught = caughtUp(choice, phone: phone) else { return false }
        return caught.at <= now
    }

    /// The watch app's state: `TripSurface.state` on `decision(…)`, with
    /// the engine's caption for a pick (none) while the watch's own choice
    /// is on screen, never the phone's (`NEAR YOU` belongs to its trip).
    /// Nil with no trip known: neither end has chosen one.
    public static func state(
        settings: UserSettings, store: SnapshotStore, phone: TripDecision?, choice: WatchChoice?, now: Date,
        deviceTimeZone: String = TimeZone.current.identifier, tooFarFlag: TooFarFlag? = nil, lang: String = "en"
    ) -> ClockState? {
        let catalog = store.terminals
        let followed = decision(phone: phone, choice: choice, settings: settings, catalog: catalog)
        guard TripSurface.known(settings: settings, store: store, decision: followed, now: now),
            var state = TripSurface.state(
                settings: settings, store: store, decision: followed, now: now, deviceTimeZone: deviceTimeZone,
                tooFarFlag: tooFarFlag, lang: lang)
        else { return nil }
        if !ended(choice, phone: phone, now: now), shows(choice, state: state, catalog: catalog) {
            let pick = TripChooser.caption(source: .pick, located: nil, lang: lang)
            state.caption = pick.caption
            state.spokenCaption = pick.spokenCaption
        }
        return state
    }

    /// Whether `state` shows the watch's own choice: a served choice that is
    /// the trip on screen. The caption and the picker's checkmarks go by it,
    /// so a stored choice the timetable no longer serves reads as following
    /// the phone (which it does).
    public static func shows(_ choice: WatchChoice?, state: ClockState?, catalog: TerminalCatalog?) -> Bool {
        guard let pair = live(choice, catalog: catalog), let state else { return false }
        return state.route.from == pair.from && state.route.to == pair.to
    }

    /// The trip the phone gives the watch now: what `Use iPhone's trip` shows; nil when the phone has none.
    public static func phoneTrip(
        settings: UserSettings, store: SnapshotStore, phone: TripDecision?, now: Date,
        deviceTimeZone: String = TimeZone.current.identifier
    ) -> TripPair? {
        state(settings: settings, store: store, phone: phone, choice: nil, now: now, deviceTimeZone: deviceTimeZone)
            .map { TripPair(from: $0.route.from, to: $0.route.to) }
    }

    /// The choice a swap or a pick of `pair` makes: nil when `pair` is the
    /// phone's trip now, so swapping back, or picking the phone's own trip,
    /// follows the phone again (the phone's later legs
    /// take over) instead of pinning that trip to the wrist.
    public static func choosing(_ pair: TripPair, phoneTrip: TripPair?, now: Date) -> WatchChoice? {
        pair == phoneTrip ? nil : WatchChoice(from: pair.from, to: pair.to, setAt: now)
    }

    /// The choice after the phone sends a decision. A decision equal to the
    /// one the watch holds is the same one sent again (on activation, with a
    /// settings change, in reply to the watch's request): the choice stays.
    /// A new decision whose trip at `now` is the one the old decision gave
    /// then leaves it too (the phone only decided again, on a refresh). A
    /// different trip at `now` (a new automatic choice, a pick on the phone),
    /// a first decision, or none at all (`Forget my trips`) wins: the choice
    /// is cleared.
    public static func afterPhone(_ choice: WatchChoice?, old: TripDecision?, new: TripDecision?, now: Date) -> WatchChoice? {
        guard let choice, let new else { return nil }
        if new == old { return choice }
        guard let old, let before = old.leg(at: now), let after = new.leg(at: now) else { return nil }
        return before.pair == after.pair ? choice : nil
    }

    /// The swap button: the trip on screen reversed, as the watch's own
    /// choice. Nil when the reverse isn't served (the button is then off).
    public static func swapped(_ shown: TripPair, catalog: TerminalCatalog?, now: Date) -> WatchChoice? {
        guard let back = served(shown.reversed, catalog: catalog) else { return nil }
        return WatchChoice(from: back.from, to: back.to, setAt: now)
    }

    /// `Your trips`: the phone's decision from the leg at `now` onward, then
    /// its earlier legs, then the seed, then each of those reversed. Only
    /// served pairs, each once, at most `maxUsualTrips`. Never the memory
    /// (it never leaves the phone).
    public static func usualTrips(phone: TripDecision?, settings: UserSettings, catalog: TerminalCatalog?, now: Date) -> [TripPair] {
        var forward: [TripPair] = []
        if let phone {
            let current = phone.timeline.lastIndex { $0.at <= now } ?? 0
            let legs = phone.timeline.isEmpty ? [] : Array(phone.timeline[current...]) + Array(phone.timeline[..<current])
            forward += legs.map(\.pair)
        }
        if let seed = settings.seed { forward.append(seed) }
        var out: [TripPair] = []
        for pair in forward + forward.map(\.reversed) {
            guard let p = served(pair, catalog: catalog), !out.contains(p) else { continue }
            out.append(p)
            if out.count == maxUsualTrips { break }
        }
        return out
    }

    /// `Leaving from`: every terminal with a boat to somewhere, by name as on the phone.
    public static func origins(catalog: TerminalCatalog?) -> [Terminal] {
        TerminalChoice.byName((catalog?.terminals ?? []).filter { !$0.destinations.isEmpty })
    }

    /// `Going to`: only the terminals served from `from`, by name.
    public static func destinations(from: String, catalog: TerminalCatalog?) -> [Terminal] {
        guard let catalog, let from = catalog.resolved(from) else { return [] }
        return TerminalChoice.destinations(from: from, in: catalog.terminals).filter { $0.id != from }
    }
}

extension TripFiles {
    /// The watch's own choice: beside the decision in the watch's App Group
    /// (the complications read it), outside backups, never sent anywhere.
    public static func watchChoice(appGroup: String?, demo: Bool = false) -> TripFileStore<WatchChoice> {
        TripFileStore(
            url: decision(appGroup: appGroup, demo: demo).url.deletingLastPathComponent().appendingPathComponent(watchChoiceFile))
    }

    public static let watchChoiceFile = "watch-choice.json"
}
