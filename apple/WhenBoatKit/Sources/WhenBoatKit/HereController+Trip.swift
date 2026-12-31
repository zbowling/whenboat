import Foundation

// The commute model in the location controller (docs/domain/commute-model.md):
// the closest terminal, the estimate to the trip's FROM and its hold. In
// memory only, like the fix they come from.

/// What the fix in hand says about the trip on screen. In memory only.
public struct TripHere: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "TripHere"
    /// The older engine input, kept for the reach classes and the demo markers.
    public var here: Here?
    public var mode: TravelMode?
    public var held: PaceHold?
    public var hereBand: PaceBand?
    public var driveFloor: PaceMinutes?
    public var atFrom: Bool
    public var suppressReach: Bool
    /// What a look records (`Pace.lookEstimate`).
    public var est: TripEstimate?
    /// When the fix that put the rider at a gate (`atTerminal`) goes stale,
    /// so the answer is worked out again then; nil when no gate says so.
    public var gateUntil: Date?
    /// The journey line's inputs (commute-model.md "The journey line"), all
    /// from the same fix as the estimate: what is known about that fix
    /// (`Journey.youLocation`) and the last instant it counts (`youUntil`:
    /// the answer is worked out again just after, so the line goes with the
    /// fix), the straight line from it to FROM's nearest walk point
    /// (`Journey.crowMm`, millimetres; nil with no fix or past 60 km on an
    /// axis), whether the rider stands at TO, and whether the rider gets to
    /// FROM their own way (`Bike, bus or another way`, or the terminal's own
    /// time). In memory only.
    public var you: YouLocation
    public var youUntil: Date?
    public var crowMm: Int64?
    public var atTo: Bool
    public var ownWay: Bool
    /// The fix is an early reading (`HereController.showEarly`): a sharper one is on its way.
    public var early: Bool
    /// No band in the rider's way (walk, bike, drive): the straight line from
    /// the fix near departure, which the basis never goes below
    /// (`TripPlan.straightFloor`), and whether FROM is out of reach (`Plan.tooFar`).
    public var straightFloor: Int?
    public var tooFar: TooFar?
    /// What `Pace.unplaced` reads besides the usual time: whether anything here says how long the rider takes.
    var placing: Placing?

    struct Placing: Hashable, Sendable {
        var estimates: Bool
        var way: GettingThere
        var placed = false
        var straight = false
    }

    /// Location is on and nothing says how long the rider takes (`Plan.unplaced`), with `usual` as their usual time.
    func unplaced(_ usual: UsualTime) -> Bool {
        guard let p = placing else { return false }
        return Pace.unplaced(estimates: p.estimates, source: usual.source, way: p.way, placed: p.placed, straight: p.straight)
    }

    public init(
        here: Here?, mode: TravelMode?, held: PaceHold?, hereBand: PaceBand?, driveFloor: PaceMinutes?, atFrom: Bool,
        suppressReach: Bool, est: TripEstimate?, gateUntil: Date? = nil, you: YouLocation = .old, youUntil: Date? = nil,
        crowMm: Int64? = nil, atTo: Bool = false, ownWay: Bool = false, early: Bool = false, straightFloor: Int? = nil,
        tooFar: TooFar? = nil
    ) {
        self.here = here; self.mode = mode; self.held = held; self.hereBand = hereBand; self.driveFloor = driveFloor
        self.atFrom = atFrom; self.suppressReach = suppressReach; self.est = est; self.gateUntil = gateUntil
        self.you = you; self.youUntil = youUntil; self.crowMm = crowMm; self.atTo = atTo; self.ownWay = ownWay
        self.early = early; self.straightFloor = straightFloor; self.tooFar = tooFar
    }
}

/// How finding the rider's terminal went, for setup.
public enum FindOutcome: Hashable, Sendable {
    case pending, found, denied, approximate, noFix, far
    /// Between close terminals the first fix named one, and its confirming
    /// fix is still to come (`HereController.likely`): enough for the first
    /// run to show a trip.
    case likely
}

/// How long `Finding your terminal…` waits (commute-model.md "What each
/// answer does"): with no fix at all after 15 s, `Couldn't find you just
/// now`. The first fix that names a terminal ends it, confirmed or not
/// (`FindOutcome.likely`), and nothing waits past `maxSeconds`.
public enum FindingWait {
    /// The first fix's own limit, counted from the OS's answer.
    public static let firstFixSeconds = 15
    /// A backstop: a first fix takes at most 15 s, and 30 s when it gets the
    /// retry at best (`requestFix`: a `rough` fix, or `wantsPrecise`).
    public static let maxSeconds = 55

    /// Whether to stop waiting `elapsed` seconds after the OS answered.
    public static func givesUp(elapsed: Int, hasFix: Bool) -> Bool {
        elapsed >= maxSeconds || (elapsed >= firstFixSeconds && !hasFix)
    }
}

extension HereController {
    static let maxConfirms = 2

    /// `NearHold.located`: the closest terminal as held, or nil.
    public var located: Located? {
        guard available, enabled, permission == .granted(precise: true) else { return nil }
        return NearHold.located(nearHold)
    }

    /// The terminal the first fix named, waiting for its confirming fix, with
    /// nothing else held: never confirmed, so it shows no `NEAR YOU`. Only
    /// the first run starts a trip from it (`AppModel.firstRunLocated`).
    public var likely: Located? {
        guard available, enabled, permission == .granted(precise: true), NearHold.located(nearHold) == nil,
            let hold = nearHold, let challenger = hold.challenger
        else { return nil }
        return Located(terminal: challenger.terminal, candidates: [challenger.terminal], confirmed: false, demo: hold.demo)
    }

    /// The FROM picker's `Near you` rows among `listed` (the ids `All
    /// terminals` lists), `Travel.nearYou`: the located terminal or
    /// candidates, then the terminals within 30 minutes of the fix `nearHold`
    /// last acted on, the quickest first, at most 4; none when that is one
    /// terminal or every listed terminal. Empty with the switch off, without a precise grant,
    /// or before anything is located. Names only; it changes no trip.
    public func nearYou(listed: [String]) -> [String] {
        guard let located else { return [] }
        let held = located.terminal.map { [$0] } ?? located.candidates
        return Travel.nearYou(
            table: currentTable(), fix: nearFix?.fix, grant: .precise, now: nearFix?.now ?? clock.now(), held: held, listed: listed)
    }

    /// `chooseTrip`'s `fix` (rule 5, "Never towards where you are"): the
    /// latest fix as the straight line to each terminal of the table
    /// (`Journey.crowMm`), its time, accuracy and speed, and whether it lies
    /// on land (`Travel.onLand`). Before it confirms any terminal, too: it
    /// only decides which end of a trip is FROM. Nil without a precise grant,
    /// a fix or a table; `choose` ignores one over 15 min old, out on the
    /// water or faster than a walk. In memory only.
    public var tripFix: TripChooser.Fix? {
        guard available, enabled, permission == .granted(precise: true), let fix = beforeEarly.map(\.fix) ?? fix,
            let table = currentTable()
        else { return nil }
        let demo = TravelDemo(table: table.synthetic, location: provider?.injected == true)
        // Worked out once per fix: the main screen recomputes far more often than fixes land.
        if let cached = tripFixCache, cached.fix == fix, cached.value.demo == demo { return cached.value }
        var crow: [String: Int64] = [:]
        for t in NearTerminal.all(table) {
            if let mm = Journey.crowMm(table: table, terminal: t.id, fix: fix) { crow[t.id] = mm }
        }
        let value = TripChooser.Fix(
            observedAt: fix.observedAt, accuracyMeters: fix.accuracyMeters, speedMps: fix.speedMps,
            onLand: Travel.onLand(table: table, fix: fix), crowMm: crow, demo: demo)
        tripFixCache = (fix, value)
        return value
    }

    /// Whether any fix has landed since the switch went on (`FindingWait`).
    public var hasFix: Bool { fix != nil || nearHold?.challenger != nil || NearHold.located(nearHold) != nil }

    /// The OS refuses location (Don't Allow, restricted, or Location
    /// Services off), read afresh: with the switch off `permission` isn't kept.
    public var refused: Bool { provider?.permission == .denied }

    /// The OS allows only an approximate location, whatever the switch says.
    public var approximate: Bool { provider?.permission == .granted(precise: false) }

    /// The OS grant, whatever the switch says.
    public var granted: Bool {
        if case .granted = permission { return true }
        return false
    }

    public var findOutcome: FindOutcome {
        guard available, enabled else { return .denied }
        if asking { return .pending }
        switch permission {
        case .denied, .notDetermined: return .denied
        case .granted(precise: false): return .approximate
        case .granted(precise: true): break
        }
        if NearHold.located(nearHold) != nil { return .found }
        if likely != nil { return .likely }
        if pending || confirming { return .pending }
        if failed { return .noFix }
        // No attempt has finished. One cancelled when the screen went away (the
        // OS's own prompt closing does that for a moment) runs again at the next show.
        guard fix != nil else { return .pending }
        // A long way only when a fix said so; one that settled nothing (on
        // the water, a rough or stale reading) is "couldn't find you", never "far".
        switch lastNearest?.off {
        case .far?, .outOfArea?: return .far
        default: return .noFix
        }
    }

    /// `Pace.refixAt`'s inputs for the trip on screen, from the last `tripHere`.
    struct TripRefix {
        var setting: String
        var walk: Pace.RefixBand?
        var drive: Pace.RefixBand?
        var bike: Pace.RefixBand?
        var gateFixAt: Date?
        var straightAt: Date?
    }

    /// The band to the terminal in hand in a mode, or why none (`Travel.band`).
    var needsConfirm: Bool {
        if let h = nearHold, h.challenger != nil { return true }
        guard let fix, fix.accuracyMeters <= TravelConstants.preciseAccuracyMeters, let route, let table = currentTable() else {
            return false
        }
        let key = LookupKey(terminal: route.terminal, mode: route.mode, parking: route.parking)
        guard let e = lookups[key], e.fix == fix, let band = e.result.band, table.terminals[route.terminal] != nil else { return false }
        return !Self.agrees(band, previous: e.previous)
    }

    static func agrees(_ band: TravelBand, previous: TravelBand?) -> Bool {
        previous.map {
            WBTime.millis($0.observedAt) <= WBTime.millis(band.observedAt) - Int64(TravelConstants.agreeOlderSeconds) * 1000
                && abs($0.reachMinutes - band.reachMinutes) <= TravelConstants.agreeReachMinutes
        } ?? false
    }

    /// Order on each fix: `nearestTerminal` → `nearHold` (then the model
    /// settles the pick, chooses the trip and asks `tripHere`).
    func locate(_ fix: HereFix) {
        let now = clock.now()
        let nearest = nearest(fix)
        lastNearest = nearest
        nearHold = NearHold.next(nearHold, .fix(nearest))
        // The fix the picker's `Near you` rows come from: one `nearHold` acts on.
        if nearest.terminal != nil || !nearest.candidates.isEmpty, !(nearest.close && !nearest.precise) { nearFix = (fix, now) }
        atTerminalId = Travel.atTerminal(table: currentTable(), fix: fix, grant: .precise, now: clock.now())
    }

    /// `nearestTerminal`, or a single-route companion's `nearerEnd`, for `fix` now.
    func nearest(_ fix: HereFix) -> Nearest {
        let table = currentTable()
        let now = clock.now()
        guard let pair = onlyBetween else { return Travel.nearestTerminal(table: table, fix: fix, grant: .precise, now: now) }
        let end = Travel.nearerEnd(table: table, a: pair.a, b: pair.b, fix: fix, grant: .precise, now: now)
        return Nearest(
            terminal: end.end, candidates: end.end.map { [$0] } ?? [], via: end.via, off: end.off, close: end.close,
            precise: end.precise, observedAt: min(fix.observedAt, now), demo: end.demo)
    }

    /// Finding the terminal, a fix that `nearHold` would count for nothing:
    /// near close terminals and over `precise` (`close && !precise`, 30 m). It
    /// gets the `rough` fix's one retry at the best accuracy (parity with
    /// Android's walk request, which waits for a precise reading). Far from
    /// close terminals the first fix decides, so it never waits.
    func wantsPrecise(_ fix: HereFix) -> Bool {
        guard findsTerminal else { return false }
        let n = nearest(fix)
        return n.close && !n.precise
    }

    func paceBand(_ entry: LookupEntry, _ band: TravelBand, mode: TravelMode, terminal: TravelTerminal) -> PaceBand {
        PaceBand(
            loMinutes: band.loMinutes, hiMinutes: band.hiMinutes, reachMinutes: band.reachMinutes,
            floorMinutes: Pace.bandFloor(
                mode: mode, loMinutes: band.loMinutes, hiMinutes: band.hiMinutes, reachMinutes: band.reachMinutes,
                crossingDelayMinutes: terminal.crossingDelayMinutes, approachDelayMinutes: terminal.approachDelayMinutes,
                parkingMinutes: mode == .drive ? terminal.parkAndWalkMinutes : nil,
                bikeBoardingMinutes: mode == .bike ? terminal.bikeBoardingMinutes : nil),
            precise: entry.fix.accuracyMeters <= TravelConstants.preciseAccuracyMeters,
            agrees: Self.agrees(band, previous: entry.previous), observedAt: band.observedAt)
    }

    /// The most minutes to FROM among the ways the main screen's mode row
    /// offers (the track continuum's `slowestMinutes` before the margin,
    /// docs/design/track-continuum.md §3.1): the walk, bike and drive
    /// estimates at the fix in memory, at the rider's pace, and the rider's
    /// own `usualMinutes` for the bus or another way. The rail's window covers
    /// them all, so a mode switch never rescales it. Read only: it uses the
    /// per-fix lookups `tripHere` uses and changes no hold, route or re-fix.
    /// Nil while location isn't in use or there is no fix.
    public func slowestAccessMinutes(from: String, usualMinutes: Int, pace: String, now: Date) -> Int? {
        guard available, enabled, permission == .granted(precise: true), let fix, let table = currentTable(),
            let terminal = table.terminals[from]
        else { return nil }
        var most = usualMinutes
        for mode in [TravelMode.walk, .bike, .drive] {
            guard let band = lookup(table, terminal: from, mode: mode, parking: nil, fix: fix, now: now).band,
                let entry = lookups[LookupKey(terminal: from, mode: mode, parking: nil)]
            else { continue }
            most = max(most, Pace.pacedMinutes(paceBand(entry, band, mode: mode, terminal: terminal).minutes, pace: pace))
        }
        return most
    }

    /// The other ways from the same fix, as a tap on each would start from
    /// (leave-time.md "A boat still in port"): every found way but `mode`, at
    /// its hold candidate, so an unfirm band never counts for less than `usual`.
    static func otherWays(
        _ mode: TravelMode, _ found: [(TravelMode, (band: TravelBand, pace: PaceBand)?)], usual: Int, pace: String
    ) -> [OtherWay] {
        found.compactMap { w, f in
            guard w != mode, let f else { return nil }
            let minutes = PaceHold.candidate(band: f.pace, usual: usual, pace: pace).minutes
            return OtherWay(mode: w, minutes: minutes, observedAt: f.band.observedAt)
        }
    }

    /// `TripDecision.neverTimed`, from the travel table this controller estimates with.
    public func neverTimed(settings: UserSettings, memory: [TripEntry], catalog: TerminalCatalog?) -> [String] {
        TripSurface.neverTimed(settings: settings, memory: memory, table: currentTable(), catalog: catalog)
    }

    /// The pace hold with the latest fix's band, for the rider's way to FROM
    /// (none for `Custom time`): it outlives its band, a fix that gives none
    /// and a moment without location. A hold only rises, so an early reading's
    /// rough minutes are used but never kept.
    private func holdPace(_ way: GettingThere, from: String, usual: Int, pace: String, near: Bool, band: PaceBand?) -> PaceHold? {
        guard let mode = TravelMode(way) else { return nil }
        let key = PaceHoldKey(terminal: from, mode: mode, usualMinutes: usual, pace: pace)
        let next = PaceHold.next(paceHold, .fix(key: key, near: near, band: band))
        if beforeEarly == nil { paceHold = next }
        return next
    }

    /// The estimate for the trip on screen: `travelBand` to FROM in the way
    /// of getting there `chooseMode` picks, the pace hold, and whether the
    /// rider is at the terminal. Nil when location isn't in use. Idempotent
    /// between fixes. `near` is `Engine.near` for the trip's board and plan.
    /// `startsHere` false: the trip starts from a saved place or a cleared
    /// start, so no more exact time is asked for.
    /// Flow: docs/flows/time-to-terminal.md#put-the-plan-together
    public func tripHere(
        from: String, to: String, usualMinutes t: Int, settings: UserSettings, near: Bool, now: Date, startsHere: Bool = true
    ) -> TripHere? {
        guard available, enabled, permission == .granted(precise: true) else {
            follow(nil)
            return nil
        }
        // The way of getting to this FROM: its own choice, else the default.
        let setting = (settings.terminals[from]?.ownTime == true ? .other : settings.gettingThere(from: from)).rawValue
        let demo = TravelDemo(table: table?.synthetic == true, location: provider?.injected == true)
        func none(_ reason: TravelOffReason) -> TripHere {
            TripHere(
                here: Here(mode: .walk, status: pending ? .pending : .off, offReason: pending ? nil : reason, demo: demo), mode: nil,
                held: nil, hereBand: nil, driveFloor: nil, atFrom: false, suppressReach: false, est: nil)
        }
        guard let table = currentTable(), let terminal = table.terminals[from] else {
            follow(nil)
            return none(.noTable)
        }
        let way = GettingThere(setting: setting)
        riderWay = TravelMode(way) ?? .walk
        // The first fix, or the next once the last stopped counting, is on its way.
        let finding = pending || (self.fix == nil && !failed)
        var placing = TripHere.Placing(estimates: TravelMode(way).map { terminal.layer($0) != nil } ?? false, way: way)
        guard let fix else {
            follow(Route(terminal: from, mode: .walk, parking: nil))
            var out = none(.noFix)
            out.held = holdPace(way, from: from, usual: t, pace: settings.pace, near: near, band: nil)
            placing.placed = out.held != nil
            out.placing = placing
            if finding { out.you = .finding }
            return out
        }
        func find(_ mode: TravelMode) -> (band: TravelBand, pace: PaceBand)? {
            guard setting != GettingThere.other.rawValue,
                let band = lookup(table, terminal: from, mode: mode, parking: nil, fix: fix, now: now).band,
                let entry = lookups[LookupKey(terminal: from, mode: mode, parking: nil)]
            else { return nil }
            return narrowed(band, paceBand(entry, band, mode: mode, terminal: terminal), table: table, terminal: from, mode: mode, fix: fix)
        }
        let walk = find(.walk)
        let drive = find(.drive)
        // A table built before bike gives `noTable` here, and Bike then keeps the usual time.
        let bike = find(.bike)
        let choice = Pace.chooseMode(
            setting: setting, walkHiMinutes: walk?.band.hiMinutes, driveHiMinutes: drive?.band.hiMinutes,
            bikeHiMinutes: bike?.band.hiMinutes)
        let used = Self.used(choice.mode, walk: walk, bike: bike, drive: drive)
        follow(Route(terminal: from, mode: choice.mode ?? .walk, parking: nil))
        // The gate is read at `now`, never kept from the fix's moment: a
        // rider who walked away and reopened the app where no fix arrives is
        // never still "at the terminal" once that fix is stale (120 s).
        let gate = Travel.atTerminal(table: table, fix: fix, grant: .precise, now: now)
        atTerminalId = gate
        let at = Pace.atFrom(mode: choice.mode, band: used?.pace, atTerminal: gate, from: from)
        if startsHere, gate != from { considerExact(table, terminal: from, fix: fix, near: near, banded: used != nil) }
        let gateUntil = gate.map { _ in fix.observedAt.addingTimeInterval(Double(NearConstants.maxAgeSeconds) + 0.001) }
        let held = holdPace(way, from: from, usual: t, pace: settings.pace, near: near, band: used?.pace)
        // No band in the rider's way: what the fix says in a straight line (travel-time.md "Too far from here").
        let straight = choice.mode == nil ? Self.straight(table: table, from: from, setting: setting, fix: fix, now: now) : nil
        let tooFar = straight.flatMap { Self.tooFar($0.mode, $0.line, demo: demo) }
        // What the next fix is due by (pace/cases.json `refixAt`): the band the answer uses, a gate fix, and with no
        // band in the rider's way the fix itself, whether its straight line says too far or sets the floor, or it was
        // too rough, fast or old to say anything.
        tripRefix = TripRefix(
            setting: setting, walk: Self.refixBand(walk?.band), drive: Self.refixBand(drive?.band), bike: Self.refixBand(bike?.band),
            gateFixAt: gate == from ? fix.observedAt : nil, straightAt: choice.mode == nil ? min(fix.observedAt, now) : nil)
        let beyond = GettingThere(setting: setting) == .walk && walk == nil ? drive?.pace.minutes : nil
        var here: Here
        if let mode = choice.mode, let used {
            let other = lookup(table, terminal: to, mode: mode, parking: nil, fix: fix, now: now).band
            let ways = Self.otherWays(mode, [(.walk, walk), (.bike, bike), (.drive, drive)], usual: t, pace: settings.pace)
            here = Here(mode: mode, status: .band, band: used.band, other: other, demo: demo, ways: ways)
        } else {
            let reason = lookup(table, terminal: from, mode: choice.mode ?? .walk, parking: nil, fix: fix, now: now).offReason
            here = Here(mode: choice.mode ?? .walk, status: .off, offReason: reason ?? .notEstimated, demo: demo)
        }
        if setting == GettingThere.other.rawValue { here.offReason = .notEstimated }
        let unbanded = PaceHold.unbandedBasis(near: near, held: held, usual: t, pace: settings.pace, driveBand: beyond, straight: nil)
        let you = Self.you(fix, mode: choice.mode, floorWins: choice.mode == nil && unbanded.source == .driveFloor, now: now)
        let crow = you.location == .fresh ? Journey.crowMm(table: table, terminal: from, fix: fix) : nil
        placing.placed = used != nil || held != nil || beyond != nil || gate == from
        placing.straight = straight != nil
        var out = TripHere(
            here: here, mode: choice.mode, held: held, hereBand: used?.pace, driveFloor: beyond,
            atFrom: at.atFrom, suppressReach: at.suppressReach,
            est: beforeEarly == nil ? Pace.lookEstimate(atFrom: at.atFrom, mode: choice.mode, band: used?.pace.minutes) : nil,
            gateUntil: gateUntil,
            you: you.location != .fresh && finding ? .finding : you.location, youUntil: you.until,
            crowMm: crow, atTo: gate == to, ownWay: setting == GettingThere.other.rawValue,
            early: beforeEarly != nil, straightFloor: near ? straight?.line.minutes : nil, tooFar: tooFar)
        out.placing = placing
        return out
    }
}

extension HereController {
    /// The router's kept answers changed. With none left, a hold one of them narrowed is released.
    func exactChanged() {
        if !exact.usesAnswers, paceHold?.band.exact == true { paceHold = nil }
        onChange?()
    }

    /// Asks for a more exact time only while the screen shows, and never from an early reading.
    private func considerExact(_ table: TravelTable, terminal: String, fix: HereFix, near: Bool, banded: Bool) {
        guard beforeEarly == nil, visible else { return }
        exact.consider(table: table, terminal: terminal, fix: fix, near: near, banded: banded)
    }

    /// The table's band for `fix` as the nearest kept answer narrows it.
    /// Flow: docs/flows/time-to-terminal.md#narrow-the-estimate
    private func narrowed(
        _ band: TravelBand, _ pace: PaceBand, table: TravelTable, terminal: String, mode: TravelMode, fix: HereFix
    ) -> (band: TravelBand, pace: PaceBand) {
        let pace = exact.narrowed(pace, table: table, terminal: terminal, mode: mode, fix: fix)
        var band = band
        band.loMinutes = pace.loMinutes
        band.hiMinutes = pace.hiMinutes
        return (band, pace)
    }

    nonisolated private static func refixBand(_ band: TravelBand?) -> Pace.RefixBand? {
        band.map { Pace.RefixBand(observedAt: $0.observedAt, hiMinutes: $0.hiMinutes) }
    }

    /// The estimate in the chosen way; none for no way.
    nonisolated private static func used<Found>(_ mode: TravelMode?, walk: Found?, bike: Found?, drive: Found?) -> Found? {
        switch mode {
        case .walk: walk
        case .bike: bike
        case .drive: drive
        case nil: nil
        }
    }

    /// The journey line's fix, by the limits of the lookup the answer's number
    /// came from (labels `youLocations` `mode`): a drive estimate, or the drive
    /// floor when it sets the leave time (`floorWins`: no chosen mode, and the
    /// drive figure beats the usual time and the hold), counts it by the
    /// drive's, a bike estimate by the bike's; else the walk's (the stricter),
    /// as on Android and the web.
    nonisolated private static func you(_ fix: HereFix, mode: TravelMode?, floorWins: Bool, now: Date) -> YouFix {
        Journey.youLocation(grant: .precise, fix: fix, mode: floorWins ? .drive : (mode ?? .walk), now: now)
    }

    /// The straight line from `fix` to `from` in the rider's way (walk, bike or drive; nil for `Custom time`).
    nonisolated static func straight(
        table: TravelTable, from: String, setting: String, fix: HereFix, now: Date
    ) -> (mode: TravelMode, line: Travel.Straight)? {
        guard let way = TravelMode(GettingThere(setting: setting)),
            let line = Travel.straightFromHere(table: table, terminal: from, mode: way.accessMode, fix: fix, now: now)
        else { return nil }
        return (way, line)
    }

    /// The answer's `tooFar` for a walk or bike out of reach, until the fix stops counting; never for a drive.
    nonisolated static func tooFar(_ mode: TravelMode, _ line: Travel.Straight, demo: TravelDemo) -> TooFar? {
        guard line.tooFar, mode != .drive else { return nil }
        let until = line.observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds) + 0.001)
        return TooFar(mode: mode, until: until, demo: demo)
    }
}

extension HereController: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    nonisolated public var description: String { "HereController(redacted)" }
    nonisolated public var debugDescription: String { description }
    nonisolated public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .class) }
}

extension TravelMode {
    /// The way's mode in the travel table; nil for `Custom time`.
    init?(_ way: GettingThere) {
        switch way {
        case .walk: self = .walk
        case .bike: self = .bike
        case .drive: self = .drive
        case .other: return nil
        }
    }

    /// The commute window's way of getting there with this name.
    public var accessMode: AccessMode {
        switch self {
        case .walk: .walk
        case .drive: .drive
        case .bike: .bike
        }
    }
}

extension Engine {
    /// `near` (travel-time.md "Near departure"): the typed answer's boat
    /// departs today and within the 90 min horizon. A from-here basis, and a
    /// new or raised hold, apply only then.
    public static func near(board: DepartureBoard, now: Date, plan: Plan) -> Bool {
        Context(board: board, now: now, plan: plan, here: Here(mode: .walk, status: .pending), style: .h24).near
    }
}

extension ClockState {
    /// This state with the main screen's in-memory location state (`here`):
    /// the answer, its next change and the rows. Only the iPhone and iPad
    /// app's main screen calls it. Every other surface (widgets, complications,
    /// the watch, the Mac menu bar, App Intents, Siri, Shortcuts, the Live
    /// Activity) plans from settings with typed minutes through `make`, which
    /// takes no `here`.
    public func located(_ here: Here?, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Self {
        guard let here else { return self }
        var s = self
        s.here = here
        s.answer = Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: deviceTimeZone, style: style, lang: lang)
        s.nextChange = Engine.nextTextChange(s.answer, now: now)
        return s
    }

    /// This state with its answer about the sailing the rider picked from the
    /// rows (docs/domain/leave-time.md "A picked sailing"); nil when the pick
    /// changes nothing: it has left or can't be reached, isn't on this board, or
    /// is the next boat. Only the app's main screen shows one.
    public func picking(_ sailingId: String, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Self? {
        var s = self
        s.answer = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: deviceTimeZone, style: style, lang: lang, picked: sailingId)
        guard s.answer.picked else { return nil }
        // The next boat's words change under the pick too (the menu bar, a pick that ends).
        s.nextChange = min(nextChange, Engine.nextTextChange(s.answer, now: now))
        return s
    }

    /// Whether a tap on `row` shows its boat in the panel: any the rider can
    /// still catch, the one already there included, and one past its leave
    /// time that is still in port, unless it can't be reached. A tap on any
    /// other row (cancelled) does nothing: a row never opens a reminder.
    /// Flow: docs/flows/answer.md#tap-a-row
    public func canShow(_ row: SailingRowData) -> Bool {
        // At the terminal, and with no time to it, rows say only when they arrive: those boats can be caught too.
        [.leave, .mightMakeIt, .pastLeaveTime, .atTerminal, .noLeaveTime].contains(row.kind)
    }

    /// The panel is about this boat now.
    public func isShowing(_ sailingId: String) -> Bool {
        [.leave, .leaveNow, .atTerminal, .untimed].contains(answer.state) && answer.primary?.sailing.id == sailingId
    }
}
