import Foundation

// The too-far flag (docs/domain/travel-time.md "The too-far flag"): the one
// short value the app saves for the surfaces that never see a location
// (widgets, the watch, the Live Activity, intents). It names a terminal, a
// way and a time: no coordinates, no distance. Rules pinned by
// service/fixtures/flag/cases.json.

public struct TooFarFlag: Codable, Hashable, Sendable {
    public static let version = 1
    /// A flag counts for this long after `takenAt`; at exactly this age it no longer does.
    public static let maxAge: TimeInterval = 600
    /// A flag taken later than this after `now` is not believed.
    public static let futureTolerance: TimeInterval = 5
    /// The app leaves a fresh flag for the same terminal and way alone for this long.
    public static let rewriteAfter: TimeInterval = 60

    public var v: Int
    public var terminal: String
    public var way: TravelMode
    /// Whole seconds.
    public var takenAt: Date

    public init(terminal: String, way: TravelMode, takenAt: Date, v: Int = Self.version) {
        self.v = v; self.terminal = terminal; self.way = way; self.takenAt = takenAt
    }

    /// What a surface without location passes the answer as `plan.tooFar`:
    /// the flag when it names `terminal` and `mode`, and is fresh at `now`.
    /// Nil otherwise, so the usual answer shows (invariant 4).
    /// Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
    public static func tooFar(_ flag: Self?, terminal: String, mode: TravelMode?, now: Date) -> TooFar? {
        guard let flag, flag.v == Self.version, flag.way != .drive, flag.terminal == terminal, flag.way == mode else { return nil }
        let taken = WBTime.millis(flag.takenAt)
        let nowMs = WBTime.millis(now)
        if taken > nowMs + Int64(futureTolerance * 1000) { return nil }
        let until = flag.takenAt.addingTimeInterval(maxAge)
        guard now < until else { return nil }
        return TooFar(mode: flag.way, until: until, demo: .none)
    }

    /// The way a surface follows for FROM: the terminal's own, else the
    /// default; the rider's own minutes follow no way.
    public static func way(settings: UserSettings, from: String) -> TravelMode? {
        if settings.terminals[from]?.ownTime == true { return nil }
        switch settings.gettingThere(from: from) {
        case .walk: return .walk
        case .bike: return .bike
        case .drive, .other: return nil
        }
    }

    public enum Action: Equatable, Sendable {
        case keep
        case clear
        case write(TooFarFlag)
    }

    /// What the app does with the saved flag after it works out the main
    /// screen's answer; `tooFar` is whether that answer is `tooFar` for `terminal` in `mode`.
    /// Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
    public static func next(
        _ prev: Self?, locationOn: Bool, terminal: String, mode: TravelMode?, tooFar: Bool, now: Date
    ) -> Action {
        if !locationOn { return prev == nil ? .keep : .clear }
        if tooFar, let mode, mode == .walk || mode == .bike {
            if let prev, prev.v == Self.version, prev.terminal == terminal, prev.way == mode {
                let age = now.timeIntervalSince(prev.takenAt)
                if age >= 0, age < rewriteAfter { return .keep }
            }
            let whole = Date(timeIntervalSince1970: now.timeIntervalSince1970.rounded(.down))
            return .write(Self(terminal: terminal, way: mode, takenAt: whole))
        }
        return prev?.terminal == terminal ? .clear : .keep
    }
}

extension TripFiles {
    public static let tooFarFlagFile = "too-far-flag.json"

    /// The flag: the App Group container beside the decision, outside backups
    /// (Application Support without a group: tests, previews).
    public static func tooFarFlag(appGroup: String?, demo: Bool = false) -> TripFileStore<TooFarFlag> {
        TripFileStore(url: decision(appGroup: appGroup, demo: demo).url.deletingLastPathComponent().appendingPathComponent(tooFarFlagFile))
    }
}

extension LiveActivityRun {
    /// Whether a countdown to a sailing from `from` in `mode` ends because the
    /// flag says the rider is too far: exactly when the flag applies to it.
    public static func endsForTooFar(_ flag: TooFarFlag?, from: String, mode: TravelMode, now: Date) -> Bool {
        TooFarFlag.tooFar(flag, terminal: from, mode: mode, now: now) != nil
    }
}
