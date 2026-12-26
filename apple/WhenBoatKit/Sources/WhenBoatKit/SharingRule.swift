import Foundation

/// One kind of data a rider can choose to share. The raw values are saved.
public enum SharedKind: String, Codable, Sendable, CaseIterable {
    case crashes, features, distance
}

/// What a feature count can name. Never a route or a terminal.
public enum SharedFeature: String, Sendable, CaseIterable {
    case onMyWay = "on-my-way"
    case reminders
    case routeAlerts = "route-alerts"
    case widget
    case liveBoats = "live-boats"
    case timetable, directions, location
    /// The app was opened.
    case open
    /// The app was opened, once a month instead of once a day.
    case openMonth = "open-month"
}

/// The rough distance a rider can share, in miles.
public enum SharedMiles {
    private static let mile: Int64 = 1_609_344
    /// Where each range ends, in millimetres.
    private static let ends: [(Int64, String)] = [
        (mile, "0-1"), (mile * 2, "1-2"), (mile * 5, "2-5"), (mile * 10, "5-10"), (mile * 20, "10-20"),
    ]

    /// The range for a straight line of `meters`.
    /// Flow: docs/flows/sharing.md#send-what-was-shared
    public static func range(meters: Int64) -> String {
        ends.first { meters * 1000 < $0.0 }?.1 ?? "20+"
    }
}

/// What the app asks when it opens.
public enum SharingAsk: String, Sendable {
    /// Nothing.
    case none
    /// The full screen with the three choices.
    case full
    /// The one question about a newer recommended set.
    case more
}

/// What the rider did about sharing.
public enum SharingAction: Equatable, Sendable {
    case recommended, nothing
    case custom([String])
    /// The full screen was left without a choice.
    case close
    /// The question about a newer recommended set.
    case add, decline
    /// The app store says the rider is under 18.
    case minor
}

/// The rider's choice to help improve WhenBoat, as saved on the device. Nothing is shared until they choose.
/// Kinds are kept as text, so a kind only a newer build knows is ignored rather than losing the choice.
public struct SharingChoice: Codable, Hashable, Sendable {
    public enum Choice: String, Codable, Sendable { case notSet, recommended, nothing, custom }

    /// Whether this build asks at all: the question, its Settings section and
    /// everything it lets the app send. Off: none of it is there.
    public static let available = true

    /// The kinds each version of the recommended set adds, oldest first. Add a new kind as a new version.
    public static let sets: [[String]] = [[SharedKind.crashes, .features, .distance].map(\.rawValue)]
    /// The full screen shows this many times to a rider who leaves it without choosing.
    public static let screenShowsAtMost = 2

    public private(set) var choice: Choice
    /// The recommended set the rider said yes to; 0 for none.
    public private(set) var version: Int
    /// The switches turned on by hand; read only for `custom`.
    public private(set) var kinds: [String]
    /// How often the full screen was left without a choice.
    public private(set) var closed: Int
    /// The newest recommended set the rider has been asked about.
    public private(set) var offered: Int

    public init(choice: Choice = .notSet, version: Int = 0, kinds: [String] = [], closed: Int = 0, offered: Int = 0) {
        self.choice = choice
        self.version = version
        self.kinds = kinds
        self.closed = closed
        self.offered = offered
    }

    /// The kinds that may be sent.
    /// Flow: docs/flows/sharing.md#decide-what-may-be-sent
    public func sends(_ group: AgeGroup, sets: [[String]] = Self.sets) -> [String] {
        guard group.allowsSharing else { return [] }
        switch choice {
        case .notSet, .nothing: return []
        case .recommended: return Array(sets.prefix(version).joined())
        case .custom: return sets.joined().filter(kinds.contains)
        }
    }

    /// What to ask when the app opens. `setUp`: the rider has a trip. `ordinary`: opened by its icon.
    /// Flow: docs/flows/sharing.md#decide-whether-to-ask
    public func ask(
        _ group: AgeGroup, setUp: Bool, ordinary: Bool, onTrip: Bool, sets: [[String]] = Self.sets
    ) -> SharingAsk {
        guard group.allowsSharing, setUp, ordinary, !onTrip else { return .none }
        switch choice {
        case .notSet: return closed < Self.screenShowsAtMost ? .full : .none
        case .recommended: return max(version, offered) < sets.count ? .more : .none
        case .nothing, .custom: return .none
        }
    }

    /// The choice after the rider did something about it.
    /// Flow: docs/flows/sharing.md#save-the-choice
    public func applying(_ action: SharingAction, sets: [[String]] = Self.sets) -> Self {
        switch action {
        case .recommended, .add: return .init(choice: .recommended, version: sets.count, offered: sets.count)
        case .nothing: return .init(choice: .nothing)
        case .custom(let kinds): return .init(choice: .custom, kinds: kinds)
        case .close:
            var next = self
            next.closed += 1
            return next
        case .decline:
            var next = self
            next.offered = sets.count
            return next
        case .minor: return choice == .notSet ? self : .init(choice: .nothing)
        }
    }
}
