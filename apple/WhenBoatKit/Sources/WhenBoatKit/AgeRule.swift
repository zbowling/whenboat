import Foundation

// The rider's age group, from the app store's answer, and what the app may
// offer them (docs/flows/age.md). Rules pinned by service/fixtures/age/cases.json.

public enum AgeGroup: String, Hashable, Sendable {
    case child, teen, adult
    /// The store has no age to give.
    case unknown
    /// The store hasn't answered yet.
    case unanswered
}

/// What the store said.
public enum AgeAnswer: Hashable, Sendable {
    /// Ages inclusive. `lower` nil: below the lowest age asked about; `upper` nil: no top.
    case range(lower: Int?, upper: Int?)
    /// The store has no age to give.
    case notShared
    /// The store couldn't be asked.
    case unavailable
}

extension AgeGroup {
    public static let teenFrom = 13
    public static let adultFrom = 18

    /// The youngest group the answer allows.
    /// Flow: docs/flows/age.md#work-out-the-group
    public init(_ answer: AgeAnswer) {
        switch answer {
        case .unavailable: self = .unanswered
        case .notShared, .range(lower: nil, upper: nil): self = .unknown
        case .range(let lower, _):
            let youngest = lower ?? 0
            self = youngest >= Self.adultFrom ? .adult : youngest >= Self.teenFrom ? .teen : .child
        }
    }

    /// Whether the app may offer to share anything. Nothing is on until the rider chooses it.
    /// Flow: docs/flows/age.md#decide-what-to-offer
    public var allowsSharing: Bool { self == .adult || self == .unknown }

    /// Whether the app may offer route alerts.
    /// Flow: docs/flows/age.md#decide-what-to-offer
    public var allowsAlerts: Bool { self != .child }
}
