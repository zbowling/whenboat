import Foundation

/// The engine's leave headline cut into the pieces the answer panel lays out
/// (docs/platforms/apple.md): a small lead (`Leave here in`, `Sal de aquí en`)
/// and one or more number + unit figures (`12` `min`, `1` `hr` `15` `min`). Pure
/// layout: joining the pieces with single spaces gives the engine's string back
/// exactly, so nothing is rephrased.
///
/// The split is read back from the catalog's own templates in the headline's
/// language (`answer.leaveIn…`, `answer.leavePlaceIn…`,
/// `answer.leaveElsewhereIn…`, `answer.leaveAt`), as Android's `countdownLayout`
/// and the web board's `headlineLayout` do, so `Sal de aquí en 12 min` and `Đi từ
/// đây sau 2 giờ` split like `Leave here in 12 min`, and a language whose headline
/// starts with its number (`12 分鐘後從這裡出發`, `18:50 出發`) stays one line.
public struct HeadlineParts: Hashable, Sendable {
    public struct Figure: Hashable, Sendable {
        public var number: String
        public var unit: String?
    }

    /// `Leave here in`, `Leave at`, `Sal de aquí en`, `Sal a las`.
    public var lead: String
    public var figures: [Figure]

    /// The headline these parts came from.
    public var joined: String {
        ([lead] + figures.flatMap { [$0.number, $0.unit].compactMap { $0 } }).joined(separator: " ")
    }

    private static let countdownKeys = ["answer.leaveIn", "answer.leavePlaceIn", "answer.leaveElsewhereIn"]
        .flatMap { key in ["HrMin", "Hr", "Min"].map { key + $0 } }
    /// A place the rider named (`Leave {place} in {n} min`): one or more words.
    private static let place = "{place}"
    private static let departsKeys = ["gate.departsInHrMin", "gate.departsInHr", "gate.departsInMin"]

    /// Splits `lang`'s countdowns (`Leave here in 12 min`, `Leave here in 1 hr 15 min`,
    /// `Leave here in 2 hr`) and leave-at times (`Leave at 6:50`). Anything else
    /// (`Leave now`, `No more boats today`, another language's words, a
    /// headline that starts with its number) is a one-line headline and
    /// returns nil. `departs`: `Departs in 32 min` splits too, where it is the
    /// answer (`AnswerState.untimed`).
    public init?(headline: String, lang: String = "en", departs: Bool = false) {
        guard let catalog = L10n.words[lang] else { return nil }
        let words = headline.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        let parts =
            (departs ? Self.departsKeys : Self.countdownKeys).lazy.compactMap {
                catalog[$0].flatMap { Self.countdown(words, template: $0) }
            }.first
            ?? catalog["answer.leaveAt"].flatMap { Self.leaveAt(words, template: $0) }
        guard let parts, parts.joined == headline else { return nil }
        self = parts
    }

    private init(lead: [String], figures: [Figure]) {
        self.lead = lead.joined(separator: " ")
        self.figures = figures
    }

    /// `Leave here in {h} hr {m} min`: the words before the first placeholder are
    /// the lead (at least one), then number + unit pairs, each number a whole
    /// number and each unit the template's own word.
    private static func countdown(_ words: [String], template: String) -> Self? {
        let shape = template.split(separator: " ").map(String.init)
        guard let first = shape.firstIndex(where: { $0 != place && isPlaceholder($0) }), first > 0, words.count >= shape.count
        else { return nil }
        let tail = Array(shape[first...])
        let lead = Array(words.dropLast(tail.count)), numbers = Array(words.suffix(tail.count))
        guard tail.count.isMultiple(of: 2), leadMatches(lead, Array(shape[..<first])) else { return nil }
        var figures: [Figure] = []
        for i in stride(from: 0, to: tail.count, by: 2) {
            guard isPlaceholder(tail[i]), !isPlaceholder(tail[i + 1]), isNumber(numbers[i]), numbers[i + 1] == tail[i + 1] else {
                return nil
            }
            figures.append(Figure(number: numbers[i], unit: numbers[i + 1]))
        }
        return Self(lead: lead, figures: figures)
    }

    private static func leadMatches(_ words: [String], _ shape: [String]) -> Bool {
        guard let at = shape.firstIndex(of: place) else { return words == shape }
        let after = shape[(at + 1)...]
        return words.count >= shape.count && words.prefix(at).elementsEqual(shape.prefix(at))
            && words.suffix(after.count).elementsEqual(after)
    }

    /// `Leave at {time}`, `Sal a {time|art} {time}`: the time last, every
    /// word before it the lead (a form placeholder such as `{time|art}` takes
    /// whatever word the engine filled in). A template with the time first
    /// (`{time} 出發`) is one line.
    private static func leaveAt(_ words: [String], template: String) -> Self? {
        let shape = template.split(separator: " ").map(String.init)
        guard shape.count >= 2, shape.last == "{time}", words.count == shape.count, let time = words.last,
            time.first?.isASCII == true, time.first?.isNumber == true, time.contains(":")
        else { return nil }
        for (w, t) in zip(words.dropLast(), shape.dropLast()) where !(t.hasPrefix("{") && t.hasSuffix("}")) && w != t {
            return nil
        }
        guard words.dropLast().allSatisfy({ !$0.isEmpty }) else { return nil }
        return Self(lead: Array(words.dropLast()), figures: [Figure(number: time, unit: nil)])
    }

    /// `{n}`, `{h}`: a plain placeholder, not a form (`{time|art}`).
    private static func isPlaceholder(_ s: String) -> Bool {
        s.count > 2 && s.hasPrefix("{") && s.hasSuffix("}")
            && s.dropFirst().dropLast().allSatisfy { $0.isLetter || $0.isNumber || $0 == "_" }
    }

    private static func isNumber(_ s: String) -> Bool { !s.isEmpty && s.allSatisfy(\.isASCII) && s.allSatisfy(\.isNumber) }
}

public extension Answer {
    /// The headline cut for layout, when it is a countdown or a leave-at time
    /// in `lang` (the language the engine worded it in).
    func headlineParts(lang: String) -> HeadlineParts? {
        HeadlineParts(headline: text.headline, lang: lang, departs: state == .untimed)
    }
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

    /// The panel shows a picked boat past its leave time: it can still start
    /// `On my way`, but there is no leave time left to be reminded of.
    public var isPastLeaveTime: Bool { primary.map { $0.secondsRemaining < 0 } ?? false }
}
