import Foundation

// What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Pure; pinned
// by service/fixtures/siri/cases.json. Kotlin (Voice.kt) and TypeScript
// (voice.ts) build the same text. The intents render it verbatim.

/// For `IntentDialog(full:supporting:)`: `full` when there's no screen,
/// `supporting` beside the snippet.
public struct VoiceDialog: Hashable, Sendable {
    public var full: String
    public var supporting: String
    public init(full: String, supporting: String) { self.full = full; self.supporting = supporting }
}

public enum Voice {
    public static let demo = "Demo timetable."
    public static let sailingGone = "That sailing is no longer in the timetable."
    public static let noAlert = "No leave alert is set."
    /// A terminal a phrase, Shortcut or Spotlight result names that the timetable no longer lists.
    public static let terminalGone = "That terminal is no longer in the timetable."
    /// Woodstock's remind intent, when the side the rider is on is unknown.
    public static let whichWay = "Which way are you going?"
    /// Rows read aloud: the main screen's first three.
    public static let spokenRows = 3

    public static func needsTimetable(appName: String) -> String { "Open \(appName) once to download the timetable." }

    public static func notificationsOff(appName: String) -> String {
        "Notifications are off for \(appName), so no alert was set."
    }

    public static func sameTerminal(_ t: TerminalRef) -> String {
        "From and To are both \(t.shortName). Choose two different terminals."
    }

    public static func noRoute(from: TerminalRef, to: TerminalRef) -> String {
        "The timetable on this device has no boats from \(from.shortName) to \(to.shortName)."
    }

    public static func noTimetable(_ t: TerminalRef, end: End) -> String {
        "There's no timetable for boats \(end.rawValue) \(t.shortName) on this device."
    }

    /// The spoken answer's first sentence: the headline in words.
    static func firstSentence(_ spoken: String) -> String {
        if let r = spoken.range(of: ". ") { return String(spoken[..<r.lowerBound]) }
        return spoken.hasSuffix(".") ? String(spoken.dropLast()) : spoken
    }

    static func withDemo(_ d: VoiceDialog, _ demo: Bool) -> VoiceDialog {
        demo ? VoiceDialog(full: "\(d.full) \(Self.demo)", supporting: "\(d.supporting) \(Self.demo)") : d
    }

    // MARK: Answers

    /// full `{route}. {answer.spoken}[ {also}][ Demo timetable.]`; supporting
    /// `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
    public static func answer(_ answer: Answer, from: TerminalRef, to: TerminalRef, demo: Bool, also: String? = nil) -> VoiceDialog {
        let route = Labels.routeLine(from: from, to: to).spoken
        let tail = also.map { " \($0)" } ?? ""
        return withDemo(
            VoiceDialog(full: "\(route). \(answer.spoken)\(tail)", supporting: "\(route). \(firstSentence(answer.spoken)).\(tail)"), demo)
    }

    /// One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry
    /// tomorrow, …`, `7:00 AM ferry on Mon, …`.
    public static func rowSentence(departure: Date, now: Date, timeZone: String, style: ClockStyle, spokenStatus: String) -> String {
        let day: String
        switch Labels.rowDay(departure: departure, now: now, timeZone: timeZone) {
        case nil: day = ""
        case "tomorrow"?: day = " tomorrow"
        case let d?: day = " on \(d)"
        }
        return "\(WBTime.full(departure, timeZone, style)) ferry\(day), \(spokenStatus)"
    }

    /// Next ferries: full `{route}. {three rows}.`, supporting `{route}.
    /// {first row}.`; with no rows, the answer dialog. `rows` are the main
    /// screen's (`Engine.rows`, every sailing still in port).
    public static func nextFerries(
        answer: Answer, rows: [RowStatus], board: DepartureBoard, now: Date, style: ClockStyle, demo: Bool
    ) -> VoiceDialog {
        let sentences = rows.prefix(spokenRows).compactMap { r -> String? in
            guard let s = board.sailings.first(where: { $0.id == r.sailingId }), let dep = WBTime.parse(s.scheduledDeparture)
            else { return nil }
            return rowSentence(departure: dep, now: now, timeZone: board.timeZone, style: style, spokenStatus: r.spoken)
        }
        guard let first = sentences.first else { return Self.answer(answer, from: board.from, to: board.to, demo: demo) }
        let route = Labels.routeLine(from: board.from, to: board.to).spoken
        return withDemo(
            VoiceDialog(full: "\(route). \(sentences.joined(separator: ". ")).", supporting: "\(route). \(first)."), demo)
    }

    // MARK: One terminal named

    /// Which end a one-terminal question names: the boat leaves `from` it, or goes `to` it.
    public enum End: String, Sendable { case from, to }

    public struct Option: Hashable, Sendable {
        public var terminal: TerminalRef
        /// Sailings the device's timetable lists for the pair, departing today through six days ahead.
        public var sailings: Int
        public init(terminal: TerminalRef, sailings: Int) { self.terminal = terminal; self.sailings = sailings }
    }

    public struct TerminalPick: Hashable, Sendable {
        /// The other end; nil only with no options.
        public var pick: TerminalRef?
        /// The other options with sailings, most first.
        public var others: [TerminalRef]
        /// `Boats from San Francisco also go to Oakland and Vallejo.`
        public var also: String?
        /// `There's no timetable for boats from Larkspur on this device.` (no options)
        public var message: String?
    }

    /// One terminal named: the rider's usual other end (`remembered`) when it
    /// is an option, else the most served (ties by name, code-unit order);
    /// the others with sailings, most first, named in `also`.
    public static func terminalChoice(fixed: TerminalRef, end: End, options: [Option], remembered: String?) -> TerminalPick {
        guard !options.isEmpty else { return TerminalPick(pick: nil, others: [], also: nil, message: noTimetable(fixed, end: end)) }
        let ranked = options.enumerated().sorted { a, b in
            if a.element.sailings != b.element.sailings { return a.element.sailings > b.element.sailings }
            return a.element.terminal.name.utf16.lexicographicallyPrecedes(b.element.terminal.name.utf16)
        }
        let pick = ranked.first { $0.element.terminal.id == remembered } ?? ranked[0]
        let others = ranked.filter { $0.offset != pick.offset && $0.element.sailings > 0 }.map(\.element.terminal)
        return TerminalPick(pick: pick.element.terminal, others: others, also: also(fixed, end, others), message: nil)
    }

    static func also(_ fixed: TerminalRef, _ end: End, _ others: [TerminalRef]) -> String? {
        let names = others.map(\.shortName)
        let list: String
        switch names.count {
        case 0: return nil
        case 1: list = names[0]
        case 2: list = "\(names[0]) and \(names[1])"
        default: list = "\(names[0]), \(names[1]) and \(names.count - 2) more"
        }
        switch end {
        case .from: return "Boats from \(fixed.shortName) also go to \(list)."
        case .to: return "Boats to \(fixed.shortName) also come from \(list)."
        }
    }

    // MARK: Reminders

    /// `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes.
    public static func reminded(from: TerminalRef, to: TerminalRef, text: String) -> String {
        "\(Labels.routeLine(from: from, to: to).spoken). \(text)\(text.hasSuffix(".") ? "" : ".")"
    }

    /// An armed alert as `cancelChoice` reads it.
    public struct ArmedAlert: Hashable, Sendable {
        public var key: String
        public var scheduledDeparture: Date
        public var timeZone: String
        public var from: TerminalRef
        public var to: TerminalRef
        public init(key: String, scheduledDeparture: Date, timeZone: String, from: TerminalRef, to: TerminalRef) {
            self.key = key; self.scheduledDeparture = scheduledDeparture; self.timeZone = timeZone; self.from = from; self.to = to
        }
        public init(_ r: ArmedReminder) {
            self.init(key: r.key, scheduledDeparture: r.scheduledDeparture, timeZone: r.timeZone, from: r.from, to: r.to)
        }
    }

    /// Which armed alert "Cancel my boat alert" removes (nil: none), what Siri
    /// asks before removing it (nil: none), and what it says once it is removed.
    public static func cancelChoice(_ alerts: [ArmedAlert], now: Date, style: ClockStyle) -> (key: String?, ask: String?, text: String) {
        let eligible = alerts.filter { $0.scheduledDeparture > now }.sorted {
            $0.scheduledDeparture != $1.scheduledDeparture
                ? $0.scheduledDeparture < $1.scheduledDeparture : $0.key.utf16.lexicographicallyPrecedes($1.key.utf16)
        }
        guard let a = eligible.first else { return (nil, nil, noAlert) }
        let day: String
        switch WBTime.dayLabel(WBTime.localDate(a.scheduledDeparture, a.timeZone), today: WBTime.localDate(now, a.timeZone)) {
        case "today": day = ""
        case "tomorrow": day = " tomorrow"
        case let d: day = " on \(d)"
        }
        let rest = eligible.count - 1
        let more = rest == 0 ? "" : rest == 1 ? " 1 more leave alert is still set." : " \(rest) more leave alerts are still set."
        let alert = "\(WBTime.full(a.scheduledDeparture, a.timeZone, style)) ferry\(day) from \(a.from.shortName) to \(a.to.shortName)"
        return (a.key, "Remove the leave alert for the \(alert)?", "Leave alert removed for the \(alert).\(more)")
    }

    // MARK: Sailing entity

    /// `SailingEntity`'s display: `5:20 PM ferry` over `today · San Francisco
    /// → Alameda Seaplane · leave by 5:00 PM`.
    public static func sailingEntity(
        departure: Date, leaveBy: Date, now: Date, timeZone tz: String, from: TerminalRef, to: TerminalRef, style: ClockStyle
    ) -> (title: String, subtitle: String) {
        let today = WBTime.localDate(now, tz)
        let depDate = WBTime.localDate(departure, tz)
        let leaveDate = WBTime.localDate(leaveBy, tz)
        let leaveDay = leaveDate == depDate ? "" : "\(WBTime.dayLabel(leaveDate, today: today)) "
        let route = Labels.routeLine(from: from, to: to).text
        return (
            "\(WBTime.full(departure, tz, style)) ferry",
            "\(WBTime.dayLabel(depDate, today: today)) · \(route) · leave by \(leaveDay)\(WBTime.full(leaveBy, tz, style))"
        )
    }

    // MARK: Woodstock

    /// One direction of the shuttle: its answer and its ends.
    public struct ShuttleDirection: Sendable {
        public var answer: Answer
        public var from: TerminalRef
        public var to: TerminalRef
        public init(answer: Answer, from: TerminalRef, to: TerminalRef) { self.answer = answer; self.from = from; self.to = to }
    }

    /// Woodstock's "When's the next shuttle?": the direction from the dock the
    /// rider is `at` when known, else both in the order the app shows them.
    public static func shuttle(_ directions: [ShuttleDirection], at: String?, demo: Bool) -> VoiceDialog {
        let chosen = directions.first { $0.from.id == at }.map { [$0] } ?? directions
        let said = chosen.map { answer($0.answer, from: $0.from, to: $0.to, demo: false) }
        return withDemo(
            VoiceDialog(full: said.map(\.full).joined(separator: " "), supporting: said.map(\.supporting).joined(separator: " ")),
            demo)
    }
}
