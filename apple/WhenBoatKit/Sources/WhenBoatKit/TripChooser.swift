import Foundation

// chooseTrip (docs/domain/commute-model.md section 1, "Which trip"): FROM
// and TO. The first rule that
// applies wins: a trip in progress, a live manual pick, a located terminal
// (the way back today, a habit from here, the default destination), then
// with no location the trip last looked at, the way back, and the time of
// day. Pure, with the injected `now`. Pinned by
// service/fixtures/trip/cases.json `chooseTrip`.

extension TripChooser {
    /// `chooseTrip(input)`.
    public static func choose(_ input: Input) -> TripChoice {
        let scene = Scene(input)
        return scene.neverTowardsHere(byRules(input, scene))
    }

    /// Rule 5 alone, on a choice already made (`TripVisit`: whether a new
    /// fix turns the trip on screen round).
    public static func neverTowardsHere(_ input: Input, _ choice: TripChoice) -> TripChoice {
        Scene(input).neverTowardsHere(choice)
    }

    /// Rules 1 to 4.
    static func byRules(_ input: Input, _ scene: Scene) -> TripChoice {
        let catalog = input.catalog
        // Flow: docs/flows/trip.md#keep-a-trip-in-progress
        // 1. A trip in progress keeps its terminals until it ends.
        if let trip = input.trip { return scene.result(TripPair(from: catalog.current(trip.from), to: catalog.current(trip.to)), .trip) }
        // 2. A manual pick that is still live.
        if var pick = input.pick {
            pick.from = catalog.current(pick.from)
            pick.to = catalog.current(pick.to)
            pick.at = pick.at.map(catalog.current)
            if pickLive(pick, located: scene.located, now: scene.now) {
                return scene.result(TripPair(from: pick.from, to: pick.to), .pick, until: WBTime.millis(pick.lastShownAt) + scene.keep)
            }
        }
        // 3. A located terminal, or the candidates it is between.
        if let located = scene.located, let choice = scene.near(located) { return choice }
        // 4. No located terminal: memory and the time of day.
        return scene.lookedAt() ?? scene.timeOfDay()
    }

    /// A manual pick is live while the rider keeps coming back to it and
    /// hasn't been seen at a different terminal.
    /// Flow: docs/flows/trip.md#settle-a-pick
    static func pickLive(_ pick: TripPick, located: Located?, now: Int64) -> Bool {
        guard now < WBTime.millis(pick.lastShownAt) + Int64(TripConstants.keepHours) * 3_600_000 else { return false }
        if now < WBTime.millis(pick.setAt) + Int64(TripConstants.pickGraceMinutes) * 60_000 { return true }
        guard let located, let terminal = located.terminal, located.confirmed else { return true }
        return terminal == pick.from || pick.at.contains(terminal)
    }

    /// An entry with its place in the list, so "most recently" has one
    /// order: the date, the last look, then the list.
    struct Placed {
        var entry: TripEntry
        var index: Int

        var pair: TripPair { TripPair(from: entry.from, to: entry.to) }

        func later(than other: Self) -> Bool {
            if entry.date != other.entry.date { return entry.date > other.entry.date }
            if entry.lastAt != other.entry.lastAt { return entry.lastAt > other.entry.lastAt }
            return index > other.index
        }

        static func latest(_ list: [Self]) -> Self? {
            list.reduce(nil) { best, p in best.map { p.later(than: $0) ? p : $0 } ?? p }
        }

        var weight: Int {
            entry.picked ? TripConstants.weightPicked : entry.guessed ? TripConstants.weightGuessed : TripConstants.weightLooked
        }

        /// The pair with the highest score (ties: the pair looked at most
        /// recently), or nil when there is no entry.
        static func top(_ list: [Self]) -> (pair: TripPair, score: Int)? {
            var order: [TripPair] = []
            var seen: [TripPair: (score: Int, last: Self)] = [:]
            for p in list {
                if let s = seen[p.pair] {
                    seen[p.pair] = (s.score + p.weight, p.later(than: s.last) ? p : s.last)
                } else {
                    order.append(p.pair)
                    seen[p.pair] = (p.weight, p)
                }
            }
            var best: (pair: TripPair, score: Int, last: Self)?
            for pair in order {
                guard let c = seen[pair] else { continue }
                if let b = best, !(c.score > b.score || (c.score == b.score && c.last.later(than: b.last))) { continue }
                best = (pair, c.score, c.last)
            }
            return best.map { ($0.pair, $0.score) }
        }
    }

    /// One call's inputs, read once: the memory with current ids, today's
    /// entries and the ones that still score.
    struct Scene {
        let input: Input
        let now: Int64
        let today: String
        let placed: [Placed]
        let todays: [Placed]
        let scored: [Placed]
        /// `located` with its ids followed through the catalog's retirements.
        let located: Located?
        let keep = Int64(TripConstants.keepHours) * 3_600_000

        init(_ input: Input) {
            self.input = input
            now = WBTime.millis(input.now)
            let today = WBTime.localDate(input.now, input.timeZone)
            self.today = today
            let catalog = input.catalog
            placed = input.memory.enumerated().map { index, e in
                var entry = e
                entry.near = e.near.map(catalog.current)
                entry.from = catalog.current(e.from)
                entry.to = catalog.current(e.to)
                return Placed(entry: entry, index: index)
            }
            todays = placed.filter { $0.entry.date == today }
            scored = placed.filter { (0...TripConstants.scoreDays).contains(WBTime.daysBetween($0.entry.date, today)) }
            located = input.located.map { l in
                var mapped = l
                mapped.terminal = l.terminal.map(catalog.current)
                mapped.candidates = l.candidates.map(catalog.current)
                return mapped
            }
        }

        func result(_ pair: TripPair, _ source: TripSource, until: Int64? = nil, guessed: Bool = false) -> TripChoice {
            let caption = TripChooser.caption(source: source, located: located, lang: input.lang)
            return TripChoice(
                from: pair.from, to: pair.to, source: source, guessed: guessed, caption: caption.caption,
                spokenCaption: caption.spokenCaption, nextChange: until.map(WBTime.date(millis:)))
        }

        /// The instant of a minute of the day on a terminal-local date (1440
        /// is the next midnight).
        func at(_ date: String, _ minutes: Int) -> Int64 {
            let day = minutes >= 1440 ? WBTime.addDays(date, 1) : date
            let m = minutes >= 1440 ? minutes - 1440 : minutes
            return WBTime.millis(WBTime.instant(date: day, hour: m / 60, minute: m % 60, zone: input.timeZone))
        }

        var midnight: Int64 { at(today, 1440) }
        var noon: Int64 { at(today, TripConstants.noonMinutes) }

        /// The engine never turns a trip round onto a pair the catalog has no
        /// service for.
        func served(_ pair: TripPair) -> Bool { input.catalog.pairs.contains(pair) }

        /// A pair's last departure on a service date, from the board summary;
        /// none when the catalog has no service for the pair.
        func last(_ pair: TripPair, _ date: String) -> LastDeparture {
            guard served(pair) else { return .none }
            guard let day = input.boards.first(where: { $0.from == pair.from && $0.to == pair.to })?.days.first(where: { $0.date == date }),
                day.status != .notCovered, day.status != .unknown
            else { return .unknown }
            guard day.status == .service, day.sailings > 0, let at = day.lastDeparture else { return .none }
            return .at(at)
        }

        /// Until when the way back applies today: the last boat back, and at
        /// least 8 PM.
        func backUntil(_ back: TripPair) -> (last: LastDeparture, until: Int64) {
            let last = last(back, today)
            switch last {
            case .unknown: return (last, midnight)
            case .none: return (last, noon)
            case .at(let at): return (last, max(WBTime.millis(at), self.at(today, TripConstants.eveningFloorMinutes)))
            }
        }

        // MARK: 3. Located

        /// Flow: docs/flows/trip.md#start-from-the-located-terminal
        func near(_ located: Located) -> TripChoice? {
            let catalog = input.catalog
            let here = located.terminal.map { [$0] } ?? located.candidates
            guard !here.isEmpty else { return nil }
            // Return: today beats habit. Never onto a pair without service.
            if let came = Placed.latest(todays.filter { here.contains($0.entry.to) && served($0.pair.reversed) }) {
                return result(came.pair.reversed, .near)
            }
            // Habit is keyed by where the rider was, not by FROM.
            let byFrom = located.terminal == nil || TripConstants.memoryShape == .pairsAndTimes
            let nearHere = scored.filter { p in
                (p.entry.near.map(here.contains) ?? false) || (byFrom && here.contains(p.entry.from))
            }
            if let habit = newHabit(nearHere) { return result(habit, .near) }
            if let habit = Placed.top(nearHere), habit.score > 0 { return result(habit.pair, .near) }
            // Default: a guess, from the terminal (or the quickest candidate to reach).
            for from in here {
                let to = TripChooser.defaultDestination(
                    catalog: catalog, boards: input.boards, terminal: from, now: input.now, timeZone: input.timeZone)
                if let to { return result(TripPair(from: from, to: to), .near, guessed: true) }
            }
            return nil
        }

        /// A pair picked near here on two dates of the last fourteen: the one
        /// picked most recently when two qualify.
        private func newHabit(_ nearHere: [Placed]) -> TripPair? {
            var seen: [TripPair: (dates: Set<String>, last: Placed)] = [:]
            for p in nearHere where p.entry.picked && WBTime.daysBetween(p.entry.date, today) < TripConstants.newHabitWithinDates {
                var s = seen[p.pair] ?? ([], p)
                s.dates.insert(p.entry.date)
                if p.later(than: s.last) { s.last = p }
                seen[p.pair] = s
            }
            return Placed.latest(seen.values.filter { $0.dates.count >= TripConstants.newHabitPicks }.map(\.last))?.pair
        }

        // MARK: 5. Never towards here

        /// Whether the fix still counts: a real accuracy, not from the
        /// future, at most 15 min old, and plausibly where the rider is
        /// waiting: on land, at walking pace or slower (or no speed
        /// reported). A fix from the boat out on the water, or from a bike, a
        /// car or a train, never turns a trip.
        func usable(_ fix: Fix?) -> Fix? {
            guard let fix, fix.accuracyMeters > 0, fix.onLand else { return nil }
            if let speed = fix.speedMps, speed > TripConstants.directionMovingAboveMps { return nil }
            let observed = WBTime.millis(fix.observedAt)
            guard observed <= now + Int64(TripConstants.directionFutureToleranceSeconds) * 1000,
                now <= observed + Int64(TripConstants.directionFixMaxAgeMinutes) * 60_000
            else { return nil }
            return fix
        }

        /// Rule 5: an automatic choice never shows
        /// a trip towards where the rider plainly is. With a located
        /// terminal, that is a TO equal to it; with none, a TO whose straight
        /// line from the freshest fix is shorter than FROM's by more than
        /// max(3 × accuracy, 150 m), from a fix on land at walking pace or
        /// slower (`usable`). Such a trip is turned round, or failing a pair
        /// back, shows the nearer end's default destination. A trip in
        /// progress and a pick are the rider's own: unchanged.
        /// Flow: docs/flows/trip.md#never-head-towards-the-rider
        func neverTowardsHere(_ choice: TripChoice) -> TripChoice {
            guard let from = choice.from, let to = choice.to,
                [.near, .recent, .wayBack, .timeOfDay].contains(choice.source)
            else { return choice }
            let catalog = input.catalog
            let towards: Bool
            if let terminal = located?.terminal {
                // A located terminal outranks the straight line (across water the line can name the wrong side).
                towards = to == terminal
            } else {
                guard let fix = usable(input.fix) else { return choice }
                var crow: [String: Int64] = [:]
                for (id, mm) in fix.crowMm { crow[catalog.current(id)] = mm }
                let margin = max(
                    Int64((Double(TripConstants.directionMarginAccuracyTimes) * 1000 * fix.accuracyMeters).rounded(.up)),
                    Int64(TripConstants.directionMarginMinMeters) * 1000)
                guard let f = crow[from], let t = crow[to] else { return choice }
                // Past 20 km the rider is far from every terminal (`nearestTerminal` says far): at neither end.
                towards = t <= Int64(TripConstants.directionNearWithinMeters) * 1000 && f - t > margin
            }
            guard towards else { return choice }
            let shownAt = located ?? input.fix.map { Located(terminal: nil, candidates: [], confirmed: false, demo: $0.demo) }
            let caption = TripChooser.caption(source: .near, located: shownAt, lang: input.lang)
            func turned(_ pair: TripPair, guessed: Bool) -> TripChoice {
                TripChoice(
                    from: pair.from, to: pair.to, source: .near, guessed: guessed, caption: caption.caption,
                    spokenCaption: caption.spokenCaption, nextChange: choice.nextChange)
            }
            let back = TripPair(from: to, to: from)
            if served(back) { return turned(back, guessed: false) }
            guard
                let next = TripChooser.defaultDestination(
                    catalog: catalog, boards: input.boards, terminal: to, now: input.now, timeZone: input.timeZone)
            else { return choice }
            return turned(TripPair(from: to, to: next), guessed: true)
        }

        // MARK: 4. No location

        /// The trip last looked at today, then its way back.
        /// Flow: docs/flows/trip.md#choose-without-a-location
        func lookedAt() -> TripChoice? {
            guard let latest = Placed.latest(todays) else { return nil }
            let looked = at(today, latest.entry.lastAt) + keep
            let boat = latest.entry.boatAt.map { at(today, $0) } ?? looked
            // An entry is today's only until midnight.
            let keepUntil = min(max(looked, boat), midnight)
            if now < keepUntil { return result(latest.pair, .recent, until: keepUntil) }
            let back = latest.pair.reversed
            let alreadyBack = todays.contains { $0.index != latest.index && $0.pair == back }
            let (last, until) = backUntil(back)
            return !alreadyBack && last != .none && now < until ? result(back, .wayBack, until: until) : nil
        }

        /// Out in the morning, back from noon until the last boat back.
        /// Flow: docs/flows/trip.md#choose-without-a-location
        func timeOfDay() -> TripChoice {
            let morning = Placed.top(scored.filter { $0.entry.firstAt < TripConstants.noonMinutes })?.pair
            guard let first = morning ?? Placed.top(scored)?.pair.reversed else {
                // A seed alone is shown as it is, at any hour.
                if let seed = input.seed {
                    return result(TripPair(from: input.catalog.current(seed.from), to: input.catalog.current(seed.to)), .timeOfDay)
                }
                return TripChoice(from: nil, to: nil, source: .none, guessed: false, caption: nil, spokenCaption: nil, nextChange: nil)
            }
            let back = first.reversed
            let until = backUntil(back).until
            var carry: Int64?
            if case .at(let at) = last(back, WBTime.addDays(today, -1)), now < WBTime.millis(at) { carry = WBTime.millis(at) }
            let turns = [carry, noon, until, at(WBTime.addDays(today, 1), TripConstants.noonMinutes)].compactMap { $0 }.filter { $0 > now }
            let showBack = (noon <= now && now < until) || carry != nil
            return result(showBack ? back : first, .timeOfDay, until: turns.min())
        }
    }
}
