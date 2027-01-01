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

    /// The fixed sentences (`demo`, `sailingGone`, `noAlert`, `terminalGone`, `whichWay`) in `lang`.
    public struct Sentences: Hashable, Sendable {
        public var demo, sailingGone, noAlert, terminalGone, whichWay: String
    }

    public static func sentences(_ lang: String) -> Sentences {
        Sentences(
            demo: L10n.tr(lang, "voice.demo"), sailingGone: L10n.tr(lang, "voice.sailingGone"),
            noAlert: L10n.tr(lang, "voice.noAlert"), terminalGone: L10n.tr(lang, "voice.terminalGone"),
            whichWay: L10n.tr(lang, "voice.whichWay"))
    }

    public static func needsTimetable(appName: String, lang: String = "en") -> String {
        L10n.tr(lang, "voice.needsTimetable", ["app": appName])
    }

    /// No trip to answer for (`TripSurface.known`).
    public static func pickTerminal(appName: String, lang: String = "en") -> String {
        L10n.tr(lang, "voice.pickTerminal", ["app": appName])
    }

    public static func notificationsOff(appName: String, lang: String = "en") -> String {
        L10n.tr(lang, "voice.notificationsOff", ["app": appName])
    }

    /// `Remind me to leave` has no leave time to work from, and can't open the app.
    public static func minutesNeeded(appName: String, lang: String = "en") -> String {
        L10n.tr(lang, "voice.minutesNeeded", ["app": appName])
    }

    public static func sameTerminal(_ t: TerminalRef, lang: String = "en") -> String {
        L10n.tr(lang, "voice.sameTerminal", ["terminal": t.shortName])
    }

    public static func noRoute(from: TerminalRef, to: TerminalRef, lang: String = "en") -> String {
        L10n.tr(lang, "voice.noRoute", ["from": from.shortName, "to": to.shortName])
    }

    public static func noTimetable(_ t: TerminalRef, end: End, lang: String = "en") -> String {
        L10n.tr(lang, end == .from ? "voice.noTimetableFrom" : "voice.noTimetableTo", ["terminal": t.shortName])
    }

    /// What goes between two whole sentences: a space, or nothing after `。`.
    static func space(_ lang: String) -> String { L10n.tr(lang, "punct.sentenceJoin").hasSuffix(" ") ? " " : "" }

    static func withDemo(_ d: VoiceDialog, _ demo: Bool, _ lang: String) -> VoiceDialog {
        guard demo else { return d }
        let sp = space(lang), sentence = L10n.tr(lang, "voice.demo")
        return VoiceDialog(full: d.full + sp + sentence, supporting: d.supporting + sp + sentence)
    }

    // MARK: Answers

    /// full `{route}. {answer.spoken}[ {also}][ Demo timetable.]`; supporting
    /// `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
    /// Flow: docs/flows/voice.md#say-the-answer
    public static func answer(
        _ answer: Answer, from: TerminalRef, to: TerminalRef, demo: Bool, also: String? = nil, lang: String = "en"
    ) -> VoiceDialog {
        let route = Labels.routeLine(from: from, to: to, lang: lang).spoken
        let tail = also.map { space(lang) + $0 } ?? ""
        return withDemo(
            VoiceDialog(
                full: L10n.sentences(lang, [route, answer.spoken]) + tail,
                supporting: L10n.sentences(lang, [route, L10n.firstSentence(lang, answer.spoken)]) + tail), demo, lang)
    }

    /// One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry
    /// tomorrow, …`, `7:00 AM ferry on Mon, …`. With a gate, `5:20 PM ferry, Gate G, leave by 5:00 PM`. A row with
    /// neither a gate nor words of its own is the ferry alone: `5:20 PM ferry`, `tomorrow 7:10 AM ferry`.
    public static func rowSentence(
        departure: Date, now: Date, timeZone: String, style: ClockStyle, spokenStatus: String, lang: String = "en", gate: String? = nil
    ) -> String {
        let status = rowStatus(gate: gate, spokenStatus: spokenStatus, lang: lang)
        let date = WBTime.localDate(departure, timeZone)
        let today = WBTime.localDate(now, timeZone)
        let time = WBTime.full(departure, timeZone, style, lang: lang)
        switch WBTime.dayKind(date, today: today) {
        case .today: return rowSentence(time: time, gate: gate, spokenStatus: spokenStatus, lang: lang)
        case _ where status.isEmpty: return WBTime.dayVehicle(.ferry, time: time, date: date, today: today, lang: lang)
        case .tomorrow: return L10n.tr(lang, "voice.rowTomorrow", ["time": time, "status": status])
        case .weekday, .date:
            return L10n.tr(
                lang, "voice.rowOn", ["time": time, "day": WBTime.dayLabel(date, today: today, lang: lang), "status": status])
        }
    }

    /// `rowSentence` for a boat of today whose departure is heard as `time`.
    public static func rowSentence(time: String, gate: String? = nil, spokenStatus: String, lang: String = "en") -> String {
        let status = rowStatus(gate: gate, spokenStatus: spokenStatus, lang: lang)
        if status.isEmpty { return L10n.vehicle(lang, .ferry, .time, time: time) }
        return L10n.tr(lang, "voice.row", ["time": time, "status": status])
    }

    /// What follows the ferry in a row: its gate and its own words, whichever it has.
    private static func rowStatus(gate: String?, spokenStatus: String, lang: String) -> String {
        [gate, spokenStatus].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: L10n.tr(lang, "punct.spokenSeparator"))
    }

    /// Next ferries: full `{route}. {three rows}.`, supporting `{route}.
    /// {first row}.`; with no rows, the answer dialog. `rows` are the main
    /// screen's (`Engine.rows`, every sailing still in port).
    /// Flow: docs/flows/voice.md#say-the-next-ferries
    public static func nextFerries(
        answer: Answer, rows: [RowStatus], board: DepartureBoard, now: Date, style: ClockStyle, demo: Bool, lang: String = "en"
    ) -> VoiceDialog {
        let said = rows.prefix(spokenRows).compactMap { r -> String? in
            guard let s = board.sailings.first(where: { $0.id == r.sailingId }), let dep = WBTime.parse(s.scheduledDeparture)
            else { return nil }
            return rowSentence(departure: dep, now: now, timeZone: board.timeZone, style: style, spokenStatus: r.spoken, lang: lang)
        }
        guard let first = said.first else { return Self.answer(answer, from: board.from, to: board.to, demo: demo, lang: lang) }
        let route = Labels.routeLine(from: board.from, to: board.to, lang: lang).spoken
        return withDemo(
            VoiceDialog(full: L10n.sentences(lang, [route] + said), supporting: L10n.sentences(lang, [route, first])), demo, lang)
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
    /// Flow: docs/flows/voice.md#work-out-the-other-terminal
    public static func terminalChoice(
        fixed: TerminalRef, end: End, options: [Option], remembered: String?, lang: String = "en"
    ) -> TerminalPick {
        guard !options.isEmpty else {
            return TerminalPick(pick: nil, others: [], also: nil, message: noTimetable(fixed, end: end, lang: lang))
        }
        let ranked = options.enumerated().sorted { a, b in
            if a.element.sailings != b.element.sailings { return a.element.sailings > b.element.sailings }
            return a.element.terminal.name.utf16.lexicographicallyPrecedes(b.element.terminal.name.utf16)
        }
        let pick = ranked.first { $0.element.terminal.id == remembered } ?? ranked[0]
        let others = ranked.filter { $0.offset != pick.offset && $0.element.sailings > 0 }.map(\.element.terminal)
        return TerminalPick(pick: pick.element.terminal, others: others, also: also(fixed, end, others, lang), message: nil)
    }

    static func also(_ fixed: TerminalRef, _ end: End, _ others: [TerminalRef], _ lang: String = "en") -> String? {
        let names = others.map(\.shortName)
        guard !names.isEmpty else { return nil }
        let list =
            names.count <= 2
            ? L10n.listOf(lang, names)
            : L10n.tr(lang, "list.andMore", ["first": names[0], "second": names[1], "n": "\(names.count - 2)"])
        return L10n.tr(lang, end == .from ? "voice.alsoGoTo" : "voice.alsoComeFrom", ["terminal": fixed.shortName, "list": list])
    }

    // MARK: Reminders

    /// `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes.
    /// Flow: docs/flows/voice.md#say-the-alert-is-set
    public static func reminded(from: TerminalRef, to: TerminalRef, text: String, lang: String = "en") -> String {
        L10n.sentences(lang, [Labels.routeLine(from: from, to: to, lang: lang).spoken, text])
    }

    /// What `Remind me to leave` says for a chosen boat of `date` that its
    /// pair's `board` doesn't list. It is gone on a date the board verifies,
    /// and once every boat of `date` has left. On any other date it may still
    /// run, so the sentence is the date's own line.
    /// Flow: docs/flows/voice.md#say-the-alert-is-set
    public static func missingSailing(on date: String, board: DepartureBoard, now: Date, lang: String = "en") -> String {
        let today = WBTime.localDate(now, board.timeZone)
        guard date >= WBTime.addDays(today, -1), !ReminderPlanner.verifies(board, date),
            let line = Labels.dateLine(date: date, status: .notCovered, today: today, lang: lang)
        else { return sentences(lang).sailingGone }
        return L10n.sentences(lang, [line])
    }

    /// The same for a sailing's id. One that can't be read is gone.
    public static func missingSailing(_ sailingId: String, board: DepartureBoard, now: Date, lang: String = "en") -> String {
        guard let date = SailingAddress(sailingId: sailingId)?.serviceDate else { return sentences(lang).sailingGone }
        return missingSailing(on: date, board: board, now: now, lang: lang)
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
    /// Flow: docs/flows/voice.md#cancel-an-alert
    public static func cancelChoice(
        _ alerts: [ArmedAlert], now: Date, style: ClockStyle, lang: String = "en"
    ) -> (key: String?, ask: String?, text: String) {
        let eligible = alerts.filter { $0.scheduledDeparture > now }.sorted {
            $0.scheduledDeparture != $1.scheduledDeparture
                ? $0.scheduledDeparture < $1.scheduledDeparture : $0.key.utf16.lexicographicallyPrecedes($1.key.utf16)
        }
        guard let a = eligible.first else { return (nil, nil, L10n.tr(lang, "voice.noAlert")) }
        let date = WBTime.localDate(a.scheduledDeparture, a.timeZone)
        let today = WBTime.localDate(now, a.timeZone)
        let rest = eligible.count - 1
        let more = rest == 0 ? "" : space(lang) + L10n.tr(lang, "voice.moreAlerts", ["n": "\(rest)"])
        var params = [
            "time": WBTime.full(a.scheduledDeparture, a.timeZone, style, lang: lang), "from": a.from.shortName, "to": a.to.shortName,
        ]
        let which: String
        switch WBTime.dayKind(date, today: today) {
        case .today: which = "voice.alert"
        case .tomorrow: which = "voice.alertTomorrow"
        case .weekday, .date:
            which = "voice.alertOn"
            params["day"] = WBTime.dayLabel(date, today: today, lang: lang)
        }
        let alert = L10n.tr(lang, which, params)
        return (a.key, L10n.tr(lang, "voice.removeAsk", ["alert": alert]), L10n.tr(lang, "voice.removed", ["alert": alert]) + more)
    }

    // MARK: Sailing entity

    /// `SailingEntity`'s display: `5:20 PM ferry` over `today · San Francisco
    /// → Alameda Seaplane · leave by 5:00 PM`. With no `leaveBy` the line
    /// ends at the route (`today · San Francisco → Alameda Seaplane`).
    public static func sailingEntity(
        departure: Date, leaveBy: Date?, now: Date, timeZone tz: String, from: TerminalRef, to: TerminalRef, style: ClockStyle,
        lang: String = "en"
    ) -> (title: String, subtitle: String) {
        let today = WBTime.localDate(now, tz)
        let depDate = WBTime.localDate(departure, tz)
        let title = L10n.tr(lang, "voice.entityTitle", ["time": WBTime.full(departure, tz, style, lang: lang)])
        let day = WBTime.dayLabel(depDate, today: today, lang: lang)
        let route = Labels.routeLine(from: from, to: to, lang: lang).text
        guard let leaveBy else { return (title, "\(day) · \(route)") }
        let leaveDate = WBTime.localDate(leaveBy, tz)
        let leave = WBTime.dayTime(
            WBTime.full(leaveBy, tz, style, lang: lang), date: leaveDate == depDate ? nil : leaveDate, today: today, lang: lang)
        return (title, L10n.tr(lang, "voice.entitySubtitle", ["day": day, "route": route, "leave": leave]))
    }

    /// The same for a boat of `board`: no leave-by while the answer has none
    /// (docs/domain/leave-time.md "No time to the terminal").
    public static func sailingEntity(
        _ sailing: Sailing, board: DepartureBoard, plan: Plan, now: Date, style: ClockStyle, lang: String = "en"
    ) -> (title: String, subtitle: String) {
        let plan = Engine.planNow(board: board, now: now, plan: plan)
        let e = Engine.evaluate(sailing, now: now, plan: plan)
        return sailingEntity(
            departure: e.scheduled, leaveBy: plan.untimed ? nil : e.leaveBy, now: now, timeZone: board.timeZone, from: board.from,
            to: board.to, style: style, lang: lang)
    }

    /// The same for a boat a Shortcut kept that `board` doesn't list: its
    /// route, over what `missingSailing` says. With no board for its pair, the
    /// sentence alone.
    public static func missingEntity(
        _ sailingId: String, board: DepartureBoard?, now: Date, lang: String = "en"
    ) -> (title: String, subtitle: String) {
        guard let board else { return (sentences(lang).sailingGone, "") }
        return (
            Labels.routeLine(from: board.from, to: board.to, lang: lang).text,
            missingSailing(sailingId, board: board, now: now, lang: lang)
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
    /// Flow: docs/flows/voice.md#say-the-next-shuttle
    public static func shuttle(_ directions: [ShuttleDirection], at: String?, demo: Bool, lang: String = "en") -> VoiceDialog {
        let chosen = directions.first { $0.from.id == at }.map { [$0] } ?? directions
        let said = chosen.map { answer($0.answer, from: $0.from, to: $0.to, demo: false, lang: lang) }
        let sp = space(lang)
        return withDemo(
            VoiceDialog(full: said.map(\.full).joined(separator: sp), supporting: said.map(\.supporting).joined(separator: sp)),
            demo, lang)
    }
}
