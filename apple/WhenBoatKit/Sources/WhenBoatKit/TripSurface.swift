import Foundation

// The commute model on every surface (docs/domain/commute-model.md section 7):
// a state for one leg (FROM, TO and the usual time to FROM), and the leg a
// surface without location follows: the decision the app last wrote, else
// what the settings alone say.

extension ClockState {
    /// The state for one trip: `leg.minutes` is the usual time `T` to its
    /// FROM, `settings.bufferMinutes` the buffer, and the footnote is the
    /// commute model's (`15 min to the terminal + 5 min early`). Typed-only:
    /// the app's main screen adds its estimate with `tripLocated`. `untimed`:
    /// the rider's time to FROM isn't known (`Pace.untimed`), so the answer
    /// counts to the boat; a reminder still starts from the timed plan.
    /// `neverTimed`: the same near departure, with location on (`Pace.neverTimed`).
    public static func make(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String = TimeZone.current.identifier, leg: TripLeg,
        usual: UsualTime? = nil, caption: TripCaption = .none, nextChange: Date? = nil, accessTo: AccessTarget = .terminal,
        tooFarFlag: TooFarFlag? = nil, untimed: Bool = false, neverTimed: Bool = false, lang: String = "en"
    ) -> Self? {
        guard let manifest = store.manifest else { return nil }
        let catalog = store.terminals
        let settings = settings.following(catalog)
        let from = catalog?.resolved(leg.from) ?? leg.from
        let to = catalog?.resolved(leg.to) ?? leg.to
        guard from != to, store.terminal(from) != nil, store.terminal(to) != nil else { return nil }
        let today = WBTime.localDate(now, manifest.timeZone)
        // Include yesterday so after-midnight trips of the previous service day appear.
        guard let board = store.board(from: from, to: to, windowStart: WBTime.addDays(today, -1), days: 9, now: now) else { return nil }
        let usual = usual ?? leg.usual
        var plan = tripPlan(settings: settings, usual: usual, from: board.from.id, timeZone: board.timeZone, accessTo: accessTo)
        // A surface without location takes the app's too-far flag while it is fresh (travel-time.md "The too-far flag").
        plan.tooFar = TooFarFlag.tooFar(
            tooFarFlag, terminal: board.from.id, mode: TooFarFlag.way(settings: settings, from: board.from.id), now: now)
        plan.unplaced = neverTimed
        let timed = plan
        if untimed { plan = .untimed(to: accessTo, line: timed.line) }
        let style = settings.clockStyle
        let answer = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: deviceTimeZone, style: style, lang: lang)
        var state = Self(
            route: .init(region: manifest.region, from: from, to: to), caption: caption.caption, from: board.from,
            to: board.to, plan: plan, board: board, answer: answer, style: style, synthetic: board.schedule.synthetic,
            nextChange: Engine.nextTextChange(answer, now: now), lang: lang)
        state.spokenCaption = caption.spokenCaption
        state.tripNextChange = nextChange
        if untimed { state.timedPlan = timed }
        return state
    }

    /// The plan for a trip from `from`: the usual time, the buffer, the pace
    /// and (never for Woodstock's dock) the terminal's line windows.
    /// Flow: docs/flows/time-to-terminal.md#put-the-plan-together
    public static func tripPlan(
        settings: UserSettings, usual: UsualTime, from: String, timeZone: String, accessTo: AccessTarget = .terminal
    ) -> Plan {
        var plan = Plan(
            accessMinutes: usual.minutes, marginMinutes: max(0, settings.bufferMinutes), placeLabel: nil, ownMinutes: accessTo == .dock,
            accessTo: accessTo,
            trip: TripPlan(
                usual: usual, pace: settings.pace,
                line: accessTo == .terminal && Self.takesLine(settings: settings, from: from, usual: usual)))
        plan.line = accessTo == .terminal ? DriverDefaults.planLine(settings.driverDefaults, terminal: from, timeZone: timeZone) : nil
        return plan
    }

    /// Whether the usual time is a drive's (pace/cases.json `usualLine`,
    /// shared with Android and the web; no leave-by adds a boarding line for
    /// it): a learned drive time; a typed or default time when a drive leg
    /// was migrated to it, or while the rider says `Drive` for that terminal (its own choice, else the default) and doesn't
    /// reach it their own way.
    public static func takesLine(settings: UserSettings, from: String, usual: UsualTime) -> Bool {
        let time = settings.typedTime(from)
        return Pace.usualTakesLine(
            usual: usual, gettingThere: settings.gettingThere, ownTime: time?.ownTime ?? false, drove: time?.drove ?? false,
            terminalGettingThere: settings.terminals[from]?.gettingThere)
    }

    /// This state with the app's in-memory estimate for it (`HereController.tripHere`).
    /// `units`: the journey line's, from the phone's region (`DistanceUnits.current`).
    public func tripLocated(
        _ found: TripHere?, now: Date, deviceTimeZone: String = TimeZone.current.identifier, units: DistanceUnits = .current
    ) -> Self {
        // No time to the terminal is only ever location off: nothing in memory may give it one.
        guard let found, !plan.untimed, var trip = plan.trip else { return self }
        var s = self
        trip.mode = found.mode
        trip.held = found.held
        trip.hereBand = found.hereBand
        trip.driveFloor = found.driveFloor
        trip.straightFloor = found.straightFloor
        trip.atFrom = found.atFrom
        trip.suppressReach = found.suppressReach
        trip.gateUntil = found.atFrom || found.suppressReach ? found.gateUntil : nil
        s.plan.trip = trip
        s.plan.tooFar = found.tooFar
        s.plan.unplaced = found.unplaced(trip.usual)
        s.here = found.here
        s.answer = Engine.answer(
            board: board, now: now, plan: s.plan, here: found.here, deviceTimeZone: deviceTimeZone, style: style, lang: lang)
        s.nextChange = Engine.nextTextChange(s.answer, now: now)
        // The journey line reads the answer's own basis and `atFrom`, so its minutes are the leave time's.
        if let basis = s.answer.travelBasis {
            let input = YouLineInput(
                location: found.you, atFrom: found.atFrom || s.answer.state == .atTerminal, atTo: found.atTo, crowMm: found.crowMm,
                units: units, basis: basis, ownWay: found.ownWay, hereBand: found.hereBand != nil, early: found.early,
                accessTo: s.plan.accessTo, from: s.from.name)
            s.journey = input
            s.covered = found.placing?.covered ?? true
            // Worked out again just after the fix stops counting, so the line goes with it even when nothing else changes.
            if Journey.youLine(input, lang: lang).line != nil, let until = found.youUntil {
                s.nextChange = min(s.nextChange, until.addingTimeInterval(0.001))
            }
        }
        return s
    }
}

extension TripChoice {
    /// The caption over the route and what VoiceOver says for it.
    public var shownCaption: TripCaption { TripCaption(caption: caption, spokenCaption: spokenCaption) }
}

public enum TripSurface {
    /// The trip a surface without location shows: the decision's leg at
    /// `now`, else what the settings alone say (the seed, else the default
    /// pair) with the usual time to its FROM. A single-route companion never
    /// leaves its pair. Every id is followed through `catalog`'s retirements
    /// before the usual time is read, so a renamed terminal keeps its minutes.
    public static func leg(
        settings: UserSettings, decision: TripDecision?, now: Date, only pair: FixedPair? = nil, catalog: TerminalCatalog? = nil
    ) -> TripLeg {
        func usual(_ from: String) -> UsualTime { settings.usualTime(terminal: from, locationOn: false, catalog: catalog) }
        if let leg = decision?.leg(at: now), pair.map({ $0.way(from: leg.from, to: leg.to) != nil }) ?? true {
            // The minutes are read again: a typed time changed on another device arrives with the settings.
            // The decision's minutes are only as fresh as the decision, so they may add time and never remove
            // any: the longer of the leg's and the usual time now, for every leg (as Android's `tripSide`). A
            // typed time raised since can only make the widget's leave-by earlier; a lowered one shows once
            // the app writes the decision again.
            var leg = leg
            let typed = usual(leg.from).minutes
            if typed > leg.minutes {
                leg.minutes = typed
                leg.mode = nil
            }
            return leg
        }
        var from = settings.seed?.from ?? settings.browseRoute.from
        var to = settings.seed?.to ?? settings.browseRoute.to
        if let pair, pair.way(from: from, to: to) == nil { (from, to) = (pair.a, pair.b) }
        return TripLeg(at: now, from: from, to: to, minutes: usual(from).minutes, mode: nil)
    }

    /// Whether there is a trip to answer for: a single-route companion's own,
    /// the decision's leg at `now`, the seed, or a migration the app hasn't
    /// run. Without one a widget, an intent and the watch ask for a terminal:
    /// only the app's main screen shows a pair nobody chose.
    public static func known(
        settings: UserSettings, store: SnapshotStore, decision: TripDecision?, now: Date, only pair: FixedPair? = nil
    ) -> Bool {
        if pair != nil || settings.seed != nil { return true }
        return (decision ?? pendingDecision(settings: settings, store: store, now: now))?.leg(at: now) != nil
    }

    /// Whether a surface without location has no time to `from` to answer
    /// with: the app's decision says location is off, and the rider's time is
    /// neither typed nor learned. Read from the settings each time, so a time
    /// set on another device counts at once.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func untimed(
        settings: UserSettings, decision: TripDecision?, from: String, learned: Bool, catalog: TerminalCatalog? = nil
    ) -> Bool {
        let source = learned ? .learned : settings.usualTime(terminal: from, locationOn: false, catalog: catalog).source
        return Pace.untimed(canLocate: decision?.locationOff == true, locationOn: false, source: source)
    }

    /// Whether the app's decision lists `from` as never timed, and the rider
    /// has set no time and no `Custom time` for it since.
    /// Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    public static func neverTimed(
        settings: UserSettings, decision: TripDecision?, from: String, learned: Bool, catalog: TerminalCatalog? = nil
    ) -> Bool {
        let from = catalog?.resolved(from) ?? from
        guard !learned, decision?.neverTimed?.contains(from) == true else { return false }
        let source = settings.usualTime(terminal: from, locationOn: true, catalog: catalog).source
        return source == .standard && settings.following(catalog).shownWay(from: from) != .other
    }

    /// The terminals `TripDecision.neverTimed` lists, with location on:
    /// every one `table` can time in the rider's way.
    public static func neverTimed(
        settings: UserSettings, memory: [TripEntry], table: TravelTable?, catalog: TerminalCatalog?
    ) -> [String] {
        let settings = settings.following(catalog)
        let memory = memory.map { e in
            var e = e
            e.from = catalog?.resolved(e.from) ?? e.from
            return e
        }
        return (table?.terminals ?? [:]).filter { id, terminal in
            let way = settings.shownWay(from: id)
            return Pace.neverTimed(
                estimates: TravelMode(way).map { terminal.layer($0) != nil } ?? false, terminal: id,
                source: settings.usualTime(terminal: id, locationOn: true).source, way: way, memory: memory)
        }.keys.sorted()
    }

    /// The state a widget, the watch, the menu bar or an intent shows. With
    /// no decision yet but a migration the app hasn't run (a widget-only
    /// commuter on the day of the update), the decision the app will write
    /// from the migrated trips, so the evening still shows the way home.
    public static func state(
        settings: UserSettings, store: SnapshotStore, decision: TripDecision?, now: Date,
        deviceTimeZone: String = TimeZone.current.identifier, only pair: FixedPair? = nil, tooFarFlag: TooFarFlag? = nil,
        lang: String = "en"
    ) -> ClockState? {
        let decision = decision ?? pendingDecision(settings: settings, store: store, now: now, only: pair)
        let leg = leg(settings: settings, decision: decision, now: now, only: pair, catalog: store.terminals)
        // Another operator's gates are never estimated (`locationApplies`), so the default stays, as on the main screen.
        let estimated =
            if let from = store.terminal(leg.from), let to = store.terminal(leg.to) {
                BoardBuilder.locationApplies(.init(from), .init(to))
            } else {
                true
            }
        return ClockState.make(
            settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone, leg: leg,
            nextChange: decision?.nextChange(after: now), accessTo: pair == nil ? .terminal : .dock, tooFarFlag: tooFarFlag,
            untimed: untimed(settings: settings, decision: decision, from: leg.from, learned: leg.mode != nil, catalog: store.terminals),
            neverTimed: estimated
                && neverTimed(settings: settings, decision: decision, from: leg.from, learned: leg.mode != nil, catalog: store.terminals),
            lang: lang)
            ?? fallback(
                settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone, only: pair,
                locationOff: decision?.locationOff == true, lang: lang)
    }

    /// The usual time a surface without the memory has for a terminal: the
    /// decision's (it may carry a learned one), else typed or the default.
    public static func usual(settings: UserSettings, decision: TripDecision?, from: String, catalog: TerminalCatalog? = nil) -> UsualTime {
        let from = catalog?.resolved(from) ?? from
        return decision?.timeline.last { $0.from == from }?.usual
            ?? settings.usualTime(terminal: from, locationOn: false, catalog: catalog)
    }

    /// The plan an intent or a reminder uses for a pair that isn't on screen.
    public static func plan(
        settings: UserSettings, store: SnapshotStore, decision: TripDecision?, from: String, only pair: FixedPair? = nil
    ) -> Plan {
        let settings = settings.following(store.terminals)
        let from = store.terminals?.resolved(from) ?? from
        return ClockState.tripPlan(
            settings: settings, usual: usual(settings: settings, decision: decision, from: from), from: from,
            timeZone: store.manifest?.timeZone ?? "UTC", accessTo: pair == nil ? .terminal : .dock)
    }

    /// The decision after a flip made outside the app (the widget's button,
    /// Switch Direction): the pair reversed from now, then the later legs the
    /// app had planned. The app makes it a real pick when it next runs.
    public static func flipped(
        settings: UserSettings, decision: TripDecision?, now: Date, only pair: FixedPair? = nil, catalog: TerminalCatalog? = nil
    ) -> TripDecision {
        let current = leg(settings: settings, decision: decision, now: now, only: pair, catalog: catalog)
        let back = usual(settings: settings, decision: nil, from: current.to, catalog: catalog)
        let first = TripLeg(at: now, from: current.to, to: current.from, minutes: back.minutes, mode: nil)
        let later = (decision?.timeline ?? []).filter { $0.at > now }
        let timeline = Array(([first] + later).prefix(TripDecision.maxLegs))
        return decision?.following(madeAt: now, timeline: timeline) ?? TripDecision(madeAt: now, timeline: timeline)
    }

    /// The decision the app would write from the settings' migrated trips
    /// (`pendingTripMigration`) before it has run once, with no pick and no
    /// location; nil when there is nothing migrated.
    public static func pendingDecision(
        settings: UserSettings, store: SnapshotStore, now: Date, only pair: FixedPair? = nil
    )
        -> TripDecision?
    {
        guard let entries = settings.pendingTripMigration?.entries else { return nil }
        return seededDecision(entries, settings: settings, store: store, now: now, only: pair)
    }

    /// The demo's surface (widget previews, the watch's demo mode): the
    /// decision the app would write from the demo settings' seeded trips.
    public static func demoState(
        settings: UserSettings, store: SnapshotStore, now: Date, only pair: FixedPair? = nil, lang: String = "en"
    ) -> ClockState? {
        state(
            settings: settings, store: store, decision: demoDecision(settings: settings, store: store, now: now, only: pair), now: now,
            only: pair, lang: lang)
    }

    /// The decision the demo follows: the one the app would write from the
    /// demo settings' seeded trips (the watch's demo mode lists its trips).
    public static func demoDecision(settings: UserSettings, store: SnapshotStore, now: Date, only pair: FixedPair? = nil) -> TripDecision? {
        seededDecision(settings.pendingTripMigration?.entries ?? [], settings: settings, store: store, now: now, only: pair)
    }

    private static func seededDecision(
        _ entries: [TripSetup.SeedEntry], settings: UserSettings, store: SnapshotStore, now: Date, only pair: FixedPair?
    ) -> TripDecision? {
        guard let scene = TripScene.make(store: store, now: now, only: pair) else { return nil }
        let memory = TripMemory.seeded(entries, now: now, timeZone: scene.timeZone)
        let catalog = store.terminals
        let decision = TripChooser.decision(
            .init(
                scene: scene, now: now, pick: nil, memory: memory, seed: settings.seed,
                usual: {
                    settings.usualTime(
                        terminal: $0, memory: memory, locationOn: false, catalog: catalog, now: $1, timeZone: scene.timeZone)
                }))
        return decision.timeline.isEmpty ? nil : decision
    }

    /// A terminal gone for good: WhenBoat falls back to the catalog's first
    /// pair, with a typed time or the default. With `locationOff` and none
    /// typed, the answer counts to the boat (leave-time.md "No time to the
    /// terminal"). A companion shows none rather than another route.
    public static func fallback(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String, only pair: FixedPair?, locationOff: Bool,
        lang: String = "en"
    ) -> ClockState? {
        guard pair == nil, let t = store.terminals?.terminals, let a = t.first, let b = t.first(where: { a.destinations.contains($0.id) })
        else { return nil }
        let usual = settings.usualTime(terminal: a.id, locationOn: false, catalog: store.terminals)
        return ClockState.make(
            settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone,
            leg: TripLeg(at: now, from: a.id, to: b.id, minutes: usual.minutes, mode: nil),
            untimed: Pace.untimed(canLocate: locationOff, locationOn: false, source: usual.source), lang: lang)
    }
}
