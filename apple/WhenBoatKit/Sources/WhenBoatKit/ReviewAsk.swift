import Foundation

// When the app may ask for a store rating (docs/flows/store-review.md):
// after something went well for a rider who has used it for a while, and
// rarely. Rules pinned by service/fixtures/review/cases.json.

/// What the app remembers to know when to ask: counts and dates on this
/// device, never a route, a terminal or a boat.
public struct ReviewLog: Codable, Hashable, Sendable {
    /// The first use.
    public var since: Date?
    /// How many days the app was opened, and the last one counted (`2026-12-07`).
    public var days: Int
    public var lastDay: String?
    /// Leave alerts the rider has set.
    public var alerts: Int
    /// When, and in which version, the app last asked. The system never says whether it showed anything.
    public var askedAt: Date?
    public var askedVersion: String?

    public init(
        since: Date? = nil, days: Int = 0, lastDay: String? = nil, alerts: Int = 0, askedAt: Date? = nil, askedVersion: String? = nil
    ) {
        self.since = since; self.days = days; self.lastDay = lastDay; self.alerts = alerts
        self.askedAt = askedAt; self.askedVersion = askedVersion
    }

    /// The app was opened on `day`. A day counts once, and the first use is
    /// when the rider set the app up, if that was earlier.
    /// Flow: docs/flows/store-review.md#count-the-days
    public mutating func opened(now: Date, day: String, setUpAt: Date?) {
        if since == nil { since = min(setUpAt ?? now, now) }
        guard day != lastDay else { return }
        days += 1
        lastDay = day
    }

    public mutating func asked(now: Date, version: String) {
        askedAt = now
        askedVersion = version
    }
}

/// Something that went well.
public enum ReviewMoment: Hashable, Sendable {
    /// The rider set a leave alert that tells them to go at `leaveBy`.
    case alertSet(leaveBy: Date)
    /// On my way said the rider was at the terminal, for the boat that left at `departure`.
    case caughtBoat(departure: Date)
}

public enum ReviewAsk {
    public static let minAge: TimeInterval = 14 * 86_400
    /// The least time before leaving for the ask not to be in the way.
    public static let calm: TimeInterval = 15 * 60
    /// How long after departure the rider counts as aboard.
    public static let aboard: TimeInterval = 60 * 60
    /// The system also limits how often it shows its prompt; this is the app's own limit.
    public static let gap: TimeInterval = 120 * 86_400
    /// How long the answer must have been on screen with nothing over it.
    public static let settle: TimeInterval = 4

    /// Whether `moment` may ask now.
    /// Flow: docs/flows/store-review.md#decide-whether-to-ask
    public static func isDue(
        _ log: ReviewLog, moment: ReviewMoment, now: Date, version: String, settings: FeatureSettings = .init()
    ) -> Bool {
        guard settings.rating, let since = log.since, now.timeIntervalSince(since) >= minAge, log.days >= settings.ratingDays
        else { return false }
        guard log.askedVersion != version else { return false }
        if let asked = log.askedAt, now.timeIntervalSince(asked) < gap { return false }
        switch moment {
        case .alertSet(let leaveBy):
            return log.alerts >= settings.ratingAlerts && leaveBy.timeIntervalSince(now) >= calm
        case .caughtBoat(let departure):
            return departure <= now && now.timeIntervalSince(departure) < aboard
        }
    }
}

/// Where the log lives: the app's own defaults on this device.
public struct ReviewStore: Sendable {
    public static let key = "whenboat.review"
    nonisolated(unsafe) private let defaults: UserDefaults

    public init(defaults: UserDefaults) { self.defaults = defaults }

    public func load() -> ReviewLog {
        defaults.data(forKey: Self.key).flatMap { try? JSONDecoder.wb.decode(ReviewLog.self, from: $0) } ?? ReviewLog()
    }

    public func update(_ change: (inout ReviewLog) -> Void) {
        let old = load()
        var log = old
        change(&log)
        guard log != old, let data = try? JSONEncoder.wb.encode(log) else { return }
        defaults.set(data, forKey: Self.key)
    }

    public func reset() { defaults.removeObject(forKey: Self.key) }
}
