import Foundation

/// The engine's leave headline cut into the pieces the answer panel lays out:
/// a small lead (`Leave in`) and one or more number + unit figures (`12` `min`,
/// `1` `hr` `15` `min`). Pure layout: joining the pieces with single spaces
/// gives the engine's string back exactly, so nothing is rephrased.
public struct HeadlineParts: Hashable, Sendable {
    public struct Figure: Hashable, Sendable {
        public var number: String
        public var unit: String?
    }

    /// `Leave in` or `Leave at`.
    public var lead: String
    public var figures: [Figure]

    /// The headline these parts came from.
    public var joined: String {
        ([lead] + figures.flatMap { [$0.number, $0.unit].compactMap { $0 } }).joined(separator: " ")
    }

    /// Splits `Leave in 12 min`, `Leave in 1 hr 15 min`, `Leave in 2 hr` and
    /// `Leave at 6:50`. Anything else (`Leave now`, `No more boats today`, …)
    /// is a one-line headline and returns nil.
    public init?(headline: String) {
        let words = headline.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        guard words.count >= 3, words[0] == "Leave" else { return nil }
        let rest = Array(words.dropFirst(2))
        switch words[1] {
        case "in":
            guard rest.count.isMultiple(of: 2) else { return nil }
            var figures: [Figure] = []
            for i in stride(from: 0, to: rest.count, by: 2) {
                guard Self.isNumber(rest[i]), ["min", "hr"].contains(rest[i + 1]) else { return nil }
                figures.append(Figure(number: rest[i], unit: rest[i + 1]))
            }
            lead = "Leave in"
            self.figures = figures
        case "at":
            guard rest.count == 1, rest[0].contains(":") else { return nil }
            lead = "Leave at"
            figures = [Figure(number: rest[0], unit: nil)]
        default:
            return nil
        }
        guard joined == headline else { return nil }
    }

    private static func isNumber(_ s: String) -> Bool { !s.isEmpty && s.allSatisfy(\.isASCII) && s.allSatisfy(\.isNumber) }
}

public extension AnswerText {
    /// The headline cut for layout, when it is a countdown or a leave-at time.
    var headlineParts: HeadlineParts? { HeadlineParts(headline: headline) }
}

extension Answer {
    /// Whether the main screen's panel offers `Remind me to leave` for the
    /// primary: whenever there is one (on `No more boats today` and `No boats
    /// today` it is the next day's boat, so a rider can plan ahead), never at
    /// FROM's gate, and never on Woodstock's quiet `noServiceToday` (`quiet`,
    /// docs/design/woodstock.md "States"). The same rule as Android's
    /// `MainUiState.remindable()`.
    public func offersReminder(quiet: Bool) -> Bool {
        primary != nil && state != .atTerminal && !(quiet && state == .noServiceToday)
    }
}
