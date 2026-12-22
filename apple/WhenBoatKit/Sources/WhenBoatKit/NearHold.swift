import Foundation

// Hysteresis for the closest terminal (docs/domain/commute-model.md section 2,
// "Hysteresis: nearHold"). One-shot
// fixes jitter: between close terminals a single fix is never enough. Pure
// and idempotent. Pinned by service/fixtures/near/cases.json `nearHold` and
// `located`.
//
// In memory only, with the travel hold's lifetime. Never stored or restored.

/// What `chooseTrip` is given: the held terminal, or the candidates of an
/// ambiguous fix.
public struct Located: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "Located"
    public var terminal: String?
    public var candidates: [String]
    /// Decided by a fix of this visit (a carried terminal isn't, yet).
    public var confirmed: Bool
    public var demo: TravelDemo

    public init(terminal: String?, candidates: [String], confirmed: Bool, demo: TravelDemo) {
        self.terminal = terminal; self.candidates = candidates; self.confirmed = confirmed; self.demo = demo
    }
}

/// The terminal location shows, and the one waiting for its second fix.
public struct NearHold: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "NearHold"

    /// A terminal one fix has named, waiting for a second at least 20 s later.
    public struct Challenger: Hashable, Sendable {
        public var terminal: String
        public var at: Date
        public init(terminal: String, at: Date) { self.terminal = terminal; self.at = at }
    }

    public enum Call: Hashable, Sendable {
        /// The main screen became visible.
        case show(now: Date)
        /// A fix's `nearestTerminal` result.
        case fix(Nearest)
    }

    /// Nil with a challenger means a close pick waiting for its second fix.
    public var terminal: String?
    public var candidates: [String]
    /// The last confirming fix; the 15 minutes run from it.
    public var lastAt: Date?
    public var confirmed: Bool
    public var challenger: Challenger?
    /// The demo marker of the fix that last confirmed the terminal.
    public var demo: TravelDemo

    public init(terminal: String?, candidates: [String], lastAt: Date?, confirmed: Bool, challenger: Challenger?, demo: TravelDemo) {
        self.terminal = terminal; self.candidates = candidates; self.lastAt = lastAt; self.confirmed = confirmed
        self.challenger = challenger; self.demo = demo
    }

    /// `located(held)`: nil unless the hold has a terminal or candidates.
    public static func located(_ held: Self?) -> Located? {
        guard let held, held.terminal != nil || !held.candidates.isEmpty else { return nil }
        return Located(terminal: held.terminal, candidates: held.candidates, confirmed: held.confirmed, demo: held.demo)
    }

    /// `nearHold(held, call)`.
    /// Flow: docs/flows/where-you-are.md#hold-the-terminal
    public static func next(_ held: Self?, _ call: Call) -> Self? {
        switch call {
        case .show(let now): shown(held, now: now)
        case .fix(let result): fixed(held, result)
        }
    }

    private static func shown(_ held: Self?, now: Date) -> Self? {
        guard var h = held, h.terminal != nil, let lastAt = h.lastAt else { return nil }
        if WBTime.millis(now) > WBTime.millis(lastAt) + Int64(NearConstants.holdKeepMinutes) * 60_000 { return nil }
        h.confirmed = false
        h.challenger = nil
        return h
    }

    private static func spaced(_ c: Challenger, _ obs: Date) -> Bool {
        WBTime.millis(obs) >= WBTime.millis(c.at) + Int64(NearConstants.holdConfirmSeconds) * 1000
    }

    private static func fixed(_ held: Self?, _ result: Nearest) -> Self? {
        if let off = result.off, off != .ambiguous { return undecided(held, off) }
        // An imprecise close fix counts for nothing, ambiguous or decisive.
        if result.close, !result.precise { return held }
        if result.off == .ambiguous { return ambiguous(held, result) }
        guard let e = result.terminal, let obs = result.observedAt else { return held }

        let applies = Self(terminal: e, candidates: [e], lastAt: obs, confirmed: true, challenger: nil, demo: result.demo)
        guard let held, let x = held.terminal else {
            // Nothing, a waiting challenger, or candidates only. Waiting keeps the candidates that were known.
            let known = held.flatMap { $0.candidates.isEmpty ? nil : $0 }
            let waits = Self(
                terminal: nil, candidates: known?.candidates ?? [], lastAt: nil, confirmed: known?.confirmed ?? false,
                challenger: Challenger(terminal: e, at: obs), demo: known?.demo ?? result.demo)
            guard let c = held?.challenger else { return result.close ? waits : applies }
            // Any other terminal becomes the challenger, close or not.
            if c.terminal != e { return waits }
            return spaced(c, obs) ? applies : held
        }
        if e == x {
            var h = applies
            h.lastAt = held.lastAt.map { max($0, obs) } ?? obs
            return h
        }
        // A carried terminal gives way at once to a far-apart one.
        if !held.confirmed, !result.close { return applies }
        // Otherwise two fixes of the other terminal, at least 20 s apart; the held terminal stays meanwhile.
        if let c = held.challenger, c.terminal == e { return spaced(c, obs) ? applies : held }
        var h = held
        h.challenger = Challenger(terminal: e, at: obs)
        return h
    }

    /// An ambiguous fix: the rider is between `result.candidates`.
    private static func ambiguous(_ held: Self?, _ result: Nearest) -> Self? {
        let between = Self(
            terminal: nil, candidates: result.candidates, lastAt: nil, confirmed: true, challenger: nil, demo: result.demo)
        guard let held, let x = held.terminal else { return between }
        if result.candidates.contains(x) {
            var h = held
            h.candidates = result.candidates
            h.challenger = nil
            h.demo = result.demo
            return h
        }
        // A carried terminal gives way at once.
        if !held.confirmed { return between }
        // A confirmed one needs two fixes that place the rider elsewhere, at least 20 s apart.
        guard let obs = result.observedAt, let first = result.candidates.first else { return held }
        if let c = held.challenger, result.candidates.contains(c.terminal) { return spaced(c, obs) ? between : held }
        var h = held
        h.challenger = Challenger(terminal: first, at: obs)
        return h
    }

    /// A fix that names no terminal and isn't between any.
    private static func undecided(_ held: Self?, _ off: NearOff) -> Self? {
        guard off == .outOfArea || off == .onWater || off == .far else { return held }
        // About where you are, but no terminal: what is held stays, the challenger goes.
        guard var h = held else { return nil }
        h.challenger = nil
        return h.terminal == nil && h.candidates.isEmpty ? nil : h
    }
}
