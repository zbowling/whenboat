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
    /// The time in use may be a drive's, so a leave-by takes the
    /// from-terminal's boarding-line allowance.
    public var line: Bool
    /// When the gate result behind `atFrom` or `suppressReach` goes stale
    /// with its fix: the answer changes then.
    public var gateUntil: Date?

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
    /// band, and whether the drive figure raised them.
    typealias TripBasis = (minutes: Int, fromBand: Bool, driveFloor: Bool)

    /// Today's rows for a trip ("The candidate, the hold and the basis"):
    /// basis 0 at the terminal (no pace, no buffer, no line), else the usual
    /// time, the held estimate near departure, or the drive figure beyond the
    /// walk table, which can only add time.
    static func tripRows(
        _ trip: TripPlan, board: DepartureBoard, now: Date, plan: Plan, near: Bool, typed: [Evaluated],
        departsToday: (Evaluated) -> Bool
    ) -> (basis: TripBasis, all: [Evaluated]) {
        let t = plan.accessMinutes
        if trip.atFrom {
            var gate = plan.with(accessMinutes: 0)
            gate.marginMinutes = 0
            gate.line = nil
            return ((0, false, false), typed.map { departsToday($0) ? Self.evaluate($0.sailing, now: now, plan: gate) : $0 })
        }
        let key = trip.held.map { PaceHoldKey(terminal: board.from.id, mode: $0.key.mode, usualMinutes: t, pace: trip.pace) }
        let held = trip.held.flatMap { $0.key == key && $0.key.mode == trip.mode ? $0 : nil }
        var b = PaceHold.basis(near: near, held: held, usual: t, hereBand: trip.hereBand)
        var floor = false
        if !b.fromBand, near, trip.mode == nil, let drive = trip.driveFloor {
            // The drive figure can only add time.
            let beyond = Pace.beyondWalkBasis(usual: t, driveBand: drive, pace: trip.pace)
            if beyond.source == .driveFloor {
                b = PaceHold.Basis(basis: beyond.minutes, fromBand: false)
                floor = true
            }
        }
        let all =
            b.basis == t
            ? typed
            : typed.map { e in
                guard departsToday(e) else { return e }
                let row = Pace.rowBasis(basis: b.basis, usual: t, effectiveDeparture: e.effectiveDeparture, now: now)
                return row == t ? e : Self.evaluate(e.sailing, now: now, plan: plan.with(accessMinutes: row), fromDriveBand: trip.line)
            }
        return ((b.basis, b.fromBand, floor), all)
    }

    /// `Departs in 8 min`, `You're at the terminal · 5:20 ferry`, and the next boat the same day.
    static func atTerminalText(_ ctx: Context, _ p: Evaluated, then second: Evaluated?) -> AtTerminalText {
        let then = second.flatMap { $0.sailing.serviceDate == p.sailing.serviceDate ? $0 : nil }
        return Pace.atTerminalText(
            now: ctx.now, departure: p.effectiveDeparture, ferry: p.scheduled,
            next: then.map { Pace.NextFerry(ferry: $0.scheduled, arrival: $0.sailing.scheduledArrival.flatMap(WBTime.parse)) },
            accessTo: ctx.plan.accessTo, timeZone: ctx.board.timeZone, style: ctx.style)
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
