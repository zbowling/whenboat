import Foundation

// The commute model in the engine (docs/domain/commute-model.md section 3):
// what a plan carries for a trip, the basis of today's rows, and the answer
// at the terminal. A plan without `trip` never reaches any of this.

/// What the commute model adds to a plan: the usual time's source, the pace,
/// and (the app's main screen only) the estimate's hold and whether the rider
/// is at the terminal. Everything location-derived here lives in memory only.
public struct TripPlan: Hashable, Sendable {
    /// `T` and where it came from (`plan.accessMinutes` is its minutes).
    public var usual: UsualTime
    public var pace: String
    /// The estimate's way of getting there, or nil for none.
    public var mode: TravelMode?
    /// The travel hold, as `PaceHold.next` left it.
    public var held: PaceHold?
    /// The current usable band to FROM in `mode`.
    public var hereBand: PaceBand?
    /// Beyond the walk table (the walk setting, no usable walk band): the
    /// usable drive band, which can only add time.
    public var driveFloor: PaceMinutes?
    /// The rider is at FROM (`Pace.atFrom`).
    public var atFrom: Bool
    /// At another tabled terminal: no reach classes.
    public var suppressReach: Bool
    /// The usual time is a drive's (`Pace.usualTakesLine`). No leave-by reads
    /// it: the boarding line adds no minutes (travel-time.md "Driver defaults").
    public var line: Bool
    /// When the gate result behind `atFrom` or `suppressReach` goes stale
    /// with its fix: the answer changes then.
    public var gateUntil: Date?
    /// Near departure with no band in the rider's way: the straight line from
    /// a fresh fix at the way's fastest pace (`Travel.straightFromHere`),
    /// which the basis never goes below.
    public var straightFloor: Int?

    public init(
        usual: UsualTime, pace: String, mode: TravelMode? = nil, held: PaceHold? = nil, hereBand: PaceBand? = nil,
        driveFloor: PaceMinutes? = nil, atFrom: Bool = false, suppressReach: Bool = false, line: Bool = false, gateUntil: Date? = nil
    ) {
        self.usual = usual; self.pace = pace; self.mode = mode; self.held = held; self.hereBand = hereBand
        self.driveFloor = driveFloor; self.atFrom = atFrom; self.suppressReach = suppressReach; self.line = line
        self.gateUntil = gateUntil
    }
}

extension Engine {
    /// The basis of today's sailings: its minutes, whether they are from the
    /// band, whether the drive figure raised them, and whether they are a drive's.
    typealias TripBasis = (minutes: Int, fromBand: Bool, driveFloor: Bool, drives: Bool)

    /// Today's rows for a trip ("The candidate, the hold and the basis"):
    /// basis 0 at the terminal (no pace, no buffer), else the usual
    /// time or the held estimate near departure. With no usable band, the
    /// drive figure beyond the walk table and the straight line can only add
    /// time to either.
    static func tripRows(
        _ trip: TripPlan, board: DepartureBoard, now: Date, plan: Plan, near: Bool, typed: [Evaluated],
        departsToday: (Evaluated) -> Bool
    ) -> (basis: TripBasis, all: [Evaluated]) {
        let t = plan.accessMinutes
        if trip.atFrom {
            var gate = plan.with(accessMinutes: 0)
            gate.marginMinutes = 0
            gate.line = nil
            return ((0, false, false, false), typed.map { departsToday($0) ? Self.evaluate($0.sailing, now: now, plan: gate) : $0 })
        }
        // With no usable band the way isn't known here (`mode` nil): the hold's key names its own.
        let held = trip.held.flatMap { h in
            h.key == PaceHoldKey(terminal: board.from.id, mode: trip.mode ?? h.key.mode, usualMinutes: t, pace: trip.pace) ? h : nil
        }
        // Beyond the walk table the drive figure counts at any hour (not only near departure, as on Android and the web).
        let b: (basis: Int, source: Pace.BasisSource)
        if trip.mode == nil {
            b = PaceHold.unbandedBasis(
                near: near, held: held, usual: t, pace: trip.pace, driveBand: trip.driveFloor, straight: trip.straightFloor)
        } else {
            let banded = PaceHold.basis(near: near, held: held, usual: t, hereBand: trip.hereBand)
            b = (banded.basis, banded.fromBand ? .band : .usual)
        }
        // pace/cases.json `rowTravel`: the minutes each of today's rows uses.
        let source = b.source
        let bandMode = held?.key.mode ?? trip.mode
        let drives = source == .band ? bandMode == .drive : source == .driveFloor ? true : trip.line
        let all = typed.map { e -> Evaluated in
            let r = Pace.rowTravel(
                today: departsToday(e), basis: b.basis, usual: t, source: source, bandMode: bandMode, usualDrives: trip.line,
                effectiveDeparture: e.effectiveDeparture, now: now)
            return r.minutes == t ? e : Self.evaluate(e.sailing, now: now, plan: plan.with(accessMinutes: r.minutes))
        }
        return ((b.basis, source == .band, source == .driveFloor, drives), all)
    }

    /// `Departs in 8 min`, `You're at the terminal · 5:20 ferry`, and the next boat the same day.
    /// Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
    static func atTerminalText(_ ctx: Context, _ p: Evaluated, _ choice: Choice, boat: Said? = nil) -> AtTerminalText {
        let then = choice.sameDay(as: p) ?? following(ctx, p)
        return Pace.atTerminalText(
            now: ctx.now, departure: p.effectiveDeparture, ferry: p.scheduled, next: then.map(\.nextFerry),
            accessTo: ctx.plan.accessTo, timeZone: ctx.board.timeZone, style: ctx.style, lang: ctx.lang, boat: boat, gate: p.sailing.gate)
    }

    /// The notes at the terminal: a boat cancelled or skipping the stop before this one, an estimate too old to use, and
    /// unknown coverage. None gives a leave time.
    /// Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
    static func atTerminalNotes(_ ctx: Context, _ t: (Date) -> String, _ choice: Choice, before p: Evaluated) -> [String] {
        cancellationNotes(ctx, t, choice, before: p)
            + [staleNote(ctx, t, p), ctx.coverage == nil ? L10n.tr(ctx.lang, "note.coverageUnknown") : nil].compactMap { $0 }
    }

    /// When the estimate a trip uses goes stale.
    static func tripChanges(_ trip: TripPlan?) -> [Date] {
        guard let trip else { return [] }
        let bands = [(trip.hereBand, trip.mode), (trip.held?.band, trip.held?.key.mode)].compactMap { band, mode -> Date? in
            guard let band, let mode else { return nil }
            return band.observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds) + 0.001)
        }
        return bands + [trip.gateUntil].compactMap { $0 }
    }
}
