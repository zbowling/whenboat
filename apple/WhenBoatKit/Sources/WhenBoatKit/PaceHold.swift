import Foundation

// The candidate, the hold and the basis (docs/domain/commute-model.md
// section 3). Pure and idempotent. Pinned by service/fixtures/pace/cases.json `candidate`, `hold`,
// `basis` and `unbanded`.
//
// Travel.swift keeps its own `holdCandidate` and `holdBasis`. In memory
// only; never stored or restored.

/// What a held value belongs to: a change of any part starts a new hold.
public struct PaceHoldKey: Hashable, Sendable {
    /// The trip's from-terminal id.
    public var terminal: String
    public var mode: TravelMode
    /// `T`: the usual time to it.
    public var usualMinutes: Int
    public var pace: String

    public init(terminal: String, mode: TravelMode, usualMinutes: Int, pace: String) {
        self.terminal = terminal; self.mode = mode; self.usualMinutes = usualMinutes; self.pace = pace
    }
}

/// The minutes the leave time is holding, and the band they came from.
public struct PaceHold: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "PaceHold"

    public enum Source: String, Codable, Hashable, Sendable {
        case band
        /// `T`, the usual time.
        case usual = "T"
    }

    public struct Candidate: Hashable, Sendable {
        public var minutes: Int
        public var source: Source
    }

    public enum Call: Hashable, Sendable {
        /// `band` is the usable band, or nil (the caller applies maxAge).
        case fix(key: PaceHoldKey, near: Bool, band: PaceBand?)
        /// The main screen became visible.
        case show(key: PaceHoldKey, now: Date)

        var key: PaceHoldKey {
            switch self {
            case .fix(let key, _, _), .show(let key, _): key
            }
        }
    }

    /// The basis for the leave time, and whether it is from the band.
    public struct Basis: Hashable, Sendable {
        public var basis: Int
        /// Replaces every `basis > T` test.
        public var fromBand: Bool
    }

    public var key: PaceHoldKey
    public var minutes: Int
    public var source: Source
    public var band: PaceBand

    public init(key: PaceHoldKey, minutes: Int, source: Source, band: PaceBand) {
        self.key = key; self.minutes = minutes; self.source = source; self.band = band
    }

    /// `holdCandidate(band, T, pace)`: a firm band gives its own paced value;
    /// any other never gives more time than the usual time. An unfirm tie
    /// goes to `T`.
    /// Flow: docs/flows/time-to-terminal.md#hold-the-estimate
    public static func candidate(band: PaceBand, usual: Int, pace: String) -> Candidate {
        let paced = Pace.pacedMinutes(band.minutes, pace: pace)
        return Candidate(minutes: band.firm ? paced : max(usual, paced), source: band.firm || paced > usual ? .band : .usual)
    }

    /// `paceHold(held, call)`: the hold after a fix or a show. A held value
    /// whose key differs from the call's counts as none.
    /// Flow: docs/flows/time-to-terminal.md#hold-the-estimate
    public static func next(_ held: Self?, _ call: Call) -> Self? {
        let current = held.flatMap { $0.key == call.key ? $0 : nil }
        switch call {
        case .show(_, let now):
            guard let current else { return nil }
            let until = WBTime.millis(current.band.observedAt) + Int64(PaceConstants.holdKeepMinutes) * 60_000
            return WBTime.millis(now) > until ? nil : current
        case .fix(let key, let near, let band):
            guard near, let band else { return current }
            let c = candidate(band: band, usual: key.usualMinutes, pace: key.pace)
            let fresh = Self(key: key, minutes: c.minutes, source: c.source, band: band)
            // 1. Nothing held.
            guard let current else { return fresh }
            // 1b. The router's answer narrowed what the table alone gave.
            if band.exact, !current.band.exact { return fresh }
            // 2. Plainly closer than the held band allows.
            if band.firm, band.hiMinutes < current.band.loMinutes { return fresh }
            // 3. The usual time gives way to the first band-based value.
            if current.source == .usual { return fresh.source == .band ? fresh : current }
            // 4. A band-based hold only rises; an unfirm band is compared on its
            //    own value, never raised through T.
            let v = Pace.pacedMinutes(band.minutes, pace: key.pace)
            if v > current.minutes { return Self(key: key, minutes: v, source: .band, band: band) }
            if v == current.minutes {
                var renewed = current
                renewed.band = band
                return renewed
            }
            return current
        }
    }

    /// `paceBasis`: `held` is the hold whose key matches, `hereBand` the
    /// current usable band. More time than the usual time needs a firm fix
    /// that is current.
    /// Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
    public static func basis(near: Bool, held: Self?, usual: Int, hereBand: PaceBand?) -> Basis {
        guard near, let held else { return Basis(basis: usual, fromBand: false) }
        let stands = held.minutes >= usual || (hereBand?.firm ?? false)
        return Basis(basis: stands ? held.minutes : usual, fromBand: stands && held.source == .band)
    }

    /// The basis while no band in the rider's way is usable: the longest of
    /// the usual time, the hold, the drive figure beyond the walk table
    /// (`driveBand`) and the straight line near departure (`straight`, never
    /// scaled by the pace). A hold as long as the usual time names its band; the
    /// last two count only when longer than both. `held` is the hold whose key
    /// matches.
    /// Flow: docs/flows/time-to-terminal.md#hold-the-estimate
    public static func unbandedBasis(
        near: Bool, held: Self?, usual: Int, pace: String, driveBand: PaceMinutes?, straight: Int?
    ) -> (basis: Int, source: Pace.BasisSource) {
        let hold = basis(near: near, held: held, usual: usual, hereBand: nil)
        let beyond = driveBand.map { Pace.beyondWalkBasis(usual: hold.basis, driveBand: $0, pace: pace) }
        let floor = max(beyond?.minutes ?? 0, straight ?? 0)
        return floor > hold.basis ? (floor, .driveFloor) : (hold.basis, hold.fromBand ? .band : .usual)
    }
}
